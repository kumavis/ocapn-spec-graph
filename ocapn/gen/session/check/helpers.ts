// Helpers for the hand-written checks: the node's notation (## Vectors) in
// typed form, and a harness like the node's, with an event log.
import assert from 'node:assert/strict';
import { record, symbol, struct } from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import { peerLocator } from '../../locators/index.ts';
import { keyPairFromSeed } from '../../crypto/index.ts';
import { buildStartSession, descToSyrup } from '../../messages/index.ts';
import type {
  Op, OpDeliver, OpListen, OpGcExports, OpGcAnswers, OpAbort, DescExport, DescAnswer,
  DescImportObject, DescImportPromise, TargetDesc, ImportDesc, DescHandoffGive,
} from '../../messages/index.ts';
import { createSession, Ref, SessionError } from '../index.ts';
import type { Session, SessionOptions, Turn, Value, ValueList, Settlement, SessionErrorCode } from '../index.ts';

export { record, symbol, struct };

export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
export const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);
export const sym = (s: string): symbol => symbol(s);
export const err = (s: string): SyrupRecord => record(symbol('desc:error'), [s]);
export const VOID: SyrupRecord = record(symbol('void'), []);
export const E = (k: number): SyrupRecord => record(symbol('desc:export'), [BigInt(k)]);
export const A = (n: number): SyrupRecord => record(symbol('desc:answer'), [BigInt(n)]);
export const IO = (k: number): SyrupRecord => record(symbol('desc:import-object'), [BigInt(k)]);
export const IP = (k: number): SyrupRecord => record(symbol('desc:import-promise'), [BigInt(k)]);

export const dE = (k: number): DescExport => ({ type: 'desc:export', position: k });
export const dA = (n: number): DescAnswer => ({ type: 'desc:answer', position: n });
export const dIO = (k: number): DescImportObject => ({ type: 'desc:import-object', position: k });
export const dIP = (k: number): DescImportPromise => ({ type: 'desc:import-promise', position: k });

export const deliver = (to: TargetDesc, args: readonly SyrupValue[], answerPos: number | false, resolveMe: ImportDesc | false): OpDeliver =>
  ({ type: 'op:deliver', to, args, answerPos, resolveMe });
export const listen = (to: TargetDesc, resolver: ImportDesc, wantsPartial = false): OpListen =>
  ({ type: 'op:listen', to, resolver, wantsPartial });
export const gcE = (exportPositions: readonly number[], wireDeltas: readonly number[]): OpGcExports =>
  ({ type: 'op:gc-exports', exportPositions, wireDeltas });
export const gcA = (answerPositions: readonly number[]): OpGcAnswers => ({ type: 'op:gc-answers', answerPositions });
export const abortOp = (reason: string): OpAbort => ({ type: 'op:abort', reason });
/** A notification: op:deliver(desc:export k, [symbol(verb), x], false, false). */
export const note = (k: number, verb: 'fulfill' | 'break', x: SyrupValue): OpDeliver => deliver(dE(k), [sym(verb), x], false, false);

export const SEED_S = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
export const SEED_P = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
export const SEED_X = '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb';
export const kp = (seed: string) => keyPairFromSeed(hex(seed));
export const LOC_S = peerLocator('tcp-testing-only', 'session-s', [['host', '127.0.0.1'], ['port', '4001']]);
export const LOC_P = peerLocator('tcp-testing-only', 'peer-p', [['host', '127.0.0.1'], ['port', '4002']]);
export const LOC_X = peerLocator('tcp-testing-only', 'peer-x');
export const START_S = buildStartSession(kp(SEED_S).privateKey, LOC_S);
export const START_P = buildStartSession(kp(SEED_P).privateKey, LOC_P);
export const START_X = buildStartSession(kp(SEED_X).privateKey, LOC_P);
export const GIVE_TYPED: DescHandoffGive = {
  type: 'desc:handoff-give', receiverKey: kp(SEED_P).publicKey, exporterLocation: LOC_X,
  session: hex('11'.repeat(32)), gifterSide: hex('22'.repeat(32)), giftId: bytes('gift'),
};
export const GIVE: SyrupRecord = descToSyrup(GIVE_TYPED);

