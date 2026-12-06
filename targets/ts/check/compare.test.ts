// Generation comparison (compare): the canonical serialisation, then a fixture project that is
// a git repository with an old generation committed and a new one in the working tree.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import test from 'node:test';
import { canonical, caseOutcome, thrownOutcome } from '../compare-runner.ts';
import { filesHash, loadSpec } from '../../../workflow/tools/specgraph.ts';
import { ALPHA5_FILES, type Fixture, gitCommitAll, gitIn, makeFixture, otherWarnings, runIn, settled, workDir } from './fixture.ts';

test('compare: canonical serialisation of every value kind', () => {
  assert.equal(canonical(1), 1);
  assert.equal(canonical('x'), 'x');
  assert.equal(canonical(true), true);
  assert.equal(canonical(null), null);
  assert.deepEqual(canonical(undefined), { $undefined: true });
  assert.deepEqual(canonical(-0), { $number: '-0' });
  assert.deepEqual(canonical(NaN), { $number: 'NaN' });
  assert.deepEqual(canonical(-Infinity), { $number: '-Infinity' });
  assert.deepEqual(canonical(12345678901234567890n), { $bigint: '12345678901234567890' });
  assert.deepEqual(canonical(Symbol.for('app:ready')), { $symbol: 'app:ready', registered: true });
  assert.deepEqual(canonical(Symbol('local')), { $symbol: 'local', registered: false });
  assert.deepEqual(canonical(new Uint8Array([1, 2, 255])), { $bytes: '0102ff', type: 'Uint8Array' });
  const buf = new Uint8Array([9, 8, 7, 6]);
  assert.deepEqual(canonical(buf.subarray(1, 3)), { $bytes: '0807', type: 'Uint8Array' }, 'a view by its own bytes');
  assert.deepEqual(canonical(new Uint16Array([1])), { $bytes: '0100', type: 'Uint16Array' });
  assert.deepEqual(canonical(new ArrayBuffer(2)), { $bytes: '0000', type: 'ArrayBuffer' });
  assert.deepEqual(canonical([1, [undefined, -0]]), [1, [{ $undefined: true }, { $number: '-0' }]]);
  assert.deepEqual(JSON.stringify(canonical({ b: 1, a: 2, $t: 3 })), '{"$$t":3,"a":2,"b":1}', 'plain objects by sorted keys; $ keys escaped');
  assert.deepEqual(canonical(Object.assign(Object.create(null), { k: 1 })), { k: 1 });
  assert.deepEqual(canonical(new Map([['k', 1]])), { $map: [['k', 1]] });
  assert.deepEqual(canonical(new Set([2, 1])), { $set: [2, 1] });
  const e = Object.assign(new RangeError('m'), { code: 'TOO_BIG' });
  assert.deepEqual(canonical(e), { $error: 'RangeError', code: 'TOO_BIG' });
  class Point {
    x = 1;
    y = 2;
  }
  assert.deepEqual(canonical(new Point()), { $instance: 'Point', fields: { x: 1, y: 2 } }, 'anything else by a tagged description');
  assert.deepEqual(canonical(function named() {}), { $function: 'named' });
  const cyc: { self?: unknown } = {};
  cyc.self = cyc;
  assert.deepEqual(canonical(cyc), { self: { $cycle: true } });
  const hostile = { get boom(): number {
    throw new Error('no');
  } };
  assert.deepEqual(canonical(hostile), { $unserialisable: 'Error: no' });
});

test('compare: thrown values are their constructor name and code', async () => {
  class CodecError extends Error {
    code: string;
    constructor(code: string) {
      super('m');
      this.code = code;
    }
  }
  assert.deepEqual(thrownOutcome(new CodecError('BAD_UTF8')), { throws: 'CodecError', code: 'BAD_UTF8' });
  assert.deepEqual(thrownOutcome(new TypeError('x')), { throws: 'TypeError', code: null });
  assert.deepEqual(thrownOutcome('str'), { throws: 'String', code: null });
  assert.deepEqual(thrownOutcome(undefined), { throws: 'undefined', code: null });
  assert.deepEqual(thrownOutcome({ code: 7n }), { throws: 'Object', code: { $bigint: '7' } });
  assert.deepEqual(await caseOutcome(() => 1), { returns: 1 });
  assert.deepEqual(await caseOutcome(() => Promise.resolve(-0)), { returns: { $number: '-0' } });
  assert.deepEqual(await caseOutcome(() => Promise.reject(new CodecError('LATE'))), { throws: 'CodecError', code: 'LATE' });
  assert.deepEqual(await caseOutcome(() => {
    throw new CodecError('NOW');
  }), { throws: 'CodecError', code: 'NOW' });
});

