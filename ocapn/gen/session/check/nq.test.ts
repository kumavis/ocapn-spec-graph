// Resource checks: the NQ-1 scaling tests SES-NQ-3 lists (n versus 8n, CPU
// time ratio below 24) and the stack-depth promises of SES-NQ-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_VALUE_DEPTH } from '../index.ts';
import type { Ref } from '../index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import {
  established, deliver, listen, gcE, note, dE, dA, dIO, sym, bytes, err, IO, A,
  fetchExport, hand, refAt, nestedLists, nestedSyrup,
} from './helpers.ts';
import type { Harness } from './helpers.ts';

const N = 2000;
const RATIO = 24;
const RUNS = 5;
const ATTEMPTS = 3;
/** A run over this much CPU time fails at once (a quadratic implementation at 8n). */
const BUDGET_US = 4_000_000;

function cpuMicros(): number {
  const u = process.cpuUsage();
  return u.user + u.system;
}

/** Minimum CPU time over RUNS runs after a warm-up; `prepare` is not timed. */
function measure<T>(n: number, prepare: (n: number) => T, timed: (ctx: T, n: number) => void): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= RUNS; i++) {
    const ctx = prepare(n);
    const t0 = cpuMicros();
    timed(ctx, n);
    const dt = cpuMicros() - t0;
    assert.ok(dt < BUDGET_US, `one run at n=${n} took ${dt} µs of CPU, over the budget`);
    if (i > 0) best = Math.min(best, dt);
  }
  return Math.max(best, 1);
}

function scales<T>(prepare: (n: number) => T, timed: (ctx: T, n: number) => void): void {
  const ratios: number[] = [];
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const small = measure(N, prepare, timed);
    const large = measure(8 * N, prepare, timed);
    const ratio = large / Math.max(small, 200);
    ratios.push(ratio);
    if (ratio < RATIO) return;
  }
  assert.fail(`time ratio for 8n versus n stayed at or above ${RATIO}: ${ratios.map((r) => r.toFixed(1)).join(', ')}`);
}

test('NQ-1, SES-NQ-1, SES-NQ-3: n messages pipelined on one pending answer, then resolved', { timeout: 120_000 }, () => {
  scales(
    () => established(),
    (h, n) => {
      h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 0, false));
      for (let i = 0; i < n; i++) h.rx(deliver(dA(0), [BigInt(i)], false, false));
      h.run();
    },
  );
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 0, false));
  for (let i = 0; i < 10; i++) h.rx(deliver(dA(0), [BigInt(i)], false, false));
  assert.equal(h.TURNS.length, 1);
  h.TURNS.shift()?.();
  assert.equal(h.TURNS.length, 10);
});

interface Chain { h: Harness; last: Ref }

test('NQ-1, SES-NQ-1, SES-NQ-3, SES-PRM-4: a chain of n answers each fulfilled with the previous one, then n sends on its last link', { timeout: 120_000 }, () => {
  const build = (n: number): Chain => {
    const h = established();
    const first = fetchExport(h, 'first');
    const hold = fetchExport(h, 'hold');
    h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], 0, false));
    for (let i = 1; i <= n; i++) h.rx(deliver(dE(first), [A(i - 1)], i, false));
    h.run();
    const last = refAt(hand(h, hold, [A(n)]), 0);
    return { h, last };
  };
  scales(build, ({ h, last }, n) => {
    for (let i = 0; i < n; i++) h.S.send(last, [BigInt(i)]);
    h.run();
  });
  const { h, last } = build(50);
  const s = h.S.settlement(last);
  assert.ok(s.state === 'fulfilled' && typeof s.value === 'object' && s.value !== null && 'type' in s.value && s.value.type === 'object');
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an args list with n import occurrences', { timeout: 120_000 }, () => {
  const argsOf = (n: number): SyrupValue[] => Array.from({ length: n }, (_, i) => IO(i + 1));
  scales(
    (n) => { const h = established(); const hold = fetchExport(h, 'hold'); return { h, hold, args: argsOf(n) }; },
    ({ h, hold, args }) => { h.rx(deliver(dE(hold), args, false, false)); h.run(); },
  );
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an op:gc-exports with n entries', { timeout: 120_000 }, () => {
  scales(
    (n) => {
      const h = established();
      const objs = Array.from({ length: n }, () => h.S.makeObject(() => 1n));
      h.S.send(h.S.bootstrap(), objs);
      h.S.send(h.S.bootstrap(), objs);
      h.take();
      const positions = Array.from({ length: n }, (_, i) => i + 1);
      return { h, op: gcE([...positions, ...positions], positions.concat(positions).map(() => 1)) };
    },
    ({ h, op }) => { h.rx(op); },
  );
  const h = established();
  const o = h.S.makeObject(() => 1n);
  h.S.send(h.S.bootstrap(), [o, o]);
  h.rx(gcE([1, 1], [1, 1]));
  h.take();
  h.rx(deliver(dE(1), [], false, false));
  assert.equal(h.S.endReason, 'UNKNOWN_EXPORT');
});

