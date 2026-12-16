// The tla target in the graph, without running TLC: frontmatter, mixed-target rules, constraint
// targets, the TLA-n constraint checks, status and trace, refused commands, fetch-tools and
// missing tools.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import { checkUnits, loadSpec, type ReqResult } from '../../../workflow/tools/specgraph.ts';
import { TLA_TOOLS, diagramOf_, tlaConfigOf } from '../tla.ts';
import { type Fixture, projectConfig, runIn } from '../../ts/check/fixture.ts';
import { CHAN_CFG, CHAN_MD, CHAN_MODEL, CHAN_PROPS, makeTlaFixture, tlaJar } from './tla-fixture.ts';

async function withTla(fn: (f: Fixture) => void | Promise<void>, files: Record<string, string> = {}, opts: { noJar?: boolean } = {}): Promise<void> {
  const f = await makeTlaFixture(files, opts);
  try {
    await fn(f);
  } finally {
    f.cleanup();
  }
}

const errorsOf = (f: Fixture): string[] => loadSpec(f.root).errors.map((e) => `${e.file}: ${e.message}`);

/** The constraint rows of a unit's check, without running its checks: id → messages of the findings. */
function rows(f: Fixture, id: string): Map<string, ReqResult> {
  const [u] = checkUnits(loadSpec(f.root), [id], false);
  assert.ok(u);
  return new Map(u.results.map((r) => [r.id, r]));
}
const failing = (f: Fixture, id: string): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  for (const [k, r] of rows(f, id)) if (r.status === 'fail') out[k] = r.findings.map((x) => `${x.file}:${x.line} ${x.message}`);
  return out;
};

test('tla graph: the fixture is a valid graph; the tla unit passes every TLA-n check; the TS constraints do not apply to it', async () => {
  await withTla((f) => {
    assert.deepEqual(errorsOf(f), []);
    const r = rows(f, 'chan');
    assert.deepEqual([...r.keys()], ['TLA-1', 'TLA-2', 'TLA-3', 'TLA-4', 'TLA-5', 'TLA-6', 'TLA-7', 'TLA-8', 'TLA-9', 'TLA-10']);
    assert.ok([...r.values()].every((x) => x.status === 'pass'), JSON.stringify(failing(f, 'chan')));
    // and the tla constraint does not apply to a ts unit
    const a = rows(f, 'alpha');
    assert.ok(!a.has('TLA-1') && a.has('TS-1') && a.has('TRACE-1'));
  });
});

test('tla graph: a ts unit with a traces/ directory fails (LAYOUT): it would hold files outside every check', async () => {
  await withTla((f) => {
    f.write('gen/alpha/traces/x.json', '[]');
    assert.deepEqual(failing(f, 'alpha')['LAYOUT'], ['gen/alpha/traces/:0 traces/ is the evidence of a tla unit; a ts unit has none (its files would be outside every check)']);
  });
});

