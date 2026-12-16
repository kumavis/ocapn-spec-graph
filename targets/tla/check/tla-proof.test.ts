// Proofs of a tla unit (proofs.ts): the `proved` node key, proofs/ modules and their
// `\* proves:` citations, TLA-8 and TLA-9, proof checks run with tlapm, the prove command,
// fetch-tools for the prover, doctor. The tests that run the prover need it (SPECGRAPH_TLAPM, or
// the build of the default archive fetched once: tla-fixture.ts) and Java; without them they are skipped.
import './host.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { checkUnits, loadSpec, type ReqResult } from '../../../workflow/tools/specgraph.ts';
import { runTlaChecks, tlaConfigOf, type TlaCheckResult } from '../tla.ts';
import { TLAPM_DEFAULT, TLAPM_MARKER, parseTlapm, readStructure } from '../proofs.ts';
import { type Fixture, projectConfig, runIn, settled } from '../../ts/check/fixture.ts';
import { decisionMd } from '../../ts/check/fixture.ts';
import { COUNT_FILES, COUNT_PROOFS, makeProofFixture, makeTlaFixture, needsProver, needsTlc, tlaJar } from './tla-fixture.ts';

async function withProof(fn: (f: Fixture) => void | Promise<void>, files: Record<string, string> = {}, opts: { noProver?: boolean; tla?: Record<string, unknown> } = {}): Promise<void> {
  const f = await makeProofFixture(files, opts);
  try {
    await fn(f);
    assert.deepEqual(await settled(f.root), [], 'no tlapm, java (or other) process outlives the run');
  } finally {
    f.cleanup();
  }
}

const errorsOf = (f: Fixture): string[] => loadSpec(f.root).errors.map((e) => `${e.file}: ${e.message}`);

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

const details = (f: Fixture, id: string): Map<string, TlaCheckResult> => {
  const run = runTlaChecks(loadSpec(f.root), id);
  // narrow: the details of a tla run are TlaCheckResult records
  return new Map((run.tests.details as unknown as TlaCheckResult[]).map((d) => [d.name, d]));
};

/** COUNT_PROOFS with `text` added before the module's end. */
const proofsWith = (text: string): string => COUNT_PROOFS.replace('====\n', `${text}\n====\n`);

const FALSE_THEOREM = `\\* proves: CNT-BND-1
THEOREM Below == Spec => [](Bounded /\\ n < Max)
<1>1. Init => n < Max
  BY MaxNat DEF Init
<1>2. n < Max /\\ [Next]_n => n' < Max
  BY MaxNat DEF Next, Inc, Reset
<1>. QED BY <1>1, <1>2, PTL DEF Spec, Bounded`;

test('tla proofs: the fixture\'s line numbers stay as the tests expect', () => {
  const l = COUNT_PROOFS.split('\n');
  assert.equal(l[5], 'LEMMA InvInductive == Inv /\\ [Next]_n => Inv\'');
  assert.equal(l[8], '\\* proves: CNT-BND-1');
  assert.equal(l[9], 'THEOREM BoundedHolds == Spec => []Bounded');
  assert.equal(proofsWith(FALSE_THEOREM).split('\n')[16], 'THEOREM Below == Spec => [](Bounded /\\ n < Max)');
});

// ---------------------------------------------------------------------------
// Without the prover: reading modules and tlapm's output

test('tla proofs: theorems, statements, and module-level ASSUME told from ASSUME ... PROVE', () => {
  const s = readStructure(`---- MODULE M ----
EXTENDS Naturals, TLAPS
CONSTANT N
ASSUME NPos == N > 0
AXIOM Ax == N < 10
\\* proves: X-ONE-1
THEOREM T1 == N + 0 = N (* a comment *)
  OBVIOUS
LEMMA Gen ==
ASSUME NEW k \\in Nat
PROVE  k + 0 = k
<1>1. ASSUME NEW j \\in Nat PROVE j = j
  OBVIOUS
<1>. QED BY <1>1
ASSUME N # 7
\\* proves: X-TWO-1
THEOREM N = N
PROPOSITION P == "a \\* b" = "a \\* b"
COROLLARY C == ASSUME N > 1 PROVE N > 0
  OMITTED
RECURSIVE F(_)
F(k) == IF k = 0 THEN 0 ELSE F(k - 1)
====
`);
  assert.deepEqual(s.theorems.map((t) => [t.keyword, t.name, t.line, t.end, t.statement, t.hasProof, t.proves?.ids ?? null]), [
    ['THEOREM', 'T1', 7, 8, 'N + 0 = N', true, ['X-ONE-1']],
    ['LEMMA', 'Gen', 9, 16, 'ASSUME NEW k \\in Nat PROVE k + 0 = k', true, null],
    ['THEOREM', null, 17, 17, 'N = N', false, null],
    ['PROPOSITION', 'P', 18, 18, '"a \\* b" = "a \\* b"', false, null],
    ['COROLLARY', 'C', 19, 20, 'ASSUME N > 1 PROVE N > 0', true, null],
  ]);
  // ASSUME at line 15 follows a proof in column 0 without a PROVE: module-level, like the ones before any theorem.
  assert.deepEqual(s.assumes.map((a) => [a.keyword, a.line, a.text]), [
    ['ASSUME', 4, 'ASSUME NPos == N > 0'],
    ['AXIOM', 5, 'AXIOM Ax == N < 10'],
    ['ASSUME', 15, 'ASSUME N # 7'],
  ]);
  assert.deepEqual(s.omitted, [20]);
  assert.deepEqual(s.recursive, [21]);
  assert.deepEqual(s.provesLines.map((p) => [p.line, p.ids, p.theorem?.line ?? null, p.named]), [[6, ['X-ONE-1'], 7, true], [16, ['X-TWO-1'], 17, false]]);
  assert.deepEqual([...(s.theorems[0]?.names ?? [])], ['N']);
});

