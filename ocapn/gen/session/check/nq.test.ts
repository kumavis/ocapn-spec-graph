// Scaling (NQ-1, SES-NQ-1, SES-NQ-3) and stack depth (NQ-2, SES-NQ-2).
// Each scaling check runs the case of SES-NQ-3 at n and 8n, times only the
// measured part in CPU time (process.cpuUsage), after a warm-up, as the
// minimum of 5 runs, and asserts the ratio is below 24; a failing comparison
// is repeated up to 3 times before it is reported. Each run has a budget, so
// a quadratic engine fails fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SyrupValue } from '../../syrup/index.ts';
import type { Value, ValueList, Ref } from '../index.ts';
import { Rig, established, sym, E, A, IO, deliver, gcE } from './fixtures.ts';

const cpu = (): number => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const BUDGET_MS = 20_000;

/** One timed run of size n (the prepared part only), checked against the budget. */
function once(prepare: (n: number) => () => void, n: number): number {
  const run = prepare(n);
  const t0 = cpu();
  run();
  const dt = cpu() - t0;
  assert.ok(dt < BUDGET_MS, `n=${n}: ${dt} ms is over the budget`);
  return Math.max(dt, 0.05);
}

/** time(8n) / time(n), each the minimum of 5 runs after a warm-up; a clearly failing 8n stops after two runs. */
function ratio(prepare: (n: number) => () => void, n: number): number {
  once(prepare, n);
  let tn = Infinity;
  for (let i = 0; i < 5; i++) tn = Math.min(tn, once(prepare, n));
  let t8 = Infinity;
  for (let i = 0; i < 5; i++) {
    t8 = Math.min(t8, once(prepare, 8 * n));
    if (i >= 1 && t8 / tn >= 100) break;
  }
  return t8 / tn;
}

function scaling(prepare: (n: number) => () => void, n: number): void {
  let r = Infinity;
  // a failing comparison is repeated (up to 3 times) unless it fails by far
  for (let attempt = 0; attempt < 3 && r >= 24 && (attempt === 0 || r < 100); attempt++) r = ratio(prepare, n);
  assert.ok(r < 24, `time ratio 8n/n = ${r.toFixed(1)}`);
}

const N = 1500;

test('NQ-1, SES-NQ-1, SES-NQ-3: n messages pipelined on one pending answer, then resolved', () => {
  scaling((n) => {
    const sink = { count: 0 };
    let obj: Ref | undefined;
    const { rig, S } = established({ fetch: () => obj });
    obj = rig.vat.makeObject(() => { sink.count++; return true; });
    return () => {
      S.receive(deliver(E(0), [sym('fetch'), new Uint8Array([1])], 0, false));
      for (let i = 0; i < n; i++) S.receive(deliver(A(0), [BigInt(i)], false, false));
      rig.run();
      assert.equal(sink.count, n);
    };
  }, N);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: a chain of n answers each fulfilled with the previous one, then n sends on its last link', () => {
  scaling((n) => {
    const sink = { count: 0 };
    const holder: { obj?: Value } = {};
    const id = (args: ValueList): Value => { const a = args[0]; return typeof a === 'bigint' ? (holder.obj ?? false) : (a ?? false); };
    const { rig, S } = established({ bootstrapMethods: id });
    holder.obj = rig.vat.makeObject(() => { sink.count++; return true; });
    return () => {
      S.receive(deliver(E(0), [0n], 0, false));
      for (let i = 1; i <= n; i++) S.receive(deliver(E(0), [A(i - 1)], i, false));
      rig.run();
      for (let i = 0; i < n; i++) S.receive(deliver(A(n), ['m'], false, false));
      rig.run();
      assert.equal(sink.count, n);
    };
  }, N);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an args list with n import occurrences', () => {
  scaling((n) => {
    let got = 0;
    const { rig, S } = established({ bootstrapMethods: (args) => { got = args.length; return true; } });
    const args = [sym('m'), ...Array.from({ length: n }, (_, i) => IO(1 + 2 * (i % (n >> 1))))];
    return () => {
      S.receive(deliver(E(0), args, false, false));
      rig.run();
      assert.equal(got, n + 1);
    };
  }, N);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an op:gc-exports with n entries', () => {
  scaling((n) => {
    const { rig, S } = established();
    const objs = Array.from({ length: n }, () => rig.vat.makeObject(() => true));
    rig.vat.send(S.bootstrap(), objs);
    rig.take();
    const op = gcE(Array.from({ length: n }, (_, i) => i + 1), Array.from({ length: n }, () => 1));
    return () => {
      S.receive(op);
      assert.equal(S.state, 'established');
      S.receive(deliver(E(n), [], false, false));
      assert.equal(S.state, 'ended', 'the last export was collected');
    };
  }, N);
});