test('tla graph: target, models, checked-only and diagram are validated', async () => {
  await withTla((f) => {
    f.edit('spec/nodes/chan.md', 'target: tla', 'target: coq');
    assert.ok(errorsOf(f).some((e) => /'target' must be one of ts \| tla \(got "coq"\)/.test(e)));
    f.edit('spec/nodes/chan.md', 'target: coq', 'target: tla');
    f.edit('spec/nodes/chan.md', 'models: [alpha]', 'models: [alpha, nope, chan]');
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1]', 'checked-only: [CHAN-FIFO-1, ALPHA-ADD-1]\ndiagram: { history: hist, processes: [b, a], colour: red }');
    const e = errorsOf(f);
    assert.ok(e.includes("spec/nodes/chan.md: 'models' names 'nope', which is not a behaviour node"), e.join('\n'));
    assert.ok(e.includes("spec/nodes/chan.md: 'models' names 'chan', a tla unit: a model abstracts the behaviour of code units"));
    assert.ok(e.includes("spec/nodes/chan.md: 'checked-only' names 'ALPHA-ADD-1', which is not a requirement of this node"));
    assert.ok(e.includes("spec/nodes/chan.md: 'diagram' has unknown key 'colour' (expected history, processes, flowFromLabel)"));
    f.edit('spec/nodes/chan.md', ', colour: red', '');
    assert.deepEqual(errorsOf(f).filter((x) => /diagram/.test(x)), []);
    assert.deepEqual(loadSpec(f.root).nodes.get('chan')?.keys.get('diagram'), { history: 'hist', processes: ['b', 'a'], flowFromLabel: null });
    // flowFromLabel: a quoted regular expression with exactly one capture group (the flow)
    const flowFrom = (v: string): string[] => {
      f.edit('spec/nodes/chan.md', /diagram: \{.*\}/.exec(f.read('spec/nodes/chan.md'))?.[0] ?? '', `diagram: { history: hist, flowFromLabel: ${v} }`);
      return errorsOf(f).filter((x) => /diagram/.test(x));
    };
    assert.deepEqual(flowFrom('"^m[0-9]+ on ([a-z,]+)$"'), [], 'commas and brackets inside the quotes are the regex\'s');
    assert.equal(diagramOf_(loadSpec(f.root).nodes.get('chan')).flowFromLabel, '^m[0-9]+ on ([a-z,]+)$');
    assert.deepEqual(flowFrom('"on (x"'), ["spec/nodes/chan.md: 'diagram' flowFromLabel is not a valid regular expression: Invalid regular expression: /on (x|/: Unterminated group"]);
    assert.deepEqual(flowFrom('"(a)-(b)"'), ["spec/nodes/chan.md: 'diagram' flowFromLabel must have exactly one capture group, the flow (it has 2)"]);
    assert.deepEqual(flowFrom('"(?:on) [a-z]+"'), ["spec/nodes/chan.md: 'diagram' flowFromLabel must have exactly one capture group, the flow (it has 0)"]);
    assert.deepEqual(flowFrom('[a, b]'), ["spec/nodes/chan.md: 'diagram' flowFromLabel must be a quoted regular expression (got [\"a\",\"b\"])"]);
    // tla-only keys on a ts node
    f.edit('spec/nodes/alpha.md', 'depends: []   # leaf', 'depends: []\nmodels: [beta]\nchecked-only: []\ndiagram: { history: h }');
    const e2 = errorsOf(f);
    for (const k of ['models', 'checked-only', 'diagram']) assert.ok(e2.includes(`spec/nodes/alpha.md: '${k}' applies to a node with target: tla only`), k);
  });
});

test('tla graph: a tla unit depends on tla units only, and a ts unit never on a tla unit', async () => {
  await withTla((f) => {
    f.edit('spec/nodes/chan.md', 'depends: []', 'depends: [alpha]');
    assert.ok(errorsOf(f).includes("spec/nodes/chan.md: depends on 'alpha', a ts unit: a tla unit may depend on tla units only (a model and code are linked through the spec)"));
    f.edit('spec/nodes/chan.md', 'depends: [alpha]', 'depends: []');
    f.edit('spec/nodes/beta.md', 'depends: [alpha]', 'depends: [alpha, chan]');
    assert.ok(errorsOf(f).includes("spec/nodes/beta.md: depends on 'chan', a tla unit: a ts unit may not depend on a model (they are linked through the spec)"));
  });
});

test('tla graph: a constraint\'s targets decide which units it applies to (default [ts])', async () => {
  await withTla((f) => {
    f.edit('spec/constraints/no-deps.md', 'targets: [ts]', 'targets: [ts, tla]');
    assert.equal(rows(f, 'chan').get('NODEPS-1')?.status, 'manual', 'not mechanised for a tla unit');
    assert.equal(rows(f, 'alpha').get('NODEPS-1')?.status, 'pass');
    f.edit('spec/constraints/no-deps.md', 'targets: [ts, tla]', 'targets: [tla]');
    assert.equal(rows(f, 'alpha').has('NODEPS-1'), false);
    f.edit('spec/constraints/no-deps.md', 'targets: [tla]', 'targets: [tla, rust]');
    assert.ok(errorsOf(f).includes("spec/constraints/no-deps.md: 'targets' names unknown target 'rust' (expected ts, tla)"));
    f.edit('spec/constraints/no-deps.md', 'targets: [tla, rust]', 'targets: []');
    assert.ok(errorsOf(f).includes("spec/constraints/no-deps.md: 'targets' must be a non-empty list of ts, tla, e.g. [ts]"));
    const s = JSON.parse(f.run('status', '--json').stdout);
    assert.deepEqual(s.constraints.find((c: { id: string }) => c.id === 'tla').targets, ['tla']);
    assert.deepEqual(s.constraints.find((c: { id: string }) => c.id === 'typescript').targets, ['ts']);
  });
});

