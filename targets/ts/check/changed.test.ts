// Mutation of the changed lines (mutate --changed) and the gate it gives lock --selective:
// changed-line detection, the changed set and its record in mutation.json, the report, the
// refusals of lock --selective and what it prints; and the selective path end to end.
import './host.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { changedLines, changedMutants, mutantSpan, parseDiffLines, type Mutant } from '../../../workflow/tools/mutate.ts';
import { implSources, unitMutants } from '../mutants.ts';
import { readLock } from '../../../workflow/tools/specgraph.ts';
import { ALPHA5_FILES, type Fixture, gitCommitAll, gitIn, makeFixture, mutateChanged, otherWarnings, runIn, settled } from './fixture.ts';

// ---------------------------------------------------------------------------
// Changed lines

test('mutate --changed: git diff hunks give the added and modified lines; a pure deletion gives none', () => {
  const diff = [
    'diff --git a/old b/gen/alpha/x.ts',
    '--- a/old',
    '+++ b/gen/alpha/x.ts',
    '@@ -3 +3 @@ export function f(): number {',
    '-  return 1;',
    '+  return 2;',
    '@@ -7,0 +8,3 @@',
    '+a',
    '+b',
    '+c',
    '@@ -12,2 +14,0 @@',
    '-gone',
    '-gone too',
    '@@ -15,2 +15,2 @@',
    '-p',
    '-q',
    '+p2',
    '+q2',
    '@@ -20 +17,2 @@',
    '-r',
    '+r1',
    '+r2',
  ].join('\n');
  assert.deepEqual(parseDiffLines(diff), [[3, 3], [8, 10], [15, 18]], 'one-line hunks, added lines, a deletion skipped, adjacent hunks merged');
  assert.deepEqual(parseDiffLines(''), []);
});

test('mutate --changed: a mutant is on the changed lines when any line its replaced text spans changed', () => {
  const m = (line: number, original: string): Mutant => ({ id: `m${line}`, file: 'a.ts', line, op: 'guard', start: 0, end: 0, original, replacement: '', note: '', problem: '' });
  const ifStatement = m(2, 'if (x < 0) {\n    throw new RangeError();\n  }'); // lines 2-4
  assert.deepEqual(mutantSpan(ifStatement), [2, 4]);
  assert.deepEqual(mutantSpan(m(5, 'return x;\n')), [5, 5], 'a trailing newline ends its own line');
  assert.deepEqual(mutantSpan(m(6, '<')), [6, 6]);
  const one = m(6, '<');
  const pick = (lines: Record<string, [number, number][]>): string[] => changedMutants([ifStatement, one], lines).map((x) => x.id);
  assert.deepEqual(pick({ 'a.ts': [[4, 4]] }), ['m2'], 'the span reaches into the changed lines from before them');
  assert.deepEqual(pick({ 'a.ts': [[1, 2]] }), ['m2'], 'the changed lines reach into the span');
  assert.deepEqual(pick({ 'a.ts': [[5, 5]] }), [], 'the line between them');
  assert.deepEqual(pick({ 'a.ts': [[3, 6]] }), ['m2', 'm6']);
  assert.deepEqual(pick({ 'b.ts': [[1, 99]] }), [], 'another file');
});

const CALC_TS = `// req: ALPHA-ADD-1
export function calc(a: number, b: number): number {
  let r = a;
  if (b > 9) {
    return b;
  }
  const s = r * 2;
  const t = s - 1;
  return t + b;
}
`;