export function throwsCode(f: () => unknown, code: SessionErrorCode): boolean {
  try {
    f();
    return false;
  } catch (e) {
    return e instanceof SessionError && e.code === code;
  }
}

export function assertThrowsCode(f: () => unknown, code: SessionErrorCode, what = ''): void {
  assert.throws(f, (e: unknown) => e instanceof SessionError && e instanceof Error && e.code === code, `${what} should throw ${code}`);
}

export type LogEntry = { readonly kind: 'output'; readonly op: Op } | { readonly kind: 'enqueue' } | { readonly kind: 'end'; readonly reason: string };

export interface Harness {
  readonly S: Session;
  /** Operations output since the last take(). */
  readonly OUT: readonly Op[];
  readonly TURNS: Turn[];
  readonly ENDS: string[];
  readonly LOG: LogEntry[];
  readonly SETTLED: [string, Settlement][];
  /** Args received by the `hold` fixture, last first is [length-1]. */
  readonly HELD: ValueList[];
  readonly calls: { fetch: Uint8Array[]; bootstrapMethods: ValueList[] };
  run(): void;
  rx(op: Op): void;
  /** Returns OUT and empties it. */
  take(): Op[];
  rec(label: string): (s: Settlement) => void;
}

export interface SetupExtra {
  readonly expectedPeer?: SessionOptions['expectedPeer'];
  readonly bootstrapMethods?: SessionOptions['bootstrapMethods'];
  readonly noFetch?: boolean;
  readonly noOnEnd?: boolean;
  readonly fetch?: SessionOptions['fetch'];
}

/** The node's setup() with its fixtures, plus `hold` (keeps its args, returns true). */
export function setup(extra: SetupExtra = {}): Harness {
  let OUT: Op[] = [];
  const TURNS: Turn[] = [];
  const ENDS: string[] = [];
  const LOG: LogEntry[] = [];
  const SETTLED: [string, Settlement][] = [];
  const HELD: ValueList[] = [];
  const calls: { fetch: Uint8Array[]; bootstrapMethods: ValueList[] } = { fetch: [], bootstrapMethods: [] };
  const fixtures = new Map<string, Ref>();
  const base: SessionOptions = {
    keyPair: kp(SEED_S),
    location: LOC_S,
    output: (op) => { OUT.push(op); LOG.push({ kind: 'output', op }); },
    enqueue: (turn) => { TURNS.push(turn); LOG.push({ kind: 'enqueue' }); },
  };
  let opts: SessionOptions = base;
  if (!extra.noFetch) {
    opts = { ...opts, fetch: extra.fetch ?? ((swiss) => { calls.fetch.push(swiss); return fixtures.get(new TextDecoder().decode(swiss)); }) };
  }
  if (!extra.noOnEnd) opts = { ...opts, onEnd: (reason) => { ENDS.push(reason); LOG.push({ kind: 'end', reason }); } };
  if (extra.expectedPeer !== undefined) opts = { ...opts, expectedPeer: extra.expectedPeer };
  const bm = extra.bootstrapMethods;
  if (bm !== undefined) opts = { ...opts, bootstrapMethods: (args) => { calls.bootstrapMethods.push(args); return bm(args); } };
  const S = createSession(opts);
  const h: Harness = {
    S, TURNS, ENDS, LOG, SETTLED, HELD, calls,
    get OUT() { return OUT; },
    // FIFO, including turns enqueued while running; no Array#shift (linear per call)
    run: () => {
      let i = 0;
      try {
        while (i < TURNS.length) TURNS[i++]!();
      } finally {
        TURNS.splice(0, i);
      }
    },
    rx: (op) => S.receive(op),
    take: () => { const o = OUT; OUT = []; return o; },
    rec: (label) => (s) => { SETTLED.push([label, s]); },
  };
  const factory = S.makeObject((args) => {
    const s = args[0];
    if (Array.isArray(s) && s.length === 2 && typeof s[0] === 'symbol' && typeof s[1] === 'symbol') {
      const text = `Vroom! I am a ${Symbol.keyFor(s[0]) ?? ''} ${Symbol.keyFor(s[1]) ?? ''} car!`;
      return S.makeObject(() => text);
    }
    throw new Error('bad car');
  });
  fixtures.set('echo', S.makeObject((args) => args));
  fixtures.set('echo-gc', S.makeObject((args) => { for (const a of args) if (a instanceof Ref) S.release(a); return args; }));
  fixtures.set('greeter', S.makeObject((args) => {
    const t = args[0];
    if (!(t instanceof Ref)) throw new Error('greeter: not a ref');
    const q = S.send(t, ['Hello'], { answer: true });
    if (q) S.release(q);
    S.release(t);
    return true;
  }));
  fixtures.set('builder', S.makeObject(() => factory));
  fixtures.set('pair', S.makeObject(() => { const p = S.makePromise(); return [p.promise, p.resolver]; }));
  fixtures.set('first', S.makeObject((args) => args[0] ?? false));
  fixtures.set('boom', S.makeObject(() => { throw new Error('boom'); }));
  fixtures.set('hold', S.makeObject((args) => { HELD.push(args); return true; }));
  return h;
}