test('tla graph: spec/config.json "tla" keys are validated', async () => {
  await withTla((f) => {
    f.write('spec/config.json', projectConfig({ tla: { jar: '', java: 'java', javaOptions: ['Xmx1g'], workers: 0, jobs: 2, timeoutSeconds: 1.5, colour: 1 } }));
    const e = errorsOf(f);
    assert.ok(e.includes('spec/config.json: tla.jar: must be a non-empty string (got "")'), e.join('\n'));
    assert.ok(e.includes('spec/config.json: tla.javaOptions: must be a list of JVM options, each starting with \'-\' (got ["Xmx1g"])'));
    assert.ok(e.includes('spec/config.json: tla.workers: must be an integer >= 1 (got 0)'));
    assert.ok(e.includes('spec/config.json: tla.timeoutSeconds: must be an integer >= 1 (got 1.5)'));
    assert.ok(e.includes('spec/config.json: tla.colour: unknown key (expected jar, java, javaOptions, workers, jobs, timeoutSeconds, tlapm, tlapmUrl, tlapmSha256, proverThreads, proofTimeoutSeconds, proofStretch)'));
    f.write('spec/config.json', projectConfig({ tla: { jar: 'tools/x.jar', javaOptions: ['-Xmx1g'], jobs: 2 }, selective: { maxPatches: 4 } }));
    const spec = loadSpec(f.root);
    assert.deepEqual(spec.errors, []);
    assert.equal(tlaConfigOf(spec).jar, path.join(f.root, 'tools/x.jar'));
    assert.deepEqual([tlaConfigOf(spec).javaOptions, tlaConfigOf(spec).jobs, tlaConfigOf(spec).workers, spec.selective.maxPatches], [['-Xmx1g'], 2, 1, 4]);
    f.write('spec/config.json', projectConfig({ other: 1 }));
    assert.ok(errorsOf(f).includes("spec/config.json: unknown key 'other' (expected selective, limits, targets, defaultTarget, tla)"));
  });
});

test('tla graph: TLA-1 layout and module names', async () => {
  await withTla((f) => {
    f.write('gen/chan/helper.ts', 'export const x = 1;\n');
    f.write('gen/chan/Chan.cfg', 'SPECIFICATION Spec\n');
    f.edit('gen/chan/check/ChanProps.tla', 'MODULE ChanProps', 'MODULE Props');
    const r = failing(f, 'chan');
    assert.deepEqual(r['TLA-1'], [
      'gen/chan/Chan.cfg:0 a cfg belongs in check/ (the model carries no configuration)',
      "gen/chan/check/ChanProps.tla:1 MODULE Props is in ChanProps.tla: the module name must equal the file name (ChanProps)",
      "gen/chan/helper.ts:0 a tla unit holds only *.tla at its top level, check/*.tla, check/*.cfg and proofs/*.tla (and the tool's traces/)",
    ]);
  });
  await withTla((f) => {
    f.rm('gen/chan/Chan.tla');
    assert.ok((failing(f, 'chan')['TLA-1'] ?? []).includes('gen/chan/:0 no model: a tla unit has its model as *.tla at the top level of gen/<id>/'));
  });
});

