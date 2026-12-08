// Property checks: random scenarios on one vat with two or three sessions,
// applied in lockstep to the unit and to the reference model (model.ts); every
// output, turn, handler call, hook call, callback, session state and
// settlement must agree after every action. Fixed seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import * as Model from './model.ts';
import { Side, Generator, Prng, tally, start, badStart, kp, LOCS } from './scenario.ts';
import type { Action, Profile, Stats, SessionSpec, SeedName, LocName } from './scenario.ts';
import type { EngineG } from './api.ts';

const UNIT: EngineG<Unit.Ref, Unit.Session> = Unit;
const MODEL: EngineG<Model.Ref, Model.ModelSession> = Model;

function describe(a: Action): string {
  return JSON.stringify(a, (_k, v: unknown) => {
    if (typeof v === 'bigint') return `${v}n`;
    if (typeof v === 'symbol') return `'${Symbol.keyFor(v) ?? ''}`;
    if (v instanceof Uint8Array) return `bytes(${new TextDecoder().decode(v)})`;
    return v;
  });
}

interface Pair { readonly unit: Side<Unit.Ref, Unit.Session>; readonly model: Side<Model.Ref, Model.ModelSession> }

function makePair(hooks: Profile['hooks']): Pair {
  return { unit: new Side(UNIT, hooks), model: new Side(MODEL, hooks) };
}

/** Applies `a` to both engines and asserts that their new log entries and snapshots agree. */
function step(p: Pair, a: Action, where: string, history: string[]): void {
  const u0 = p.unit.log.length;
  const m0 = p.model.log.length;
  p.model.apply(a);
  try { p.unit.apply(a); } catch (e) { p.unit.log.push(`driver-error ${e instanceof Error ? e.message : String(e)}`); }
  history.push(describe(a));
  const uNew = p.unit.log.slice(u0);
  const mNew = p.model.log.slice(m0);
  const ctx = (): string => `${where}\nlast actions:\n  ${history.slice(-8).join('\n  ')}`;
  assert.deepStrictEqual(uNew, mNew, `events differ from the reference model at ${ctx()}`);
  assert.deepStrictEqual(p.unit.snapshot(), p.model.snapshot(), `state differs from the reference model at ${ctx()}`);
}

function runFamily(name: string, seeds: readonly number[], steps: number, profileOf: (rnd: Prng) => Profile): Stats {
  const stats: Stats = {};
  for (const seed of seeds) {
    const rnd = new Prng(seed * 7919 + 17);
    const profile = profileOf(rnd);
    const p = makePair(profile.hooks);
    const gen = new Generator(seed, profile, p.model, stats);
    const history: string[] = [];
    for (const a of gen.setup()) step(p, a, `${name} seed ${seed} setup`, history);
    for (let i = 0; i < steps; i++) step(p, gen.next(), `${name} seed ${seed} step ${i}`, history);
    step(p, { k: 'runAll' }, `${name} seed ${seed} final`, history);
    tally(p.model.log, stats);
    for (const s of profile.sessions) stats[s.flush ? 'sessions:flush' : 'sessions:noflush'] = (stats[s.flush ? 'sessions:flush' : 'sessions:noflush'] ?? 0) + 1;
  }
  return stats;
}

const seeds = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i);

function hooksOf(rnd: Prng): Profile['hooks'] {
  return { exportHook: rnd.chance(0.6), deposit: rnd.chance(0.5), importHook: rnd.chance(0.5) };
}

function specs(rnd: Prng, n: number, flush: (i: number) => boolean): SessionSpec[] {
  return Array.from({ length: n }, (_, i) => ({ key: 'S', flush: flush(i), bootstrapMethods: rnd.chance(0.5) }));
}