test('tla proofs: tlapm\'s toolbox output: an obligation tried by several backends, crashes, timeouts', () => {
  const block = (fields: Record<string, string>): string => `@!!BEGIN\n${Object.entries(fields).map(([k, v]) => `@!!${k}:${v}`).join('\n')}\n@!!END\n`;
  const ob = (id: number, status: string, extra: Record<string, string> = {}): string => block({ type: 'obligation', id: String(id), loc: `${id + 3}:3:${id + 3}:5`, status, ...extra });
  const out = [
    block({ type: 'obligationsnumber', count: '3' }),
    ob(1, 'to be proved'), ob(2, 'to be proved'), ob(3, 'to be proved'),
    ob(1, 'being proved', { prover: 'smt' }),
    ob(1, 'failed', { prover: 'smt', reason: 'timeout', obl: 'ASSUME NEW VARIABLE x\nPROVE  x = 1' }),
    ob(1, 'failed', { prover: 'zenon', reason: 'false', obl: 'ASSUME NEW VARIABLE x\nPROVE  x = 1' }),
    ob(1, 'proved', { prover: 'isabelle' }),
    ob(2, 'trivial', { prover: 'tlapm' }),
    ob(3, 'failed', { prover: 'smt', reason: 'false', obl: 'PROVE FALSE' }),
    'Missing proof at File "./M.tla", line 9, character 3',
    'Omitted proof at File "./M.tla", line 12, characters 3-9',
  ].join('\n');
  const r = parseTlapm(out, 10, false, '', 1000);
  assert.equal(r.error, null);
  assert.deepEqual(r.obligations.map((o) => [o.id, o.status, o.line, o.attempts.map((a) => `${a.prover}:${a.reason}`)]), [
    [1, 'proved', 4, ['smt:timeout', 'zenon:false']],
    [2, 'trivial', 5, []],
    [3, 'failed', 6, ['smt:false']],
  ]);
  assert.equal(r.obligations[2]?.text, 'PROVE FALSE');
  assert.deepEqual([r.missing, r.omitted], [[9], [12]]);
  // a module that uses RECURSIVE: tlapm ends abnormally
  const rec = parseTlapm(` tlapm ending abnormally with Failure("Expr.Anon: Recursive")\nRaised at Stdlib.failwith\n${block({ type: 'warning', msg: 'File "./R.tla", line 3, characters 1-14\n\nRecursive operators not supported by TLAPS' })}`, 3, false, '', 1000);
  assert.equal(rec.error, 'the proof system does not support RECURSIVE operators (R.tla, line 3): define a recursive function or another definition');
  const bad = parseTlapm(`File "./U.tla", line 3, characters 14-16:\nError: Operator "Foo" not found\n tlapm ending abnormally with Failure("Expr.Anon: 4")\nRaised at ...\n`, 3, false, '', 1000);
  assert.equal(bad.error, 'tlapm: File "U.tla", line 3, characters 14-16: Error: Operator "Foo" not found');
  const parse = parseTlapm(`${block({ type: 'warning', msg: 'File "./Z.tla", line 3, character 5\n\nincomplete expression' })} tlapm ending abnormally with Failure("Module.Parser.parse_file")\n`, 3, false, '', 1000);
  assert.equal(parse.error, 'tlapm: File "Z.tla", line 3, character 5 incomplete expression');
  assert.match(parseTlapm('', null, true, '', 5000).error ?? '', /^timed out after 5 s \(tlapm's process group was killed\); raise tla\.proofTimeoutSeconds/);
  assert.equal(parseTlapm('', null, false, 'spawn ENOENT', 1000).error, 'could not start tlapm: spawn ENOENT');
  assert.equal(parseTlapm(`${block({ type: 'obligationsnumber', count: '2' })}${ob(1, 'proved')}`, 0, false, '', 1000).error, 'tlapm reported 2 obligations and results for 1');
  assert.equal(parseTlapm('something odd', 2, false, '', 1000).error, 'tlapm exited with status 2: something odd');
});

// ---------------------------------------------------------------------------
// The graph: the proved key, TLA-1/2/6/8/9 (no prover needed)

test('tla proofs: proved is validated (within checked-only; a tla node only); status and trace show it', async () => {
  await withProof((f) => {
    assert.deepEqual(errorsOf(f), []);
    const r = rows(f, 'count');
    assert.deepEqual([...r.keys()], ['TLA-1', 'TLA-2', 'TLA-3', 'TLA-4', 'TLA-5', 'TLA-6', 'TLA-7', 'TLA-8', 'TLA-9', 'TLA-10']);
    assert.ok([...r.values()].every((x) => x.status === 'pass'), JSON.stringify(failing(f, 'count')));
    assert.match(f.run('status').stdout, /\n {2}count +missing +no lock\.json\n +note: target tla; proves CNT-BND-1\n/);
    const j = JSON.parse(f.run('status', '--json').stdout);
    assert.deepEqual(j.nodes.find((n: { id: string }) => n.id === 'count').proved, ['CNT-BND-1']);
    assert.deepEqual(j.nodes.find((n: { id: string }) => n.id === 'chan').proved, []);
    const t = f.run('trace', 'CNT-BND-1').stdout;
    assert.match(t, /checked-only: a guarantee the model's checks verify; the model does not cite it\n {2}proved: a theorem of proofs\/ proves it for all values of the constants that satisfy the model's assumptions; TLC also checks it within bounds\n/);
    assert.match(t, /implementation \(1\):\n {2}gen\/count\/proofs\/CountProofs\.tla:9\ntests \(2\):\n {2}gen\/count\/check\/CountProps\.tla:5 {2}CountProps: Bounded\n {2}gen\/count\/check\/CountProps\.tla:5 {2}proof CountProofs: BoundedHolds\n/);
    f.edit('spec/nodes/count.md', 'proved: [CNT-BND-1]', 'proved: [CNT-BND-1, CNT-INC-1]');
    assert.ok(errorsOf(f).includes("spec/nodes/count.md: 'proved' names 'CNT-INC-1', which is not in checked-only: a guarantee proved by a theorem is also checked by TLC within bounds, so it is listed in checked-only"), errorsOf(f).join('\n'));
    f.edit('spec/nodes/count.md', 'proved: [CNT-BND-1, CNT-INC-1]', 'proved: [CNT-BND-1]');
    f.edit('spec/nodes/alpha.md', 'depends: []   # leaf', 'depends: []\nproved: [ALPHA-ADD-1]');
    assert.ok(errorsOf(f).includes("spec/nodes/alpha.md: 'proved' applies to a node with target: tla only"), errorsOf(f).join('\n'));
  }, {}, { noProver: true });
});

test('tla proofs: TLA-1, TLA-2 and TLA-6 with proof modules', async () => {
  await withProof((f) => {
    f.write('gen/count/proofs/Wrong.tla', '---- MODULE Other ----\n====\n');
    f.write('gen/count/proofs/x.cfg', 'SPECIFICATION Spec\n');
    f.edit('gen/count/Count.tla', 'EXTENDS Naturals', 'EXTENDS Naturals, CountProofs\n\\* proves: CNT-BND-1');
    f.edit('gen/count/check/CountProps.tla', 'EXTENDS Count', 'EXTENDS Count, CountProofs');
    f.edit('gen/count/proofs/CountProofs.tla', 'EXTENDS CountProps, TLAPS', 'EXTENDS CountProps, TLAPS, NaturalsInduction, Chan, Nope');
    const r = failing(f, 'count');
    assert.deepEqual(r['TLA-1'], [
      'gen/count/proofs/Wrong.tla:1 MODULE Other is in Wrong.tla: the module name must equal the file name (Wrong)',
      'gen/count/proofs/x.cfg:0 a cfg belongs in check/ (not in proofs/)',
    ]);
    assert.deepEqual(r['TLA-2'], [
      'gen/count/Count.tla:2 EXTENDS CountProofs, a proof module of proofs/: the model imports nothing from its checks or proofs',
      'gen/count/Count.tla:3 \\* proves: in the model: theorems that prove a guarantee are in proofs/, not in the model',
    ]);
    assert.deepEqual(r['TLA-6'], [
      'gen/count/check/CountProps.tla:2 EXTENDS CountProofs, a proof module: a property module does not depend on the proofs (they depend on it)',
      'gen/count/proofs/CountProofs.tla:2 EXTENDS Chan: not a standard or proof-library module (TLAPS, NaturalsInduction, SequenceTheorems, ...), a model module of this unit, a module of check/ or proofs/, or one of a unit in depends',
      'gen/count/proofs/CountProofs.tla:2 EXTENDS Nope: not a standard or proof-library module (TLAPS, NaturalsInduction, SequenceTheorems, ...), a model module of this unit, a module of check/ or proofs/, or one of a unit in depends',
    ]);
  }, {}, { noProver: true });
});

test('tla proofs: TLA-8 module-level ASSUME, ASSUMPTION and AXIOM outside the model, OMITTED, RECURSIVE', async () => {
  await withProof((f) => {
    f.write('gen/count/proofs/CountProofs.tla', COUNT_PROOFS
      .replace('EXTENDS CountProps, TLAPS\n', 'EXTENDS CountProps, TLAPS\nAXIOM MaxBig == Max > 2\n')
      .replace('  BY MaxNat DEF Inv, Next, Inc, Reset', '  OMITTED')
      .replace('====\n', 'LEMMA Gen ==\nASSUME NEW k \\in Nat\nPROVE  k + 0 = k\n  OBVIOUS\n====\n'));
    f.edit('gen/count/check/CountProps.tla', 'EXTENDS Count\n', 'EXTENDS Count\nASSUME Max < 10\nASSUMPTION Small == Max < 20\n');
    f.edit('gen/count/Count.tla', 'Next == Inc', 'RECURSIVE Sum(_)\nSum(k) == IF k = 0 THEN 0 ELSE k + Sum(k - 1)\n\nNext == Inc');
    const r = failing(f, 'count');
    assert.deepEqual(r['TLA-8'], [
      'gen/count/Count.tla:17 RECURSIVE, in a module the proof module CountProofs reaches: the proof system (tlapm) does not support recursive operators; define it as a recursive function (f[n \\in Nat] == ...) or by another definition',
      "gen/count/check/CountProps.tla:3 module-level ASSUME outside the model: in a unit with proofs, the model's own assumptions about its constants (which TLC checks for each cfg) are the only hypotheses; state it in the model from the node's rules, or as ASSUME ... PROVE inside a theorem",
      "gen/count/check/CountProps.tla:4 module-level ASSUMPTION outside the model: in a unit with proofs, the model's own assumptions about its constants (which TLC checks for each cfg) are the only hypotheses; state it in the model from the node's rules, or as ASSUME ... PROVE inside a theorem",
      "gen/count/proofs/CountProofs.tla:3 module-level AXIOM outside the model: in a unit with proofs, the model's own assumptions about its constants (which TLC checks for each cfg) are the only hypotheses; state it in the model from the node's rules, or as ASSUME ... PROVE inside a theorem",
      'gen/count/proofs/CountProofs.tla:8 OMITTED: a proof step left unproved is not a proof; prove it, or report what remains unproved',
    ]);
  }, {}, { noProver: true });
  // A unit without proof modules is not held to TLA-8: an ASSUME in its property modules is its own affair.
  await withProof((f) => {
    f.edit('gen/chan/check/ChanProps.tla', 'EXTENDS Chan\n', 'EXTENDS Chan\nASSUME N >= 0\n');
    assert.equal(rows(f, 'chan').get('TLA-8')?.status, 'pass');
  }, {}, { noProver: true });
});

test('tla proofs: TLA-9 proved traceability: every proved ID cited, every cited ID proved, statements state the checked property', async () => {
  await withProof((f) => {
    f.edit('gen/count/proofs/CountProofs.tla', '\\* proves: CNT-BND-1\n', '');
    assert.deepEqual(failing(f, 'count')['TLA-9'], ["spec/nodes/count.md:25 CNT-BND-1 is in proved, and no theorem of proofs/ cites it (\\* proves: CNT-BND-1 right above 'THEOREM <Name> ==')"]);
  }, {}, { noProver: true });
  await withProof((f) => {
    f.edit('gen/count/proofs/CountProofs.tla', '\\* proves: CNT-BND-1\n', '\\* proves: CNT-BND-1, CNT-REACH-1, CNT-NOPE-1\n');
    assert.deepEqual(failing(f, 'count')['TLA-9'], [
      "gen/count/proofs/CountProofs.tla:9 \\* proves: cites CNT-REACH-1, which is not in the node's proved: list it there (a guarantee in checked-only), or drop the citation",
      'gen/count/proofs/CountProofs.tla:9 \\* proves: cites CNT-NOPE-1, which does not exist in the spec',
      'gen/count/proofs/CountProofs.tla:10 BoundedHolds proves CNT-REACH-1, CNT-NOPE-1, which the \\* check: line of Bounded does not cite: the property a theorem proves verifies every ID the theorem cites',
    ]);
  }, {}, { noProver: true });
  await withProof((f) => {
    // The statement restates the property instead of naming it; a witness property does not count either.
    f.edit('gen/count/proofs/CountProofs.tla', 'THEOREM BoundedHolds == Spec => []Bounded', 'THEOREM BoundedHolds == Spec => [](n \\in 0..Max /\\ (NeverMax \\/ TRUE))');
    f.write('gen/count/proofs/More.tla', '---- MODULE More ----\nEXTENDS CountProps, TLAPS\n\\* proves: CNT-BND-1\nTHEOREM Spec => []Bounded\n\\* proves: CNT-BND-1\n\nTHEOREM Two == TRUE\n\\* proves: nothing\nLEMMA Three == TRUE\n====\n');
    f.edit('gen/count/check/CountProps.tla', 'EXTENDS Count\n', 'EXTENDS Count\n\\* proves: CNT-BND-1\n');
    assert.deepEqual(failing(f, 'count')['TLA-9'], [
      'gen/count/check/CountProps.tla:3 \\* proves: in a property module: theorems that prove a guarantee are in proofs/',
      "gen/count/proofs/CountProofs.tla:10 the statement of BoundedHolds is not exactly 'S => []P' (P an INVARIANT of a cfg) or 'S => P' (P a PROPERTY), S and P names: what is proved must be exactly what TLC checks, with the bound removed; a hypothesis or restriction goes into the definition of P (or of S) in check/, written by the property writer, not into the theorem",
      "gen/count/proofs/More.tla:3 \\* proves: CNT-BND-1 is above an unnamed theorem: name it, 'THEOREM <Name> == ...', so its check has a name",
      "gen/count/proofs/More.tla:5 \\* proves: CNT-BND-1 is not directly above a theorem: it goes on the line right above 'THEOREM <Name> ==' (or LEMMA, PROPOSITION, COROLLARY)",
      "gen/count/proofs/More.tla:8 malformed \\* proves: comment (expected '\\* proves: <ID>, <ID>'): \\* proves: nothing",
    ]);
  }, {}, { noProver: true });
});

test('tla proofs: spec/config.json prover keys are validated', async () => {
  await withProof((f) => {
    f.write('spec/config.json', projectConfig({ tla: { tlapm: '', proverThreads: 0, proofTimeoutSeconds: 1.5, proofStretch: 0 } }));
    const e = errorsOf(f);
    assert.ok(e.includes('spec/config.json: tla.tlapm: must be a non-empty string (got "")'), e.join('\n'));
    assert.ok(e.includes('spec/config.json: tla.proverThreads: must be an integer >= 1 (got 0)'));
    assert.ok(e.includes('spec/config.json: tla.proofTimeoutSeconds: must be an integer >= 1 (got 1.5)'));
    assert.ok(e.includes('spec/config.json: tla.proofStretch: must be a number > 0 (got 0)'));
    f.write('spec/config.json', projectConfig({ tla: { tlapm: 'tools/tlapm/bin/tlapm', proverThreads: 2, proofTimeoutSeconds: 60, proofStretch: 2.5 } }));
    const spec = loadSpec(f.root);
    assert.deepEqual(spec.errors, []);
    const c = tlaConfigOf(spec);
    assert.deepEqual([c.tlapm, c.proverThreads, c.proofTimeoutSeconds, c.proofStretch], [path.join(f.root, 'tools/tlapm/bin/tlapm'), 2, 60, 2.5]);
  }, {}, { noProver: true });
});

// ---------------------------------------------------------------------------
// Running the prover

test('tla proofs: a proved guarantee passes; check reports the theorem, its obligations and the model\'s assumptions; lock hashes the proofs', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    const r = f.run('check', 'count');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, / {2}pass {3}tests {5}tlc {12}3\/3 checks passed, 0 failed; TLC 2\.19; tlapm \S+\n/);
    assert.match(r.stdout, /\n {9}proofs {2}\(tlapm \S+\): each holds for all values of the constants that satisfy the model's assumptions, not only within the cfgs' bounds\n {11}the model's assumption: gen\/count\/Count\.tla:5 {2}ASSUME MaxNat == Max \\in Nat\n {11}pass {2}CountProofs: BoundedHolds {7}proved; obligations \d+ proved, \d+ trivial, 0 failed; \d+\.\d s \(the module's run\); under the unit's restrictions CNT-MAX-1\n {19}statement: Spec => \[\]Bounded\n/);
    assert.match(r.stdout, /cfg CountProps {2}\(bound: Max = 3\)/, 'the bounded check of the same property, beside it');
    const j = JSON.parse(f.run('--json', 'check', 'count').stdout);
    const d = j.units[0].tests.details.find((x: TlaCheckResult) => x.kind === 'proof');
    assert.deepEqual([d.name, d.outcome, d.ids, d.source, d.file, d.line, d.proof.statement, d.proof.failed], ['proof CountProofs: BoundedHolds', 'pass', ['CNT-BND-1'], 'check/CountProps.tla', 'gen/count/check/CountProps.tla', 5, 'Spec => []Bounded', 0]);
    const l = f.run('lock', 'count');
    assert.equal(l.code, 0, l.stdout + l.stderr);
    const lock = JSON.parse(f.read('gen/count/lock.json'));
    assert.ok(Object.keys(lock.files).includes('proofs/CountProofs.tla'), Object.keys(lock.files).join(' '));
    assert.equal(f.exists('gen/count/proofs/.tlacache'), false, 'tlapm writes nothing beside the modules');
    assert.equal(f.exists('.tools/tlapm-cache'), false, 'check and lock use no fingerprint cache');
  });
});