test('tla graph: TLA-2 the model is independent of its checks', async () => {
  await withTla((f) => {
    f.edit('gen/chan/Chan.tla', 'EXTENDS Naturals, Sequences, TLC', 'EXTENDS Naturals, Sequences, TLC, ChanProps\n\\* check: CHAN-FIFO-1\nModelInv == TRUE');
    f.edit('gen/chan/check/ChanProps.cfg', 'INVARIANT TypeOK', 'INVARIANT TypeOK\nINVARIANT ModelInv');
    assert.deepEqual(failing(f, 'chan')['TLA-2'], [
      'gen/chan/Chan.tla:2 EXTENDS ChanProps, a module of check/: the model imports nothing from its checks',
      'gen/chan/Chan.tla:3 \\* check: in the model: properties are declared in check/, not by the model',
      "gen/chan/check/ChanProps.cfg:8 ModelInv is defined in the model (Chan): a checked property is defined in check/, from the node's Contract",
    ]);
  });
});

test('tla graph: TLA-3 what a cfg runs, TLA-4 its bound', async () => {
  await withTla((f) => {
    f.write('gen/chan/check/Other.cfg', 'CONSTANTS N = 1\n Reorder = FALSE\nINIT Init\n');
    f.write('gen/chan/check/ChanProps.bad.cfg', '\\* bound: N = 1\n\\* expect: violation Nope\n\\* expect: deadlock\nCHECK_DEADLOCK FALSE\nCONSTANTS N = 1\n Reorder = FALSE\nSPECIFICATION Fifo\nINVARIANT TypeOK\n');
    const r = failing(f, 'chan');
    assert.deepEqual(r['TLA-3'], [
      'gen/chan/check/ChanProps.bad.cfg:2 expects a violation of Nope, which the cfg does not list as an INVARIANT or PROPERTY',
      'gen/chan/check/ChanProps.bad.cfg:3 expects a deadlock, but says CHECK_DEADLOCK FALSE',
      "gen/chan/check/ChanProps.bad.cfg:7 SPECIFICATION Fifo is not defined by the model (it is defined in check/; the behaviour checked is the model's)",
      'gen/chan/check/Other.cfg:1 runs module Other (the cfg name up to its first dot), which is not a module of check/',
      'gen/chan/check/Other.cfg:1 names neither SPECIFICATION nor both INIT and NEXT',
      'gen/chan/check/Other.cfg:1 names no INVARIANT or PROPERTY: a cfg checks at least one property',
    ]);
    assert.deepEqual(r['TLA-4'], ['gen/chan/check/Other.cfg:1 no \\* bound: line: state the bounds the model is checked within (they are echoed in every report)']);
  });
});

test('tla graph: TLA-5 no side effects in the model, TLA-6 imports', async () => {
  await withTla((f) => {
    f.edit('gen/chan/Chan.tla', 'Next == Send', 'Next == Print("x", TRUE) /\\ Assert(TRUE, "m") /\\ TLCSet(1, 2) /\\ Send');
    f.edit('gen/chan/Chan.tla', 'EXTENDS Naturals, Sequences, TLC', 'EXTENDS Naturals, Sequences, TLC, Bags, Foo');
    f.edit('gen/chan/check/ChanProps.tla', 'EXTENDS Chan', 'EXTENDS Chan, Helpers\nPrinted == Print("checks may", TRUE)');
    f.write('gen/chan/check/Helpers.tla', '---- MODULE Helpers ----\nH == 1\n====\n');
    const r = failing(f, 'chan');
    assert.deepEqual(r['TLA-5'], [
      'gen/chan/Chan.tla:29 uses Print: the model has no side effects or run-time assertions (properties go in check/)',
      'gen/chan/Chan.tla:29 uses Assert: the model has no side effects or run-time assertions (properties go in check/)',
      'gen/chan/Chan.tla:29 uses TLCSet: the model has no side effects or run-time assertions (properties go in check/)',
    ]);
    assert.deepEqual(r['TLA-6'], ['gen/chan/Chan.tla:2 EXTENDS Foo: not a standard module, a model module of this unit, or one of a unit in depends']);
  });
});

