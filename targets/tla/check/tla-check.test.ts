// Running a tla unit's checks with TLC: outcomes, expectations, errors, traces and their
// diagrams, timeouts and process hygiene. Needs Java; the jar is fetched once (tla-fixture.ts).
import './host.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadSpec } from '../../../workflow/tools/specgraph.ts';
import { runTlaChecks, type TlaCheckResult } from '../tla.ts';
import { type Fixture, processesIn, projectConfig, settled } from '../../../workflow/tools/check/fixture.ts';
import { CHAN_REORDER_CFG, TICK_FILES, makeTlaFixture, needsTlc } from './tla-fixture.ts';

async function withTla(fn: (f: Fixture) => void | Promise<void>, files: Record<string, string> = {}): Promise<void> {
  const f = await makeTlaFixture(files);
  try {
    await fn(f);
    assert.deepEqual(await settled(f.root), [], 'no java (or other) process outlives the run');
  } finally {
    f.cleanup();
  }
}

const details = (f: Fixture, id: string): Map<string, TlaCheckResult> => {
  const run = runTlaChecks(loadSpec(f.root), id);
  // narrow: the details of a tla run are TlaCheckResult records
  return new Map((run.tests.details as unknown as TlaCheckResult[]).map((d) => [d.name, d]));
};

test('tla check: the fixture passes; the report gives every cfg and property with its statistics and bound; witnesses are saved with diagrams', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    const t0 = Date.now();
    const r = f.run('check', 'chan');
    const ms = Date.now() - t0;
    process.stderr.write(`# tla check: one check of the fixture unit (3 cfgs, 2 modules) took ${ms} ms\n`);
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, / {2}pass {3}tests {5}tlc {12}5\/5 checks passed, 0 failed; TLC 2\.19\n/);
    const lines = r.stdout.split('\n');
    const at = lines.findIndex((l) => l.includes('cfg ChanProps  (bound: N = 3 messages, no reordering)'));
    assert.ok(at > 0, r.stdout);
    assert.match(lines[at + 1] ?? '', /^ {11}pass {2}Fifo {28}holds; 22 states, 22 distinct, depth 7, \d+\.\d s$/);
    assert.match(lines[at + 2] ?? '', /^ {11}pass {2}TypeOK {26}holds; 22 states, 22 distinct, depth 7, \d+\.\d s$/);
    assert.match(r.stdout, /cfg ChanProps\.end {2}\(bound: N = 2 messages\)\n {11}pass {2}TypeOK .*\n {11}pass {2}deadlock \(expected\) +expected deadlock reached; .*; traces\/ChanProps\.end\.deadlock\.json \(\+ \.svg\)\n/);
    assert.match(r.stdout, /cfg ChanProps\.reorder {2}\(bound: N = 2 messages, reordering allowed\)\n {11}pass {2}InOrder \(expected violation\) +expected violation found; \d+ states, \d+ distinct, depth 4, .*; traces\/ChanProps\.reorder\.InOrder\.json \(\+ \.svg\)\n/);
    const trace = JSON.parse(f.read('gen/chan/traces/ChanProps.reorder.InOrder.json'));
    assert.deepEqual(trace.map((s: { action: string | null }) => s.action), [null, 'Send', 'Send', 'Deliver']);
    assert.deepEqual(trace[3].vars.got, [2], 'message 2 received first');
    assert.deepEqual(Object.keys(trace[3].vars), ['chan', 'got', 'history', 'sent']);
    assert.deepEqual(trace[3].vars.history[2], { type: 'deliver', proc: 'b', peer: 'a', msg: 2, label: 'm2' });
    const svg = f.read('gen/chan/traces/ChanProps.reorder.InOrder.svg');
    assert.match(svg, /<title>chan · ChanProps\.reorder — InOrder: counterexample found \(expected: a reachability witness\)<\/title>/);
    assert.match(svg, /<line class="over" /, 'm1, overtaken by m2, in its own colour');
    // --json carries a record per check
    const j = JSON.parse(f.run('--json', 'check', 'chan').stdout);
    const d = j.units[0].tests.details;
    assert.deepEqual(d.map((x: TlaCheckResult) => [x.name, x.outcome, x.bound !== null]), [
      ['ChanProps: Fifo', 'pass', true],
      ['ChanProps: TypeOK', 'pass', true],
      ['ChanProps.end: TypeOK', 'pass', true],
      ['ChanProps.end: deadlock', 'pass', true],
      ['ChanProps.reorder: InOrder', 'pass', true],
    ]);
  });
});

