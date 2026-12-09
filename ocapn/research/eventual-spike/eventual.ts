// A SKETCH, not a unit: E() and HandledPromise over the generated low-level runtime.
// What it adds to the engine (gen/session, gen/peer), and nothing else:
//   1. values: JS passables on the outside, the engine's Values and Refs on the inside;
//   2. sending: E(x).method(a, b) becomes vat.send(ref, ['method, a, b], { answer: true });
//   3. promises: an imported promise is listened to as soon as it arrives (auto op:listen);
//   4. lifetime: a presence or promise the program drops is released (FinalizationRegistry).
import '@endo/eventual-send/shim.js';
import { E } from '@endo/eventual-send';
import { Far, passStyleOf } from '@endo/pass-style';
import { createPeer } from '../../gen/peer/index.ts';
import type { Peer, Connection } from '../../gen/peer/index.ts';
import { Ref } from '../../gen/session/index.ts';
import type { Value, ValueList, Turn } from '../../gen/session/index.ts';
import { sturdyRef } from '../../gen/locators/index.ts';
import type { PeerLocator } from '../../gen/locators/index.ts';
import { systemRandom } from '../../gen/crypto/index.ts';
import { symbol, record, struct } from '../../gen/syrup/index.ts';

export { E, Far };

type Callable = (...args: unknown[]) => unknown;
const VOID = record(symbol('void'), []);
const utf8 = (s: string) => new TextEncoder().encode(s);
declare const HandledPromise: any; // installed by the shim

export interface EventualPeer {
  readonly peer: Peer;
  /** Serves a Far object under a name. */
  serve(name: string, object: object): void;
  /** A promise for the object another peer serves under `name`. */
  enliven(peerLocation: PeerLocator, name: string): Promise<unknown>;
}

