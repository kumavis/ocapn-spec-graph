// The Exporter's gift table against a model: random runs in which gifter and receiving sessions end
// at random points and turns run at random points, every combination of a withdrawal's faults, and
// the cases the node names one by one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { ExporterWorld, randomExporterRun, WD_FAULTS } from './exporter.ts';
import type { WdFault, Msg } from './exporter.ts';
import { bytes } from './net.ts';

const RUNS = 300;

test('PEER-EXP-2, PEER-EXP-3, PEER-EXP-4, PEER-EXP-5, PEER-END-1, PEER-END-2: random deposits, withdrawals, session ends and turn runs agree with the model', () => {
  let withdrawals = 0; let ends = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const { diffs, log, world } = randomExporterRun(Unit, seed, 45);
    withdrawals += world.msgs.filter((m) => m.spec.kind === 'withdraw').length;
    ends += world.sess.filter((s) => !s.alive).length;
    if (diffs.length > 0) assert.fail(`seed ${seed}: ${diffs.slice(0, 5).join('; ')}\n${log.join('\n')}`);
  }
  assert.ok(withdrawals > RUNS * 5 && ends > RUNS, 'the runs exercise withdrawals and ends');
});

const expectOf = (m: Msg): string => JSON.stringify(m.expect);

// Faults that need the table's state: 'claimed' (a withdrawal waits for the same gift) and 'ended'
// (the gifter session has ended, its end turn not yet run when the withdrawal is checked).
const ALL = [...WD_FAULTS.filter((f) => f !== 'args'), 'claimed', 'ended'] as const;
type Fault = typeof ALL[number];

function combination(mask: number, argsVariant?: number): { world: ExporterWorld; target: Msg; first: string | undefined } {
  const has = (f: Fault): boolean => (mask & (1 << ALL.indexOf(f))) !== 0;
  const w = new ExporterWorld(Unit, 2, 5000 + mask);
  const G = 0; const X = 1;
  w.deposit({ kind: 'deposit', g: G, id: bytes('keep'), obj: 'o0' });
  w.deposit({ kind: 'deposit', g: G, id: bytes('used'), obj: 'o1' });
  if (has('count')) w.withdraw({ kind: 'withdraw', x: X, g: G, id: bytes('used'), count: 2, faults: new Set() });
  if (has('claimed')) w.withdraw({ kind: 'withdraw', x: X, g: G, id: bytes('target'), count: 3, faults: new Set() });
  w.runAll();
  const faults = new Set<WdFault>();
  for (const f of ['rsession', 'rside', 'rsig', 'unknown', 'gside', 'gsig'] as const) if (has(f)) faults.add(f);
  if (argsVariant !== undefined) faults.add('args');
  const target = w.withdraw({ kind: 'withdraw', x: X, g: G, id: bytes('target'), count: has('count') ? 2 : 1, faults, argsVariant: argsVariant ?? 0 });
  if (has('ended')) w.end(G, 'abort');
  w.runAll();
  const first = argsVariant !== undefined ? 'args' : ALL.find((f) => has(f));
  return { world: w, target, first };
}

const REASON: Record<string, string> = {
  args: 'bad withdraw-gift arguments', rsession: 'wrong receiving session', rside: 'wrong receiving side',
  rsig: 'bad handoff-receive signature', unknown: 'unknown gifter session', gside: 'wrong gifter side',
  gsig: 'bad handoff-give signature', count: 'handoff count reused', claimed: 'gift already claimed', ended: 'gifter session ended',
};

test('PEER-EXP-3, PEER-EXP-5: every combination of the faults a withdrawal can carry is refused at the first, in the order of the checks', () => {
  for (let mask = 0; mask < 1 << ALL.length; mask++) {
    const { world, target, first } = combination(mask);
    const want = first === undefined ? { kind: 'waiting' } : { kind: 'break', reason: REASON[first] };
    assert.equal(expectOf(target), JSON.stringify(want), `model, mask ${mask.toString(2)}`);
    const diffs = world.compare(true);
    assert.deepEqual(diffs, [], `mask ${mask.toString(2)}: ${diffs.join('; ')}`);
  }
});

test('PEER-EXP-3: malformed withdraw-gift arguments are refused first, whatever else is wrong', () => {
  for (let v = 0; v < 5; v++) {
    for (const mask of [0, (1 << ALL.length) - 1]) {
      const { world, target } = combination(mask, v);
      assert.equal(expectOf(target), JSON.stringify({ kind: 'break', reason: 'bad withdraw-gift arguments' }));
      assert.deepEqual(world.compare(true), [], `variant ${v} mask ${mask}`);
    }
  }
});

/** A scripted world: s0 gifter, s1 and s2 receivers. */
function world3(tag: number): ExporterWorld { return new ExporterWorld(Unit, 3, tag); }
const wd = (w: ExporterWorld, x: number, g: number, id: string, count: number): Msg =>
  w.withdraw({ kind: 'withdraw', x, g, id: bytes(id), count, faults: new Set() });
const dep = (w: ExporterWorld, g: number, id: string, obj: string): Msg => w.deposit({ kind: 'deposit', g, id: bytes(id), obj });

