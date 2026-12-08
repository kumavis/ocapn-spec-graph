// With flushing on, an answer whose promise was shortened ends, for its asker, at a promise on the
// other peer that nobody listens to yet: `settlement` reports it pending at quiescence, although
// every message was delivered. It is not lost: once the application asks (`whenSettled`), the
// engine listens and the answer settles. This test pins both halves on the runtime the harness
// loads, for the workloads in which it happens (hole session-0026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from './sched.ts';
import type { Scenario } from './sched.ts';
import { scenarios, fourVat } from './workloads.ts';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function answersSettleWhenAsked(t: { diagnostic(m: string): void }, sc: Scenario, flush: boolean, runs: number) {
  let pendingRuns = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const W = build(sc, { flush });
    const r = rng(seed);
    const run = () => { for (let n = 0; n < 5000; n++) { const en = W.enabled(sc.app); if (en.length === 0) return; W.do(en[Math.floor(r() * en.length)]!, sc.app); } assert.fail(`${sc.name} seed ${seed}: no quiescence`); };
    run();
    assert.deepEqual(W.doneProblems(sc.msgs), [], `${sc.name} seed ${seed}`);
    const pending: [string, { vat: any }, unknown][] = [];
    for (const [vn, V] of W.vats) for (const [rn, ref] of V.refs) if (rn.startsWith('ans(') && V.vat.settlement(ref).state === 'pending') pending.push([`${vn}:${rn}`, V, ref]);
    if (pending.length > 0) pendingRuns++;
    let fired = 0;
    for (const [, V, ref] of pending) V.vat.whenSettled(ref, () => { fired++; });
    run();
    for (const [name, V, ref] of pending) assert.notEqual(V.vat.settlement(ref).state, 'pending', `${sc.name} seed ${seed}: ${name} still pending after whenSettled`);
    assert.equal(fired, pending.length, `${sc.name} seed ${seed}: settlement callbacks`);
    assert.deepEqual(W.problems, [], `${sc.name} seed ${seed}`);
  }
  t.diagnostic(`${sc.name}, flush ${flush ? 'on' : 'off'}: an answer was pending at quiescence in ${pendingRuns} of ${runs} runs; every one settled once asked`);
  return pendingRuns;
}

for (const sc of [scenarios.pingpong!, scenarios.pingpong3!, fourVat]) {
  test(`${sc.name}, flush on: an answer left pending at quiescence settles once the application asks`, (t) => {
    answersSettleWhenAsked(t, sc, true, 100);
  });
  test(`${sc.name}, flush off: no answer is pending at quiescence`, (t) => {
    assert.equal(answersSettleWhenAsked(t, sc, false, 100), 0);
  });
}
