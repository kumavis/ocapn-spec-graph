// Helper, not a check: a typed version of the node's harness for the directed
// checks: one vat, session S (peer P) and optionally T (peer X), recorded output.
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import type { Op } from '../../messages/index.ts';
import { ownKey, peers, LOC_S, bytes, sym } from './scenario.ts';

export interface Out { readonly s: string; readonly op: Op }

export interface World {
  readonly V: U.Vat;
  readonly S: U.Session;
  /** Present when opened with `two`. */
  readonly T: U.Session;
  readonly out: Out[];
  readonly turns: U.Turn[];
  readonly ends: string[];
  readonly log: string[];
  /** 'S:op:deliver' for each emitted operation and 'turn' for each enqueued turn, interleaved. */
  readonly events: string[];
  readonly fix: Map<string, U.Ref>;
  /** Runs queued turns first in, first out (and the turns they enqueue). */
  run(): void;
  /** Returns the operations emitted since the last take (or creation) and forgets them. */
  take(): Out[];
  /** Only the operations of session `s`, as plain ops. */
  takeOps(s?: string): Op[];
}

export interface WorldOptions {
  readonly vat?: Partial<Pick<U.VatOptions, 'exportHook' | 'importHook'>>;
  readonly s?: Partial<U.SessionOptions>;
  readonly t?: Partial<U.SessionOptions>;
  readonly two?: boolean;
  readonly established?: boolean;
}

export function world(o: WorldOptions = {}): World {
  const out: Out[] = [];
  const turns: U.Turn[] = [];
  const ends: string[] = [];
  const log: string[] = [];
  const events: string[] = [];
  const fix = new Map<string, U.Ref>();
  const fetch = (swiss: Uint8Array): U.Ref | undefined => fix.get(new TextDecoder().decode(swiss));
  const V = U.createVat({ enqueue: (t) => { turns.push(t); events.push('turn'); }, ...(o.vat ?? {}) });
  const open = (name: string, extra: Partial<U.SessionOptions> | undefined): U.Session => V.openSession({
    keyPair: ownKey(), location: LOC_S, fetch,
    output: (op) => { out.push({ s: name, op }); events.push(`${name}:${op.type}`); },
    onEnd: (reason) => { ends.push(`${name}:${reason}`); },
    ...(extra ?? {}),
  });
  const S = open('S', o.s);
  let T: U.Session | undefined;
  if (o.two === true) T = open('T', o.t);
  if (o.established !== false) {
    S.receive(peers()[0]?.start ?? assert.fail('peer'));
    T?.receive(peers()[1]?.start ?? assert.fail('peer'));
  }
  fix.set('echo', V.makeObject((args) => args));
  fix.set('first', V.makeObject((args) => args[0] ?? 'none'));
  const w: World = {
    V, S, T: T ?? S, out, turns, ends, log, events, fix,
    run(): void { let n = 0; while (turns.length > 0) { if (n++ > 100000) assert.fail('turns do not end'); turns.shift()?.(); } },
    take(): Out[] { return out.splice(0, out.length); },
    takeOps(s = 'S'): Op[] { return w.take().filter((x) => x.s === s).map((x) => x.op); },
  };
  w.take();
  events.length = 0;
  return w;
}

export const throwsCode = (f: () => unknown, code: string): void => {
  assert.throws(f, (e: unknown) => {
    assert.ok(e instanceof U.SessionError, 'a SessionError');
    assert.ok(e instanceof Error, 'an Error');
    assert.equal(e.code, code);
    return true;
  });
};

export const fetchArgs = (name: string): unknown[] => [sym('fetch'), bytes(name)];

/** A remote Ref of session S: the import the peer passes in args, kept by a handler. */
export function importOf(w: World, s: U.Session, k: number, promise = false): U.Ref {
  let got: U.Ref | undefined;
  const keep = w.V.makeObject((args) => { const a = args[0]; if (a instanceof U.Ref) got = a; return true; });
  const name = `keep-${String(k)}-${String(w.fix.size)}`;
  w.fix.set(name, keep);
  // the peer fetches the keeper at a fresh answer position and calls it with its import k
  const pos = 1000 + w.fix.size;
  const mark = w.out.length;
  s.receive({ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [sym('fetch'), bytes(name)], answerPos: pos, resolveMe: false });
  s.receive({
    type: 'op:deliver', to: { type: 'desc:answer', position: pos },
    args: [{ kind: 'record', label: sym(promise ? 'desc:import-promise' : 'desc:import-object'), fields: [BigInt(k)] }],
    answerPos: false, resolveMe: false,
  });
  w.run();
  assert.equal(w.out.length, mark, 'importOf emits nothing');
  if (got === undefined) return assert.fail('no import kept');
  return got;
}

// ---------- reading Values in checks ----------

function isListValue(v: U.Value): v is U.ValueList { return Array.isArray(v); }

export function asList(v: U.Value | undefined): U.ValueList {
  if (v === undefined || !isListValue(v)) return assert.fail('expected a list');
  return v;
}

export function asRef(v: U.Value | undefined): U.Ref {
  if (!(v instanceof U.Ref)) return assert.fail('expected a Ref');
  return v;
}

export function asStruct(v: U.Value | undefined): U.ValueStruct {
  if (v === undefined || v instanceof U.Ref || v instanceof Uint8Array || isListValue(v) || typeof v !== 'object' || !('kind' in v) || v.kind !== 'struct') {
    return assert.fail('expected a struct');
  }
  return v;
}

export function asRecord(v: U.Value | undefined): U.ValueRecord {
  if (v === undefined || v instanceof U.Ref || v instanceof Uint8Array || isListValue(v) || typeof v !== 'object' || !('kind' in v) || v.kind !== 'record') {
    return assert.fail('expected a record');
  }
  return v;
}

/** Nests x in n lists. */
export const nest = (n: number, x: U.Value): U.Value => { let v = x; for (let i = 0; i < n; i++) v = [v]; return v; };

/** The value of a fulfilled settlement. */
export function fulfilledValue(s: U.Settlement): U.Value {
  if (s.state !== 'fulfilled') return assert.fail(`expected fulfilled, got ${s.state}`);
  return s.value;
}

/** The reason of a broken settlement. */
export function brokenReason(s: U.Settlement): U.Value {
  if (s.state !== 'broken') return assert.fail(`expected broken, got ${s.state}`);
  return s.reason;
}
