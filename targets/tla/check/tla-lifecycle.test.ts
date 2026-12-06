// A tla unit through the lock forms: full lock, hand edits, constraint changes and recheck,
// stale-body, plan, redfirst (captured, not captured, errored), lock --selective and
// lock --clarification. Needs Java; the jar is fetched once (tla-fixture.ts).
import './host.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readLock } from '../../../workflow/tools/specgraph.ts';
import { type Fixture, otherWarnings, settled } from '../../ts/check/fixture.ts';
import { makeTlaFixture, needsTlc } from './tla-fixture.ts';

async function withTla(fn: (f: Fixture) => void | Promise<void>): Promise<void> {
  const f = await makeTlaFixture();
  try {
    await fn(f);
    assert.deepEqual(await settled(f.root), []);
  } finally {
    f.cleanup();
  }
}

const statusOf = (f: Fixture, id: string): string => {
  const s = JSON.parse(f.run('status', '--json').stdout);
  return s.nodes.find((n: { id: string }) => n.id === id).status;
};

test('tla lifecycle: lock, evidence outside the lock, hand edits, constraints scoped by target, recheck', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    let r = f.run('lock', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^locked gen\/chan\/ \(5 files, 5 tests passed; full lock\)\n$/);
    assert.equal(otherWarnings(r.stderr), '', 'no warning about mutation or comparison evidence for a tla unit');
    const lock = readLock(f.root, 'chan');
    assert.ok(lock !== null && lock !== 'invalid');
    assert.deepEqual(Object.keys(lock.files), ['Chan.tla', 'check/ChanProps.cfg', 'check/ChanProps.end.cfg', 'check/ChanProps.reorder.cfg', 'check/ChanProps.tla']);
    assert.deepEqual(Object.keys(lock.constraints), ['tla'], 'only the constraints for target tla');
    assert.ok(f.exists('gen/chan/traces/ChanProps.reorder.InOrder.json'));
    assert.equal(f.run('lock', 'alpha').code, 0);
    const alpha = readLock(f.root, 'alpha');
    assert.ok(alpha !== null && alpha !== 'invalid');
    assert.deepEqual(Object.keys(alpha.constraints), ['boundaries', 'deterministic', 'no-deps', 'non-quadratic', 'traceability', 'typescript'], 'and a ts unit records none of the tla constraint');
    // evidence is not code: editing a trace is no hand edit
    f.write('gen/chan/traces/ChanProps.reorder.InOrder.json', '[]\n');
    assert.equal(statusOf(f, 'chan'), 'fresh');
    assert.doesNotMatch(f.run('status').stdout, /files differ from lock/);
    // the model is
    f.edit('gen/chan/Chan.tla', 'Spec == Init', 'Spec ==  Init');
    r = f.run('check', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, / {2}FAIL {3}HAND-EDIT -\s+files differ from lock\.json .*\n\s+gen\/chan\/Chan\.tla {2}modified/);
    f.edit('gen/chan/Chan.tla', 'Spec ==  Init', 'Spec == Init');
    // a TS constraint changes: the ts units are rechecked, the tla unit is not
    f.edit('spec/constraints/typescript.md', '# TypeScript', '# TypeScript\n\nOne more sentence.');
    assert.deepEqual([statusOf(f, 'alpha'), statusOf(f, 'chan')], ['recheck', 'fresh']);
    assert.equal(f.run('recheck', 'alpha').code, 0);
    // the tla constraint changes: only the tla unit
    f.edit('spec/constraints/tla.md', '# TLA+ models', '# TLA+ models\n\nOne more sentence.');
    assert.deepEqual([statusOf(f, 'alpha'), statusOf(f, 'chan')], ['fresh', 'recheck']);
    assert.match(f.run('status').stdout, /chan +recheck +constraint tla changed since lock/);
    r = f.run('recheck');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^rechecked gen\/chan\/ \(tla changed; 5 tests passed\): constraint hashes in lock\.json updated\n$/);
    assert.equal(statusOf(f, 'chan'), 'fresh');
  });
});