/** setup(); rx(START_P); OUT emptied. */
export function established(extra: SetupExtra = {}): Harness {
  const h = setup(extra);
  h.rx(START_P);
  h.take();
  return h;
}

/** Fetches fixture `name` with resolveMe desc:import-object 0 and returns the export position it was sent as. */
export function fetchExport(h: Harness, name: string): number {
  h.rx(deliver(dE(0), [sym('fetch'), bytes(name)], false, dIO(0)));
  h.run();
  const out = h.take();
  const op = out[0];
  assert.equal(out.length, 1, `fetch ${name}: one notification`);
  assert.ok(op && op.type === 'op:deliver', `fetch ${name}: a deliver`);
  const x = op.args[1];
  if (typeof x !== 'object' || x === null || Array.isArray(x) || !('kind' in x) || x.kind !== 'record') throw new Error('not a record');
  const f = x.fields[0];
  if (typeof f !== 'bigint') throw new Error('no position');
  return Number(f);
}

/** Delivers `args` to the `hold` fixture (exported at holdPos) and returns what it received. */
export function hand(h: Harness, holdPos: number, args: readonly SyrupValue[]): ValueList {
  const before = h.HELD.length;
  h.rx(deliver(dE(holdPos), args, false, false));
  h.run();
  const got = h.HELD[before];
  if (got === undefined) throw new Error('hold was not called');
  return got;
}

export function refAt(list: ValueList, i: number): Ref {
  const x = list[i];
  if (!(x instanceof Ref)) throw new Error(`element ${i} is not a Ref`);
  return x;
}

/** A Value nested `n` lists deep (the innermost list empty): depth n under every reading of SES-VAL-1. */
export function nestedLists(n: number): Value {
  let v: Value = [];
  for (let i = 1; i < n; i++) v = [v];
  return v;
}

/** Same as nestedLists for Syrup values. */
export function nestedSyrup(n: number): SyrupValue {
  let v: SyrupValue = [];
  for (let i = 1; i < n; i++) v = [v];
  return v;
}

/** True when every container of `v` (lists, structs, records and their arrays) is frozen. */
export function deeplyFrozen(v: unknown): boolean {
  const stack: unknown[] = [v];
  while (stack.length > 0) {
    const x = stack.pop();
    if (x instanceof Ref || x instanceof Uint8Array || typeof x !== 'object' || x === null) continue;
    if (!Object.isFrozen(x)) return false;
    if (Array.isArray(x)) {
      for (const c of x) stack.push(c);
      continue;
    }
    for (const key of Object.keys(x)) stack.push(Reflect.get(x, key));
  }
  return true;
}

/** The abort reasons of the ops. */
export function aborts(ops: readonly Op[]): string[] {
  return ops.flatMap((o) => (o.type === 'op:abort' ? [o.reason] : []));
}
