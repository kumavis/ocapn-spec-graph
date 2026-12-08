// The old protocol's failure modes, replayed on the runtime the harness loads (by default the
// generated units) with `flush: true` on every session: the object must receive z before w. And the
// converse control: with flush off the same scenarios lose the order on some schedule, which shows
// the harness can see a loss. PR #277's own rule exists only in the transcription's control mode
// (replay/control-pr277.ts, `npm run replay:control`).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runRows, runSchedule, bounceRows, handoffRows, run1, run2, review5, samplePingpong3Pr277, sampleFourVatPr277 } from './schedules.ts';
import type { ScriptResult } from './schedules.ts';
import { scenarios, fourVat } from './workloads.ts';
import { sample, stepLabel, replay } from './sched.ts';
import type { Scenario } from './sched.ts';
import { runtimeLabel } from './load.ts';

const show = (r: ScriptResult) => `${r.title} [flush ${r.flush ? 'on' : 'off'}]: delivered at the schedule's end ${r.atEnd.join(', ') || 'none'}; after quiescence ${r.afterQuiescence.join(', ')}` +
  `${r.notes.length ? `; notes: ${r.notes.join('; ')}` : ''}${r.problems.length ? `; problems: ${r.problems.join(', ')}` : ''}`;

function zBeforeW(r: ScriptResult, object: string) {
  assert.deepEqual(r.afterQuiescence, [`z@${object}`, `w@${object}`], show(r));
  assert.equal(r.lost, undefined, show(r));
  assert.deepEqual(r.problems, [], show(r));
}

test(`runtime under test: ${runtimeLabel}`, () => {});

test('diagram object-on-holders-own-vat (two vats, bounce), flush on: a receives z before w', (t) => {
  const r = runRows('object-on-holders-own-vat', scenarios.bounce!, { flush: true }, bounceRows);
  t.diagnostic(show(r));
  zBeforeW(r, 'a');
});
test('diagram object-on-third-peer (three vats, handoff), flush on: carol receives z before w', (t) => {
  const r = runRows('object-on-third-peer', scenarios.handoff!, { flush: true }, handoffRows);
  t.diagnostic(show(r));
  zBeforeW(r, 'carol');
});
test('REVIEW.md section 5 (four vats; PR #277 loses the order there), flush on: c2 receives z before w', (t) => {
  const r = runRows('REVIEW.md section 5', fourVat, { flush: true }, review5);
  t.diagnostic(show(r));
  zBeforeW(r, 'c2');
});
test('REPLACEMENT-RUN.md (four vats), flush on: c2 receives z before w', (t) => {
  const r = runRows('REPLACEMENT-RUN.md', fourVat, { flush: true }, run1);
  t.diagnostic(show(r));
  zBeforeW(r, 'c2');
});
test('REPLACEMENT-RUN-2.md (four vats, third-party handoff), flush on: c2 receives z before w', (t) => {
  const r = runRows('REPLACEMENT-RUN-2.md', fourVat, { flush: true }, run2);
  t.diagnostic(show(r));
  zBeforeW(r, 'c2');
});
test('sample.log: first violation of PR #277 rule in pingpong3, replayed with flush on: a2 receives z before w', (t) => {
  const r = runSchedule('sample.log pingpong3 PR #277', scenarios.pingpong3!, { flush: true }, samplePingpong3Pr277, false);
  t.diagnostic(show(r));
  zBeforeW(r, 'a2');
});
test('sample.log: first violation of PR #277 rule in the four-vat scenario, replayed with flush on: c2 receives z before w', (t) => {
  const r = runSchedule('sample.log four-vat PR #277', fourVat, { flush: true }, sampleFourVatPr277, false);
  t.diagnostic(show(r));
  zBeforeW(r, 'c2');
});

// ---------- the converse control: with flush off, the harness sees the loss ----------
test('control: the diagram rows with flush off lose the order (two vats and three vats)', (t) => {
  for (const [title, sc, rows, obj] of [['object-on-holders-own-vat', scenarios.bounce!, bounceRows, 'a'], ['object-on-third-peer', scenarios.handoff!, handoffRows, 'carol']] as const) {
    const r = runRows(title, sc, { flush: false }, rows);
    t.diagnostic(show(r));
    assert.ok(r.lost, show(r));
    assert.deepEqual(r.afterQuiescence, [`w@${obj}`, `z@${obj}`], show(r));
  }
});
function lossSomewhere(t: any, sc: Scenario, object: string) {
  const s = sample(sc, { flush: false }, 20000, 7, { stopAtViolation: true, limitMs: 120_000 });
  assert.ok(s.first && s.violations > 0, `no loss in ${s.runs} sampled runs of ${sc.name} with flush off`);
  t.diagnostic(`${sc.name} flush off: order lost after ${s.runs} sampled runs (seed 7): ${s.first!.what}; schedule: ${s.first!.steps.map(stepLabel).join('; ')}`);
  // the same schedule keeps the order with flush on, or is not a schedule there (the engines differ from the first flush on)
  const W = replay(sc, { flush: false }, s.first!.steps);
  assert.ok(W.e2eViolation());
  assert.ok(W.delivered.some((d) => d[0] === object && d[1] === 'w'));
}
test('control: pingpong3 with flush off loses the order on some schedule', (t) => lossSomewhere(t, scenarios.pingpong3!, 'a2'));
test('control: the four-vat scenario with flush off loses the order on some schedule', (t) => lossSomewhere(t, fourVat, 'c2'));
test('control: the PR #277 schedules replayed with flush off', (t) => {
  // informative: with flush off neither schedule is the same behaviour as under PR #277's rule
  for (const [title, sc, s] of [['pingpong3', scenarios.pingpong3!, samplePingpong3Pr277], ['four-vat', fourVat, sampleFourVatPr277]] as const) {
    const r = runSchedule(`sample.log ${title} PR #277`, sc, { flush: false }, s, false);
    t.diagnostic(`${show(r)} -> ${r.lost ? 'order lost' : 'order kept'}`);
  }
});