test('tla graph: TLA-6 a model may extend the model of a tla unit it depends on, not of one it does not', async () => {
  await withTla((f) => {
    f.write('spec/nodes/wire.md', CHAN_MD.replace('id: chan', 'id: wire').replace('models: [alpha]\n', '').replace(/CHAN-/g, 'WIRE-').replace('checked-only: [WIRE-FIFO-1]', 'checked-only: [WIRE-FIFO-1]\nprefix: WIRE'));
    f.write('gen/wire/Wire.tla', '---- MODULE Wire ----\nEXTENDS Chan\n\\* req-none: WIRE-SEND-1, WIRE-DLV-1, WIRE-HIST-1, WIRE-REORD-1 — the channel model\nW == 1\n====\n');
    assert.deepEqual(failing(f, 'wire')['TLA-6'], ['gen/wire/Wire.tla:2 EXTENDS Chan: not a standard module, a model module of this unit, or one of a unit in depends']);
    f.edit('spec/nodes/wire.md', 'depends: []', 'depends: [chan]');
    assert.equal(failing(f, 'wire')['TLA-6'], undefined);
    f.write('gen/wire/Chan.tla', '---- MODULE Chan ----\n====\n');
    assert.deepEqual(failing(f, 'wire')['TLA-6'], ['gen/wire/Chan.tla:1 module Chan is also a model module of chan: module names are unique across a unit and its dependencies']);
  });
});

test('tla graph: TLA-7 traceability in both directions', async () => {
  await withTla((f) => {
    // A requirement the model does not cite; a property without \* check:; an unknown ID; a req comment in check/.
    f.edit('gen/chan/Chan.tla', '\\* req: CHAN-DLV-1, CHAN-REORD-1, CHAN-HIST-1', '\\* req: CHAN-REORD-1, CHAN-HIST-1, CHAN-NOPE-9');
    f.edit('gen/chan/check/ChanProps.tla', '\\* check: CHAN-SEND-1, CHAN-DLV-1\nTypeOK', '\\* req: CHAN-SEND-1\nTypeOK');
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1]', 'checked-only: [CHAN-FIFO-1, CHAN-HIST-1, CHAN-DLV-1]');
    const r = failing(f, 'chan')['TLA-7'] ?? [];
    assert.deepEqual(r, [
      'gen/chan/Chan.tla:21 \\* req: cites CHAN-NOPE-9, which does not exist in the spec',
      'gen/chan/check/ChanProps.tla:7 \\* req: in check/: checks cite what they verify with \\* check: above the property',
      'gen/chan/check/ChanProps.tla:8 TypeOK (checked by ChanProps) has no \\* check: <IDs> comment line right above its definition',
      'gen/chan/check/ChanProps.tla:8 TypeOK (checked by ChanProps.end) has no \\* check: <IDs> comment line right above its definition',
      'spec/nodes/chan.md:27 CHAN-DLV-1 is checked-only, and no check cites it (\\* check: CHAN-DLV-1 above a property named in a cfg)',
      'spec/nodes/chan.md:29 CHAN-HIST-1 is checked-only, yet the model cites it: a guarantee the checks verify is not built into the model',
      'spec/nodes/chan.md:29 CHAN-HIST-1 is checked-only, and no check cites it (\\* check: CHAN-HIST-1 above a property named in a cfg)',
    ]);
  });
  await withTla((f) => {
    f.edit('spec/nodes/chan.md', 'checked-only: [CHAN-FIFO-1]', 'checked-only: []');
    f.edit('gen/chan/check/ChanProps.cfg', 'INVARIANT Fifo', 'INVARIANT Fifo\nINVARIANT Undefined');
    const r = failing(f, 'chan')['TLA-7'] ?? [];
    assert.deepEqual(r, [
      'gen/chan/check/ChanProps.cfg:7 Undefined (named in ChanProps) is not defined in check/',
      'spec/nodes/chan.md:30 no \\* req: CHAN-FIFO-1 in the model (gen/chan/*.tla) and no \\* req-none:, and it is not declared checked-only in the node',
    ]);
    // a deadlock check without IDs is a warning
    f.edit('gen/chan/check/ChanProps.end.cfg', '\\* check: CHAN-SEND-1\n', '');
    const [u] = checkUnits(loadSpec(f.root), ['chan'], false);
    assert.deepEqual(u?.warnings.map((w) => w.message), ["ChanProps.end: deadlock cites no requirement (add '\\* check: <IDs>' to the cfg)"]);
  });
});

