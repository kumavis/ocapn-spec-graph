// The lean target in the graph, without running Lean: node keys, the dependency rule, the LEAN-n
// constraint checks (each with a passing and a failing case), restrictions and their sign-off,
// citations, the lexer, the settings, status notes, and a missing toolchain.
import './host.ts';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import test from 'node:test';
import { checkUnits, loadSpec, type ReqResult } from '../../../workflow/tools/specgraph.ts';
import { type Fixture, decisionMd } from '../../../workflow/tools/check/fixture.ts';
import { analyzeLeanUnit, leanLoadConfig, moduleRoot, readLeanUnit, restrictionWarnings, scanLean } from '../lean.ts';
import { CHAN_MD, FIFO_DECISION, LEAN_TARGET, makeLeanFixture } from './lean-fixture.ts';

const TEXT_TARGET = path.resolve(import.meta.dirname, '..', '..', '..', 'workflow', 'examples', 'text-target', 'target.ts');

function withLean(fn: (f: Fixture) => void, files: Record<string, string> = {}, opts: { config?: Record<string, unknown> } = {}): void {
  const f = makeLeanFixture(files, opts);
  try {
    fn(f);
  } finally {
    f.cleanup();
  }
}

const errorsOf = (f: Fixture): string[] => loadSpec(f.root).errors.map((e) => `${e.file}: ${e.message}`);

/** The constraint rows of a unit's check, without running its checks. */
function rows(f: Fixture, id: string): Map<string, ReqResult> {
  const [u] = checkUnits(loadSpec(f.root), [id], false);
  assert.ok(u);
  return new Map(u.results.map((r) => [r.id, r]));
}
const failing = (f: Fixture, id = 'chan'): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const [k, r] of rows(f, id)) if (r.status === 'fail') out[k] = r.findings.map((x) => `${x.file}:${x.line} ${x.message}`);
  return out;
};
const warningsOf = (f: Fixture, id = 'chan'): string[] => {
  const [u] = checkUnits(loadSpec(f.root), [id], false);
  return (u?.warnings ?? []).map((w) => w.message);
};

/** What lock would warn of the chan unit. */
function lockWarnings(f: Fixture): string[] {
  const spec = loadSpec(f.root);
  const n = spec.nodes.get('chan');
  assert.ok(n);
  return restrictionWarnings(spec, n);
}

/** Assert that exactly the rule `req` fails, with messages matching `re`. */
function failsOnly(f: Fixture, req: string, re: RegExp): void {
  const fl = failing(f);
  assert.deepEqual(Object.keys(fl), [req], JSON.stringify(fl));
  assert.ok((fl[req] ?? []).some((m) => re.test(m)), JSON.stringify(fl[req]));
}

test('lean graph: the fixture is a valid graph and passes every LEAN-n check', () => {
  withLean((f) => {
    assert.deepEqual(errorsOf(f), []);
    const r = rows(f, 'chan');
    assert.deepEqual([...r.keys()], ['LEAN-1', 'LEAN-2', 'LEAN-3', 'LEAN-4', 'LEAN-5', 'LEAN-6', 'LEAN-7', 'LEAN-8', 'LEAN-9']);
    assert.deepEqual(failing(f), {});
  });
});

