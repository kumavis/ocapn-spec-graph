// Running a lean unit's checks with Lean: what passes, what is not proved, what is errored, the
// report, prove-lean, lock and staleness, and process hygiene. Needs a Lean toolchain
// (lean-fixture.ts says where it is looked for); skipped with a message without one.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import test from 'node:test';
import { loadSpec } from '../../../workflow/tools/specgraph.ts';
import { type Fixture, settled } from '../../../workflow/tools/check/fixture.ts';
import { listFiles } from '../host.ts';
import { type StatementResult, runLean } from '../run.ts';
import { FIFO_DECISION, makeLeanFixture, needsLean } from './lean-fixture.ts';

async function withLean(fn: (f: Fixture) => void, files: Record<string, string> = {}): Promise<void> {
  const f = makeLeanFixture(files);
  try {
    fn(f);
    assert.deepEqual(await settled(f.root), [], 'no lean process outlives the run');
  } finally {
    f.cleanup();
  }
}

const outcomes = (f: Fixture): Record<string, [StatementResult['outcome'], string]> => {
  const run = runLean(loadSpec(f.root), 'chan', { audit: true });
  assert.equal(run.stopped, null, run.stopped ?? '');
  return Object.fromEntries(run.statements.map((s) => [s.name, [s.outcome, s.detail]]));
};

const skip = needsLean();

test('lean check: the fixture is proved; the report gives each statement with its theorem, axioms and source, and the restrictions', { skip }, async () => {
  await withLean((f) => {
    const t0 = Date.now();
    const r = f.run('check', 'chan');
    process.stderr.write(`# lean check: one check of the fixture unit (3 files, 3 statements) took ${Date.now() - t0} ms\n`);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, / {2}pass {3}tests {5}lean {11}3\/3 statements proved, 0 failed; Lean 4\.37\.0\n/);
    assert.match(r.stdout, /pass {2}Chan\.InOrder {2}\[CHAN-FIFO-1, CHAN-NOREORD-1\] {2}gen\/chan\/check\/Order\.lean:6\n +proved by Chan\.inOrder; axioms: propext\n +\| -- check: CHAN-FIFO-1, CHAN-NOREORD-1\n +\| def InOrder : Prop := ∀ s, Reachable false s → s\.got \+\+ s\.queue = List\.range s\.sent\n/);
    assert.match(r.stdout, /pass {2}Chan\.ReorderBreaksOrder {2}\[CHAN-FIFO-1\] \(without CHAN-NOREORD-1\)/);
    assert.match(r.stdout, /Restrictions \(where the proved guarantees are narrowed; each needs the owner's sign-off\):\n +CHAN-NOREORD-1 {2}The guarantees are stated for a channel that does not reorder; with reordering, a deliver step may take any message in flight\.\n +awaiting the owner's sign-off: fifo-only \(needs-owner\)\n +broader failure: Chan\.ReorderBreaksOrder, proved by Chan\.reorderBreaksOrder\n/);
    assert.match(r.stdout, /warning: spec\/nodes\/chan\.md:\d+: restriction CHAN-NOREORD-1: awaiting the owner's sign-off: fifo-only \(needs-owner\)/);
    const j = JSON.parse(f.run('--json', 'check', 'chan').stdout);
    const d = j.units[0].tests.details as StatementResult[];
    assert.deepEqual(d.map((x) => [x.name, x.outcome, x.theorem, x.axioms]), [
      ['Chan.InOrder', 'pass', 'Chan.inOrder', ['propext']],
      ['Chan.CanDeliverTwo', 'pass', 'Chan.canDeliverTwo', []],
      ['Chan.ReorderBreaksOrder', 'pass', 'Chan.reorderBreaksOrder', []],
    ]);
  });
});

test('lean check: a statement with no theorem fails as not proved; so does one whose only theorem proves something else', { skip }, async () => {
  await withLean((f) => {
    // no theorem at all
    f.edit('gen/chan/proofs/Order.lean', '-- proves: CHAN-REACH-1\ntheorem canDeliverTwo : CanDeliverTwo :=', 'theorem canDeliverTwo : ∃ s, Reachable false s ∧ s.got = [0, 1] :=');
    let o = outcomes(f);
    assert.deepEqual(o['Chan.CanDeliverTwo'], ['not-proved', 'not proved: no theorem of proofs/ has type exactly Chan.CanDeliverTwo']);
    assert.equal(o['Chan.InOrder']?.[0], 'pass');
    const r = f.run('check', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}tests {5}lean {11}2\/3 statements proved, 1 failed; Lean 4\.37\.0/);
    // a weaker statement, defined in proofs/ and proved: it does not satisfy the check
    f.edit('gen/chan/proofs/Order.lean', 'theorem canDeliverTwo : ∃ s, Reachable false s ∧ s.got = [0, 1] :=\n  ⟨_, .step (.step (.step (.step .init (.send _)) (.send _)) (.deliver _ 0 [1] rfl)) (.deliver _ 1 [] rfl), rfl⟩', 'def Weaker : Prop := ∃ s, Reachable false s\ntheorem weaker : Weaker := ⟨_, .init⟩');
    o = outcomes(f);
    assert.deepEqual(o['Chan.CanDeliverTwo'], ['not-proved', 'not proved: no theorem of proofs/ has type exactly Chan.CanDeliverTwo']);
  });
});