test('tla proofs: a false theorem fails with its obligation shown; every other proof check fails too, naming it', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    const d = details(f, 'count');
    const below = d.get('proof CountProofs: Below');
    assert.equal(below?.outcome, 'violated');
    assert.match(below?.detail ?? '', /^not proved: \d obligations? failed$/);
    const lines = below?.proof?.lines ?? [];
    assert.match(lines[0] ?? '', /^obligation failed at CountProofs\.tla:\d+:\d+-\d+ \(.*\):$/);
    assert.ok(lines.some((x) => /PROVE/.test(x)), lines.join('\n'));
    const held = d.get('proof CountProofs: BoundedHolds');
    assert.equal(held?.outcome, 'violated');
    assert.match(held?.detail ?? '', /^proved, but THEOREM Below \(CountProofs\.tla:17\) is not proved \(\d obligations? failed\); which lemmas a theorem uses is not tracked, so every theorem of the unit's proof modules must be proved$/);
    assert.equal(d.get('CountProps: Bounded')?.outcome, 'pass', 'TLC still checks the property within the bound');
    const run = runTlaChecks(loadSpec(f.root), 'count');
    assert.deepEqual(run.failures.map((x) => [x.name, x.file, x.assertion]), [
      ['proof CountProofs: BoundedHolds', 'gen/count/check/CountProps.tla', true],
      ['proof CountProofs: Below', 'gen/count/proofs/CountProofs.tla', true],
    ]);
    const out = f.run('check', 'count').stdout;
    assert.match(out, /\n {11}FAIL {2}CountProofs: Below {14}not proved: .*\n {19}statement: Spec => \[\]\(Bounded \/\\ n < Max\)\n {19}obligation failed at CountProofs\.tla:/);
  }, { 'gen/count/proofs/CountProofs.tla': proofsWith(FALSE_THEOREM) });
});

test('tla proofs: a failing lemma in a module another EXTENDS fails the proves theorem, which names it (tlapm does not prove extended modules; the tool runs each)', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    const d = details(f, 'count');
    assert.deepEqual([...d.values()].filter((x) => x.kind === 'proof').map((x) => [x.name, x.outcome, x.detail]), [
      ['proof CountProofs: BoundedHolds', 'violated', "proved, but LEMMA Junk (CountExtra.tla:3) is not proved (1 obligation failed); which lemmas a theorem uses is not tracked, so every theorem of the unit's proof modules must be proved"],
    ]);
  }, {
    'gen/count/proofs/CountExtra.tla': '---- MODULE CountExtra ----\nEXTENDS Naturals, TLAPS\nLEMMA Junk == 1 + 1 = 3\n  OBVIOUS\n====\n',
    'gen/count/proofs/CountProofs.tla': COUNT_PROOFS.replace('EXTENDS CountProps, TLAPS', 'EXTENDS CountProps, CountExtra, TLAPS'),
  });
});