export function makeEventualPeer(
  location: PeerLocator,
  dial: (to: PeerLocator, connection: Connection) => void,
  options: { flush?: boolean } = {},
): EventualPeer {
  // ---- turns: the engine hands them over; they run in order, in a microtask, never inside a call
  const turns: Turn[] = [];
  let scheduled = false;
  const drain = () => { scheduled = false; for (let t = turns.shift(); t !== undefined; t = turns.shift()) t(); };
  const peer = createPeer({
    location, dial, random: systemRandom, ...options,
    enqueue: (turn) => { turns.push(turn); if (!scheduled) { scheduled = true; queueMicrotask(drain); } },
  });
  const vat = peer.vat;

  // ---- the tables between the two worlds
  const refOf = new WeakMap<object, Ref>();          // a Far object, presence or promise -> its Ref
  const localOf = new Map<Ref, object>();            // a Ref of an object we exported -> the object
  const remoteOf = new Map<Ref, WeakRef<object>>();  // an imported Ref -> its presence or promise, while alive
  // 4. When the program no longer holds a presence or promise, tell the engine to release it.
  const dropped = new FinalizationRegistry<Ref>((ref) => {
    if (remoteOf.get(ref)?.deref() !== undefined) return; // it was imported again since
    remoteOf.delete(ref);
    try { vat.release(ref); } catch { /* the session ended meanwhile */ }
  });
  const remember = (ref: Ref, thing: object) => { refOf.set(thing, ref); remoteOf.set(ref, new WeakRef(thing)); dropped.register(thing, ref); return thing; };

  // 2. What E() does with a remote reference.
  const send = (ref: Ref, args: unknown[], answer: boolean) => {
    const question = vat.send(ref, args.map(toEngine), { answer });
    return question === undefined ? undefined : fromEngine(question);
  };
  const selector = (prop: PropertyKey) => (typeof prop === 'symbol' ? prop : symbol(String(prop)));
  const handlerFor = (ref: Ref) => ({
    applyMethod: (_t: unknown, prop: PropertyKey, args: unknown[]) => send(ref, [selector(prop), ...args], true),
    applyFunction: (_t: unknown, args: unknown[]) => send(ref, args, true),
    applyMethodSendOnly: (_t: unknown, prop: PropertyKey, args: unknown[]) => { send(ref, [selector(prop), ...args], false); },
    applyFunctionSendOnly: (_t: unknown, args: unknown[]) => { send(ref, args, false); },
  });

  // 1. Engine Value -> JS value.
  function fromEngine(v: Value): unknown {
    if (v instanceof Ref) {
      if (localOf.has(v)) return localOf.get(v);
      const alive = remoteOf.get(v)?.deref();
      if (alive !== undefined) return alive;
      if (v.type === 'import-object' || v.type === 'object' || v.type === 'resolver') {
        let presence: object | undefined;
        void new HandledPromise((_res: unknown, _rej: unknown, resolveWithPresence: (h: object) => object) => { presence = resolveWithPresence(handlerFor(v)); });
        return remember(v, presence!);
      }
      // 3. A promise (ours to another vat, a question, or one imported): a JS promise that pipelines,
      // and that asks to be told at once. For an imported promise this is where op:listen is sent.
      const promise = new HandledPromise((resolve: (x: unknown) => void, reject: (e: unknown) => void) => {
        vat.whenSettled(v, (s) => (s.state === 'fulfilled' ? resolve(fromEngine(s.value)) : s.state === 'broken' ? reject(fromEngine(s.reason)) : undefined));
      }, handlerFor(v));
      return remember(v, promise);
    }
    if (Array.isArray(v)) return harden(v.map(fromEngine));
    if (typeof v === 'object' && v !== null && 'kind' in v) {
      if (v.kind === 'struct') return harden(Object.fromEntries(v.entries.map(([k, x]) => [String(k), fromEngine(x)])));
      if (v.kind === 'record') {
        if (v.label === symbol('void')) return undefined;
        if (v.label === symbol('desc:error')) return harden(Error(String(v.fields[0])));
        return harden({ label: fromEngine(v.label), fields: v.fields.map(fromEngine) });
      }
    }
    return v;
  }

  // 1. JS value -> engine Value.
  function toEngine(x: unknown): Value {
    if (x === undefined) return VOID;
    if (x instanceof Error) return record(symbol('desc:error'), [x.message]);
    if (typeof x !== 'object' && typeof x !== 'function') return x as Value; // boolean, bigint, number, string, symbol
    if (x === null) throw TypeError('null has no agreed encoding yet');
    const known = refOf.get(x);
    if (known !== undefined) return known; // something imported, or exported before
    if (x instanceof Uint8Array) return x;
    switch (passStyleOf(harden(x))) {
      case 'remotable': { // a Far object of ours: export it
        const ref = vat.makeObject((args) => invoke(x, args));
        refOf.set(x, ref); localOf.set(ref, x);
        return ref;
      }
      case 'promise': { // a promise of ours: a local engine promise, resolved when the JS one settles
        const { promise, resolver } = vat.makePromise();
        refOf.set(x, promise);
        (x as Promise<unknown>).then((value) => vat.resolve(resolver, toEngine(value)), (reason) => vat.breakPromise(resolver, toEngine(reason)));
        return promise;
      }
      case 'copyArray': return (x as unknown[]).map(toEngine);
      case 'copyRecord': return struct(Object.entries(x).map(([k, value]) => [k, toEngine(value)]));
      default: throw TypeError(`cannot pass a ${passStyleOf(x)}`);
    }
  }

  // A message arrives for a Far object of ours: ['method, ...args] calls a method, anything else calls it.
  function invoke(target: object, engineArgs: ValueList): Value {
    const args = engineArgs.map(fromEngine);
    const name = typeof args[0] === 'symbol' ? Symbol.keyFor(args[0]) : undefined;
    const method = name === undefined ? undefined : (target as Record<string, unknown>)[name];
    if (typeof method === 'function') return toEngine((method as Callable).apply(target, args.slice(1)));
    if (typeof target === 'function') return toEngine((target as Callable)(...args));
    throw Error(`no method ${name ?? '(call)'}`);
  }

  return {
    peer,
    serve: (name, object) => { peer.register(utf8(name), toEngine(object) as Ref); },
    enliven: (peerLocation, name) => fromEngine(peer.enliven(sturdyRef(peerLocation, utf8(name)))) as Promise<unknown>,
  };
}