test('SES-NQ-2, NQ-2: no stack overflow for promise chains of 200000 and 30000 links, a Value of depth 200000, or messages and callbacks moved along the chain', () => {
  const rig = new Rig();
  const V = rig.vat;
  const L = 200_000;
  const got: string[] = [];
  const o = V.makeObject((args) => { got.push(String(args[0])); return true; });
  // built head first: each promise fulfilled with the next, still pending; then messages and callbacks along it
  const ps = Array.from({ length: L }, () => V.makePromise());
  ps.forEach((p, i) => { const nx = ps[i + 1]; if (nx !== undefined) V.resolve(p.resolver, nx.promise); });
  ps.forEach((p, i) => { if (i % 1000 === 0) { V.send(p.promise, ['m' + i]); V.whenSettled(p.promise, () => { got.push('cb' + i); }); } });
  const last = ps[L - 1];
  assert.ok(last !== undefined);
  V.resolve(last.resolver, o);
  rig.run();
  assert.equal(got.filter((g) => g.startsWith('m')).length, L / 1000);
  assert.equal(got.filter((g) => g.startsWith('cb')).length, L / 1000);
  const first = ps[0];
  assert.ok(first !== undefined);
  assert.deepStrictEqual(V.settlement(first.promise), { state: 'fulfilled', value: o });
  // built tail first (shorter: an engine whose End costs the chain's length on every use is quadratic here)
  const L2 = 30_000;
  const qs = Array.from({ length: L2 }, () => V.makePromise());
  for (let i = L2 - 1; i > 0; i--) { const a = qs[i - 1]; const b = qs[i]; if (a !== undefined && b !== undefined) V.resolve(a.resolver, b.promise); }
  const q0 = qs[0]; const qL = qs[L2 - 1];
  assert.ok(q0 !== undefined && qL !== undefined);
  V.send(q0.promise, ['tail']);
  V.breakPromise(qL.resolver, 'gone');
  assert.deepStrictEqual(V.settlement(q0.promise), { state: 'broken', reason: 'gone' });
  // a deep Value: refused by its depth, not by the stack
  let deep: Value = 1n;
  for (let i = 0; i < L; i++) deep = [deep];
  assert.throws(() => V.send(o, [deep]), (e: unknown) => e instanceof Error && 'code' in e && e.code === 'TOO_DEEP');
  assert.throws(() => { V.resolve(V.makePromise().resolver, deep); }, (e: unknown) => e instanceof Error && 'code' in e && e.code === 'TOO_DEEP');
  const ret = V.makeObject(() => deep);
  const a = V.send(ret, [], { answer: true });
  assert.ok(a !== undefined);
  rig.run();
  assert.equal(V.settlement(a).state, 'broken');
  let deepData: SyrupValue = 1n;
  for (let i = 0; i < L; i++) deepData = [deepData];
  const { rig: r2, S } = established();
  S.receive(deliver(E(0), [deepData], false, IO(1)));
  assert.deepStrictEqual(r2.take().map((e) => e.op.type), ['op:abort']);
});