test('mutate --changed: changed lines against a commit — multi-hunk, a new file wholly, unchanged files left out', () => {
  const f = makeFixture({ ...ALPHA5_FILES, 'gen/alpha/calc.ts': CALC_TS });
  try {
    gitCommitAll(f, 'base');
    f.edit('gen/alpha/calc.ts', '  let r = a;', '  let r = a + 0;');
    f.edit('gen/alpha/calc.ts', '  const t = s - 1;\n', '  const t = s - 2;\n  const u = t;\n');
    f.edit('gen/alpha/calc.ts', '  return t + b;', '  return u + b;');
    f.write('gen/alpha/extra.ts', 'export const one = 1;\nexport const two = 2;\n');
    const src = implSources(f.root, 'alpha');
    const r = changedLines(f.root, 'alpha', 'HEAD', src);
    assert.ok(!('error' in r), JSON.stringify(r));
    assert.equal(r.commit, gitIn(f, 'rev-parse', 'HEAD'));
    assert.deepEqual(r.lines, { 'calc.ts': [[3, 3], [8, 10]], 'extra.ts': [[1, 2]] });
    // the mutants on those lines, and only those; `if (b > 9) {...}` (lines 4-6) is untouched
    const set = changedMutants(unitMutants(src), r.lines);
    assert.deepEqual([...new Set(set.map((m) => `${m.file}:${m.line}`))].sort(), ['calc.ts:10', 'calc.ts:3', 'calc.ts:8', 'extra.ts:1', 'extra.ts:2']);
    // a guard mutant spanning a changed line from before it is in the set
    f.edit('gen/alpha/calc.ts', '    return b;', '    return b + 1;');
    const src2 = implSources(f.root, 'alpha');
    const r2 = changedLines(f.root, 'alpha', 'HEAD', src2);
    assert.ok(!('error' in r2));
    assert.deepEqual(r2.lines['calc.ts'], [[3, 3], [5, 5], [8, 10]]);
    const spanning = changedMutants(unitMutants(src2), r2.lines).find((m) => m.op === 'guard' && m.line === 4);
    assert.ok(spanning, 'the if of lines 4-6 is deleted by a guard mutant that spans line 5');
    assert.deepEqual(mutantSpan(spanning), [4, 6]);
    // against the working tree as committed: nothing
    gitCommitAll(f, 'all');
    const r3 = changedLines(f.root, 'alpha', 'HEAD', implSources(f.root, 'alpha'));
    assert.ok(!('error' in r3));
    assert.deepEqual(r3.lines, {});
    // an earlier commit by ref
    const r4 = changedLines(f.root, 'alpha', 'HEAD~1', implSources(f.root, 'alpha'));
    assert.ok(!('error' in r4));
    assert.deepEqual(Object.keys(r4.lines).sort(), ['calc.ts', 'extra.ts']);
    assert.deepEqual(changedLines(f.root, 'alpha', 'nope', src), { error: "'nope' is not a commit in the repository (--changed compares with the commit that holds the previous locked generation; --ref names it)" });
  } finally {
    f.cleanup();
  }
});

test('mutate --changed: usage errors, outside git, an unknown ref', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    for (const [args, want] of [
      [['--changed', '--sample', '3'], /--changed runs every mutant on the changed lines; it does not take --sample/],
      [['--changed', '--only', 'x'], /--changed and --only are alternatives/],
      [['--ref', 'HEAD'], /--ref goes with --changed/],
      [['--changed', '--list'], /they do not go with --classify, --show, --materialize or --list/],
      [['--changed', '--ref'], /--ref needs a git ref/],
    ] as const) {
      const r = await runIn(f, ['mutate', 'alpha', ...args]);
      assert.equal(r.code, 2, args.join(' '));
      assert.match(r.stderr, want);
      assert.match(r.stderr, /mutate <unit> --changed \[--ref <git ref>\]/, 'the usage names --changed');
    }
    let r = await mutateChanged(f, 'alpha');
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `mutate alpha: --changed: the project (${f.root}) is not inside a git repository: --changed compares the implementation with a git ref, where the previous locked generation is\n`);
    assert.equal(f.exists('gen/alpha/mutation.json'), false);
    gitCommitAll(f, 'base');
    r = await mutateChanged(f, 'alpha', '--ref', 'v9');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /^mutate alpha: --changed: 'v9' is not a commit in the repository/);
    assert.equal(f.exists('gen/alpha/mutation.json'), false);
  } finally {
    f.cleanup();
  }
});