test('tla proofs: OMITTED and a missing proof leave a theorem incomplete; RECURSIVE makes the proof checks errored', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    f.edit('gen/count/proofs/CountProofs.tla', '  BY MaxNat DEF Inv, Next, Inc, Reset', '  OMITTED');
    let d = details(f, 'count');
    assert.equal(d.get('proof CountProofs: BoundedHolds')?.detail, "proved, but LEMMA InvInductive (CountProofs.tla:6) is not proved (1 omitted proof (line 7)); which lemmas a theorem uses is not tracked, so every theorem of the unit's proof modules must be proved");
    f.edit('gen/count/proofs/CountProofs.tla', '  OMITTED\n', '');
    d = details(f, 'count');
    assert.equal(d.get('proof CountProofs: BoundedHolds')?.outcome, 'violated');
    assert.match(d.get('proof CountProofs: BoundedHolds')?.detail ?? '', /LEMMA InvInductive \(CountProofs\.tla:6\) is not proved \(1 missing proof \(line 6\)\)/);
  });
  await withProof((f) => {
    f.edit('gen/count/Count.tla', 'Next == Inc', 'RECURSIVE Sum(_)\nSum(k) == IF k = 0 THEN 0 ELSE k + Sum(k - 1)\n\nNext == Inc');
    const d = details(f, 'count');
    assert.equal(d.get('CountProps: Bounded')?.outcome, 'pass');
    assert.deepEqual([d.get('proof CountProofs: BoundedHolds')?.outcome, d.get('proof CountProofs: BoundedHolds')?.detail], [
      'errored',
      'proofs/CountProofs.tla could not be checked: the proof system does not support RECURSIVE operators (Count.tla, line 17): define a recursive function or another definition',
    ]);
  });
});

test('tla proofs: without the prover, the proof checks are errored naming fetch-tools; the TLC checks still run', { skip: await needsTlc() }, async () => {
  await withProof((f) => {
    const d = details(f, 'count');
    assert.equal(d.get('CountProps: Bounded')?.outcome, 'pass');
    assert.deepEqual([d.get('proof CountProofs: BoundedHolds')?.outcome, d.get('proof CountProofs: BoundedHolds')?.detail], [
      'errored',
      `the proof system is not installed: no .tools/tlapm-${TLAPM_DEFAULT.sha256.slice(0, 12)}/bin/tlapm; run: specgraph --root <project> fetch-tools (it installs tlapm when a node has proved:, or with --prover), or set "tlapm" under "tla" in spec/config.json to a tlapm you installed`,
    ]);
    f.write('spec/config.json', projectConfig({ tla: { tlapm: 'nowhere/tlapm' } }));
    assert.equal(details(f, 'count').get('proof CountProofs: BoundedHolds')?.detail, 'the proof system is not installed: tla.tlapm in spec/config.json names nowhere/tlapm, which does not exist');
  }, {}, { noProver: true });
});

test('tla proofs: a unit without proofs is checked as before and needs no prover', { skip: await needsTlc() }, async () => {
  await withProof((f) => {
    const run = runTlaChecks(loadSpec(f.root), 'chan');
    assert.equal(run.tests.ok, true);
    assert.match(run.tests.message, /^5\/5 checks passed, 0 failed; TLC 2\.19$/);
    assert.ok(!(run.tests.report ?? []).some((l) => /proof/.test(l)));
    const r = rows(f, 'chan');
    assert.ok([r.get('TLA-8')?.status, r.get('TLA-9')?.status].every((s) => s === 'pass'));
  }, {}, { noProver: true, tla: { tlapm: '/nonexistent/tlapm' } });
});

test('tla proofs: prove runs the prover for the proof writer, with a fingerprint cache under .tools/, and writes nothing in gen/', { skip: await needsProver() }, async () => {
  await withProof(async (f) => {
    const before = fs.readdirSync(path.join(f.root, 'gen', 'count'), { recursive: true }).map(String).sort();
    let r = await runIn(f, ['prove', 'count']);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.match(lines[0] ?? '', /^prove count: tlapm \S+; 1 proof module; fingerprint cache \.tools\/tlapm-cache\/count\/ \(check and lock never use it\)$/);
    assert.match(lines[1] ?? '', /^module CountProofs {2}\(gen\/count\/proofs\/CountProofs\.tla; \d+\.\d s\)$/);
    assert.match(lines[2] ?? '', /^ {2}proved {6}InvInductive \(line 6\): \d+ proved, \d+ trivial, 0 failed$/);
    assert.match(lines[3] ?? '', /^ {2}proved {6}BoundedHolds \[proves CNT-BND-1\] \(line 10\): \d+ proved, \d+ trivial, 0 failed$/);
    assert.equal(lines[4], 'prove: 2 theorems, 2 proved, 0 not proved');
    assert.ok(f.exists('.tools/tlapm-cache/count/CountProofs.tlaps/fingerprints'));
    f.write('gen/count/proofs/CountProofs.tla', proofsWith(FALSE_THEOREM));
    r = await runIn(f, ['prove', 'count', 'CountProofs']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /\n {2}NOT PROVED {2}Below \[proves CNT-BND-1\] \(line 17\): \d+ proved, \d+ trivial, \d failed; \d obligations? failed\n {6}obligation failed at CountProofs\.tla:\d+:\d+-\d+ \(.*\):\n {8}ASSUME/);
    assert.match(r.stdout, /\nproblem: TLA-9 gen\/count\/proofs\/CountProofs\.tla:17 {2}the statement of Below is not exactly 'S => \[\]P'.*\nprove: 3 theorems, 2 proved, 1 not proved; 1 problem\n$/);
    // the cache: a second run gives the same verdicts (tlapm may print a cached obligation slightly differently); --fresh ignores it
    const verdictsOf = (text: string): string => text.split('\n').filter((l) => !/^ {6}/.test(l)).join('\n').replace(/\d+\.\d s/g, '');
    const again = await runIn(f, ['prove', 'count']);
    assert.equal(verdictsOf(again.stdout), verdictsOf(r.stdout));
    assert.match((await runIn(f, ['prove', 'count', '--fresh'])).stdout, /^prove count: .*\(not read: --fresh\)/);
    const j = JSON.parse((await runIn(f, ['--json', 'prove', 'count'])).stdout);
    assert.deepEqual(j.modules[0].theorems.map((t: { theorem: string; proved: boolean }) => [t.theorem, t.proved]), [['InvInductive', true], ['BoundedHolds', true], ['Below', false]]);
    const after = fs.readdirSync(path.join(f.root, 'gen', 'count'), { recursive: true }).map(String).sort();
    assert.deepEqual(after, before);
    // refusals
    assert.equal((await runIn(f, ['prove'])).code, 2);
    assert.match((await runIn(f, ['prove', 'count', 'Nope'])).stderr, /^prove: Nope is not a proof module of count \(CountProofs\)\n$/);
    assert.match((await runIn(f, ['prove', 'alpha'])).stderr, /^prove: alpha has target ts; proofs belong to a tla unit\n$/);
    assert.match((await runIn(f, ['prove', 'chan'])).stderr, /^prove: chan has no proof modules/);
    assert.equal((await runIn(f, ['prove', 'count', '--fast'])).code, 2);
  });
});