test('SES-DLV-1, SES-DLV-2, SES-DLV-3, SES-RTE-1, SES-RTE-2, SES-RTE-3, SES-TURN-1, SES-TURN-2, SES-OBJ-1, SES-OBJ-2, SES-BOOT-1, SES-BOOT-2, SES-PRM-1, SES-PRM-2, SES-PRM-3, SES-PRM-4, SES-RSV-1, SES-NOT-1, SES-LSN-1, SES-LSN-2, SES-SND-1, SES-SND-2, SES-SND-3, SES-SET-1, SES-SET-2, SES-REL-1, SES-REL-2, SES-GC-1, SES-GC-2, SES-GC-3, SES-GC-4, SES-GC-5, SES-GC-7, SES-IMP-1, SES-IMP-2, SES-IMP-3, SES-EXP-1, SES-EXP-2, SES-EXP-3, SES-VAL-2, SES-VAL-3, SES-VAL-4, SES-HOOK-1, SES-HOOK-2, SES-HOOK-3, SES-OUT-1, SES-API-8: random traffic on two or three sessions without flush agrees with the reference model', (t) => {
  const stats = runFamily('noflush', seeds(1, 150), 100, (rnd) => ({
    sessions: specs(rnd, 2 + rnd.int(2), () => false), hooks: hooksOf(rnd), fault: 0.03, app: 5, ending: 0.15, holderBias: 1,
  }));
  t.diagnostic(JSON.stringify(stats));
  assert.equal(stats['emit:flush'] ?? 0, 0, 'no op:flush on sessions opened without flush (SES-FL-1)');
  assert.ok((stats['emit:deliver'] ?? 0) > 500, 'scenarios emit deliveries');
  assert.ok((stats['emit:gcE'] ?? 0) > 50 && (stats['emit:gcA'] ?? 0) > 0 && (stats['emit:listen'] ?? 0) > 0, `coverage ${JSON.stringify(stats)}`);
});

test('SES-FL-1, SES-FL-2, SES-FL-3, SES-FL-4, SES-FL-5, SES-NOT-1, SES-END-3, SES-IMP-3, SES-GC-3: random traffic with flush on some sessions agrees with the reference model', (t) => {
  const stats = runFamily('flush', seeds(1001, 150), 100, (rnd) => ({
    sessions: specs(rnd, 2 + rnd.int(2), (i) => i === 0 || rnd.chance(0.5)), hooks: hooksOf(rnd), fault: 0.03, app: 4, ending: 0.1, holderBias: 2,
  }));
  t.diagnostic(JSON.stringify(stats));
  assert.ok((stats['sessions:flush'] ?? 0) > 0 && (stats['sessions:noflush'] ?? 0) > 0, 'both kinds of session');
  assert.ok((stats['emit:flush'] ?? 0) > 20, `op:flush emitted: ${JSON.stringify(stats)}`);
  assert.ok((stats['response'] ?? 0) > 10 && (stats['flush-received'] ?? 0) > 10, `flush responses and received flushes: ${JSON.stringify(stats)}`);
});

test('SES-FL-6, SES-FL-3, SES-FL-4, SES-FL-5, SES-RSV-1: a vat that is Shortener and Holder at once for one chain agrees with the reference model', (t) => {
  const stats = runFamily('holder', seeds(2001, 150), 90, (rnd) => ({
    sessions: specs(rnd, 2 + rnd.int(2), () => true), hooks: { exportHook: true, deposit: rnd.chance(0.5), importHook: rnd.chance(0.5) },
    fault: 0.02, app: 2, ending: 0.05, holderBias: 10,
  }));
  t.diagnostic(JSON.stringify(stats));
  assert.ok((stats['holder-and-shortener'] ?? 0) > 20, `concurrent shortening exercised: ${JSON.stringify(stats)}`);
});

test('SES-ERR-2, SES-ERR-3, SES-ERR-4, SES-ERR-1, SES-DLV-1, SES-LSN-1, SES-GC-6, SES-GC-7, SES-FL-3, SES-FL-5, SES-HS-5, SES-END-1, SES-END-2, SES-END-3, SES-END-4, SES-END-5, SES-API-3, SES-API-7, SES-API-4: random peer faults and endings agree with the reference model, every flush fault included', (t) => {
  const stats = runFamily('faults', seeds(3001, 200), 70, (rnd) => ({
    sessions: specs(rnd, 2 + rnd.int(2), () => rnd.chance(0.7)), hooks: hooksOf(rnd), fault: 0.45, app: 3, ending: 0.4, holderBias: 1,
  }));
  for (const code of ['UNKNOWN_EXPORT', 'UNKNOWN_ANSWER', 'IMPORT_KIND', 'INVALID_MESSAGE', 'ANSWER_IN_USE', 'GC_UNKNOWN_EXPORT', 'GC_DELTA',
    'GC_UNKNOWN_ANSWER', 'FLUSH_NOT_RESOLVER', 'FLUSH_ANSWERED', 'BAD_FLUSH_RESPONSE', 'UNEXPECTED_START']) {
    assert.ok((stats[`abort:${code}`] ?? 0) > 0, `fault ${code} exercised: ${JSON.stringify(stats)}`);
  }
});

