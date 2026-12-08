// Helper, not a check: the networks of PEER-ORD-1's families, built from peers of this unit,
// and one run of a case: at each step one event drawn at random among those that can happen.
import type { Ref, Value } from '../../session/index.ts';
import { Net, prng, pick } from './net.ts';
import type { createPeer } from '../index.ts';

/** The families of PEER-ORD-1 with each of their choices. */
export const CHOICES = {
  a: ['object-of-V', 'presence-of-B-object'],
  b: ['b1', 'b2', 'b3'],
  c: ['Q=V:carol', 'Q=V:bob', 'Q=C:carol', 'Q=C:bob', 'Q=C:dave'],
} as const;
export type Family = keyof typeof CHOICES;

export interface OrdCase {
  readonly family: Family;
  readonly choice: string;
  readonly k: number;
  readonly answer: boolean;
  readonly seed: number;
  readonly flush: boolean;
}
export interface OrdResult {
  /** A session ended (or a link was closed) during the run: PEER-ORD-1 says nothing of such a run. */
  readonly sessionEnded: boolean;
  /** Some object received mj's arguments while it had not received mi's, i < j. */
  readonly orderLost: boolean;
  /** Once no event was left, some object had received every one of m1..mk. */
  readonly allReceived: boolean;
  /** Each object's received message indices, in order. */
  readonly log: readonly (readonly [string, number])[];
  readonly steps: number;
  /** Every call the peers made to the embedder (PEER-DET-1). */
  readonly trace: readonly string[];
}

const MAX_STEPS = 20000;

export function runOrdCase(c: OrdCase, factory?: typeof createPeer): OrdResult {
  const net = new Net(factory);
  const log: [string, number][] = [];
  // Every application object records the messages m1..mk it is called with.
  const rec = (name: string, ret: () => Value) => (args: readonly Value[]): Value => {
    const a = args[0];
    if (typeof a === 'string' && /^m\d+$/.test(a)) log.push([name, Number(a.slice(1))]);
    return ret();
  };
  const names = c.family === 'a' ? ['v', 'b'] : c.family === 'b' ? ['v', 'b', 'c'] : ['v', 'b', 'c', 'd'];
  for (const n of names) net.mk(n, c.flush);
  const V = net.P['v']!;
  const B = net.P['b']!;
  const C = net.P['c']!;
  const D = net.P['d'];

  let r: Ref | undefined;
  let t: Ref | undefined;
  if (c.family === 'a') {
    if (c.choice === 'object-of-V') r = V.vat.makeObject(rec('vo', () => true));
    else {
      B.register(bytes('bo'), B.vat.makeObject(rec('bo', () => true)));
      r = net.presence('v', 'b', 'bo');
    }
  } else if (c.family === 'b') {
    let ret: Ref | undefined;
    B.register(bytes('bob'), B.vat.makeObject(rec('bob', () => ret!)));
    if (c.choice === 'b1') ret = B.vat.makeObject(rec('bo2', () => true));
    else if (c.choice === 'b2') {
      V.register(bytes('vo'), V.vat.makeObject(rec('vo', () => true)));
      t = net.presence('v', 'b', 'bob');
      ret = net.presence('b', 'v', 'vo');
    } else {
      C.register(bytes('co'), C.vat.makeObject(rec('co', () => true)));
      ret = net.presence('b', 'c', 'co');
    }
    t ??= net.presence('v', 'b', 'bob');
  } else {
    let carolP: Ref | undefined;
    let carolRet: Ref | undefined;
    B.register(bytes('bob'), B.vat.makeObject(rec('bob', () => B.vat.send(carolP!, ['c'], { answer: true })!)));
    t = net.presence('v', 'b', 'bob');
    const [q, what] = c.choice.split(':');
    if (q === 'Q=V') {
      const carol = V.vat.makeObject(rec('carol', () => carolRet!));
      V.register(bytes('carol'), carol);
      carolRet = what === 'carol' ? carol : t;
      carolP = net.presence('b', 'v', 'carol');
    } else {
      const carol = C.vat.makeObject(rec('carol', () => carolRet!));
      C.register(bytes('carol'), carol);
      carolP = net.presence('b', 'c', 'carol');
      if (what === 'carol') carolRet = carol;
      else if (what === 'bob') carolRet = net.presence('c', 'b', 'bob');
      else {
        D!.register(bytes('dave'), D!.vat.makeObject(rec('dave', () => true)));
        carolRet = net.presence('c', 'd', 'dave');
      }
    }
  }
  net.go();
  const sessionsBefore = names.flatMap((n) => net.P[n]!.vat.sessions);
  const closesBefore = net.closes.size;
  const outBefore = net.OUT.length;

  // The application's sends: in (b) and (c) the send of x first, then m1 to mk in order.
  const sends: (() => void)[] = [];
  if (t !== undefined) {
    const target = t;
    sends.push(() => { r = V.vat.send(target, ['x'], { answer: true }); });
  }
  for (let i = 1; i <= c.k; i++) {
    sends.push(() => {
      if (c.answer) V.vat.send(r!, [`m${i}`], { answer: true });
      else V.vat.send(r!, [`m${i}`]);
    });
  }
  const rnd = prng(c.seed);
  let steps = 0;
  for (;;) {
    const evs = net.events();
    if (sends.length > 0) evs.push(() => { sends.shift()!(); });
    if (evs.length === 0) break;
    evs[pick(rnd, evs.length)]!();
    steps += 1;
    if (steps > MAX_STEPS) throw new Error(`run did not finish in ${MAX_STEPS} steps`);
  }
  // A session ended: a link was closed, a session held before is no longer open, or an abort was sent.
  const sessionEnded = net.closes.size !== closesBefore
    || sessionsBefore.some((s) => s.state === 'ended')
    || net.OUT.slice(outBefore).some(([, op]) => op !== 'close' && op.type === 'op:abort');
  return { sessionEnded, orderLost: orderLost(log), allReceived: allReceived(log, c.k), log, steps, trace: net.trace };
}