test('mutate --changed: no implementation line differs — said so, an empty changed set recorded, exit 0, nothing run', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    gitCommitAll(f, 'base');
    // a check file changed: not an implementation line
    f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(2, 3), 6);', 'assert.equal(mul(2, 3), 6); // again');
    const r = await mutateChanged(f, 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const head = gitIn(f, 'rev-parse', 'HEAD');
    const lines = r.stdout.split('\n');
    assert.equal(lines[0], `mutate alpha --changed: no implementation line differs from HEAD (${head.slice(0, 12)}): the changed set is empty`);
    assert.ok(lines.includes(`  changed lines against HEAD (${head.slice(0, 12)}): none (no implementation line differs)`));
    assert.ok(lines.includes('  changed set: 0 mutants on those lines (invalid 0, killed 0, timeout 0, survived 0); not run: 0'));
    assert.ok(lines.includes('verdict: changed set: no unclassified survivor and no gap'));
    assert.doesNotMatch(r.stdout, /ran \d+ mutant|nothing to run/);
    const rec = JSON.parse(f.read('gen/alpha/mutation.json'));
    assert.deepEqual(rec.changed, { ref: 'HEAD', commit: head, ids: [], lines: {} });
    assert.deepEqual(rec.mutants, []);
    assert.equal(rec.baselineMs, 0, 'no baseline was needed');
  } finally {
    f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// The selective path, end to end, and the gate

/** A behaviour change of ALPHA-MUL-1, its regenerated check, and (later) its regenerated code. */
const editMulReq = (f: Fixture): void => f.edit('spec/nodes/alpha.md', 'returns the product of a and b.', 'returns the product of a and b, truncated toward zero (`Math.trunc`).');
const editMulTest = (f: Fixture): void => f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(2, 3), 6);', 'assert.equal(mul(2, 3), 6);\n  assert.equal(mul(1.5, 3), 4);');
/** Lines 3-4 change; the early return for b === 0 makes survivors (Math.trunc(a * 0) is 0 too for positive a). */
const editMulCode = (f: Fixture): void => f.edit('gen/alpha/mul.ts', '  return a * b;', '  if (b === 0) return 0;\n  return Math.trunc(a * b);');

const record = (f: Fixture) => JSON.parse(f.read('gen/alpha/mutation.json'));
const survivors = (f: Fixture): { id: string; file: string; line: number; original: string; replacement: string; class: string | null }[] =>
  record(f).mutants.filter((m: { outcome: string }) => m.outcome === 'survived');
const lockSel = (f: Fixture) => f.run('lock', '--selective', 'alpha');
const REFUSE = 'refusing to lock alpha --selective: ';

async function withPatched(fn: (f: Fixture) => Promise<void>): Promise<void> {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    gitCommitAll(f, 'locked');
    editMulReq(f);
    editMulTest(f);
    assert.equal(f.run('redfirst', 'alpha').code, 0);
    editMulCode(f);
    await fn(f);
  } finally {
    f.cleanup();
  }
}