test('lean graph: models, checked-only and restrictions are validated; on a node of another target they are errors', () => {
  withLean((f) => {
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1, CHAN-REACH-1]', 'checked-only: [CHAN-FIFO-1, CHAN-REACH-1, CHAN-NOPE-1]\nmodels: [nowhere]');
    f.edit('spec/nodes/chan.md', 'restrictions: [CHAN-NOREORD-1]', 'restrictions: [CHAN-NOREORD-1, OTHER-X-1]');
    const e = errorsOf(f);
    assert.ok(e.includes("spec/nodes/chan.md: 'checked-only' names 'CHAN-NOPE-1', which is not a requirement of this node"), e.join('\n'));
    assert.ok(e.includes("spec/nodes/chan.md: 'restrictions' names 'OTHER-X-1', which is not a requirement of this node"), e.join('\n'));
    assert.ok(e.includes("spec/nodes/chan.md: 'models' names 'nowhere', which is not a behaviour node"), e.join('\n'));
    f.edit('spec/nodes/chan.md', 'restrictions: [CHAN-NOREORD-1, OTHER-X-1]', 'restrictions: CHAN-NOREORD-1');
    assert.ok(errorsOf(f).includes("spec/nodes/chan.md: 'restrictions' must be a list, e.g. [a, b]"));
  });
  // on a node of another target
  withLean((f) => {
    f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET, text: TEXT_TARGET }, defaultTarget: 'text' }));
    f.write('spec/nodes/note.md', `---\nid: note\nkind: behaviour\ndepends: []\nupstream: []\nrestrictions: [NOTE-A-1]\n---\n# Note\n\nA note.\n\n## Contract\nText.\n\n## Requirements\n- **NOTE-A-1** It says a.\n\n## Vectors\nNone.\n\n## Decisions\nNone.\n\n## Open questions\nNone.\n`);
    assert.ok(errorsOf(f).includes("spec/nodes/note.md: 'restrictions' applies to a node with target: lean only"), errorsOf(f).join('\n'));
  });
});

test('lean graph: a lean unit depends on lean units only, and no unit of another target depends on one', () => {
  withLean((f) => {
    f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET, text: TEXT_TARGET }, defaultTarget: 'text' }));
    f.write('spec/nodes/note.md', `---\nid: note\nkind: behaviour\ndepends: [chan]\nupstream: []\n---\n# Note\n\nA note.\n\n## Contract\nText.\n\n## Requirements\n- **NOTE-A-1** It says a.\n\n## Vectors\nNone.\n\n## Decisions\nNone.\n\n## Open questions\nNone.\n`);
    assert.ok(errorsOf(f).some((e) => e.includes("depends on 'chan', a lean unit: a text unit may not depend on a lean unit (they are linked through the spec)")), errorsOf(f).join('\n'));
    f.edit('spec/nodes/note.md', 'depends: [chan]', 'depends: []');
    f.edit('spec/nodes/chan.md', 'depends: []', 'depends: [note]');
    assert.ok(errorsOf(f).some((e) => e.includes("depends on 'note', a text unit: a lean unit may depend on lean units only")), errorsOf(f).join('\n'));
  });
});

test('lean graph: module roots: the id in UpperCamelCase, never a library of the toolchain', () => {
  assert.equal(moduleRoot('chan'), 'Chan');
  assert.equal(moduleRoot('two-party'), 'TwoParty');
  assert.equal(moduleRoot('a-2b'), 'A2b');
  withLean((f) => {
    f.write('spec/nodes/std.md', CHAN_MD.replace('id: chan', 'id: std').replaceAll('CHAN-', 'STDX-').replace('restrictions: [STDX-NOREORD-1]', '').replace('checked-only: [STDX-FIFO-1, STDX-REACH-1]', ''));
    assert.ok(errorsOf(f).some((e) => e.includes("a lean unit's modules are named after it (Std.*), and Std is a library of the toolchain")), errorsOf(f).join('\n'));
  });
});

test('lean graph: LEAN-1 layout and file names', () => {
  withLean((f) => {
    f.write('gen/chan/notes.txt', 'x');
    f.write('gen/chan/check/bad-name.lean', '');
    const fl = failing(f);
    assert.deepEqual(Object.keys(fl), ['LEAN-1']);
    assert.ok(fl['LEAN-1']?.includes('gen/chan/notes.txt:0 a lean unit holds only *.lean at its top level, check/*.lean (statements) and proofs/*.lean (proofs)'));
    assert.ok(fl['LEAN-1']?.some((m) => m.includes('file name bad-name.lean')));
  });
  withLean((f) => {
    f.rm('gen/chan/Model.lean');
    assert.ok(failing(f)['LEAN-1']?.some((m) => m.includes('no model')));
  });
});