test('tla check: an unexpected counterexample, an expected one TLC does not find, and an unexpected deadlock fail as assertion failures', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    f.write('gen/chan/check/ChanProps.reorder.cfg', CHAN_REORDER_CFG.replace('\\* expect: violation InOrder\n', ''));
    f.write('gen/chan/check/ChanProps.fifo.cfg', CHAN_REORDER_CFG.replace('Reorder = TRUE', 'Reorder = FALSE'));
    f.edit('gen/chan/check/ChanProps.cfg', 'INVARIANT TypeOK', 'INVARIANT TypeOK\nCHECK_DEADLOCK TRUE');
    const run = runTlaChecks(loadSpec(f.root), 'chan');
    assert.equal(run.tests.ok, false);
    assert.match(run.tests.message, /^4\/7 checks passed, 3 failed; TLC 2\.19$/);
    assert.deepEqual(run.failures, [
      { name: 'ChanProps: deadlock', file: 'gen/chan/check/ChanProps.cfg', ids: [], assertion: true, error: '' },
      { name: 'ChanProps.fifo: InOrder', file: 'gen/chan/check/ChanProps.fifo.cfg', ids: ['CHAN-REORD-1'], assertion: true, error: '' },
      { name: 'ChanProps.reorder: InOrder', file: 'gen/chan/check/ChanProps.reorder.cfg', ids: ['CHAN-REORD-1'], assertion: true, error: '' },
    ]);
    const d = new Map(((run.tests.details ?? []) as unknown as TlaCheckResult[]).map((x) => [x.name, x]));
    assert.equal(d.get('ChanProps.fifo: InOrder')?.detail, 'expected a counterexample to InOrder; TLC found none within the bound');
    assert.equal(d.get('ChanProps.fifo: InOrder')?.trace, null);
    assert.equal(d.get('ChanProps.reorder: InOrder')?.detail, 'violated');
    assert.equal(d.get('ChanProps.reorder: InOrder')?.trace, 'traces/ChanProps.reorder.InOrder.json');
    assert.equal(d.get('ChanProps: deadlock')?.detail, 'deadlock reached');
    assert.equal(d.get('ChanProps: Fifo')?.outcome, 'pass', 'the properties are checked again with deadlock off');
    assert.equal(d.get('ChanProps: TypeOK')?.outcome, 'pass');
    assert.match(run.tests.output, /^not ok \d+ - ChanProps: deadlock\n# violated: deadlock reached$/m);
    assert.ok(f.exists('gen/chan/traces/ChanProps.deadlock.json') && f.exists('gen/chan/traces/ChanProps.deadlock.svg'));
    assert.ok(f.exists('gen/chan/traces/ChanProps.end.deadlock.json'), 'the expected deadlock is evidence too');
  }, {});
});

test('tla check: a model or a property module that does not parse makes its checks errored, not failed', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    f.edit('gen/chan/check/ChanProps.tla', 'InOrder == ', 'InOrder == got[');
    let run = runTlaChecks(loadSpec(f.root), 'chan');
    assert.equal(run.tests.pass, 0);
    assert.ok(run.failures.length === 5 && run.failures.every((x) => !x.assertion));
    assert.match(run.failures[0]?.error ?? '', /^check\/ChanProps\.tla does not parse: /);
    f.edit('gen/chan/check/ChanProps.tla', 'InOrder == got[', 'InOrder == ');
    f.edit('gen/chan/Chan.tla', 'Next == Send', 'Next == Sendd');
    run = runTlaChecks(loadSpec(f.root), 'chan');
    assert.ok(run.failures.length === 5 && run.failures.every((x) => !x.assertion));
    assert.equal(run.failures[0]?.error, "Chan.tla does not parse: Unknown operator: `Sendd'. (line 29, col 9 to line 29, col 13 of module Chan)");
    assert.match(f.run('check', 'chan').stdout, / {11}ERROR Fifo {28}Chan\.tla does not parse: Unknown operator/);
  });
});