test('selective path end to end: plan, checks, redfirst, code, mutate --changed, classify, lock --selective', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    // a full mutation run of the locked generation, committed with it: stale once anything changes
    const full = await runIn(f, ['mutate', 'alpha', '--jobs', '2'], { minTimeoutMs: 4000 });
    assert.equal(full.code, 0, full.stdout + full.stderr);
    const head = gitCommitAll(f, 'locked');
    const before = readLock(f.root, 'alpha');
    assert.ok(before !== null && before !== 'invalid');

    // 1. plan; 2. regenerate the checks; 3. red-first, on the old code, with the old mutation.json beside it
    editMulReq(f);
    assert.equal(JSON.parse(f.run('plan', 'alpha', '--json').stdout).verdict, 'selective');
    editMulTest(f);
    const rf = f.run('redfirst', 'alpha');
    assert.equal(rf.code, 0, rf.stdout + rf.stderr);
    assert.match(rf.stdout, /verdict: captured/);
    // 4. regenerate the code citing ALPHA-MUL-1; 5. the whole suite passes
    editMulCode(f);
    assert.equal(f.run('check', 'alpha', '--allow-unlocked-changes').code, 0);
    // 6. mutation of the changed lines: every mechanical mutant on lines 3-4 of mul.ts
    let r = await mutateChanged(f, 'alpha');
    assert.equal(r.code, 1, r.stdout + r.stderr);
    const want = unitMutants(implSources(f.root, 'alpha')).filter((m) => m.file === 'mul.ts' && (m.line === 3 || m.line === 4));
    const rec = record(f);
    assert.deepEqual(rec.changed, { ref: 'HEAD', commit: head, ids: want.map((m) => m.id).sort(), lines: { 'mul.ts': [[3, 4]] } });
    assert.deepEqual(rec.mutants.map((m: { id: string }) => m.id).sort(), want.map((m) => m.id).sort(), 'the stale outcomes were discarded; only the changed set ran');
    const surv = survivors(f);
    assert.ok(surv.length >= 2, `${surv.length} survivors`);
    const out = r.stdout.split('\n');
    assert.match(out[0] ?? '', new RegExp(`^mutate alpha: ran ${want.length} mutants with 1 job \\(baseline`));
    assert.ok(out.includes(`  changed lines against HEAD (${head.slice(0, 12)}): mul.ts 3-4`), r.stdout);
    const k = rec.mutants.filter((m: { outcome: string }) => m.outcome === 'killed').length;
    const t = rec.mutants.filter((m: { outcome: string }) => m.outcome === 'timeout').length;
    assert.ok(out.includes(`  changed set: ${want.length} mutants on those lines (invalid 0, killed ${k}, timeout ${t}, survived ${surv.length}); not run: 0`), r.stdout);
    assert.ok(out.includes(`survivors in the changed set (${surv.length}):`));
    assert.ok(out.includes(`  unclassified (${surv.length}):`));
    for (const s of surv) assert.ok(out.some((l) => l.startsWith(`    ${s.id}  mul.ts:${s.line}  `)), s.id);
    assert.match(r.stdout, /wrote gen\/alpha\/mutation\.json\nverdict: changed set: \d+ unclassified — classify every survivor .*; lock --selective alpha refuses until then\n$/);
    // the lock refuses until every survivor on the changed lines is classified
    r = lockSel(f);
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `${REFUSE}${surv.length} survivors on the changed lines are unclassified (${surv.map((s) => s.id).join(', ')}): classify each (mutate alpha --classify <mutant>=equivalent|unpromised|gap --note "...")\n`);
    const cls = await runIn(f, ['mutate', 'alpha', ...surv.flatMap((s) => ['--classify', `${s.id}=equivalent`, '--note', 'mul(a, 0) is 0 for positive a either way'])]);
    assert.equal(cls.code, 0, cls.stdout + cls.stderr);
    assert.deepEqual(record(f).changed, rec.changed, '--classify keeps the changed set');
    // the lock: the rulings are printed before it is written
    r = lockSel(f);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const lines = r.stdout.split('\n');
    assert.equal(lines[0], `mutation of the changed lines (against HEAD (${head.slice(0, 12)})): ${want.length} mutants, ${want.length - surv.length} killed; the ${surv.length} survivors, as classified:`);
    for (const [i, s] of surv.entries()) {
      assert.equal(lines[i + 1], `  ${s.id}  mul.ts:${s.line}  ${s.original.replace(/\s+/g, ' ').trim() || '(nothing)'} → ${s.replacement.replace(/\s+/g, ' ').trim() || '(deleted)'}  equivalent  — mul(a, 0) is 0 for positive a either way`);
    }
    assert.equal(lines[surv.length + 1], 'locked gen/alpha/ (7 files, 6 tests passed; selective patch 1 since the last full lock)');
    assert.ok(lines.includes('  removed gen/alpha/redfirst.json'));
    assert.equal(otherWarnings(r.stderr), '', 'no evidence warning: mutation.json is current, every survivor classified');
    // the records: redfirst.json gone, mutation.json kept; nothing reads as a hand edit
    assert.equal(f.exists('gen/alpha/redfirst.json'), false);
    assert.equal(f.exists('gen/alpha/mutation.json'), true);
    const after = readLock(f.root, 'alpha');
    assert.ok(after !== null && after !== 'invalid');
    assert.deepEqual(after.generation, { patches: 1, changed: ['ALPHA-MUL-1'] });
    assert.deepEqual(Object.keys(after.files).filter((x) => x.endsWith('.json')), []);
    const c = f.run('check', 'alpha');
    assert.equal(c.code, 0, c.stdout);
    assert.doesNotMatch(c.stdout, /HAND-EDIT/);
    assert.equal(JSON.parse(f.run('status', '--json').stdout).nodes.find((n: { id: string }) => n.id === 'alpha').status, 'fresh');
    assert.deepEqual(await settled(f.root), []);
  } finally {
    f.cleanup();
  }
});