test('lean check: sorry and a declared axiom fail, naming the axiom; LEAN-4 says so too', { skip }, async () => {
  await withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'theorem canDeliverTwo : CanDeliverTwo :=\n', 'theorem canDeliverTwo : CanDeliverTwo := sorry\ntheorem unused :=\n');
    f.edit('gen/chan/proofs/Order.lean', 'theorem unused :=\n  ⟨_, .step', 'theorem unused : ∃ s, Reachable false s ∧ s.got = [0, 1] :=\n  ⟨_, .step');
    let o = outcomes(f);
    assert.deepEqual(o['Chan.CanDeliverTwo'], ['not-proved', 'not proved: Chan.canDeliverTwo depends on sorryAx (a proof may rest on propext, Classical.choice, Quot.sound only)']);
    const r = f.run('check', 'chan');
    assert.match(r.stdout, /FAIL {3}LEAN-4 .*\n.*proofs\/Order\.lean:\d+ {2}uses sorry/);
    // a declared axiom
    f.edit('gen/chan/proofs/Order.lean', 'theorem canDeliverTwo : CanDeliverTwo := sorry', 'axiom trustMe : CanDeliverTwo\ntheorem canDeliverTwo : CanDeliverTwo := trustMe');
    o = outcomes(f);
    assert.deepEqual(o['Chan.CanDeliverTwo'], ['not-proved', 'not proved: Chan.canDeliverTwo depends on Chan.trustMe (a proof may rest on propext, Classical.choice, Quot.sound only)']);
    // a statement that is itself sorry
    f.edit('gen/chan/check/Order.lean', 'def CanDeliverTwo : Prop := ∃ s, Reachable false s ∧ s.got = [0, 1]', 'def CanDeliverTwo : Prop := sorry');
    o = outcomes(f);
    assert.deepEqual(o['Chan.CanDeliverTwo'], ['not-proved', 'not proved: the statement itself depends on sorryAx']);
  });
});

test('lean check: a proof file that does not elaborate proves nothing; the others still count; the unit fails', { skip }, async () => {
  await withLean((f) => {
    // the reachability proof moves to a file of its own; then the main proof file breaks
    f.edit('gen/chan/proofs/Order.lean', '-- proves: CHAN-REACH-1\ntheorem canDeliverTwo : CanDeliverTwo :=\n  ⟨_, .step (.step (.step (.step .init (.send _)) (.send _)) (.deliver _ 0 [1] rfl)) (.deliver _ 1 [] rfl), rfl⟩\n', '');
    f.write('gen/chan/proofs/Reach.lean', 'import Chan.check.Order\n\nnamespace Chan\n\n-- proves: CHAN-REACH-1\ntheorem canDeliverTwo : CanDeliverTwo :=\n  ⟨_, .step (.step (.step (.step .init (.send _)) (.send _)) (.deliver _ 0 [1] rfl)) (.deliver _ 1 [] rfl), rfl⟩\n\nend Chan\n');
    f.edit('gen/chan/proofs/Order.lean', '| deliver m q hq => simp_all', '| deliver m q hq => exact rfl');
    const o = outcomes(f);
    assert.equal(o['Chan.CanDeliverTwo']?.[0], 'pass');
    assert.equal(o['Chan.InOrder']?.[0], 'not-proved');
    assert.match(o['Chan.InOrder']?.[1] ?? '', /^not proved; gen\/chan\/proofs\/Order\.lean does not elaborate: line \d+: /);
    const r = f.run('check', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}tests {5}lean {11}1\/3 statements proved, 2 failed; 1 file does not elaborate \(gen\/chan\/proofs\/Order\.lean\); Lean 4\.37\.0/);
  });
});

