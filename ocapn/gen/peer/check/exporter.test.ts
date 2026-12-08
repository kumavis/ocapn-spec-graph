// Exporter: PEER-EXP-1 to PEER-EXP-5 and PEER-END-1, PEER-END-2, against a reference model of
// the gift table, over random deposits, withdrawals and session ends played by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runExporter, WITHDRAW_FAULTS } from './exporter-model.ts';

test('PEER-EXP-1, PEER-EXP-2, PEER-EXP-3, PEER-EXP-4, PEER-EXP-5, PEER-END-1, PEER-END-2: every answer of the bootstrap methods matches the model of the gift table over random runs', () => {
  const seen = new Set<string>();
  let ops = 0;
  const failures: string[] = [];
  for (let seed = 1; seed <= 60; seed++) {
    const r = runExporter(seed, 60);
    ops += r.ops;
    for (const o of r.outcomes) seen.add(o.startsWith('gift ') ? 'gift' : o);
    if (r.mismatches.length > 0) failures.push(`seed ${seed}: ${r.mismatches.slice(0, 3).join('; ')}`);
  }
  assert.deepEqual(failures.slice(0, 5), [], `${failures.length} seeds disagree with the model`);
  // The generator reaches every answer the requirements name.
  const want = ['void', 'gift', 'pending', 'broken gifter session ended', 'broken bad deposit-gift arguments', 'broken gift id in use',
    'broken bad withdraw-gift arguments', 'broken unknown bootstrap method', 'broken handoff count reused', 'broken gift already claimed',
    ...WITHDRAW_FAULTS.map((f) => `broken ${f}`)];
  assert.deepEqual(want.filter((w) => !seen.has(w)), [], `answers never generated (${ops} operations)`);
});