test('lock --selective refuses without current changed-line mutation evidence: missing, unreadable, no changed record, stale', async () => {
  await withPatched(async (f) => {
    const saved = f.read('gen/alpha/lock.json');
    let r = lockSel(f);
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `${REFUSE}no gen/alpha/mutation.json: the changed lines have not been mutation-tested (mutate alpha --changed)\n`);
    f.write('gen/alpha/mutation.json', '{"implHash": \n');
    assert.equal(lockSel(f).stderr, `${REFUSE}gen/alpha/mutation.json is unreadable (mutate alpha --changed --rerun)\n`);
    // a run that is not --changed: current, but no changed set
    const one = unitMutants(implSources(f.root, 'alpha')).find((m) => m.file === 'neg.ts');
    assert.ok(one);
    await runIn(f, ['mutate', 'alpha', '--only', one.id, '--jobs', '1'], { minTimeoutMs: 4000 });
    assert.equal(record(f).changed, null);
    assert.equal(lockSel(f).stderr, `${REFUSE}gen/alpha/mutation.json has no changed-line record: the mutants on the lines this patch changed have not been run (mutate alpha --changed)\n`);
    // with the changed set, every survivor classified: then another edit of the checks, and of the code
    assert.equal((await mutateChanged(f, 'alpha')).code, 1);
    await runIn(f, ['mutate', 'alpha', ...survivors(f).flatMap((s) => ['--classify', `${s.id}=equivalent`])]);
    // (an adv- test closing a gap is the one change of the checks the red-first record allows)
    f.write('gen/alpha/check/adv-mul.test.ts', "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport { mul } from '../index.ts';\n\ntest('ALPHA-MUL-2: times zero again', () => {\n  assert.equal(mul(7, 0), 0);\n});\n");
    assert.equal(lockSel(f).stderr, `${REFUSE}gen/alpha/mutation.json is stale: the checks changed since it was recorded (mutate alpha --changed)\n`);
    f.edit('gen/alpha/mul.ts', 'if (b === 0) return 0;', 'if (b === 0) return 0; // zero');
    assert.equal(lockSel(f).stderr, `${REFUSE}gen/alpha/mutation.json is stale: the implementation and checks changed since it was recorded (mutate alpha --changed)\n`);
    // the next run discards the stale outcomes and the stale changed set with them
    await runIn(f, ['mutate', 'alpha', '--only', one.id, '--jobs', '1'], { minTimeoutMs: 4000 });
    assert.equal(record(f).changed, null);
    assert.equal(f.read('gen/alpha/lock.json'), saved, 'every refusal leaves the lock');
    assert.equal(f.exists('gen/alpha/redfirst.json'), true, 'and the red-first evidence');
  });
});