test('tla graph: status and trace show targets and models', async () => {
  await withTla((f) => {
    const s = f.run('status');
    assert.match(s.stdout, /\n {2}alpha +missing +no gen\/alpha\/|\n {2}alpha +missing +no lock\.json\n +note: modelled by chan \(target tla\)/);
    assert.match(s.stdout, /\n {2}chan +missing +no lock\.json\n +note: target tla; models alpha\n/);
    const j = JSON.parse(f.run('status', '--json').stdout);
    const chan = j.nodes.find((n: { id: string }) => n.id === 'chan');
    const alpha = j.nodes.find((n: { id: string }) => n.id === 'alpha');
    assert.deepEqual([chan.target, chan.models, chan.checkedOnly, alpha.target, alpha.modelledBy], ['tla', ['alpha'], ['CHAN-FIFO-1'], 'ts', ['chan']]);
    const t = f.run('trace', 'CHAN-FIFO-1');
    assert.equal(t.code, 0);
    assert.match(t.stdout, /target tla; models alpha\n {2}checked-only: a guarantee the model's checks verify; the model does not cite it\nimplementation \(0\):\ntests \(1\):\n {2}gen\/chan\/check\/ChanProps\.tla:5 {2}ChanProps: Fifo\n/);
    const d = f.run('trace', 'CHAN-SEND-1');
    assert.match(d.stdout, /implementation \(1\):\n {2}gen\/chan\/Chan\.tla:14\ntests \(3\):\n {2}gen\/chan\/check\/ChanProps\.end\.cfg:3 {2}ChanProps\.end: deadlock\n {2}gen\/chan\/check\/ChanProps\.tla:8 {2}ChanProps\.end: TypeOK\n {2}gen\/chan\/check\/ChanProps\.tla:8 {2}ChanProps: TypeOK\n/);
    const p = f.run('trace', 'gen/chan/Chan.tla:22');
    assert.match(p.stdout, /^gen\/chan\/Chan\.tla:22: 3 requirement ID\(s\)\n {2}CHAN-DLV-1 {2}\(line 21/);
    const a = f.run('trace', 'ALPHA-ADD-1');
    assert.match(a.stdout, /\n {2}modelled by chan \(target tla\)\n/);
    const im = f.run('impact', 'CHAN-FIFO-1');
    assert.match(im.stdout, /checks to regenerate \(1\):\n {4}gen\/chan\/check\/ChanProps\.tla:5 {2}ChanProps: Fifo/);
  });
});

test('tla graph: mutate and compare refuse a tla unit (exit 2); diagram refuses a ts unit', async () => {
  await withTla(async (f) => {
    for (const cmd of ['mutate', 'compare']) {
      const r = await runIn(f, [cmd, 'chan']);
      assert.equal(r.code, 2);
      assert.equal(r.stderr, `${cmd} chan: ${cmd} is not yet supported for target tla\n`);
    }
    const d = f.run('diagram', 'alpha');
    assert.equal(d.code, 2);
    assert.match(d.stderr, /alpha has target ts; diagrams are drawn from the traces of a tla unit/);
    assert.match(f.run('diagram', 'chan').stderr, /no traces in gen\/chan\/traces\//);
  });
});

test('tla tools: a missing jar or Java fails a tla unit\'s check naming fetch-tools; ts units are unaffected', async () => {
  await withTla((f) => {
    const r = f.run('check');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /check gen\/alpha\/ {2}OK/);
    assert.match(r.stdout, /check gen\/beta\/ {2}OK/);
    assert.match(r.stdout, /check gen\/chan\/ {2}FAILED\n(?:.*\n)*? {2}FAIL {3}tests {5}tlc {12}could not run tests: TLC is not installed: no \.tools\/tla2tools-v1\.7\.4\.jar; run: specgraph --root <project> fetch-tools\n/);
    assert.match(r.stdout, /check: 3 unit\(s\), 1 failed \(chan\)/);
    const l = f.run('lock', 'chan');
    assert.equal(l.code, 1);
    assert.match(l.stderr, /refusing to lock chan: check failed/);
    assert.equal(f.run('lock', 'alpha').code, 0);
    f.write('spec/config.json', projectConfig({ tla: { jar: 'nowhere/tla2tools.jar' } }));
    assert.match(f.run('check', 'chan').stdout, /could not run tests: TLC is not installed: no nowhere\/tla2tools\.jar \(tla\.jar in spec\/config\.json\); run: specgraph --root <project> fetch-tools/);
  }, {}, { noJar: true });
  const jar = await tlaJar();
  await withTla((f) => {
    f.write('spec/config.json', projectConfig({ tla: { java: '/nonexistent/bin/java' } }));
    const r = f.run('check', 'chan', 'alpha');
    assert.match(r.stdout, /could not run tests: Java was not found \(tried '\/nonexistent\/bin\/java'\): TLC needs a Java runtime \(11 or later\); install one or set tla\.java in spec\/config\.json \(the TLA\+ tools themselves come from fetch-tools\)/);
    assert.match(r.stdout, /check gen\/alpha\/ {2}OK/);
    if (jar !== null) {
      // a jar at the default path that is not the pinned one
      fs.rmSync(path.join(f.root, '.tools', TLA_TOOLS.file));
      f.write(`.tools/${TLA_TOOLS.file}`, 'not a jar');
      f.write('spec/config.json', projectConfig());
      assert.match(f.run('check', 'chan').stdout, /could not run tests: \.tools\/tla2tools-v1\.7\.4\.jar is not the pinned tla2tools\.jar v1\.7\.4 \(its sha256 differs\); run fetch-tools again/);
    }
  });
});

test('tla tools: fetch-tools downloads the pinned jar, verifies it, and leaves a present one alone', async (t) => {
  const jar = await tlaJar();
  if (jar === null) {
    t.skip('Java or the TLA+ tools are not available');
    return;
  }
  const url = new URL(`file://${jar}`).href;
  await withTla(async (f) => {
    const dest = path.join(f.root, '.tools', TLA_TOOLS.file);
    assert.equal(fs.existsSync(dest), false);
    let r = await runIn(f, ['fetch-tools'], { tlaToolsUrl: url, tlaToolsSha256: '0'.repeat(64) });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /has sha256 936a262061c9\w+, not the pinned 0{64}; nothing written/);
    assert.equal(fs.existsSync(dest), false);
    r = await runIn(f, ['fetch-tools'], { tlaToolsUrl: url });
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, `fetched tla2tools.jar v1.7.4 (TLC 2.19, sha256 936a262061c9…) into .tools/${TLA_TOOLS.file}\n`);
    assert.ok(fs.existsSync(dest));
    r = await runIn(f, ['fetch-tools'], { tlaToolsUrl: 'file:///nonexistent/never-read.jar' });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, `tla2tools.jar v1.7.4 (TLC 2.19) already present: .tools/${TLA_TOOLS.file}\n`);
    r = await runIn(f, ['--json', 'fetch-tools'], { tlaToolsUrl: 'file:///nonexistent/never-read.jar' });
    const j = JSON.parse(r.stdout);
    assert.deepEqual([j.action, j.release, j.tlc, j.sha256], ['current', 'v1.7.4', '2.19', TLA_TOOLS.sha256]);
    fs.writeFileSync(dest, 'damaged');
    r = await runIn(f, ['fetch-tools'], { tlaToolsUrl: 'file:///nonexistent/missing.jar' });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /download of file:\/\/\/nonexistent\/missing\.jar failed: .*; \.tools\/tla2tools-v1\.7\.4\.jar is unchanged/);
    assert.equal(fs.readFileSync(dest, 'utf8'), 'damaged');
    r = await runIn(f, ['fetch-tools'], { tlaToolsUrl: url });
    assert.match(r.stdout, /^replaced tla2tools\.jar v1\.7\.4/);
  }, {}, { noJar: true });
});

test('tla graph: the model and checks of the fixture stay as the fixture module wrote them', () => {
  // guards the line numbers the tests above rely on
  assert.equal(CHAN_MODEL.split('\n')[13], '\\* req: CHAN-SEND-1, CHAN-HIST-1');
  assert.equal(CHAN_PROPS.split('\n')[4], 'Fifo == \\A k \\in 1..Len(got) : got[k] = k');
  assert.equal(CHAN_CFG.split('\n')[5], 'INVARIANT Fifo');
});