test('tla lifecycle: stale-body, plan, redfirst and lock --selective, lock --clarification, errored red-first checks', { skip: await needsTlc() }, async () => {
  await withTla((f) => {
    assert.equal(f.run('lock', 'chan').code, 0);
    // A behaviour change: at most two messages in flight.
    f.edit('spec/nodes/chan.md', 'one per Send step.', 'one per Send step, never more than 2 in flight.');
    assert.equal(statusOf(f, 'chan'), 'stale-body');
    let r = f.run('plan', 'chan');
    assert.match(r.stdout, /requirements changed: CHAN-SEND-1\n/);
    assert.match(r.stdout, /checks to regenerate \(3\):\n {4}gen\/chan\/check\/ChanProps\.end\.cfg:3 {2}ChanProps\.end: deadlock\n {4}gen\/chan\/check\/ChanProps\.tla:8 {2}ChanProps\.end: TypeOK\n {4}gen\/chan\/check\/ChanProps\.tla:8 {2}ChanProps: TypeOK\n/);
    assert.match(r.stdout, /code to re-check \(1\):\n {4}gen\/chan\/Chan\.tla:14 {2}req: CHAN-SEND-1\n/);
    assert.match(r.stdout, /verdict: selective path available/);
    // the checks are regenerated first; the old model has three in flight
    f.edit('gen/chan/check/ChanProps.tla', '          /\\ Len(chan) + Len(got) = sent', '          /\\ Len(chan) + Len(got) = sent\n          /\\ Len(chan) <= 2');
    r = f.run('redfirst', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^redfirst chan: 4\/5 checks passed, 1 failed; TLC 2\.19 on the old code; changed: CHAN-SEND-1\n {2}FAIL {2}ChanProps: TypeOK {2}\(gen\/chan\/check\/ChanProps\.cfg\)\n/);
    assert.match(r.stdout, /verdict: captured — CHAN-SEND-1 is captured by failing tests/);
    const rf = JSON.parse(f.read('gen/chan/redfirst.json'));
    assert.deepEqual(rf.failing, [{ name: 'ChanProps: TypeOK', file: 'gen/chan/check/ChanProps.cfg', ids: ['CHAN-DLV-1', 'CHAN-SEND-1'] }]);
    assert.deepEqual(rf.errored, []);
    // the model is patched
    f.edit('gen/chan/Chan.tla', 'Send == /\\ sent < N', 'Send == /\\ sent < N /\\ Len(chan) < 2');
    r = f.run('lock', '--selective', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^mutation of the changed lines: mutate is not yet supported for target tla; this selective lock rests on the red-first evidence and the full check\nlocked gen\/chan\/ \(5 files, 5 tests passed; selective patch 1 since the last full lock\)\n {2}requirements changed since the last full lock: CHAN-SEND-1 \(1 of 5\)\n {2}removed gen\/chan\/redfirst\.json\n$/);
    assert.equal(statusOf(f, 'chan'), 'fresh');
    // A clarification: the wording changes, the behaviour does not.
    f.edit('spec/nodes/chan.md', 'Every send and delivery is recorded in history.', 'Every send and every delivery is recorded in history.');
    r = f.run('redfirst', 'chan');
    assert.match(r.stdout, /verdict: not captured/);
    r = f.run('lock', '--clarification', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /clarification; generation unchanged: 1 selective patch since the last full lock/);
    // Errored red-first checks: a regenerated property module that does not parse.
    f.edit('spec/nodes/chan.md', 'any message in flight.', 'any message in flight (the oldest included).');
    f.edit('gen/chan/check/ChanProps.tla', 'TypeOK == ', 'TypeOK == (');
    r = f.run('redfirst', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /errored — failed without reaching an assertion:\n {2}ERROR {2}ChanProps: Fifo {2}\(gen\/chan\/check\/ChanProps\.cfg\)\n {9}check\/ChanProps\.tla does not parse: /);
    assert.match(r.stdout, /verdict: errored checks — 5 tests failed without reaching an assertion/);
    r = f.run('lock', '--selective', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /the red-first run was 'errored checks', not 'captured'/);
  });
});