// ---------------------------------------------------------------------------
// The fixture: alpha (5 requirements) with an old generation committed and a new one in the tree.

const COMPARE_TS = `import type * as Unit from '../index.ts';

export interface CompareCase {
  name: string;
  ids: readonly string[];
  run(unit: typeof Unit): unknown;
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  const all: CompareCase[] = [
    { name: 'add 2 3', ids: ['ALPHA-ADD-1'], run: (u) => u.add(2, 3) },
    { name: 'neg 0', ids: ['ALPHA-NEG-1'], run: (u) => u.neg(0) },
    { name: 'neg 2', ids: ['ALPHA-NEG-1'], run: (u) => u.neg(2) },
    { name: 'mul 1.5 3', ids: ['ALPHA-MUL-1'], run: (u) => u.mul(1.5, 3) },
    { name: 'mul 2 3', ids: ['ALPHA-MUL-1', 'ALPHA-MUL-2'], run: (u) => u.mul(2, 3) },
  ];
  for (let i = 0; i < Math.min(count, all.length); i++) {
    const c = all[(i + seed - 1) % all.length];
    if (c !== undefined) yield c;
  }
}
`;

const BENCH_TS = `
export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  return [{ name: 'add n times', sizes: [200, 800], run: (u, n) => {
    let s = 0;
    for (let i = 0; i < n; i++) s = u.add(s, i);
    return s;
  } }];
}
`;

const OLD_TEST = `import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, neg } from '../index.ts';

test('ALPHA-NEG-1: negates', () => {
  assert.equal(neg(2), -2);
  assert.ok(Object.is(neg(0), -0));
});

test('ALPHA-MUL-1: multiplies', () => {
  assert.equal(mul(2, 3), 6);
  assert.equal(mul(1.5, 3), 4.5);
});

test('ALPHA-MUL-2: times zero', () => {
  assert.equal(mul(5, 0), 0);
});
`;

/** Old generation committed (with a full lock); returns the fixture. */
function oldGeneration(extraFiles: Record<string, string> = {}): Fixture {
  const f = makeFixture({ ...ALPHA5_FILES, 'gen/alpha/check/more.test.ts': OLD_TEST, 'gen/alpha/check/compare.ts': COMPARE_TS, ...extraFiles });
  const l = f.run('lock', 'alpha');
  assert.equal(l.code, 0, l.stdout + l.stderr);
  gitCommitAll(f, 'old generation');
  return f;
}

/** The new generation: ALPHA-MUL-1 changed to truncate (explained); neg(0) is now +0 (unexplained). */
function newGeneration(f: Fixture): void {
  f.edit('spec/nodes/alpha.md', 'returns the product of a and b.', 'returns the product of a and b, truncated toward zero (`Math.trunc`).');
  f.edit('gen/alpha/mul.ts', 'return a * b;', 'return Math.trunc(a * b);');
  f.edit('gen/alpha/neg.ts', 'return -x;', 'return 0 - x;');
  f.edit('gen/alpha/check/more.test.ts', 'assert.ok(Object.is(neg(0), -0));', 'assert.ok(Object.is(neg(0), 0));');
  f.edit('gen/alpha/check/more.test.ts', "test('ALPHA-MUL-1: multiplies', () => {\n  assert.equal(mul(2, 3), 6);\n  assert.equal(mul(1.5, 3), 4.5);", "test('ALPHA-MUL-1: multiplies, truncated', () => {\n  assert.equal(mul(2, 3), 6);\n  assert.equal(mul(1.5, 3), 4);");
}