test('PEER-END-1, PEER-EXP-4: a gift outlives its gifter session and is withdrawn after it ended', () => {
  const w = world3(9001);
  dep(w, 0, 'g', 'o2');
  w.runAll();
  w.end(0, 'abort');
  w.runAll();
  const m = wd(w, 1, 0, 'g', 0);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'fulfill', obj: 'o2' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-END-1, PEER-END-2: a withdrawal waiting when its gifter session ends is broken by the end turn, not before', () => {
  const w = world3(9002);
  dep(w, 0, 'keep', 'o0');
  const m = wd(w, 1, 0, 'g', 0);
  w.runAll();
  assert.deepEqual(w.compare(false), []);
  // Received before the gifter session ends, checked after it ended and before its end turn ran:
  // the first withdrawal still waits, so this one is 'gift already claimed'.
  const m2 = wd(w, 2, 0, 'g', 0);
  w.end(0, 'closed');
  assert.deepEqual(w.compare(false), []);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'break', reason: 'gifter session ended' }));
  assert.equal(expectOf(m2), JSON.stringify({ kind: 'break', reason: 'gift already claimed' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-EXP-3, PEER-END-1: a withdrawal naming an ended session that does not hold that gift is refused', () => {
  const w = world3(9003);
  dep(w, 0, 'keep', 'o0');
  w.runAll();
  w.end(0, 'abort');
  w.runAll();
  const m = wd(w, 1, 0, 'other', 0);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'break', reason: 'gifter session ended' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-EXP-4, PEER-END-1: once an ended session\'s last gift is withdrawn, a withdrawal naming it is an unknown gifter session', () => {
  const w = world3(9004);
  dep(w, 0, 'a', 'o0');
  dep(w, 0, 'b', 'o1');
  w.runAll();
  w.end(0, 'abort');
  const m1 = wd(w, 1, 0, 'a', 0);
  w.runAll();
  const m2 = wd(w, 1, 0, 'zz', 1);
  const m3 = wd(w, 2, 0, 'b', 0);
  const m4 = wd(w, 2, 0, 'zz', 1);
  w.runAll();
  assert.equal(expectOf(m1), JSON.stringify({ kind: 'fulfill', obj: 'o0' }));
  assert.equal(expectOf(m2), JSON.stringify({ kind: 'break', reason: 'gifter session ended' }));
  assert.equal(expectOf(m3), JSON.stringify({ kind: 'fulfill', obj: 'o1' }));
  assert.equal(expectOf(m4), JSON.stringify({ kind: 'break', reason: 'unknown gifter session' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-END-1: a gifter session that ends holding no gift is not kept', () => {
  const w = world3(9005);
  const m = wd(w, 1, 0, 'g', 0);
  w.runAll();
  w.end(0, 'abort');
  w.runAll();
  const m2 = wd(w, 1, 0, 'g', 1);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'break', reason: 'gifter session ended' }));
  assert.equal(expectOf(m2), JSON.stringify({ kind: 'break', reason: 'unknown gifter session' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-END-1, PEER-EXP-2: a withdrawal waiting that was received on an ended session is dropped; a later deposit is held', () => {
  const w = world3(9006);
  const m = wd(w, 1, 0, 'g', 0);
  w.runAll();
  w.end(1, 'abort');
  dep(w, 0, 'g', 'o3');
  w.runAll();
  const m2 = wd(w, 2, 0, 'g', 0);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'dropped' }));
  assert.equal(expectOf(m2), JSON.stringify({ kind: 'fulfill', obj: 'o3' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-END-1, PEER-EXP-5: a session\'s used counts go with it; a refused count may be used again', () => {
  const w = world3(9007);
  dep(w, 0, 'a', 'o0');
  dep(w, 0, 'b', 'o1');
  w.runAll();
  const bad = w.withdraw({ kind: 'withdraw', x: 1, g: 0, id: bytes('a'), count: 5, faults: new Set<WdFault>(['gsig']) });
  const ok = wd(w, 1, 0, 'a', 5);
  const again = wd(w, 1, 0, 'b', 5);
  w.runAll();
  assert.equal(expectOf(bad), JSON.stringify({ kind: 'break', reason: 'bad handoff-give signature' }));
  assert.equal(expectOf(ok), JSON.stringify({ kind: 'fulfill', obj: 'o0' }));
  assert.equal(expectOf(again), JSON.stringify({ kind: 'break', reason: 'handoff count reused' }));
  assert.deepEqual(w.compare(true), []);
});

test('PEER-EXP-1, PEER-END-1: a delivery received before its session ended, whose turn runs after, changes no table', () => {
  const w = world3(9008);
  dep(w, 0, 'g', 'o0');           // turn not yet run
  w.end(0, 'abort');              // gifter ends holding nothing: not kept
  const m = wd(w, 1, 0, 'g', 0);
  w.runAll();
  assert.equal(expectOf(m), JSON.stringify({ kind: 'break', reason: 'unknown gifter session' }));
  const w2 = world3(9009);
  dep(w2, 0, 'keep', 'o0');
  w2.runAll();
  const mx = wd(w2, 1, 0, 'keep', 0); // received on s1, which ends before the turn runs
  w2.end(1, 'closed');
  const my = wd(w2, 2, 0, 'keep', 0);
  w2.runAll();
  assert.equal(expectOf(mx), JSON.stringify({ kind: 'none' }));
  assert.equal(expectOf(my), JSON.stringify({ kind: 'fulfill', obj: 'o0' }));
  assert.deepEqual(w.compare(true), []);
  assert.deepEqual(w2.compare(true), []);
});