test('tla proofs: doctor reports the prover when a node says proved', { skip: await needsTlc() }, async () => {
  await withProof((f) => {
    const d = f.run('doctor');
    assert.match(d.stdout, /^FAIL {2}tla: a node says proved: and the proof system is not installed: no \.tools\/tlapm-[0-9a-f]{12}\/bin\/tlapm; run: specgraph --root <project> fetch-tools/m);
  }, {}, { noProver: true });
  if ((await needsProver()) !== false) return;
  await withProof((f) => {
    assert.match(f.run('doctor').stdout, /^ok {4}tla: the proof system is installed: .*tlapm \S+ \((?:the tool's default for the 1\.6\.0-pre address, which goes stale whenever upstream republishes; archive sha256 checked|tla\.tlapm in spec\/config\.json)\)$/m);
  });
  // a project with no proved: no prover line
  const f = await makeTlaFixture();
  try {
    assert.doesNotMatch(f.run('doctor').stdout, /proof system/);
  } finally {
    f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// fetch-tools: the prover (a small local archive stands in for the 58 MB download)

/** A .tar.gz with tlapm/bin/tlapm, a script that prints `version`: its bytes, sha256 and short hash. */
function fakeArchive(dir: string, version: string): { data: Buffer; sha256: string; short: string } {
  const src = path.join(dir, `src-${version}`);
  fs.mkdirSync(path.join(src, 'tlapm', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(src, 'tlapm', 'bin', 'tlapm'), `#!/bin/sh\necho ${version}\n`, { mode: 0o755 });
  const archive = path.join(dir, `tlapm-${version}.tar.gz`);
  const r = spawnSync('tar', ['-czf', archive, '-C', src, 'tlapm']);
  assert.equal(r.status, 0, String(r.stderr));
  const data = fs.readFileSync(archive);
  const sha256 = createHash('sha256').update(data).digest('hex');
  return { data, sha256, short: sha256.slice(0, 12) };
}

/** The test hook that replaces the download: every address gets `archive` (the addresses asked for are kept). */
function serving(archive: { data: Buffer }): { calls: string[]; extra: Record<string, unknown> } {
  const calls: string[] = [];
  return { calls, extra: { tlapmDownload: async (url: string) => (calls.push(url), archive.data) } };
}

const prover = (f: Fixture, tla: Record<string, unknown>): void => f.write('spec/config.json', projectConfig({ tla }));
const toolsBuilds = (f: Fixture): string[] => (fs.existsSync(path.join(f.root, '.tools')) ? fs.readdirSync(path.join(f.root, '.tools')).filter((x) => /tlapm/.test(x)).sort() : []);
const doctorProver = (f: Fixture): string => f.run('doctor').stdout.split('\n').find((l) => / tla: (?:a node says proved|the proof system)/.test(l)) ?? '';

async function withArchives(t: { skip: (m: string) => void; after: (fn: () => void) => void }, fn: (a: { one: ReturnType<typeof fakeArchive>; two: ReturnType<typeof fakeArchive> }) => Promise<void>): Promise<void> {
  if ((await tlaJar()) === null) {
    t.skip('Java or the TLA+ tools are not available');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tlapm-archive-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  await fn({ one: fakeArchive(tmp, 'fake-1'), two: fakeArchive(tmp, 'fake-2') });
}

const DEFAULT_SHORT = TLAPM_DEFAULT.sha256.slice(0, 12);

test('tla proofs: fetch-tools installs the prover when a node says proved (or with --prover); the default archive\'s hash mismatching names the rolling pre-release and the three ways out', async (t) => {
  await withArchives(t, async ({ one }) => {
    // A project with no proved: fetch-tools fetches the jar only, unless asked.
    const plain = await makeTlaFixture();
    try {
      const s = serving(one);
      const r = await runIn(plain, ['fetch-tools'], s.extra);
      assert.equal(r.code, 0, r.stderr);
      assert.doesNotMatch(r.stdout, /tlapm/);
      assert.deepEqual(s.calls, []);
      prover(plain, { tlapmSha256: one.sha256 });
      const p = await runIn(plain, ['fetch-tools', '--prover'], s.extra);
      assert.equal(p.code, 0, p.stderr);
      assert.equal(p.stdout.split('\n').slice(-2)[0], `fetched tlapm fake-1 into .tools/tlapm-${one.short}/ (archive sha256 ${one.short}…, tla.tlapmSha256 in spec/config.json, at the default 1.6.0-pre address)`);
      assert.deepEqual(s.calls, [TLAPM_DEFAULT.url]);
      assert.equal(plain.read(`.tools/tlapm-${one.short}/${TLAPM_MARKER}`), `${one.sha256}\n`);
      assert.equal((await runIn(plain, ['fetch-tools', '--nope'])).code, 2);
    } finally {
      plain.cleanup();
    }
    await withProof(async (f) => {
      // the default: the archive at the address is not the one the tool expects; nothing written
      const s = serving(one);
      let r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.code, 1);
      assert.deepEqual(s.calls, [TLAPM_DEFAULT.url]);
      assert.equal(r.stderr, [
        `fetch-tools: ${TLAPM_DEFAULT.url} has sha256 ${one.sha256}, not ${TLAPM_DEFAULT.sha256} (the tool's default for that address); nothing written.`,
        '  That address is a rolling pre-release of tlapm (1.6.0-pre): upstream replaces the file there without notice, so any hash expected of it goes stale. The ways out, under "tla" in spec/config.json:',
        '  (a) keep a copy of an archive you trust somewhere you control and set "tlapmUrl" (its https address) and "tlapmSha256" (its sha256): the durable way; a hash alone will go stale again',
        `  (b) to accept the build now at the default address, once you have decided to trust it: set "tlapmSha256" to ${one.sha256}`,
        '  (c) install tlapm yourself and set "tlapm" under "tla" in spec/config.json to the path of its tlapm executable',
        '',
      ].join('\n'));
      assert.deepEqual(toolsBuilds(f), []);
      const j = JSON.parse((await runIn(f, ['--json', 'fetch-tools'], s.extra)).stdout);
      assert.deepEqual([j.prover.action, j.prover.source, j.prover.got, j.prover.sha256], ['failed', 'default', one.sha256, TLAPM_DEFAULT.sha256]);
      // another platform: the default address has no build for it
      r = await runIn(f, ['fetch-tools'], { ...s.extra, tlapmPlatform: 'darwin-arm64' });
      assert.equal(r.code, 1);
      assert.equal(r.stderr, 'fetch-tools: the 1.6.0-pre archive of the proof system (tlapm) is for linux-x64, not darwin-arm64: set "tlapmUrl" and "tlapmSha256" under "tla" in spec/config.json to an archive for darwin-arm64 (top directory tlapm/), or install tlapm yourself and set "tlapm" under "tla" in spec/config.json to the path of its tlapm executable\n');
      // doctor: not installed, at the default's directory
      assert.match(doctorProver(f), new RegExp(`^FAIL {2}tla: a node says proved: and the proof system is not installed: no \\.tools/tlapm-${DEFAULT_SHORT}/bin/tlapm; run: specgraph --root <project> fetch-tools`));
    }, {}, { noProver: true });
  });
});

test('tla proofs: tla.tlapmSha256 accepts another archive; changing it replaces the installed build (the version shown is the installed tlapm\'s)', async (t) => {
  await withArchives(t, async ({ one, two }) => {
    await withProof(async (f) => {
      // a build from before builds were keyed by hash
      fs.mkdirSync(path.join(f.root, '.tools', 'tlapm-1.6.0-pre', 'bin'), { recursive: true });
      prover(f, { tlapmSha256: one.sha256.toUpperCase() });
      const s = serving(one);
      let r = await runIn(f, ['--json', 'fetch-tools'], s.extra);
      assert.equal(r.code, 0, r.stderr);
      let j = JSON.parse(r.stdout);
      assert.deepEqual([j.prover.action, j.prover.source, j.prover.tlapm, j.prover.dir, j.prover.removed], ['replaced', 'sha256', 'fake-1', `.tools/tlapm-${one.short}`, ['.tools/tlapm-1.6.0-pre']]);
      assert.deepEqual(toolsBuilds(f), [`tlapm-${one.short}`]);
      r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.stdout.split('\n').slice(-2)[0], `tlapm fake-1 already present: .tools/tlapm-${one.short}/ (archive sha256 ${one.short}…, tla.tlapmSha256 in spec/config.json, at the default 1.6.0-pre address)`);
      assert.equal(s.calls.length, 1, 'already present: nothing downloaded');
      assert.equal(doctorProver(f), `ok    tla: the proof system is installed: .tools/tlapm-${one.short}/bin/tlapm, tlapm fake-1 (tla.tlapmSha256 in spec/config.json, at the default 1.6.0-pre address; archive sha256 checked)`);
      // the project accepts another archive: the installed build is not used, then replaced
      prover(f, { tlapmSha256: two.sha256 });
      assert.match(doctorProver(f), new RegExp(`^FAIL {2}tla: a node says proved: and the proof system is not installed: no \\.tools/tlapm-${two.short}/bin/tlapm \\(\\.tools/tlapm-${one.short}/ holds the build of another archive: the archive accepted has changed; it is now that of tla\\.tlapmSha256 in spec/config\\.json, at the default 1\\.6\\.0-pre address\\); run: `));
      assert.match(details(f, 'count').get('proof CountProofs: BoundedHolds')?.detail ?? '', new RegExp(`^the proof system is not installed: no \\.tools/tlapm-${two.short}/bin/tlapm `));
      r = await runIn(f, ['fetch-tools'], serving(two).extra);
      assert.equal(r.code, 0, r.stderr);
      assert.equal(r.stdout.split('\n').slice(-2)[0], `fetched tlapm fake-2 into .tools/tlapm-${two.short}/ (archive sha256 ${two.short}…, tla.tlapmSha256 in spec/config.json, at the default 1.6.0-pre address); removed the build it replaces: .tools/tlapm-${one.short}/`);
      assert.deepEqual(toolsBuilds(f), [`tlapm-${two.short}`]);
      assert.match(doctorProver(f), /, tlapm fake-2 \(/);
      // a build whose marker does not record the hash is not used
      fs.writeFileSync(path.join(f.root, '.tools', `tlapm-${two.short}`, TLAPM_MARKER), `${one.sha256}\n`);
      assert.match(doctorProver(f), new RegExp(`^FAIL {2}tla: a node says proved: and \\.tools/tlapm-${two.short} is not the build of the archive with sha256 ${two.short}… \\(tla\\.tlapmSha256 in spec/config\\.json, at the default 1\\.6\\.0-pre address\\): its \\.archive-sha256 does not record that hash; run fetch-tools --prover again$`));
      j = JSON.parse((await runIn(f, ['--json', 'fetch-tools'], serving(two).extra)).stdout);
      assert.deepEqual([j.prover.action, j.prover.tlapm], ['fetched', 'fake-2']);
    }, {}, { noProver: true });
  });
});

test('tla proofs: tla.tlapmUrl needs tla.tlapmSha256; with it, fetch-tools downloads from that address; tla.tlapm wins over both', async (t) => {
  await withArchives(t, async ({ one, two }) => {
    await withProof(async (f) => {
      const mirror = 'https://mirror.example/tools/tlapm-linux.tar.gz';
      // without the hash: a graph error, and fetch-tools refuses (it does not fall back to the default)
      prover(f, { tlapmUrl: mirror });
      assert.ok(errorsOf(f).includes('spec/config.json: tla.tlapmUrl: needs tla.tlapmSha256, the sha256 of the archive at that address (a project that keeps its own copy of the archive names both)'), errorsOf(f).join('\n'));
      const s = serving(one);
      let r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.code, 1);
      assert.equal(r.stderr, 'fetch-tools: spec/config.json: tla.tlapmUrl: needs tla.tlapmSha256, the sha256 of the archive at that address (a project that keeps its own copy of the archive names both); the proof system was not fetched\n');
      assert.deepEqual([s.calls, toolsBuilds(f)], [[], []]);
      assert.match(doctorProver(f), /the proof system is not installed: tla\.tlapmUrl in spec\/config\.json needs tla\.tlapmSha256/);
      // an invalid hash is not replaced by the default either
      prover(f, { tlapmSha256: 'abc' });
      r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.stderr, 'fetch-tools: spec/config.json: tla.tlapmSha256: must be the sha256 of a tlapm archive: 64 hexadecimal digits (got "abc"); the proof system was not fetched\n');
      prover(f, { tlapmUrl: 'http://mirror.example/t.tar.gz', tlapmSha256: one.sha256 });
      assert.ok(errorsOf(f).includes('spec/config.json: tla.tlapmUrl: must be the https:// address of a tlapm archive (.tar.gz, top directory tlapm/) (got "http://mirror.example/t.tar.gz")'), errorsOf(f).join('\n'));
      assert.deepEqual(s.calls, []);
      // with both: that address, that hash (and no platform refusal: the project chose its archive)
      prover(f, { tlapmUrl: mirror, tlapmSha256: one.sha256 });
      assert.deepEqual(errorsOf(f), []);
      r = await runIn(f, ['fetch-tools'], { ...s.extra, tlapmPlatform: 'darwin-arm64' });
      assert.equal(r.code, 0, r.stderr);
      assert.deepEqual(s.calls, [mirror]);
      assert.equal(r.stdout.split('\n').slice(-2)[0], `fetched tlapm fake-1 into .tools/tlapm-${one.short}/ (archive sha256 ${one.short}…, tla.tlapmUrl and tla.tlapmSha256 in spec/config.json)`);
      assert.equal(doctorProver(f), `ok    tla: the proof system is installed: .tools/tlapm-${one.short}/bin/tlapm, tlapm fake-1 (tla.tlapmUrl and tla.tlapmSha256 in spec/config.json; archive sha256 checked)`);
      // the mirror serves another archive: nothing written; the ways out
      prover(f, { tlapmUrl: mirror, tlapmSha256: two.sha256 });
      r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.code, 1);
      assert.deepEqual(r.stderr.split('\n').slice(0, 3), [
        `fetch-tools: ${mirror} has sha256 ${one.sha256}, not ${two.sha256} (tla.tlapmSha256 in spec/config.json); nothing written.`,
        '  That address is tla.tlapmUrl in spec/config.json: the archive there is not the one the project accepted. The ways out, under "tla" in spec/config.json:',
        '  (a) keep a copy of an archive you trust somewhere you control and set "tlapmUrl" (its https address) and "tlapmSha256" (its sha256): the durable way; a hash alone will go stale again',
      ]);
      assert.match(r.stderr, new RegExp(`\\n {2}\\(b\\) to accept the build now at that address, once you have decided to trust it: set "tlapmSha256" to ${one.sha256}\\n {2}\\(c\\) install tlapm yourself`));
      assert.deepEqual(toolsBuilds(f), [`tlapm-${one.short}`]);
      // a tlapm the project installed itself wins: nothing fetched, whatever tlapmUrl and tlapmSha256 say
      const own = path.join(f.root, '.tools', `tlapm-${one.short}`, 'bin', 'tlapm');
      prover(f, { tlapm: own, tlapmUrl: mirror, tlapmSha256: two.sha256 });
      r = await runIn(f, ['fetch-tools'], s.extra);
      assert.equal(r.code, 0, r.stderr);
      assert.equal(r.stdout.split('\n').slice(-2)[0], `tlapm fake-1: tla.tlapm in spec/config.json (${own}); nothing to fetch`);
      assert.equal(s.calls.length, 2);
      assert.equal(doctorProver(f), `ok    tla: the proof system is installed: .tools/tlapm-${one.short}/bin/tlapm, tlapm fake-1 (tla.tlapm in spec/config.json)`);
      prover(f, { tlapm: 'nowhere/tlapm', tlapmSha256: one.sha256 });
      assert.equal(details(f, 'count').get('proof CountProofs: BoundedHolds')?.detail, 'the proof system is not installed: tla.tlapm in spec/config.json names nowhere/tlapm, which does not exist');
    }, {}, { noProver: true });
  });
});

// ---------------------------------------------------------------------------
// Restrictions and sign-off (TLA-10)

test('tla proofs: restrictions are validated (requirements of the node, outside proved, only with proved, a tla node only)', async () => {
  await withProof((f) => {
    f.edit('spec/nodes/count.md', 'restrictions: [CNT-MAX-1]', 'restrictions: [CNT-MAX-1, CNT-BND-1, CHAN-FIFO-1]');
    const e = errorsOf(f);
    assert.ok(e.includes("spec/nodes/count.md: 'restrictions' names 'CNT-BND-1', which is in proved: a restriction narrows a guarantee; it is not one"), e.join('\n'));
    assert.ok(e.includes("spec/nodes/count.md: 'restrictions' names 'CHAN-FIFO-1', which is not a requirement of this node"));
    f.edit('spec/nodes/count.md', 'restrictions: [CNT-MAX-1, CNT-BND-1, CHAN-FIFO-1]', 'restrictions: [CNT-MAX-1]');
    f.edit('spec/nodes/count.md', 'proved: [CNT-BND-1]', 'proved: []');
    assert.ok(errorsOf(f).includes("spec/nodes/count.md: 'restrictions' is set, but 'proved' is empty: a restriction narrows where a proved guarantee holds"));
    f.edit('spec/nodes/alpha.md', 'depends: []   # leaf', 'depends: []\nrestrictions: [ALPHA-ADD-1]');
    assert.ok(errorsOf(f).includes("spec/nodes/alpha.md: 'restrictions' applies to a node with target: tla only"));
  }, {}, { noProver: true });
});

test('tla proofs: TLA-10 every model ASSUME is a listed restriction, every restriction is in a standing decision, \\* without: is checked', async () => {
  await withProof((f) => {
    assert.equal(rows(f, 'count').get('TLA-10')?.status, 'pass');
    const [u] = checkUnits(loadSpec(f.root), ['count'], false);
    assert.deepEqual(u?.warnings.map((w) => `${w.file}:${w.line} ${w.message}`), ["spec/nodes/count.md:21 no broader failure recorded for CNT-MAX-1: the restriction is not shown to be needed (add a cfg with '\\* without: CNT-MAX-1' and an expected violation)"]);
    // an ASSUME whose requirement is not listed in restrictions
    f.edit('spec/nodes/count.md', 'restrictions: [CNT-MAX-1]\n', '');
    assert.deepEqual(failing(f, 'count')['TLA-10'], ["gen/count/Count.tla:5 module-level ASSUME in the model cites CNT-MAX-1, none of them in the node's restrictions: an assumption about the constants narrows every proof, so it is a restriction, listed in restrictions and signed off in a decision record"]);
    f.edit('gen/count/Count.tla', '\\* req: CNT-MAX-1\n', '\\* req-none: CNT-MAX-1 — see below\n');
    assert.deepEqual(failing(f, 'count')['TLA-10'], ["gen/count/Count.tla:5 module-level ASSUME in the model cites no requirement in the node's restrictions: an assumption about the constants narrows every proof, so it is a restriction, listed in restrictions and signed off in a decision record"]);
  }, {}, { noProver: true });
  await withProof((f) => {
    // a restriction no standing decision affects: withdrawn, then absent
    f.write('spec/decisions/count-max-nat.md', decisionMd('count-max-nat', { status: 'withdrawn', affects: ['CNT-MAX-1'] }));
    assert.deepEqual(failing(f, 'count')['TLA-10'], ["spec/nodes/count.md:21 restriction CNT-MAX-1 is in no decision record's affects: write one (status: needs-owner until the owner rules), so that the restriction is signed off, not assumed"]);
    // awaiting the owner: not a finding, but warned and noted by status
    f.write('spec/decisions/count-max-nat.md', decisionMd('count-max-nat', { status: 'needs-owner', affects: ['CNT-MAX-1'] }));
    assert.equal(rows(f, 'count').get('TLA-10')?.status, 'pass');
    const [u] = checkUnits(loadSpec(f.root), ['count'], false);
    assert.ok(u?.warnings.some((w) => w.message === "restriction CNT-MAX-1 of the proved guarantees awaits the owner's sign-off (count-max-nat: needs-owner)"));
    assert.match(f.run('status').stdout, /\n {2}count +missing +no lock\.json\n +note: target tla; proves CNT-BND-1\n +note: restriction CNT-MAX-1 of the proofs awaits the owner's sign-off \(count-max-nat: needs-owner\)\n/);
    // \* without: names restrictions, on a cfg that expects a violation
    f.edit('gen/count/check/CountProps.reach.cfg', '\\* bound: Max = 2\n', '\\* bound: Max = 2\n\\* without: CNT-MAX-1, CNT-NOPE-1\n');
    f.edit('gen/count/check/CountProps.cfg', '\\* bound: Max = 3\n', '\\* bound: Max = 3\n\\* without: CNT-MAX-1\n\\* without: whatever\n');
    assert.deepEqual(failing(f, 'count')['TLA-10'], [
      "gen/count/check/CountProps.cfg:2 \\* without: on a cfg that expects no violation: a broader failure is a run where the restriction does not hold and a guarantee is violated ('\\* expect: violation <Property>')",
      "gen/count/check/CountProps.cfg:3 malformed \\* without: comment (expected '\\* without: <ID>, <ID>', the restrictions this run does not keep): \\* without: whatever",
      "gen/count/check/CountProps.reach.cfg:2 \\* without: CNT-NOPE-1, which is not in the node's restrictions",
    ]);
  }, {}, { noProver: true });
});

/** The count unit with a guarantee proved under a restriction (Max <= 5), a broader failure for it, and its decision awaiting the owner. */
const RESTRICTED: Record<string, string> = {
  'spec/nodes/count.md': COUNT_FILES['spec/nodes/count.md']!
    .replace('checked-only: [CNT-BND-1, CNT-REACH-1]', 'checked-only: [CNT-BND-1, CNT-REACH-1, CNT-SMALL-1]')
    .replace('proved: [CNT-BND-1]', 'proved: [CNT-BND-1, CNT-SMALL-1]')
    .replace('restrictions: [CNT-MAX-1]', 'restrictions: [CNT-MAX-1, CNT-LIM-1]')
    .replace('- **CNT-REACH-1** n can reach Max.', '- **CNT-REACH-1** n can reach Max.\n- **CNT-SMALL-1** n never exceeds 5.\n- **CNT-LIM-1** CNT-SMALL-1 is proved for Max at most 5 only. Beyond it n exceeds 5.'),
  'spec/decisions/count-lim.md': decisionMd('count-lim', { status: 'needs-owner', affects: ['CNT-LIM-1'], title: 'CNT-SMALL-1 is proved for Max at most 5' }),
  'gen/count/Count.tla': COUNT_FILES['gen/count/Count.tla']!.replace('VARIABLE n\n', 'VARIABLE n\n\\* req-none: CNT-LIM-1 — a restriction of the proofs; the model stays broad\n'),
  // The restriction is a hypothesis in the property's definition, written by the property writer; Small is the unrestricted property.
  'gen/count/check/CountProps.tla': COUNT_FILES['gen/count/check/CountProps.tla']!.replace('====\n', '\\* check: CNT-SMALL-1\nSmall == n <= 5\n\n\\* check: CNT-SMALL-1\nSmallWhenLimited == Max <= 5 => Small\n====\n'),
  'gen/count/check/CountProps.cfg': COUNT_FILES['gen/count/check/CountProps.cfg']!.replace('INVARIANT Bounded', 'INVARIANT Bounded\nINVARIANT SmallWhenLimited'),
  'gen/count/check/CountProps.big.cfg': '\\* bound: Max = 6 (beyond CNT-LIM-1)\n\\* without: CNT-LIM-1\n\\* expect: violation Small\nCONSTANT Max = 6\nSPECIFICATION Spec\nINVARIANT Small\n',
  'gen/count/proofs/CountProofs.tla': proofsWith(`\\* proves: CNT-SMALL-1
THEOREM SmallHolds == Spec => []SmallWhenLimited
<1>1. Init => Inv
  BY MaxNat DEF Init, Inv
<1>2. Inv => SmallWhenLimited
  BY MaxNat DEF Inv, SmallWhenLimited, Small
<1>. QED BY <1>1, <1>2, InvInductive, PTL DEF Spec`),
};

test('tla proofs: check reports the restrictions, their sign-off and broader failures; lock warns and does not refuse', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    assert.equal(rows(f, 'count').get('TLA-10')?.status, 'pass', JSON.stringify(failing(f, 'count')));
    const r = f.run('check', 'count');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, / {11}pass {2}CountProofs: SmallHolds {9}proved; .*; under the unit's restrictions CNT-MAX-1, CNT-LIM-1\n {19}statement: Spec => \[\]SmallWhenLimited\n {19}Spec, defined at gen\/count\/Count\.tla:\d+:\n {21}Spec == Init \/\\ \[\]\[Next\]_n\n {19}SmallWhenLimited, defined at gen\/count\/check\/CountProps\.tla:\d+:\n {21}SmallWhenLimited == Max <= 5 => Small\n/);
    assert.match(r.stdout, /\n {9}restrictions {2}\(the proved guarantees hold only under these; which theorem uses which is not tracked\)\n {11}CNT-MAX-1 {2}Max is a natural number\.\n {15}signed off: decision count-max-nat \(spec\/decisions\/count-max-nat\.md\)\n {15}no broader failure recorded for CNT-MAX-1: the restriction is not shown to be needed\n {11}CNT-LIM-1 {2}CNT-SMALL-1 is proved for Max at most 5 only\.\n {15}awaiting the owner's sign-off \(needs-owner\): decision count-lim \(spec\/decisions\/count-lim\.md\)\n {15}broader failure: cfg CountProps\.big \(Max = 6 \(beyond CNT-LIM-1\)\); traces\/CountProps\.big\.Small\.json\n/);
    assert.match(r.stdout, /pass {2}Small \(expected violation\) +expected violation found/);
    assert.ok(f.exists('gen/count/traces/CountProps.big.Small.json'), 'the broader failure is committed evidence');
    assert.match(r.stdout, /warning: spec\/nodes\/count\.md:\d+: restriction CNT-LIM-1 of the proved guarantees awaits the owner's sign-off \(count-lim: needs-owner\)/);
    const l = f.run('lock', 'count');
    assert.equal(l.code, 0, l.stdout + l.stderr);
    assert.match(l.stderr, /^warning: count: restriction CNT-LIM-1 of the proved guarantees awaits the owner's sign-off \(count-lim: needs-owner\)$/m);
    assert.match(l.stderr, /^warning: count: no broader failure recorded for CNT-MAX-1: the restriction is not shown to be needed/m);
    assert.doesNotMatch(l.stderr, /no broader failure recorded for CNT-LIM-1/);
  }, RESTRICTED);
});

// ---------------------------------------------------------------------------
// What is proved is exactly what TLC checks (TLA-8 theorems outside proofs/, TLA-9 exact form)

/** COUNT_PROOFS with BoundedHolds' statement and proof replaced. */
const boundedHolds = (statement: string, proof: string): string => COUNT_PROOFS.replace(/THEOREM BoundedHolds == [\s\S]*====\n/, `THEOREM BoundedHolds == ${statement}\n${proof}\n====\n`);

const CHEAT_FINDING = (file: string, line: number): string => `${file}:${line} THEOREM Cheat outside proofs/, in a module the proof module CountProofs reaches: tlapm uses it as a fact without proving it (it proves only the modules it is run on, which are those of proofs/); move it into proofs/, or drop it`;

test('tla proofs: TLA-8 an unproved theorem in a property module or in the model, which tlapm would take as a fact', async () => {
  await withProof((f) => {
    f.edit('gen/count/check/CountProps.tla', '====\n', 'THEOREM Cheat == Spec => []Bounded\n====\n');
    f.write('gen/count/proofs/CountProofs.tla', boundedHolds('Spec => []Bounded', '  BY Cheat'));
    assert.deepEqual(failing(f, 'count')['TLA-8'], [CHEAT_FINDING('gen/count/check/CountProps.tla', 10)]);
  }, {}, { noProver: true });
  await withProof((f) => {
    f.edit('gen/count/Count.tla', '====\n', 'THEOREM Cheat == Spec => [](n \\in 0..Max)\n====\n');
    f.write('gen/count/proofs/CountProofs.tla', boundedHolds('Spec => []Bounded', '  BY Cheat, PTL DEF Bounded'));
    assert.deepEqual(failing(f, 'count')['TLA-8'], [CHEAT_FINDING('gen/count/Count.tla', 20)]);
  }, {}, { noProver: true });
});

test('tla proofs: TLA-8 a unit module named like a standard or proof-library module (a local file shadows it in tlapm)', async () => {
  await withProof((f) => {
    f.write('gen/count/proofs/TLAPS.tla', '---- MODULE TLAPS ----\nPTL == TRUE\n====\n');
    assert.deepEqual(failing(f, 'count')['TLA-8'], ['gen/count/proofs/TLAPS.tla:1 module TLAPS has the name of a standard or proof-library module: tlapm would read this file in place of the trusted one; rename it']);
  }, {}, { noProver: true });
});

test('tla proofs: TLA-9 the statement is exactly S => []P (or S => P) of a cfg, with S and P the unit\'s own', async () => {
  const notExact = (stmt: string): string => `gen/count/proofs/CountProofs.tla:10 the statement of BoundedHolds is not exactly 'S => []P' (P an INVARIANT of a cfg) or 'S => P' (P a PROPERTY), S and P names: what is proved must be exactly what TLC checks, with the bound removed; a hypothesis or restriction goes into the definition of P (or of S) in check/, written by the property writer, not into the theorem${stmt}`;
  const cases: [string, string][] = [
    ['ASSUME FALSE PROVE Spec => []Bounded', '  OBVIOUS'],
    ['Spec => [](Bounded /\\ n >= 0)', '  OMITTED'],
    ['Max > 0 => (Spec => []Bounded)', '  OMITTED'],
    ['Spec => <>Bounded', '  OMITTED'],
  ];
  for (const [stmt, proof] of cases) {
    await withProof((f) => {
      f.write('gen/count/proofs/CountProofs.tla', boundedHolds(stmt, proof));
      assert.deepEqual(failing(f, 'count')['TLA-9'], [notExact('')], stmt);
    }, {}, { noProver: true });
  }
  // accepted spellings
  for (const stmt of ['(Spec => []Bounded)', '(Spec) => ([]Bounded)', 'Spec  =>  [] (Bounded)']) {
    await withProof((f) => {
      f.write('gen/count/proofs/CountProofs.tla', boundedHolds(stmt, '  OMITTED'));
      assert.equal(failing(f, 'count')['TLA-9'], undefined, stmt);
    }, {}, { noProver: true });
  }
});

test('tla proofs: TLA-9 the cfg that backs the statement: SPECIFICATION S with P as an INVARIANT ([]P) or a PROPERTY (P), not INIT and NEXT, citing the IDs', async () => {
  await withProof((f) => {
    f.write('gen/count/check/CountProps.cfg', '\\* bound: Max = 3\nCONSTANT Max = 3\nINIT Init\nNEXT Next\nINVARIANT Bounded\n');
    assert.deepEqual(failing(f, 'count')['TLA-9'], ['gen/count/proofs/CountProofs.tla:10 BoundedHolds states Spec => []Bounded, and the cfgs that check Bounded as an INVARIANT use INIT and NEXT: a proved guarantee is backed by a cfg with SPECIFICATION Spec, the formula the theorem states']);
  }, {}, { noProver: true });
  await withProof((f) => {
    // []P stated where the cfg checks P as a PROPERTY: the forms must match
    f.write('gen/count/proofs/CountProofs.tla', boundedHolds('Spec => Bounded', '  OMITTED'));
    assert.deepEqual(failing(f, 'count')['TLA-9'], ["gen/count/proofs/CountProofs.tla:10 BoundedHolds states Spec => Bounded, and no cfg has SPECIFICATION Spec and Bounded as an PROPERTY (not as an expected violation): what is proved must be exactly what TLC checks (an INVARIANT P is stated 'S => []P', a PROPERTY 'S => P')"]);
  }, {}, { noProver: true });
  await withProof((f) => {
    // a temporal PROPERTY, stated as S => P, is accepted
    f.edit('gen/count/check/CountProps.tla', '====\n', '\\* check: CNT-BND-1\nAlwaysBounded == []Bounded\n====\n');
    f.write('gen/count/check/CountProps.temporal.cfg', '\\* bound: Max = 3\nCONSTANT Max = 3\nSPECIFICATION Spec\nPROPERTY AlwaysBounded\n');
    f.edit('gen/count/proofs/CountProofs.tla', '====\n', '\\* proves: CNT-BND-1\nTHEOREM AlwaysHolds == Spec => AlwaysBounded\n  BY BoundedHolds DEF AlwaysBounded\n====\n');
    assert.equal(failing(f, 'count')['TLA-9'], undefined);
    // the property's \* check: line must cite every ID the theorem proves
    f.edit('gen/count/check/CountProps.tla', '\\* check: CNT-BND-1\nAlwaysBounded', '\\* check: CNT-REACH-1\nAlwaysBounded');
    assert.deepEqual(failing(f, 'count')['TLA-9'], ['gen/count/proofs/CountProofs.tla:17 AlwaysHolds proves CNT-BND-1, which the \\* check: line of AlwaysBounded does not cite: the property a theorem proves verifies every ID the theorem cites']);
  }, {}, { noProver: true });
});

test('tla proofs: TLA-9 a proof module binding S or P, or using INSTANCE', async () => {
  const binds = (n: string, line: string): string => `gen/count/proofs/CountProofs.tla:10 BoundedHolds states Spec => []Bounded, and proof module CountProofs binds the name ${n} (line ${line}): S and P must mean the unit's own definitions, so no proof module defines or declares them`;
  for (const [text, n, line] of [['Spec == Init', 'Spec', '3'], ['CONSTANT Bounded', 'Bounded', '3'], ['LOCAL Bounded(x) == x', 'Bounded', '3']] as const) {
    await withProof((f) => {
      f.edit('gen/count/proofs/CountProofs.tla', 'EXTENDS CountProps, TLAPS\n', `EXTENDS CountProps, TLAPS\n${text}\n`);
      // the line numbers below it move by one: the theorem is at 11
      assert.deepEqual(failing(f, 'count')['TLA-9'], [binds(n, line).replace('CountProofs.tla:10', 'CountProofs.tla:11')], text);
    }, {}, { noProver: true });
  }
  await withProof((f) => {
    f.edit('gen/count/proofs/CountProofs.tla', 'EXTENDS CountProps, TLAPS\n', 'EXTENDS CountProps, TLAPS\nC == INSTANCE Count WITH Max <- 1\n');
    assert.deepEqual(failing(f, 'count')['TLA-9'], ['gen/count/proofs/CountProofs.tla:3 INSTANCE in a proof module: an instance (with WITH) can substitute the constants under the names a theorem states; a proof module EXTENDS the modules it needs']);
  }, {}, { noProver: true });
});

test('tla proofs: a proof that tlapm accepts but TLA-8 or TLA-9 does not let count fails its check', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    const d = details(f, 'count').get('proof CountProofs: BoundedHolds');
    assert.equal(d?.outcome, 'violated');
    assert.equal(d?.detail, "proved by tlapm, but not counted: 1 TLA-8/TLA-9 finding (the unit's check lists them)");
    assert.equal(d?.proof?.lines[0], `not counted: TLA-8 ${CHEAT_FINDING('gen/count/check/CountProps.tla', 10).replace(':10 ', ':10: ')}`);
    assert.equal(f.run('check', 'count').code, 1);
  }, {
    'gen/count/check/CountProps.tla': COUNT_FILES['gen/count/check/CountProps.tla']!.replace('====\n', 'THEOREM Cheat == Spec => []Bounded\n====\n'),
    'gen/count/proofs/CountProofs.tla': boundedHolds('Spec => []Bounded', '  BY Cheat'),
  });
  await withProof((f) => {
    assert.equal(details(f, 'count').get('proof CountProofs: BoundedHolds')?.outcome, 'violated');
  }, { 'gen/count/proofs/CountProofs.tla': boundedHolds('ASSUME FALSE PROVE Spec => []Bounded', '  OBVIOUS') });
});

test('tla proofs: a proved guarantee changes: property changed, red-first captures the failing proof, the proof is patched, lock --selective', { skip: await needsProver() }, async () => {
  await withProof((f) => {
    const statusOf = (): string => JSON.parse(f.run('status', '--json').stdout).nodes.find((n: { id: string }) => n.id === 'count').status;
    let r = f.run('lock', 'count');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    // The guarantee now also says that Max is a natural number.
    f.edit('spec/nodes/count.md', '**CNT-BND-1** n is always between 0 and Max.', '**CNT-BND-1** n is always between 0 and Max, and Max is a natural number.');
    assert.equal(statusOf(), 'stale-body');
    r = f.run('plan', 'count');
    assert.match(r.stdout, /code to re-check \(1\):\n {4}gen\/count\/proofs\/CountProofs\.tla:9 {2}req: CNT-BND-1\n/);
    assert.match(r.stdout, /verdict: selective path available/);
    // The property writer changes the property; the old proof does not prove it (it never uses MaxNat for Bounded).
    f.edit('gen/count/check/CountProps.tla', 'Bounded == n \\in 0..Max', 'Bounded == n \\in 0..Max /\\ Max \\in Nat');
    r = f.run('redfirst', 'count');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /FAIL {2}proof CountProofs: BoundedHolds {2}\(gen\/count\/check\/CountProps\.tla\)/);
    assert.match(r.stdout, /verdict: captured — CNT-BND-1 is captured by failing tests/);
    // The proof writer patches the proof (implementation side).
    f.edit('gen/count/proofs/CountProofs.tla', '<1>2. Inv => Bounded\n  BY DEF Inv, Bounded', '<1>2. Inv => Bounded\n  BY MaxNat DEF Inv, Bounded');
    r = f.run('lock', '--selective', 'count');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /locked gen\/count\/ \(\d+ files, 3 tests passed; selective patch 1 since the last full lock\)\n {2}requirements changed since the last full lock: CNT-BND-1/);
    assert.equal(statusOf(), 'fresh');
  });
});