test('tla check: a cfg\'s string constants reach TLC as written, even when they look like comments or keywords', { skip: await needsTlc() }, async () => {
  // Mode decides both properties: blanked or cut, ModeKnown fails in both cfgs and the
  // expected counterexample to ModeOrder is never found.
  const cfg = (mode: string, expect: boolean): string => `\\* bound: N = 2 messages, reordering allowed, Mode = ${mode}
${expect ? '\\* expect: violation ModeOrder\n' : ''}CONSTANTS
  N = 2
  Reorder = TRUE
  Mode = "${mode}" (* the mode, a string *)
SPECIFICATION Spec
INVARIANT ModeKnown ModeOrder
`;
  await withTla((f) => {
    const d = details(f, 'chan');
    assert.deepEqual([...d.values()].filter((x) => x.cfg.startsWith('ChanMode')).map((x) => [x.name, x.outcome, x.detail]), [
      ['ChanMode.fifo: ModeKnown', 'pass', 'holds'],
      ['ChanMode.fifo: ModeOrder', 'pass', 'expected violation found'],
      ['ChanMode.lax: ModeKnown', 'pass', 'holds'],
      ['ChanMode.lax: ModeOrder', 'pass', 'holds'],
    ]);
  }, {
    'gen/chan/check/ChanMode.tla': `---- MODULE ChanMode ----
EXTENDS Chan
CONSTANT Mode

\\* check: CHAN-FIFO-1
ModeKnown == Mode \\in {"fifo", "INVARIANT (* lax"}

\\* check: CHAN-REORD-1
ModeOrder == Mode = "fifo" => \\A k \\in 1..Len(got) : got[k] = k
====
`,
    'gen/chan/check/ChanMode.fifo.cfg': cfg('fifo', true),
    'gen/chan/check/ChanMode.lax.cfg': cfg('INVARIANT (* lax', false),
  });
});

test('tla check: temporal properties are told apart by running them alone; a lasso trace; an expected deadlock that is never reached', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    f.write('gen/tick/check/TickProps.nodead.cfg', '\\* bound: M = 2\n\\* expect: deadlock\n\\* check: TICK-STEP-1\nCONSTANT M = 2\nSPECIFICATION Spec\nINVARIANT InRange\n');
    const d = details(f, 'tick');
    assert.deepEqual([...d.values()].map((x) => [x.name, x.outcome, x.detail]), [
      ['TickProps: InRange', 'pass', 'holds'],
      ['TickProps: Returns', 'pass', 'holds'],
      ['TickProps.nodead: InRange', 'pass', 'holds'],
      ['TickProps.nodead: deadlock', 'violated', 'expected a deadlock; TLC reached none within the bound'],
      ['TickProps.temporal: Returns', 'pass', 'holds'],
      ['TickProps.temporal: Reaches5', 'pass', 'expected violation found'],
    ]);
    const trace = JSON.parse(f.read('gen/tick/traces/TickProps.temporal.Reaches5.json'));
    const last = trace[trace.length - 1];
    assert.equal(typeof last.backTo, 'number', 'a lasso: the last state returns to an earlier one');
    assert.deepEqual(last.vars, trace[last.backTo].vars);
    assert.ok(!f.exists('gen/tick/traces/TickProps.temporal.Reaches5.svg'), 'no history variable, no diagram');
    assert.equal(loadSpec(f.root).errors.length, 0);
  }, TICK_FILES);
});

test('tla check: a TLC run that exceeds its time is killed with its process group; its checks are errored', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    f.rm('gen/tick/check/TickProps.cfg');
    f.rm('gen/tick/check/TickProps.temporal.cfg');
    f.write('gen/tick/check/TickProps.grow.cfg', '\\* bound: none (Unbounded never stops)\nCONSTANT M = 3\nSPECIFICATION Unbounded\nINVARIANT NonNegative\n');
    f.write('spec/config.json', projectConfig({ tla: { timeoutSeconds: 3 } }));
    const t0 = Date.now();
    const run = runTlaChecks(loadSpec(f.root), 'tick');
    assert.ok(Date.now() - t0 < 30 * 1000);
    assert.deepEqual(run.failures, [{ name: 'TickProps.grow: NonNegative', file: 'gen/tick/check/TickProps.grow.cfg', ids: ['TICK-GROW-1'], assertion: false, error: "timed out after 3 s (TLC's process group was killed)" }]);
    assert.deepEqual(processesIn(f.root), [], 'the java process is gone as soon as the run returns');
  }, TICK_FILES);
});
