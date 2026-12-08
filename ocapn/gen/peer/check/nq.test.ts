// Resources: NQ-1 (constraint non-quadratic), PEER-NQ-1, PEER-NQ-2. Each scenario of PEER-NQ-2 is
// timed (CPU time) at n and 8n; the ratio must stay below 24. Inputs that the test signs are built
// before the timed part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { depositsThenWithdrawals, givesThenDial, requestsThenFail } from './nq-scenarios.ts';

const RATIO = 24;
const BUDGET_MS = 20000;

function cpu(f: () => void): number {
  const t = process.cpuUsage();
  f();
  const u = process.cpuUsage(t);
  return (u.user + u.system) / 1000;
}
/** The smallest of three timings of a fresh scenario of size n (setup excluded). */
function measure(build: (n: number) => () => void, n: number): number {
  let best = Infinity;
  for (let i = 0; i < 3; i++) {
    const run = build(n);
    best = Math.min(best, cpu(run));
    if (best > BUDGET_MS) break;
  }
  return best;
}
function scaling(name: string, build: (n: number) => () => void, n: number): void {
  measure(build, Math.max(4, n >> 3)); // warm-up
  const t1 = measure(build, n);
  const t8 = measure(build, 8 * n);
  assert.ok(t8 < BUDGET_MS, `${name}: ${t8.toFixed(0)} ms at ${8 * n} exceeds the budget`);
  const ratio = t8 / Math.max(t1, 0.5);
  assert.ok(ratio < RATIO, `${name}: ${t1.toFixed(1)} ms at ${n}, ${t8.toFixed(1)} ms at ${8 * n}: ratio ${ratio.toFixed(1)}`);
}

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n deposits then n withdrawals of distinct gifts between one gifter and one receiving session scale at n and 8n', () => {
  scaling('deposits and withdrawals', depositsThenWithdrawals, 100);
});
test('NQ-1, PEER-NQ-1, PEER-NQ-2: n handoff gives on one session for one exporter behind one dial, then the dial opened, scale at n and 8n', () => {
  scaling('gives then dial', givesThenDial, 100);
});
test('NQ-1, PEER-NQ-1, PEER-NQ-2: n requests waiting on one dial, then the dial failed, scale at n and 8n', () => {
  scaling('requests then failure', requestsThenFail, 3000);
});