test('lean graph: LEAN-2 the model imports nothing of check/ or proofs/, check/ nothing of proofs/', () => {
  withLean((f) => {
    f.edit('gen/chan/Model.lean', 'namespace Chan', 'import Chan.check.Order\nnamespace Chan');
    failsOnly(f, 'LEAN-2', /Model\.lean:1 import Chan\.check\.Order, a module of check\/: the model imports nothing of its statements or proofs/);
  });
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', 'import Chan.Model', 'import Chan.Model\nimport Chan.proofs.Order');
    failsOnly(f, 'LEAN-2', /a module of proofs\/: a statement does not depend on its proofs/);
  });
  withLean((f) => {
    f.edit('gen/chan/Model.lean', '-- req: CHAN-STATE-1\ndef init', '-- check: CHAN-STATE-1\n-- req: CHAN-STATE-1\ndef init');
    assert.ok(failing(f)['LEAN-2']?.some((m) => m.includes('-- check: in the model')));
  });
});

test('lean graph: LEAN-3 imports only Init, Std, the unit and its dependencies; LEAN-5 reads the raw text for them', () => {
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', 'import Chan.Model', 'import Chan.Model\nimport Std.Data.HashMap');
    assert.deepEqual(failing(f), {});
  });
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'import Chan.check.Order', 'import Chan.check.Order\nimport Lean');
    const fl = failing(f);
    assert.deepEqual(Object.keys(fl).sort(), ['LEAN-3', 'LEAN-5']);
    assert.ok(fl['LEAN-3']?.some((m) => m.includes('import Lean: not Init or Std')));
    assert.ok(fl['LEAN-5']?.some((m) => m.includes("'import Lean' (read in the raw text, comments included)")));
  });
  // an import hidden from the lexer by a comment trick is still found in the raw text
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'namespace Chan', '/- a comment -/ -- import Lean\nnamespace Chan');
    assert.ok(failing(f)['LEAN-5']?.some((m) => m.includes("'import Lean'")));
  });
});

test('lean graph: LEAN-4 nothing assumed or left out', () => {
  for (const [what, edit] of [
    ['axiom', 'axiom magic : False\n'],
    ['sorry', 'theorem t : 1 = 1 := sorry\n'],
    ['admit', 'theorem t : 1 = 1 := by admit\n'],
    ['opaque', 'opaque k : Nat\n'],
    ['partial', 'partial def loop (n : Nat) : Nat := loop n\n'],
  ] as const) {
    withLean((f) => {
      f.edit('gen/chan/proofs/Order.lean', 'end Chan', `${edit}end Chan`);
      failsOnly(f, 'LEAN-4', new RegExp(`uses ${what}`));
    });
  }
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'namespace Chan', 'set_option debug.skipKernelTC true\nset_option maxHeartbeats 400000\nnamespace Chan');
    const fl = failing(f);
    assert.deepEqual(fl['LEAN-4'], ['gen/chan/proofs/Order.lean:3 set_option debug.skipKernelTC: only time and recursion limits, auto-implicit, linter and pp options may be set (others could weaken checking)']);
  });
  // in a comment or a string, these words are not code
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'namespace Chan', '/- no sorry /- nested axiom -/ here -/\ndef msg : String := "sorry"\nnamespace Chan');
    assert.deepEqual(failing(f), {});
  });
});

test('lean graph: LEAN-5 code Lean would run, read in the raw text, comments included', () => {
  for (const word of ['#eval', 'run_cmd', 'macro', 'syntax', 'elab', 'initialize', 'native_decide', 'implemented_by', 'unsafe']) {
    withLean((f) => {
      f.edit('gen/chan/proofs/Order.lean', 'end Chan', `-- a comment that says ${word}\nend Chan`);
      failsOnly(f, 'LEAN-5', new RegExp(`'${word}' \\(read in the raw text, comments included\\)`));
    });
  }
  // a lexer trick (a character literal that looks like the start of a string) does not hide it
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'end Chan', `def q := '"'\n#eval 1\ndef r := "x"\nend Chan`);
    assert.ok(failing(f)['LEAN-5']?.some((m) => m.includes("'#eval'")));
  });
});