test('lean check: a model or statement file that does not elaborate makes every check errored, naming it', { skip }, async () => {
  await withLean((f) => {
    f.edit('gen/chan/Model.lean', 'def init : State := ⟨0, [], []⟩', 'def init : State := ⟨0, [], [], []⟩');
    let o = outcomes(f);
    assert.ok(Object.values(o).every(([x, d]) => x === 'errored' && d === 'not elaborated: it imports gen/chan/Model.lean, which does not elaborate'), JSON.stringify(o));
    const r = f.run('check', 'chan');
    assert.match(r.stdout, /ERROR {1}Chan\.InOrder/);
    f.edit('gen/chan/Model.lean', 'def init : State := ⟨0, [], [], []⟩', 'def init : State := ⟨0, [], []⟩');
    f.edit('gen/chan/check/Order.lean', 's.got = [0, 1]', 's.gotten = [0, 1]');
    o = outcomes(f);
    assert.ok(Object.values(o).every(([x]) => x === 'errored'), JSON.stringify(o));
    assert.match(o['Chan.InOrder']?.[1] ?? '', /^gen\/chan\/check\/Order\.lean does not elaborate: line 9: /);
  });
});

test('lean check: a unit with code Lean would run (LEAN-5) is not run at all', { skip }, async () => {
  await withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'end Chan', '#eval IO.println "hello"\nend Chan');
    const r = f.run('check', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}tests {5}lean {11}not run \(LEAN-5\): gen\/chan\/proofs\/Order\.lean:\d+: '#eval'/);
  });
});

test('lean check: the statement must be a proposition (Lean says so, past the lexer)', { skip }, async () => {
  await withLean((f) => {
    f.edit('gen/chan/check/Order.lean', 'namespace Chan\n', 'namespace Chan\n\nabbrev MyProp := Prop\n');
    f.edit('gen/chan/check/Order.lean', 'def CanDeliverTwo : Prop :=', 'def CanDeliverTwo : MyProp :=');
    // the lexer flags the form; Lean decides: MyProp reduces to Prop but is not syntactically Prop
    assert.deepEqual(outcomes(f)['Chan.CanDeliverTwo'], ['errored', 'Chan.CanDeliverTwo is not a proposition: a statement is def <Name> : Prop := ...']);
  });
});

test('lean prove-lean: prints Lean\'s messages in full, builds only what a named file needs, and writes nothing in the project', { skip }, async () => {
  await withLean((f) => {
    const before = listFiles(f.root).map((p) => [p, fs.readFileSync(p, 'utf8')]);
    let r = f.run('prove-lean', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^prove-lean chan: Lean \(version 4\.37\.0/);
    assert.match(r.stdout, /\nok {2}gen\/chan\/Model\.lean\nok {2}gen\/chan\/check\/Order\.lean\nok {2}gen\/chan\/proofs\/Order\.lean\n/);
    assert.match(r.stdout, /kernel replay: every declaration replayed through the kernel/);
    assert.match(r.stdout, /pass {2}Chan\.InOrder {2}proved by Chan\.inOrder/);
    // the model alone: no statement or proof is built
    r = f.run('prove-lean', 'chan', 'Model.lean');
    assert.equal(r.code, 0);
    assert.doesNotMatch(r.stdout, /check\/|proofs\//);
    // an error, with every line of Lean's message
    f.edit('gen/chan/proofs/Order.lean', '| deliver m q hq => simp_all', '| deliver m q hq => exact rfl');
    r = f.run('prove-lean', 'chan', 'gen/chan/proofs/Order.lean');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /ERROR {2}gen\/chan\/proofs\/Order\.lean\n {2}gen\/chan\/proofs\/Order\.lean:\d+:\d+: error: [^\n]+\n {4,}\S/);
    f.edit('gen/chan/proofs/Order.lean', '| deliver m q hq => exact rfl', '| deliver m q hq => simp_all');
    assert.deepEqual(listFiles(f.root).map((p) => [p, fs.readFileSync(p, 'utf8')]), before, 'nothing written in the project');
    assert.equal(f.run('prove-lean', 'chan', 'Nope.lean').code, 2);
  });
});

test('lean lock: the unit locks, warning of its unsigned restriction; a requirement edited turns it stale', { skip }, async () => {
  await withLean((f) => {
    let r = f.run('lock', 'chan');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /locked gen\/chan\/ \(3 files, 3 tests passed; full lock\)/);
    assert.match(r.stderr, /warning: restriction CHAN-NOREORD-1: awaiting the owner's sign-off: fifo-only \(needs-owner\)/);
    assert.match(f.run('status').stdout, /chan {2}fresh/);
    f.edit('spec/nodes/chan.md', 'is reachable.', 'is reachable, and then message 2.');
    r = f.run('status');
    assert.match(r.stdout, /chan {2}stale-body/);
    assert.match(r.stdout, /CHAN-REACH-1/);
    // the owner signs: no warning at the next lock
    f.edit('spec/nodes/chan.md', 'is reachable, and then message 2.', 'is reachable.');
    f.write('spec/decisions/fifo-only.md', FIFO_DECISION.replace('status: needs-owner', 'status: decided'));
    r = f.run('lock', 'chan');
    assert.doesNotMatch(r.stderr, /restriction/);
  });
});
