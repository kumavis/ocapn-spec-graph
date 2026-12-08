// Scaling checks (NQ-1 of the non-quadratic constraint, PEER-NQ-1, with the cases PEER-NQ-2 names):
// CPU time at n and 8n, after a warm-up, minimum of 5 runs per size; the ratio must stay below 24.
// A failing comparison is repeated 3 times before it is reported; each run has a time budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { depositsThenWithdrawals, givesThenDialOpened, requestsThenDialFailed } from './scenarios.ts';
import type { Scenario } from './scenarios.ts';

const RATIO = 24;
const BUDGET_US = 20_000_000; // one run at 8n may not take more than 20 s of CPU

function cpu(f: () => void): number {
  const t = process.cpuUsage();
  f();
  const d = process.cpuUsage(t);
  return d.user + d.system;
}
function minTime(s: Scenario, n: number): number {
  let best = Infinity;
  for (let i = 0; i < 6; i++) {
    const inst = s(n);
    const t = cpu(() => inst.run());
    inst.verify();
    if (t > BUDGET_US) assert.fail(`one run at n=${n} took ${t} us of CPU, over the budget`);
    if (i > 0) best = Math.min(best, t); // the first run is the warm-up
  }
  return best;
}
function scales(s: Scenario, n: number): void {
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const t1 = Math.max(minTime(s, n), 1);
    const t8 = minTime(s, 8 * n);
    if (t8 / t1 < RATIO) return;
    last = `n=${n}: ${t1} us, 8n: ${t8} us, ratio ${(t8 / t1).toFixed(1)}`;
  }
  assert.fail(`time at 8n over time at n is not below ${RATIO}: ${last}`);
}
test('NQ-1, PEER-NQ-1, PEER-NQ-2: n deposits then n withdrawals of distinct gifts between one gifter and one receiving session scale at n versus 8n', () => {
  scales(depositsThenWithdrawals(), 100);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n gives received on one session for one exporter reached by one dial, then the dial opened, scale at n versus 8n', () => {
  scales(givesThenDialOpened(), 100);
});

test('NQ-1, PEER-NQ-1, PEER-NQ-2: n requests waiting on one dial, then the dial failed, scale at n versus 8n', () => {
  scales(requestsThenDialFailed(), 1000);
});