test('lean graph: LEAN-6 notation and instance tricks', () => {
  for (const [edit, re] of [
    ['notation "⟪" x "⟫" => x + 1\n', /declares notation/],
    ['infixl:65 " +++ " => Nat.add\n', /declares infixl/],
    ['instance (priority := high) : Add Nat := ⟨fun _ _ => 0⟩\n', /an instance priority/],
    ['attribute [-instance] instAddNat\n', /instance attribute added or erased/],
    ['local instance : Inhabited Nat := ⟨1⟩\n', /a local or scoped instance/],
  ] as const) {
    withLean((f) => {
      f.edit('gen/chan/Model.lean', 'end Chan', `${edit}end Chan`);
      failsOnly(f, 'LEAN-6', re);
    });
  }
});

test('lean graph: LEAN-7 statements and proofs have their form', () => {
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', 'def CanDeliverTwo : Prop :=', 'def CanDeliverTwo (n : Nat) : Prop := n = n ∧');
    failsOnly(f, 'LEAN-7', /CanDeliverTwo is not written as a closed proposition: def CanDeliverTwo : Prop := \.\.\. \(its signature is '\(n : Nat\) : Prop'\)/);
  });
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', '-- proves: CHAN-REACH-1', '-- proves: CHAN-REACH-1, CHAN-FIFO-1');
    failsOnly(f, 'LEAN-7', /-- proves: CHAN-FIFO-1, CHAN-REACH-1, but the statement Chan\.CanDeliverTwo it proves says -- check: CHAN-REACH-1/);
  });
  withLean((f) => {
    f.edit('gen/chan/proofs/Order.lean', 'theorem canDeliverTwo : CanDeliverTwo :=', 'theorem canDeliverTwo : ∃ s, Reachable false s ∧ s.got = [0, 1] :=');
    failsOnly(f, 'LEAN-7', /theorem canDeliverTwo has -- proves: but its type '∃ s, Reachable false s ∧ s\.got = \[0, 1\]' is not a statement of check\/: it must be exactly a statement's name/);
  });
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', '-- check: CHAN-REACH-1\n', '-- check: CHAN-REACH-1\n\n');
    const fl = failing(f);
    assert.ok(fl['LEAN-7']?.some((m) => m.includes('-- check: is not in the comment block right above a statement')), JSON.stringify(fl));
  });
});

test('lean graph: LEAN-8 traceability in both directions, with checked-only', () => {
  withLean((f) => {
    f.edit('gen/chan/Model.lean', '-- req: CHAN-SEND-1, CHAN-DLV-1, CHAN-NOREORD-1', '-- req: CHAN-SEND-1, CHAN-NOREORD-1');
    failsOnly(f, 'LEAN-8', /no -- req: CHAN-DLV-1 in the model/);
  });
  withLean((f) => {
    f.edit('gen/chan/Model.lean', '-- req: CHAN-SEND-1,', '-- req: CHAN-FIFO-1, CHAN-SEND-1,');
    failsOnly(f, 'LEAN-8', /CHAN-FIFO-1 is checked-only, yet the model cites it/);
  });
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', '-- check: CHAN-REACH-1', '-- check: CHAN-FIFO-1');
    f.edit('gen/chan/proofs/Order.lean', '-- proves: CHAN-REACH-1', '-- proves: CHAN-FIFO-1');
    failsOnly(f, 'LEAN-8', /CHAN-REACH-1 is checked-only, and no statement cites it/);
  });
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', '-- check: CHAN-REACH-1', '-- check: CHAN-REACH-1, CHAN-GONE-9');
    assert.ok(failing(f)['LEAN-8']?.some((m) => m.includes('cites CHAN-GONE-9, which does not exist in the spec')));
  });
});