async function withRepo(fn: (f: Fixture, work: string) => Promise<void>, extraFiles: Record<string, string> = {}): Promise<void> {
  const f = oldGeneration(extraFiles);
  const work = workDir();
  try {
    await fn(f, work);
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

const compareJson = (f: Fixture) => JSON.parse(f.read('gen/alpha/compare.json'));
const T = 'gen/alpha/check/more.test.ts';

test('compare: explained and unexplained differences, B and C findings versus expected failures; compare.json', async () => {
  await withRepo(async (f, work) => {
    newGeneration(f);
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 1, r.stdout + r.stderr);
    const head = gitIn(f, 'rev-parse', 'HEAD');
    assert.equal(r.stdout, [
      `compare alpha: the generation at HEAD (${head.slice(0, 12)}) versus the working tree`,
      'changed requirements: ALPHA-MUL-1',
      'A. behaviour: 5 cases, 3 same, 1 explained, 1 unexplained',
      '  UNEXPLAINED  neg 0  [ALPHA-NEG-1]',
      '    old: {"returns":{"$number":"-0"}}',
      '    new: {"returns":0}',
      '  explained    mul 1.5 3',
      'B. old checks on new code: 1 expected failure, 1 finding',
      `  FINDING   ALPHA-NEG-1: negates  (${T}) — cites only unchanged requirements: the new code broke something that was pinned`,
      `  expected  ALPHA-MUL-1: multiplies  (${T})`,
      'C. new checks on old code: 1 expected failure, 1 finding',
      `  FINDING   ALPHA-NEG-1: negates  (${T}) — cites only unchanged requirements: the new suite asserts something the spec did not promise, or the old code had a fault nobody caught`,
      `  expected  ALPHA-MUL-1: multiplies, truncated  (${T})`,
      'wrote gen/alpha/compare.json',
      'verdict: differences to rule on — 1 unexplained, 1 B finding, 1 C finding: record each as a hole (pin the behaviour with a requirement and a vector, or declare it outside the contract)',
      '',
    ].join('\n'));
    const spec = loadSpec(f.root);
    assert.deepEqual(compareJson(f), {
      oldRef: 'HEAD',
      oldCommit: head,
      nodeHash: spec.nodes.get('alpha')?.hash,
      implHash: filesHash(f.root, 'alpha', 'impl'),
      changed: ['ALPHA-MUL-1'],
      allChanged: false,
      a: {
        skipped: '',
        cases: 5,
        same: 3,
        explainedTotal: 1,
        unexplainedTotal: 1,
        explained: ['mul 1.5 3'],
        unexplained: [{ name: 'neg 0', ids: ['ALPHA-NEG-1'], old: { returns: { $number: '-0' } }, new: { returns: 0 } }],
      },
      b: { expected: [{ name: 'ALPHA-MUL-1: multiplies', file: T, ids: ['ALPHA-MUL-1'] }], findings: [{ name: 'ALPHA-NEG-1: negates', file: T, ids: ['ALPHA-NEG-1'] }] },
      c: { expected: [{ name: 'ALPHA-MUL-1: multiplies, truncated', file: T, ids: ['ALPHA-MUL-1'] }], findings: [{ name: 'ALPHA-NEG-1: negates', file: T, ids: ['ALPHA-NEG-1'] }] },
      bench: [],
      verdict: 'differences to rule on',
    });
    // --json prints the record; --cases and --seed reach cases()
    const j = await runIn(f, ['--json', 'compare', 'alpha', '--cases', '2', '--seed', '4'], { workDir: work });
    assert.equal(j.code, 1, 'B and C still have findings');
    assert.deepEqual(JSON.parse(j.stdout).a.explained, ['mul 1.5 3'], 'cases 4 and 5 only: mul 1.5 3 (explained) and mul 2 3 (same)');
    assert.equal(JSON.parse(j.stdout).a.unexplainedTotal, 0);
    assert.equal(JSON.parse(j.stdout).a.cases, 2);
    assert.deepEqual(await settled(work), []);
    assert.deepEqual(fs.readdirSync(work), [], 'the temporary trees are removed');
  });
});

test('compare: an unchanged unit is clean; the old generation can be named by ref', async () => {
  await withRepo(async (f, work) => {
    let r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^changed requirements: \(none\)$/m);
    assert.match(r.stdout, /^A\. behaviour: 5 cases, 5 same, 0 explained, 0 unexplained$/m);
    assert.match(r.stdout, /^B\. old checks on new code: 0 expected failures, 0 findings$/m);
    assert.match(r.stdout, /^verdict: clean — the behaviour differs only where the spec changed$/m);
    assert.equal(compareJson(f).verdict, 'clean');
    // commit the new generation; compare against the previous commit by ref
    newGeneration(f);
    gitCommitAll(f, 'new generation');
    r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 0, 'HEAD is now the new generation itself');
    r = await runIn(f, ['compare', 'alpha', '--ref', 'HEAD~1'], { workDir: work });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /^compare alpha: the generation at HEAD~1 \(/);
    assert.equal(compareJson(f).oldRef, 'HEAD~1');
    assert.equal(compareJson(f).a.unexplainedTotal, 1);
    assert.match((await runIn(f, ['compare', 'alpha', '--ref', 'no-such-ref'])).stderr, /'no-such-ref' is not a commit in the repository/);
  });
});