test('lock --selective refuses while a changed-line mutant has no outcome, or a survivor on the changed lines is unclassified or a gap', async () => {
  await withPatched(async (f) => {
    assert.equal((await mutateChanged(f, 'alpha')).code, 1);
    const surv = survivors(f);
    assert.ok(surv.length >= 2);
    const [s1, s2] = surv;
    assert.ok(s1 && s2);
    const rest = surv.slice(2);
    // one gap, one unclassified, the others equivalent: both reasons, with the ids
    await runIn(f, ['mutate', 'alpha', '--classify', `${s1.id}=gap`, ...rest.flatMap((s) => ['--classify', `${s.id}=equivalent`])]);
    let r = lockSel(f);
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `${REFUSE}1 survivor on the changed lines is unclassified (${s2.id}): classify each (mutate alpha --classify <mutant>=equivalent|unpromised|gap --note "..."); 1 survivor on the changed lines is classed gap (${s1.id}): write a killing test for each, record a check-gap hole, then mutate alpha --changed\n`);
    await runIn(f, ['mutate', 'alpha', '--classify', `${s2.id}=unpromised`]);
    assert.equal(lockSel(f).stderr, `${REFUSE}1 survivor on the changed lines is classed gap (${s1.id}): write a killing test for each, record a check-gap hole, then mutate alpha --changed\n`);
    // the mutate report agrees: a gap in the changed set exits 1
    assert.equal((await mutateChanged(f, 'alpha')).code, 1);
    await runIn(f, ['mutate', 'alpha', '--classify', `${s1.id}=equivalent`]);
    // a changed-line mutant whose outcome is missing (mutation.json is a record, not hashed)
    const rec = record(f);
    const ids: string[] = rec.changed.ids;
    const gone = ids.filter((id) => id !== s1.id).slice(0, 2);
    f.write('gen/alpha/mutation.json', JSON.stringify({ ...rec, mutants: rec.mutants.filter((m: { id: string }) => !gone.includes(m.id)) }, null, 2));
    assert.equal(lockSel(f).stderr, `${REFUSE}2 of ${ids.length} changed-line mutants have no outcome in gen/alpha/mutation.json (${gone.join(', ')}): mutate alpha --changed\n`);
    // running again fills them in; then the lock goes through, printing the unpromised ruling too
    r = await mutateChanged(f, 'alpha');
    assert.match(r.stdout, /^mutate alpha: ran 2 mutants with 1 job/);
    r = lockSel(f);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^ {2}${s2.id} {2}mul\\.ts:\\d+ {2}.* → .* {2}unpromised$`, 'm'));
    assert.match(r.stdout, new RegExp(`^ {2}${s1.id} {2}mul\\.ts:\\d+ {2}.* → .* {2}equivalent$`, 'm'));
  });
});

test('lock --selective: the changed set must be taken against the commit that holds the locked generation', async () => {
  await withPatched(async (f) => {
    const base = gitIn(f, 'rev-parse', 'HEAD');
    // the patch committed before the mutation run: against HEAD nothing changed
    gitCommitAll(f, 'patch, committed too early');
    let r = await mutateChanged(f, 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const head = gitIn(f, 'rev-parse', 'HEAD');
    assert.match(r.stdout, /^mutate alpha --changed: no implementation line differs from HEAD/);
    assert.ok(r.stdout.includes(`  note: HEAD (${head.slice(0, 12)}) does not hold the generation gen/alpha/lock.json records (mul.ts differs): lock --selective alpha will refuse this changed set; name the commit that holds the locked generation with --ref\n`), r.stdout);
    r = lockSel(f);
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `${REFUSE}the changed set was taken against HEAD (${head.slice(0, 12)}), which does not hold the generation gen/alpha/lock.json records (mul.ts differs), so it is not the patch's changed lines: mutate alpha --changed --ref <the commit that holds the locked generation>\n`);
    // --ref names it
    r = await mutateChanged(f, 'alpha', '--ref', base.slice(0, 10));
    assert.doesNotMatch(r.stdout, /note:/);
    assert.equal(record(f).changed.commit, base);
    assert.equal(record(f).changed.ref, base.slice(0, 10));
    await runIn(f, ['mutate', 'alpha', ...survivors(f).flatMap((s) => ['--classify', `${s.id}=equivalent`])]);
    r = lockSel(f);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^mutation of the changed lines \\(against ${base.slice(0, 10)} \\(${base.slice(0, 12)}\\)\\): `));
  });
});

test('lock --selective: all changed-line mutants killed is one line; other lock forms only warn', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    gitCommitAll(f, 'locked');
    editMulReq(f);
    editMulTest(f);
    assert.equal(f.run('redfirst', 'alpha').code, 0);
    f.edit('gen/alpha/mul.ts', '  return a * b;', '  return Math.trunc(a * b);');
    const m = await mutateChanged(f, 'alpha');
    assert.equal(m.code, 0, m.stdout + m.stderr);
    const n = record(f).changed.ids.length;
    assert.ok(n >= 1);
    assert.deepEqual(survivors(f), []);
    assert.match(m.stdout, /verdict: changed set: no unclassified survivor and no gap\n$/);
    const r = lockSel(f);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    const head = gitIn(f, 'rev-parse', 'HEAD').slice(0, 12);
    assert.equal(r.stdout.split('\n')[0], `mutation of the changed lines (against HEAD (${head})): ${n === 1 ? 'the one changed-line mutant was killed' : `all ${n} changed-line mutants were killed`}`);
    // a full lock and a clarification lock do not ask for it: they warn as before
    f.rm('gen/alpha/mutation.json');
    const full = f.run('lock', 'alpha');
    assert.equal(full.code, 0);
    assert.match(full.stderr, /^warning: no gen\/alpha\/mutation\.json: the checks have not been mutation-tested \(mutate alpha\)$/m);
    assert.doesNotMatch(full.stdout, /mutation of the changed lines/);
    f.edit('spec/nodes/alpha.md', 'returns the negation of x.', 'returns the negation of x (`-x`).');
    assert.equal(f.run('redfirst', 'alpha').code, 0);
    const cl = f.run('lock', '--clarification', 'alpha');
    assert.equal(cl.code, 0, cl.stdout + cl.stderr);
    assert.equal(otherWarnings(cl.stderr), 'warning: no gen/alpha/mutation.json: the checks have not been mutation-tested (mutate alpha)\n');
  } finally {
    f.cleanup();
  }
});

test('mutate --changed and lock --selective: a non-empty diff that no operator touches is said so and warned about', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    gitCommitAll(f, 'locked');
    // an export line: never mutated
    f.edit('gen/alpha/index.ts', "export { neg } from './neg.ts';", "export { neg } from './neg.ts'; // negation");
    const r = await mutateChanged(f, 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^mutate alpha --changed: no mechanical mutant touches the lines that differ from HEAD \([0-9a-f]{12}\): the changed set is empty\nwarning: implementation lines changed \(index\.ts\) but no mutation operator touches them: nothing will test that the checks reject near-misses of the new code; write semantic mutants for them \(--extra <file\.json>\)\n/);
    assert.deepEqual(record(f).changed.lines, { 'index.ts': [[2, 2]] });
  } finally {
    f.cleanup();
  }
});

test('lock --selective: the gate says a non-empty diff had no mutant on it (warning), and refuses when every changed-line mutant is invalid', async () => {
  await withPatched(async (f) => {
    assert.equal((await mutateChanged(f, 'alpha')).code, 1);
    const rec = record(f);
    const saved = f.read('gen/alpha/lock.json');
    // every changed-line mutant invalid: nothing tested the changed lines
    f.write('gen/alpha/mutation.json', JSON.stringify({ ...rec, mutants: rec.mutants.map((m: { id: string }) => (rec.changed.ids.includes(m.id) ? { ...m, outcome: 'invalid', class: null } : m)) }, null, 2));
    let r = lockSel(f);
    assert.equal(r.code, 1);
    assert.equal(r.stderr, `${REFUSE}every one of the ${rec.changed.ids.length} changed-line mutants is invalid (does not parse or load), so none tested that the checks reject near-misses of the new code; see why (mutate alpha --list, --show <mutant>); a change whose every mutant fails to load cannot be patched selectively: regenerate the unit fully\n`);
    assert.equal(f.read('gen/alpha/lock.json'), saved);
    // changed lines, but no mutant on them: the lock goes through, says so truly, and warns
    f.write('gen/alpha/mutation.json', JSON.stringify({ ...rec, mutants: [], changed: { ...rec.changed, ids: [] } }, null, 2));
    r = lockSel(f);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^mutation of the changed lines \(against HEAD \([0-9a-f]{12}\)\): 2 implementation lines changed \(mul\.ts\), but no mutation operator touches them, so no changed-line mutant\n/);
    assert.doesNotMatch(r.stdout, /no implementation line changed/);
    assert.match(r.stderr, /^warning: no mechanical mutant touches the 2 changed lines of mul\.ts: nothing tested that the checks reject near-misses of the new code; .*$/m);
  });
});