test('lean graph: LEAN-9 restrictions are signed off by a standing decision record; -- without: names restrictions', () => {
  // signed off (decided): no finding, no sign-off warning
  withLean((f) => {
    assert.deepEqual(failing(f), {});
    assert.deepEqual(warningsOf(f), ["restriction CHAN-NOREORD-1: awaiting the owner's sign-off: fifo-only (needs-owner)"]);
    f.write('spec/decisions/fifo-only.md', FIFO_DECISION.replace('status: needs-owner', 'status: decided'));
    assert.deepEqual(warningsOf(f), []);
    assert.deepEqual(lockWarnings(f), []);
  });
  // no decision record: a finding
  withLean((f) => {
    f.rm('spec/decisions/fifo-only.md');
    failsOnly(f, 'LEAN-9', /spec\/nodes\/chan\.md:\d+ restriction CHAN-NOREORD-1 is in no standing decision record's affects/);
  });
  // a superseded or withdrawn record does not stand
  withLean((f) => {
    f.write('spec/decisions/fifo-only.md', FIFO_DECISION.replace('status: needs-owner', 'status: withdrawn'));
    failsOnly(f, 'LEAN-9', /is in no standing decision record's affects/);
  });
  // a record affecting the whole node is not a sign-off of the restriction
  withLean((f) => {
    f.write('spec/decisions/fifo-only.md', decisionMd('fifo-only', { status: 'decided', affects: ['chan'] }));
    failsOnly(f, 'LEAN-9', /is in no standing decision record's affects/);
  });
  // -- without: must name a restriction
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', '-- without: CHAN-NOREORD-1', '-- without: CHAN-NOREORD-1, CHAN-SEND-1');
    failsOnly(f, 'LEAN-9', /-- without: CHAN-SEND-1, which is not in the node's restrictions/);
  });
  // no broader failure: warned, not failed
  withLean((f) => {
    f.edit('gen/chan/check/Order.lean', '-- without: CHAN-NOREORD-1\n', '');
    assert.deepEqual(failing(f), {});
    assert.ok(warningsOf(f).includes('no broader failure recorded for CHAN-NOREORD-1: the restriction is not shown to be needed'));
    const lw = lockWarnings(f);
    assert.deepEqual(lw, ["restriction CHAN-NOREORD-1: awaiting the owner's sign-off: fifo-only (needs-owner)", 'no broader failure recorded for CHAN-NOREORD-1: the restriction is not shown to be needed']);
  });
});

test('lean graph: status and trace say what is restricted and whether it is signed off', () => {
  withLean((f) => {
    const st = f.run('status');
    assert.match(st.stdout, /note: restriction CHAN-NOREORD-1: awaiting the owner's sign-off: fifo-only \(needs-owner\)/);
    const j = JSON.parse(f.run('--json', 'status').stdout);
    const n = j.nodes.find((x: { id: string }) => x.id === 'chan');
    assert.deepEqual(n.restrictions, ['CHAN-NOREORD-1']);
    assert.deepEqual(n.checkedOnly, ['CHAN-FIFO-1', 'CHAN-REACH-1']);
    const tr = f.run('trace', 'CHAN-NOREORD-1');
    assert.match(tr.stdout, /restriction: narrows where the proved guarantees hold; awaiting the owner's sign-off: fifo-only \(needs-owner\)/);
    f.write('spec/decisions/fifo-only.md', FIFO_DECISION.replace('status: needs-owner', 'status: decided'));
    assert.doesNotMatch(f.run('status').stdout, /restriction CHAN-NOREORD-1/);
  });
});

test('lean graph: citations: the model cites rules, each statement is a check, the proofs cite what they prove', () => {
  withLean((f) => {
    const fa = analyzeLeanUnit(loadSpec(f.root), 'chan');
    assert.deepEqual(fa.map((x) => [x.rel, x.inCheck]), [['gen/chan/Model.lean', false], ['gen/chan/check/Order.lean', true], ['gen/chan/proofs/Order.lean', false]]);
    assert.deepEqual(fa[1]?.citations.map((c) => [c.kind, c.name, c.ids.join(' ')]), [
      ['test', 'Chan.InOrder', 'CHAN-FIFO-1 CHAN-NOREORD-1'],
      ['test', 'Chan.CanDeliverTwo', 'CHAN-REACH-1'],
      ['test', 'Chan.ReorderBreaksOrder', 'CHAN-FIFO-1'],
    ]);
    assert.deepEqual(fa[2]?.citations.map((c) => [c.kind, c.note]), [['req', 'proves (theorem Chan.inOrder)'], ['req', 'proves (theorem Chan.canDeliverTwo)'], ['req', 'proves (theorem Chan.reorderBreaksOrder)']]);
    const info = readLeanUnit(loadSpec(f.root), 'chan');
    assert.equal(info.statements[2]?.source, '-- The broader failure: with reordering, message 1 can be received first.\n-- check: CHAN-FIFO-1\n-- without: CHAN-NOREORD-1\ndef ReorderBreaksOrder : Prop := ∃ s, Reachable true s ∧ s.got = [1]');
    assert.deepEqual(info.statements[2]?.without, ['CHAN-NOREORD-1']);
  });
});

test('lean graph: the lexer blanks nested comments, strings, raw strings and character literals, keeping positions', () => {
  const src = 'def a := 1 /- x /- y -/ z -/ + 2\n-- req: A-B-1\ndef s := "a -- b \\" c" ++ r#"/- "#\ndef c := \'"\'\ndef d := x\'\n';
  const { code, comments } = scanLean(src);
  assert.equal(code.length, src.length);
  assert.deepEqual(code.split('\n'), ['def a := 1                   + 2', '             ', 'def s := "           " ++ r#"   "#', "def c := ' '", "def d := x'", '']);
  assert.deepEqual([...comments.values()], [{ line: 2, text: ' req: A-B-1', whole: true }]);
});

test('lean graph: the lean settings of spec/config.json', () => {
  assert.deepEqual(leanLoadConfig({ toolchain: 'tc', jobs: 3, timeoutSeconds: 5 }, path.sep + 'p').config, { toolchain: path.join(path.sep + 'p', 'tc'), jobs: 3, timeoutSeconds: 5 });
  assert.deepEqual(leanLoadConfig({ jobs: 0, nope: 1, toolchain: '' }, '.').errors, ['lean.jobs: must be an integer >= 1 (got 0)', 'lean.nope: unknown key (expected toolchain, timeoutSeconds, jobs)', 'lean.toolchain: must be a non-empty string, a toolchain directory (got "")']);
  withLean((f) => {
    f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET }, defaultTarget: 'lean', lean: { workers: 2 } }));
    assert.ok(errorsOf(f).some((e) => e.includes('lean.workers: unknown key')), errorsOf(f).join('\n'));
  });
});

test('lean graph: without a toolchain, check names fetch-lean and the statements are not run; the graph checks still run', () => {
  const f = makeLeanFixture({}, {});
  try {
    f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET }, defaultTarget: 'lean' }));
    const r = f.run('check', 'chan');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}tests {5}lean {11}could not run Lean: Lean is not installed: no \.tools\/lean-4\.37\.0-linux\/; run: specgraph --root <project> fetch-lean/);
    assert.match(r.stdout, /pass {3}LEAN-9/);
    assert.match(r.stdout, /Restrictions \(where the proved guarantees are narrowed/);
    // a toolchain directory that is not one
    f.write('spec/config.json', JSON.stringify({ targets: { lean: LEAN_TARGET }, defaultTarget: 'lean', lean: { toolchain: 'nowhere' } }));
    assert.match(f.run('check', 'chan').stdout, /could not run Lean: no Lean at nowhere\/bin\/lean \(lean\.toolchain in spec\/config\.json names a Lean 4 toolchain directory/);
    const doc = f.run('doctor');
    assert.match(doc.stdout, /FAIL {2}lean: no Lean at nowhere\/bin\/lean/);
  } finally {
    f.cleanup();
  }
});