// ------------------------------------------------------------ handshakes

const KEYS: readonly SeedName[] = ['S', 'P', 'X'];
const PEERS: readonly (readonly [SeedName, LocName])[] = [['P', 'P'], ['X', 'P'], ['X', 'X'], ['Y', 'Y'], ['S', 'S'], ['P', 'Y']];

function handshakeAction(rnd: Prng, n: number): Action {
  const s = rnd.int(Math.max(1, n));
  const k = rnd.weighted<string>([[n < 4 ? 3 : 0, 'open'], [8, 'start'], [1, 'bad'], [1, 'other'], [1, 'abort'], [1, 'self'], [1, 'disc'], [1, 'invalid'], [1, 'bootstrap']]) ?? 'start';
  switch (k) {
    case 'open': {
      const spec: SessionSpec = {
        key: rnd.pick(KEYS) ?? 'S', flush: rnd.chance(0.5), bootstrapMethods: false,
        ...(rnd.chance(0.6) ? { expectedPeer: rnd.pick<LocName>(['P', 'X', 'Y']) ?? 'P' } : {}),
      };
      return { k: 'open', spec };
    }
    case 'start': { const [key, loc] = rnd.pick(PEERS) ?? ['P', 'P']; return { k: 'recv', s, op: start(key, loc) }; }
    case 'bad': return { k: 'recv', s, op: badStart() };
    case 'other': return { k: 'recv', s, op: Object.freeze({ type: 'op:deliver', to: Object.freeze({ type: 'desc:export', position: 0 }), args: Object.freeze([]), answerPos: false, resolveMe: false }) };
    case 'abort': return { k: 'recv', s, op: Object.freeze({ type: 'op:abort', reason: 'peer-bye' }) };
    case 'self': return { k: 'abort', s, reason: 'self-bye' };
    case 'disc': return { k: 'disconnect', s };
    case 'invalid': return { k: 'invalid', s };
    default: return { k: 'bootstrap', s };
  }
}

test('SES-HS-1, SES-HS-2, SES-HS-3, SES-HS-4, SES-HS-5, SES-HS-6, SES-API-1, SES-API-2, SES-API-3, SES-API-8, SES-END-1, SES-END-2, SES-END-5, SES-ERR-1: random handshakes on up to four sessions of one vat agree with the reference model', () => {
  const codes = new Set<string>();
  for (const seed of seeds(401, 300)) {
    const rnd = new Prng(seed);
    const p = makePair({ exportHook: false, deposit: false, importHook: false });
    const history: string[] = [];
    const first: SessionSpec = { key: 'S', flush: false, bootstrapMethods: false, ...(rnd.chance(0.5) ? { expectedPeer: 'P' } : {}) };
    step(p, { k: 'open', spec: first }, `handshake seed ${seed} open`, history);
    for (let i = 0; i < 14; i++) step(p, handshakeAction(rnd, p.model.sessions.length), `handshake seed ${seed} step ${i}`, history);
    for (const line of p.model.log) { const m = /abort\("([A-Z_]+)"\)/.exec(line); if (m) codes.add(m[1] ?? ''); }
  }
  for (const c of ['BAD_SIGNATURE', 'SAME_KEY', 'WRONG_PEER', 'NOT_STARTED', 'DUPLICATE_SESSION', 'CROSSED_HELLOS', 'UNEXPECTED_START', 'INVALID_MESSAGE']) {
    assert.ok(codes.has(c), `handshake fault ${c} exercised (${[...codes].join(',')})`);
  }
  assert.ok(kp('S').publicKey.length === 32 && LOCS.S.designator === 'session-s');
});
