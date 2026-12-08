// Property checks: random scenarios (fixed seeds) played against the unit and
// against the reference model (model.ts), plus properties that need no model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { opToSyrup } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { randomScenario, runScenario, unitImpl, modelImpl, randomData, Rand } from './scenarios.ts';
import type { Outcome } from './scenarios.ts';
import { established, deliver, dE, dIO, sym, bytes, gcE } from './helpers.ts';

const SEEDS = 400;
const LENGTH = 40;

function firstDifference(a: Outcome, b: Outcome): string {
  const n = Math.max(a.trace.length, b.trace.length);
  for (let i = 0; i < n; i++) {
    if (!isDeepStrictEqual(a.trace[i], b.trace[i])) return `step ${i}: unit ${fmt(a.trace[i])} model ${fmt(b.trace[i])}`;
  }
  return `state/endReason: unit ${a.state}/${String(a.endReason)} model ${b.state}/${String(b.endReason)}`;
}

function fmt(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : typeof v === 'symbol' ? `sym:${Symbol.keyFor(v) ?? ''}` : v instanceof Uint8Array ? Array.from(v) : v)) ?? 'undefined';
}

test('SES-DLV-1, SES-DLV-2, SES-RTE-1, SES-PRM-1, SES-NOT-1, SES-IMP-3, SES-EXP-1, SES-GC-1, SES-SND-2, SES-SET-1, SES-END-3, SES-OUT-1: random scenarios behave as the reference model', () => {
  let failures = 0;
  const messages: string[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const steps = randomScenario(seed, LENGTH);
    const unit = runScenario(unitImpl, steps);
    const model = runScenario(modelImpl, steps);
    if (!isDeepStrictEqual(unit, model)) {
      failures++;
      if (messages.length < 3) messages.push(`seed ${seed}: ${firstDifference(unit, model)}`);
    }
  }
  assert.equal(failures, 0, `${failures} of ${SEEDS} scenarios differ from the model:\n${messages.join('\n')}`);
});

function opsOf(o: Outcome): Op[] {
  const ops: Op[] = [];
  for (const evs of o.trace) {
    if (!Array.isArray(evs)) continue;
    for (const e of evs) {
      if (Array.isArray(e) && e[0] === 'out') ops.push(e[1]);
    }
  }
  return ops;
}

test('SES-OUT-1: every operation emitted in random scenarios is a typed Op that opToSyrup accepts', () => {
  for (let seed = 1; seed <= SEEDS / 4; seed++) {
    const out = opsOf(runScenario(unitImpl, randomScenario(seed, LENGTH)));
    for (const op of out) assert.doesNotThrow(() => opToSyrup(op), `seed ${seed}: ${fmt(op)}`);
  }
});

const ENGINE_TEXTS = new Set([
  'handler failed', 'unknown swiss number', 'bad fetch arguments', 'unknown bootstrap method', 'bad resolver message',
  'not a reference', 'released reference', 'unpassable value', 'promise cycle', 'unsupported operation',
  // end reasons used by the scenarios: aborts, faults, disconnected
  'app-abort', 'peer-abort', 'disconnected', 'INVALID_MESSAGE', 'UNEXPECTED_START', 'UNSUPPORTED_FLUSH', 'UNKNOWN_EXPORT',
  'UNKNOWN_ANSWER', 'ANSWER_IN_USE', 'IMPORT_KIND', 'GC_UNKNOWN_EXPORT', 'GC_DELTA', 'GC_UNKNOWN_ANSWER',
]);

function errorTexts(v: unknown, acc: string[], depth = 0): void {
  if (depth > 30 || typeof v !== 'object' || v === null || v instanceof Uint8Array) return;
  if (!Array.isArray(v) && Reflect.get(v, 'kind') === 'record' && Reflect.get(v, 'label') === Symbol.for('desc:error')) {
    const f: unknown = Reflect.get(v, 'fields');
    if (Array.isArray(f)) acc.push(String(f[0]));
  }
  for (const k of Array.isArray(v) ? v : Object.values(v)) errorTexts(k, acc, depth + 1);
}

test('SES-OUT-2: the engine generates no break reason other than those the requirements name', () => {
  // the scenarios never send a desc:error record, so every one seen was made by the engine
  for (let seed = 1; seed <= SEEDS / 4; seed++) {
    const o = runScenario(unitImpl, randomScenario(seed, LENGTH));
    const texts: string[] = [];
    for (const op of opsOf(o)) if (op.type === 'op:deliver') errorTexts(op.args, texts);
    for (const t of texts) assert.ok(ENGINE_TEXTS.has(t), `seed ${seed}: unexpected break reason text ${t}`);
  }
});

test('DET-1, SES-OUT-1: the same scenario played twice gives the same outcome', () => {
  for (let seed = 1; seed <= SEEDS / 4; seed++) {
    const steps = randomScenario(seed, LENGTH);
    assert.ok(isDeepStrictEqual(runScenario(unitImpl, steps), runScenario(unitImpl, steps)), `seed ${seed}`);
  }
});

test('SES-VAL-2, SES-VAL-3: values without descriptors come back unchanged through echo', () => {
  const r = new Rand(7);
  const h = established();
  h.rx(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(0)));
  h.run();
  h.take();
  for (let i = 0; i < 300; i++) {
    const args: SyrupValue[] = Array.from({ length: r.int(5) }, () => randomData(r, 4, false));
    h.rx(deliver(dE(1), args, false, dIO(5)));
    h.run();
    assert.deepStrictEqual(h.take(), [deliver(dE(5), [sym('fulfill'), args], false, false), gcE([5], [1])], `case ${i}`);
  }
});
