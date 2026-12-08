// Resources: the four NQ-1 scaling cases SES-NQ-3 names, at n and 8n, and the
// stack-depth guarantee of SES-NQ-2. Time is CPU time (process.cpuUsage) of
// the method calls and turns after the session is established; the minimum of
// 5 runs after a warm-up per size; a failing comparison is repeated 3 times.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { setup, fetchOp, nest } from './fixture.ts';
import { deliverOp, ex, an, IO, A, sym } from './scenario.ts';
import type { Op } from '../../messages/index.ts';
import { record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';

const N = 3000;
const RATIO = 24;
/** CPU budget of one run at 8n: a quadratic engine fails here instead of running on. */
const BUDGET_MS = 4000;

const cpuMs = (): number => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };

/** prepare(n) builds the state (untimed) and returns the work to time. */
function scaling(prepare: (n: number) => () => void): void {
  const time = (n: number): number => {
    const work = prepare(n);
    const t0 = cpuMs();
    work();
    const t = cpuMs() - t0;
    assert.ok(t < BUDGET_MS, `one run at n=${n} took ${t.toFixed(0)} ms of CPU`);
    return t;
  };
  const best = (n: number): number => { let m = Infinity; for (let i = 0; i < 5; i++) m = Math.min(m, time(n)); return m; };
  time(N);
  time(8 * N);
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const a = Math.max(best(N), 0.05);
    const b = best(8 * N);
    if (b / a < RATIO) return;
    last = `t(${N})=${a.toFixed(2)} ms, t(${8 * N})=${b.toFixed(2)} ms, ratio ${(b / a).toFixed(1)}`;
  }
  assert.fail(`ratio not below ${RATIO}: ${last}`);
}

function receiveAll(fx: ReturnType<typeof setup>, ops: readonly Op[]): void { for (const op of ops) fx.rx(op); }

test('NQ-1, SES-NQ-1, SES-NQ-3: n messages pipelined on one pending answer, then resolved', () => {
  scaling((n) => {
    const fx = setup();
    let res: Unit.Ref | undefined;
    fx.fixtures.set('prom', fx.V.makeObject(() => { const p = fx.V.makePromise(); res = p.resolver; return p.promise; }));
    const target = fx.V.makeObject(() => true);
    fx.rx(deliverOp(ex(0), [...fetchOp('prom')], 0, false));
    fx.rx(deliverOp(an(0), [], 1, false));
    fx.run();
    const ops = Array.from({ length: n }, (_, i) => deliverOp(an(1), [sym('m'), BigInt(i)], false, false));
    return () => {
      receiveAll(fx, ops);
      if (res) fx.V.resolve(res, target);
      fx.run();
    };
  });
});

test('NQ-1, SES-NQ-1, SES-NQ-3, SES-PRM-4: a chain of n answers each fulfilled with the previous one, then n sends on its last link', () => {
  scaling((n) => {
    const fx = setup();
    fx.rx(deliverOp(ex(0), [...fetchOp('first')], 0, false));
    fx.run();
    const chain = Array.from({ length: n }, (_, i) => deliverOp(an(0), [A(i)], i + 1, false));
    const sends = Array.from({ length: n }, () => deliverOp(an(n), [sym('m')], false, false));
    return () => {
      receiveAll(fx, chain);
      fx.run();
      receiveAll(fx, sends);
      fx.run();
    };
  });
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an args list with n import occurrences', () => {
  scaling((n) => {
    const fx = setup();
    fx.rx(deliverOp(ex(0), [...fetchOp('echo')], 0, false));
    fx.run();
    const args = Array.from({ length: n }, (_, i) => IO(1 + (i % Math.max(1, n >> 1))));
    const op = deliverOp(an(0), args, false, false);
    return () => { fx.rx(op); fx.run(); };
  });
});

test('NQ-1: an op:gc-exports with n entries (SES-NQ-3)', () => {
  scaling((n) => {
    const fx = setup();
    const objs = Array.from({ length: n }, () => fx.V.makeObject(() => 1n));
    fx.V.send(fx.S.bootstrap(), objs);
    fx.take();
    const op: Op = Object.freeze({ type: 'op:gc-exports', exportPositions: objs.map((_, i) => i + 1), wireDeltas: objs.map(() => 1) });
    return () => { fx.rx(op); };
  });
});

test('SES-NQ-2, SES-PRM-4, SES-PRM-3: promise chains of 200000 links, a cycle that long, and Values 100000 deep overflow no stack', () => {
  const fx = setup();
  const n = 200_000;
  const ps = Array.from({ length: n }, () => fx.V.makePromise());
  for (let i = 0; i < n - 1; i++) {
    const a = ps[i];
    const b = ps[i + 1];
    if (a && b) fx.V.resolve(a.resolver, b.promise);
  }
  const hits: string[] = [];
  const o = fx.V.makeObject(() => { hits.push('hit'); return 1n; });
  const lastP = ps[n - 1];
  const firstP = ps[0];
  assert.ok(lastP && firstP);
  const queued = fx.V.send(firstP.promise, [], { answer: true });
  fx.V.resolve(lastP.resolver, o);
  assert.deepStrictEqual(fx.V.settlement(firstP.promise), { state: 'fulfilled', value: o });
  fx.V.send(firstP.promise, []);
  fx.run();
  assert.equal(hits.length, 2);
  assert.ok(queued && fx.V.settlement(queued).state === 'fulfilled');
  const qs = Array.from({ length: n }, () => fx.V.makePromise());
  for (let i = 0; i < n - 1; i++) {
    const a = qs[i];
    const b = qs[i + 1];
    if (a && b) fx.V.resolve(a.resolver, b.promise);
  }
  const qLast = qs[n - 1];
  const qFirst = qs[0];
  assert.ok(qLast && qFirst);
  fx.V.resolve(qLast.resolver, qFirst.promise);
  assert.deepStrictEqual(fx.V.settlement(qFirst.promise), { state: 'broken', reason: record(Symbol.for('desc:error'), ['promise cycle']) });
  let threw = '';
  try { fx.V.send(o, [nest(100_000, 1n)]); } catch (e) { threw = e instanceof Unit.SessionError ? e.code : 'other'; }
  assert.equal(threw, 'TOO_DEEP');
  let deep: SyrupValue = 1n;
  for (let i = 0; i < 100_000; i++) deep = [deep];
  fx.rx(deliverOp(ex(0), [deep], false, false));
  assert.equal(fx.S.endReason, 'INVALID_MESSAGE');
});