/** For some object o and i < j: o received mj while it had not received mi before. */
export function orderLost(log: readonly (readonly [string, number])[]): boolean {
  const seen = new Map<string, Set<number>>();
  for (const [o, j] of log) {
    let s = seen.get(o);
    if (s === undefined) { s = new Set(); seen.set(o, s); }
    for (let i = 1; i < j; i++) if (!s.has(i)) return true;
    s.add(j);
  }
  return false;
}
export function allReceived(log: readonly (readonly [string, number])[], k: number): boolean {
  const got = new Map<string, Set<number>>();
  for (const [o, j] of log) { let s = got.get(o); if (s === undefined) { s = new Set(); got.set(o, s); } s.add(j); }
  for (const s of got.values()) { let all = true; for (let i = 1; i <= k; i++) if (!s.has(i)) all = false; if (all) return true; }
  return false;
}
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

/**
 * Runs `runs` cases of one family choice with flushing on, k from 2 to 5, with and without
 * `answer: true`, fixed seeds, and returns what PEER-ORD-1 forbids: runs in which no session
 * ended and the order was lost or, once no event was left, no object had received m1..mk.
 */
export function checkOrd1(family: Family, choice: string, runs: number, seedBase: number): { evaluated: number; skipped: number; violations: string[] } {
  const violations: string[] = [];
  let evaluated = 0;
  let skipped = 0;
  for (let i = 0; i < runs; i++) {
    const c: OrdCase = { family, choice, k: 2 + (i % 4), answer: Math.floor(i / 4) % 2 === 0, seed: seedBase + i, flush: true };
    const r = runOrdCase(c);
    if (r.sessionEnded) { skipped += 1; continue; }
    evaluated += 1;
    if (r.orderLost) violations.push(`order lost: ${JSON.stringify(c)} log ${JSON.stringify(r.log)}`);
    else if (!r.allReceived) violations.push(`not every message received by one object: ${JSON.stringify(c)} log ${JSON.stringify(r.log)}`);
  }
  return { evaluated, skipped, violations };
}
