// Property checks: random scenarios with two or three sessions on one vat, played
// against the unit and against the reference model (model.ts); every observable
// event (operations per session in order, turns enqueued, handler, fetch, hook and
// callback calls with their arguments, thrown codes, states, final settlements)
// must agree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { unitEngine, modelEngine } from './engine.ts';
import { makeScenario, playSafe } from './scenario.ts';
import type { Scenario, TraceEvent } from './scenario.ts';

function agree(sc: Scenario): void {
  const got = playSafe(unitEngine, sc);
  const want = playSafe(modelEngine, sc);
  if (isDeepStrictEqual(got, want)) return;
  let i = 0;
  while (i < got.length && i < want.length && isDeepStrictEqual(got[i], want[i])) i++;
  const window = (t: readonly TraceEvent[]): readonly TraceEvent[] => t.slice(Math.max(0, i - 6), i + 3);
  assert.deepStrictEqual(window(got), window(want),
    `seed ${String(sc.seed)} (hooks ${sc.hooks}): unit and model diverge at event ${String(i)}`);
  assert.equal(got.length, want.length, `seed ${String(sc.seed)}: trace lengths differ`);
}

function seeds(from: number, count: number, keep: (sc: Scenario) => boolean): Scenario[] {
  const out: Scenario[] = [];
  for (let s = from; out.length < count && s < from + count * 20; s++) {
    const sc = makeScenario(s);
    if (keep(sc)) out.push(sc);
  }
  return out;
}

test('SES-OUT-1, SES-RTE-1, SES-RTE-2, SES-RTE-3, SES-TURN-1, SES-PRM-1, SES-NOT-1: random scenarios without hooks agree with the model', () => {
  for (const sc of seeds(1, 400, (s) => s.hooks === 'none')) agree(sc);
});

test('SES-HOOK-1, SES-HOOK-2, SES-EXP-3: random scenarios with declining hooks agree with the model', () => {
  for (const sc of seeds(1000, 250, (s) => s.hooks === 'decline')) agree(sc);
});

test('SES-HOOK-1, SES-HOOK-2, SES-HOOK-3, SES-VAL-3: random scenarios with answering hooks agree with the model', () => {
  for (const sc of seeds(2000, 400, (s) => s.hooks === 'answer')) agree(sc);
});

test('SES-END-3, SES-TURN-2, SES-GC-2, SES-IMP-3, SES-REL-1: long random scenarios agree with the model', () => {
  for (let s = 5000; s < 5100; s++) agree(makeScenario(s, 400));
});