test('compare: an old-style lock in the old generation counts every requirement as possibly changed', async () => {
  await withRepo(async (f, work) => {
    const lock = JSON.parse(f.read('gen/alpha/lock.json'));
    delete lock.requirements;
    delete lock.sections;
    f.write('gen/alpha/lock.json', JSON.stringify(lock, null, 2) + '\n');
    gitCommitAll(f, 'old-style lock');
    newGeneration(f);
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.match(r.stdout, /^changed requirements: all 5 count as possibly changed \(the old generation's lock has no per-requirement hashes\)$/m);
    const c = compareJson(f);
    assert.equal(c.allChanged, true);
    assert.deepEqual(c.changed, ['ALPHA-ADD-1', 'ALPHA-ADD-2', 'ALPHA-MUL-1', 'ALPHA-MUL-2', 'ALPHA-NEG-1']);
    assert.deepEqual(c.a.explained, ['neg 0', 'mul 1.5 3']);
    assert.deepEqual(c.b.findings, []);
    assert.equal(c.b.expected.length, 2);
    assert.equal(r.code, 0);
  });
});

test('compare: without check/compare.ts cross-check A is skipped with a note; B and C still run', async () => {
  await withRepo(async (f, work) => {
    newGeneration(f);
    f.rm('gen/alpha/check/compare.ts');
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /^A\. behaviour: skipped — no gen\/alpha\/check\/compare\.ts \(the check writer provides it\): cross-check A and the bench were skipped$/m);
    assert.match(r.stdout, /^B\. old checks on new code: 1 expected failure, 1 finding$/m);
    assert.match(r.stdout, /^verdict: differences to rule on — 0 unexplained, 1 B finding, 1 C finding/m);
    const c = compareJson(f);
    assert.match(c.a.skipped, /no gen\/alpha\/check\/compare\.ts/);
    assert.equal(c.a.cases, 0);
  });
});

test('compare: bench — a slowdown above 2× at the largest size is a note, never a failure', async () => {
  await withRepo(async (f, work) => {
    f.edit('gen/alpha/add.ts', 'return a + b;', 'let s = a;\n  for (let i = 0; i < 20000; i++) s += i % 1 === 0 ? 0 : 1;\n  return s + b;');
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^bench add n times: at n = 800, old \d+ µs, new \d+ µs CPU \(× \d+\.\d\d\)$/m);
    assert.match(r.stdout, /^ {2}note: slowdown — the new generation takes \d+\.\d× the CPU time of the old at the largest size \(reported, never a failure\)$/m);
    assert.match(r.stdout, /^verdict: clean/m);
    const [b] = compareJson(f).bench;
    assert.deepEqual(Object.keys(b), ['name', 'sizes', 'oldCpuUs', 'newCpuUs', 'ratio', 'slowdown']);
    assert.deepEqual(b.sizes, [200, 800]);
    assert.equal(b.slowdown, true);
    assert.ok(b.ratio > 2);
  }, { 'gen/alpha/check/compare.ts': COMPARE_TS + BENCH_TS });
});

