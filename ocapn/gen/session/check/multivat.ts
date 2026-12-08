// Several vats of one engine in one process, joined by a FIFO queue per
// ordered pair of vats, with a seeded scheduler that chooses, at each step,
// which queued operation is received next or which vat runs its next turn
// (each vat runs its own turns first in, first out, as the ordering model's
// run queue does). A small handoff layer, written against the Contract only,
// passes a reference of another session through the two hooks: the export
// hook deposits the reference at its exporter (`deposit-gift`) and writes a
// `desc:handoff-give`; the import hook withdraws it (`withdraw-gift`) from the
// exporter, whose bootstrap methods answer the withdrawal once the deposit
// has arrived.
import { symbol } from '../../syrup/index.ts';
import { peerLocator, samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import type { Op, DescHandoffGive } from '../../messages/index.ts';
import type { EngineG, RefShape, SessionG, VatG, ValueG, HandoffDescG } from './api.ts';
import { Prng } from './scenario.ts';
import { hex } from './canon.ts';

const sym = (s: string): symbol => symbol(s);
const KEYS = new Map<number, KeyPair>();
const vatKey = (i: number): KeyPair => {
  let k = KEYS.get(i);
  if (!k) { k = keyPairFromSeed(new Uint8Array(32).fill(0x31 + i)); KEYS.set(i, k); }
  return k;
};
const enc = (s: string): Uint8Array => new TextEncoder().encode(s);

/** A chain: the sender A asks vats[path[0]] for an answer; vat path[j] answers hop j by asking path[j+1]; the last answers with its local object. */
export interface Scenario { readonly name: string; readonly vats: readonly string[]; readonly path: readonly string[] }

export const SCENARIOS: readonly Scenario[] = [
  { name: 'two vats: B, back to A', vats: ['A', 'B'], path: ['B', 'A'] },
  { name: 'three vats: B, on to C', vats: ['A', 'B', 'C'], path: ['B', 'C'] },
  { name: 'three vats: B, C, back to A', vats: ['A', 'B', 'C'], path: ['B', 'C', 'A'] },
  { name: 'four vats: B, C, D, back to A', vats: ['A', 'B', 'C', 'D'], path: ['B', 'C', 'D', 'A'] },
];

export interface RunResult {
  /** messages the final object received, in order */
  readonly received: readonly string[];
  readonly flushesSent: number;
  readonly flushesUnanswered: number;
  readonly aborts: readonly string[];
  readonly allEstablished: boolean;
  readonly steps: number;
  readonly quiescent: boolean;
}

interface VatNode<R, S> {
  readonly name: string;
  readonly vat: VatG<R, S>;
  readonly turns: (() => void)[];
  readonly sessions: Map<string, S>;
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly gifts: Map<string, R>;
  readonly waiters: Map<string, R>;
  giftCounter: number;
}

export function runInterleaving<R extends RefShape & object, S extends SessionG<R>>(
  api: EngineG<R, S>, sc: Scenario, flush: boolean, seed: number,
): RunResult {
  const rnd = new Prng(seed);
  const channels = new Map<string, Op[]>();
  const chan = (from: string, to: string): Op[] => {
    const k = `${from}>${to}`;
    let c = channels.get(k);
    if (!c) { c = []; channels.set(k, c); }
    return c;
  };
  const nodes = new Map<string, VatNode<R, S>>();
  const aborts: string[] = [];
  const received: string[] = [];
  // flushes sent and not yet answered: `${from}>${to}#${confirmPos}`
  const pendingFlush = new Set<string>();
  let flushesSent = 0;
  const isRef = (x: unknown): x is R => x instanceof api.Ref;
  const node = (n: string): VatNode<R, S> => { const x = nodes.get(n); if (!x) throw new Error(`no vat ${n}`); return x; };
  const sessionTo = (from: string, to: string): S => { const s = node(from).sessions.get(to); if (!s) throw new Error(`no session ${from}>${to}`); return s; };

  sc.vats.forEach((name, i) => {
    const turns: (() => void)[] = [];
    const self: { node?: VatNode<R, S> } = {};
    const vat = api.createVat({
      enqueue: (t) => { turns.push(t); },
      exportHook: (ref: R, from: S, to: S): HandoffDescG | undefined => {
        const me = self.node;
        if (!me || !from.peerLocation || !to.peerPublicKey) return undefined;
        const gid = enc(`${me.name}-${me.giftCounter++}`);
        me.vat.send(from.bootstrap(), [sym('deposit-gift'), gid, ref]);
        const d: DescHandoffGive = {
          type: 'desc:handoff-give', receiverKey: to.peerPublicKey, exporterLocation: from.peerLocation,
          session: new Uint8Array(32), gifterSide: new Uint8Array(32), giftId: gid,
        };
        return d;
      },
      importHook: (d: HandoffDescG, _s: S): ValueG<R> | undefined => {
        const me = self.node;
        if (!me || d.type !== 'desc:handoff-give') return undefined;
        for (const [, s] of me.sessions) {
          if (s.peerLocation && samePeer(s.peerLocation, d.exporterLocation)) {
            return me.vat.send(s.bootstrap(), [sym('withdraw-gift'), d.giftId], { answer: true });
          }
        }
        return undefined;
      },
    });
    const n: VatNode<R, S> = {
      name, vat, turns, sessions: new Map(), keyPair: vatKey(i),
      location: peerLocator('tcp-testing-only', `vat-${name}`), gifts: new Map(), waiters: new Map(), giftCounter: 0,
    };
    self.node = n;
    nodes.set(name, n);
  });

  // the final object of the chain, on its last vat
  const lastName = sc.path[sc.path.length - 1] ?? 'A';
  const fin = node(lastName).vat.makeObject((args) => {
    const a = args[0];
    received.push(typeof a === 'symbol' ? (Symbol.keyFor(a) ?? '?') : '?');
    return true;
  });

  const boot = (me: VatNode<R, S>) => (args: readonly ValueG<R>[]): ValueG<R> => {
    const m = args[0];
    const key = (x: ValueG<R> | undefined): string => (x instanceof Uint8Array ? hex(x) : '?');
    if (m === sym('deposit-gift')) {
      const k = key(args[1]);
      const ref = args[2];
      if (!isRef(ref)) return false;
      const w = me.waiters.get(k);
      if (w) { me.waiters.delete(k); me.vat.resolve(w, ref); } else me.gifts.set(k, ref);
      return true;
    }
    if (m === sym('withdraw-gift')) {
      const k = key(args[1]);
      const g = me.gifts.get(k);
      if (g) { me.gifts.delete(k); return g; }
      const p = me.vat.makePromise();
      me.waiters.set(k, p.resolver);
      return p.promise;
    }
    for (let j = 0; j < sc.path.length; j++) {
      if (m === sym(`h${j}`) && sc.path[j] === me.name) {
        const next = sc.path[j + 1];
        if (next === undefined) return fin;
        return me.vat.send(sessionTo(me.name, next).bootstrap(), [sym(`h${j + 1}`)], { answer: true }) ?? false;
      }
    }
    throw new Error('unknown method');
  };

  for (const me of nodes.values()) {
    for (const peer of sc.vats) {
      if (peer === me.name) continue;
      const s = me.vat.openSession({
        keyPair: me.keyPair, location: me.location, flush,
        output: (op) => {
          if (op.type === 'op:abort') aborts.push(`${me.name}>${peer}:${op.reason}`);
          if (op.type === 'op:flush') { flushesSent++; pendingFlush.add(`${me.name}>${peer}#${op.confirm.position}`); }
          if (op.type === 'op:deliver' && op.to.type === 'desc:export') pendingFlush.delete(`${peer}>${me.name}#${op.to.position}`);
          chan(me.name, peer).push(op);
        },
        bootstrapMethods: boot(me),
        onEnd: (reason) => { aborts.push(`${me.name}~${peer}:${reason}`); },
      });
      me.sessions.set(peer, s);
    }
  }
  // handshakes, in a fixed order
  for (const me of nodes.values()) {
    for (const peer of sc.vats) {
      if (peer === me.name) continue;
      const op = chan(peer, me.name).shift();
      if (op) sessionTo(me.name, peer).receive(op);
    }
  }
  const allEstablished = (): boolean => [...nodes.values()].every((n) => [...n.sessions.values()].every((s) => s.state === 'established'));

  // the sender's application: x asking for an answer, then z, and w later
  const A = node('A');
  const first = sc.path[0] ?? 'B';
  const q = A.vat.send(sessionTo('A', first).bootstrap(), [sym('h0')], { answer: true });
  if (!q) throw new Error('no answer');
  A.vat.send(q, [sym('z')]);
  let wSent = false;

  // Each source of events (a channel, a vat's turns, the sender's application) gets a speed for this run,
  // so that runs sample interleavings in which some paths lag behind others.
  const speeds = new Map<string, number>();
  const speed = (k: string): number => {
    let v = speeds.get(k);
    if (v === undefined) { const x = 0.02 + rnd.next(); v = x * x; speeds.set(k, v); }
    return v;
  };
  let steps = 0;
  const limit = 20000;
  for (; steps < limit; steps++) {
    const options: (readonly [number, () => void])[] = [];
    for (const [k, c] of channels) {
      if (c.length === 0) continue;
      const [from, to] = k.split('>');
      options.push([speed(k), () => { const op = c.shift(); if (op && from !== undefined && to !== undefined) sessionTo(to, from).receive(op); }]);
    }
    for (const n of nodes.values()) {
      if (n.turns.length > 0) options.push([speed(`turns:${n.name}`), () => { const t = n.turns.shift(); if (t) t(); }]);
    }
    if (!wSent) options.push([speed('app'), () => { wSent = true; A.vat.send(q, [sym('w')]); }]);
    if (options.length === 0) break;
    const pick = rnd.weighted(options);
    if (pick) pick();
  }
  return {
    received, flushesSent, flushesUnanswered: pendingFlush.size, aborts,
    allEstablished: allEstablished(), steps, quiescent: steps < limit,
  };
}