test('SES-NQ-2: Values MAX_VALUE_DEPTH deep pass through every method and turn without overflowing the stack', () => {
  const h = established();
  const S = h.S;
  const echo = fetchExport(h, 'echo');
  const deep = nestedLists(MAX_VALUE_DEPTH - 1);
  S.send(S.bootstrap(), [deep]);
  assert.equal(h.take().length, 1);
  const p = S.makePromise();
  S.resolve(p.resolver, nestedLists(MAX_VALUE_DEPTH));
  assert.equal(S.settlement(p.promise).state, 'fulfilled');
  const o = S.makeObject((args) => args[0] ?? false);
  const r = S.send(o, [deep], { answer: true });
  assert.ok(r);
  h.run();
  assert.equal(S.settlement(r).state, 'fulfilled');
  h.rx(deliver(dE(echo), [nestedSyrup(MAX_VALUE_DEPTH - 2)], false, dIO(5)));
  h.run();
  const out = h.take();
  assert.equal(out.length, 2);
  // far deeper than the limit: an error, never a stack overflow
  const huge = nestedLists(100_000);
  assert.throws(() => S.send(o, [huge]), (e: unknown) => e instanceof Error && 'code' in e && e.code === 'TOO_DEEP');
  h.rx(deliver(dE(echo), [nestedSyrup(100_000)], false, false));
  assert.equal(h.S.endReason, 'INVALID_MESSAGE');
});

test('SES-NQ-2, SES-PRM-4: a chain of 100000 local promises is followed without overflowing the stack', () => {
  const h = established();
  const S = h.S;
  const n = 100_000;
  const ps = Array.from({ length: n }, () => S.makePromise());
  for (let i = 0; i < n - 1; i++) S.resolve(ps[i]!.resolver, ps[i + 1]!.promise);
  const first = ps[0]!.promise;
  S.whenSettled(first, h.rec('first'));
  const a = S.send(first, ['through'], { answer: true });
  assert.ok(a);
  const o = S.makeObject((args) => args[0] ?? false);
  S.resolve(ps[n - 1]!.resolver, o);
  h.run();
  assert.deepStrictEqual(S.settlement(first), { state: 'fulfilled', value: o });
  assert.deepStrictEqual(S.settlement(a), { state: 'fulfilled', value: 'through' });
  assert.deepStrictEqual(h.SETTLED, [['first', { state: 'fulfilled', value: o }]]);
  const c = S.makePromise();
  S.resolve(ps[n - 1]!.resolver, c.promise);
  assert.deepStrictEqual(S.settlement(first), { state: 'fulfilled', value: o }, 'resolves once');
});

test('SES-NQ-2, SES-PRM-2: breaking a chain of 50000 pipelined answers does not overflow the stack', () => {
  const h = established();
  const n = 50_000;
  h.rx(deliver(dE(0), [sym('fetch'), bytes('boom')], 0, false));
  h.rx(deliver(dA(0), [], 1, false));
  for (let i = 1; i < n; i++) h.rx(deliver(dA(i), [], i + 1, false));
  h.rx(listen(dA(n), dIO(3)));
  h.run();
  assert.deepStrictEqual(h.take(), [note(3, 'break', err('handler failed')), gcE([3], [1])]);
  void IO;
});