test('compare: a first generation has nothing to compare; outside git and bad arguments are refused', async () => {
  const f = makeFixture(ALPHA5_FILES);
  const work = workDir();
  try {
    assert.match((await runIn(f, ['compare', 'alpha'])).stderr, /is not inside a git repository \(compare reads the old generation from git\)/);
    f.rm('gen/alpha');
    gitCommitAll(f, 'spec only');
    f.write('gen/alpha/index.ts', ALPHA5_FILES['gen/alpha/index.ts'] ?? '');
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 0);
    assert.equal(r.stdout, 'compare alpha: gen/alpha/ has no implementation at HEAD: this is the first generation, there is nothing to compare\n');
    assert.equal(f.exists('gen/alpha/compare.json'), false);
    for (const bad of [['compare'], ['compare', 'alpha', 'beta'], ['compare', 'alpha', '--cases', '0'], ['compare', 'alpha', '--x']]) assert.equal((await runIn(f, bad)).code, 2, bad.join(' '));
    assert.match((await runIn(f, ['compare', 'gamma'])).stderr, /no behaviour node 'gamma'/);
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('compare: a hung case times out, its process group is killed, nothing is written or left running', async () => {
  await withRepo(async (f, work) => {
    f.edit('gen/alpha/neg.ts', 'return -x;', 'if (x === 0) for (;;) {}\n  return -x;');
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work, timeoutMs: 3000 });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /^compare alpha: cross-check A could not run: the new generation's run timed out after 3 s \(its process group was killed\)$/m);
    assert.equal(f.exists('gen/alpha/compare.json'), false);
    assert.deepEqual(await settled(work), []);
    assert.deepEqual(fs.readdirSync(work), []);
  });
});

test('compare: cases that differ between the generations are refused (cases() must depend on its arguments only)', async () => {
  await withRepo(async (f, work) => {
    // a case name that depends on the generation it runs against
    f.write('gen/alpha/check/compare.ts', COMPARE_TS
      .replace("import type * as Unit from '../index.ts';", "import type * as Unit from '../index.ts';\nimport * as Self from '../index.ts';")
      .replace("{ name: 'add 2 3',", '{ name: `add ${String(Object.is(Self.neg(0), 0))}`,'));
    f.edit('gen/alpha/neg.ts', 'return -x;', 'return 0 - x;');
    const r = await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /check\/compare\.ts produced different cases for the two generations \(case 1: 'add false' versus 'add true'\): cases\(seed, count\) must depend on its arguments only/);
  });
});

test('lock (full form) warns when the unit replaces a committed generation and has no current compare.json', async () => {
  await withRepo(async (f, work) => {
    // the generation as committed: nothing replaced, no warning
    assert.doesNotMatch(otherWarnings(f.run('lock', 'alpha').stderr), /compare/);
    newGeneration(f);
    let r = f.run('lock', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /^warning: gen\/alpha\/ replaces the generation committed at HEAD, and there is no compare\.json for the node and implementation as they stand \(compare alpha\)$/m);
    // a comparison whose verdict is not clean does not silence it
    await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(compareJson(f).verdict, 'differences to rule on');
    r = f.run('lock', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stderr, /^warning: gen\/alpha\/ replaces the generation committed at HEAD, and its compare\.json verdict is 'differences to rule on', not 'clean': each difference is ruled on as a hole before the lock$/m);
    assert.doesNotMatch(r.stderr, /no compare\.json/);
    // a clean one does (neg(0) put back to -0: only the changed requirement differs)
    f.edit('gen/alpha/neg.ts', 'return 0 - x;', 'return -x;');
    f.edit('gen/alpha/check/more.test.ts', 'assert.ok(Object.is(neg(0), 0));', 'assert.ok(Object.is(neg(0), -0));');
    await runIn(f, ['compare', 'alpha'], { workDir: work });
    assert.equal(compareJson(f).verdict, 'clean');
    r = f.run('lock', '--regenerated', 'neg regenerated', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.doesNotMatch(otherWarnings(r.stderr), /compare/);
    // another implementation than the one compared: the warning returns
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return b + a;');
    assert.match(f.run('lock', '--regenerated', 'add regenerated', 'alpha').stderr, /no compare\.json for the node and implementation as they stand/);
    // a selective lock does not ask for a comparison
    assert.doesNotMatch(f.run('lock', '--selective', 'alpha').stderr, /replaces the generation/);
  });
});
