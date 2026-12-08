// Property checks of the Exporter against the reference model in exporter-model.ts: generated
// deposits and withdrawals from hand-played gifters and receivers, with forged and replayed
// certificates, wrong sessions and keys, reused handoff counts, withdrawals before their deposit,
// claimed gifts and ended sessions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runExporterCase } from './exporter-model.ts';

const SEEDS = 60;

test('PEER-EXP-1, PEER-EXP-2, PEER-EXP-3, PEER-EXP-4, PEER-EXP-5: generated deposits and withdrawals get the answers the model predicts', () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const run = runExporterCase(seed, 40);
    assert.deepStrictEqual(run.observed, run.expected, `seed ${seed}: ${run.actions.join('; ')}`);
  }
});

test('PEER-END-1, PEER-END-2, PEER-EXP-4: generated runs with ended gifter and receiver sessions get the answers the model predicts', () => {
  for (let seed = 1001; seed <= 1000 + SEEDS; seed++) {
    const run = runExporterCase(seed, 60);
    assert.deepStrictEqual(run.observed, run.expected, `seed ${seed}: ${run.actions.join('; ')}`);
  }
});
