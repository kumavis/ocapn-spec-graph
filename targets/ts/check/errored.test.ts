// Red-first runs tell an ASSERTION failure (the check reached the unit and the unit gave the
// wrong answer) from an ERRORED test (the check threw before any assertion, timed out, or did
// not load): only assertion failures capture a change; errored tests give 'errored checks'
// until fixed or accepted with --accept-errored.
import './host.ts';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFileHashes, filesHash, loadSpec, redFirstVerdict, runSupervised, type RedFirst } from '../../../workflow/tools/specgraph.ts';
import { classifiedFailures, failingTests } from '../tap.ts';
import { ALPHA5_FILES, type Fixture, gitCommitAll, makeFixture, mutateChanged } from '../../../workflow/tools/check/fixture.ts';

// ---------------------------------------------------------------------------
// Classification of node's TAP output

const CASES = `import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
test('C-ASSERT-1: strictEqual', () => { assert.equal(1, 2); });
test('C-PLAIN-1: helper throws', () => { throw new Error('helper broke before the unit\\nsecond line'); });
test('C-NESTED-1: parent', async (t) => { await t.test('C-NESTED-2: sub asserts', () => { assert.ok(false, 'nope'); }); });
test('C-NESTED-3: parent', async (t) => { await t.test('C-NESTED-4: sub throws', () => { throw new TypeError('bad type'); }); });
test('C-MIXED-1: parent', async (t) => {
  await t.test('C-MIXED-1: a', () => { assert.equal(1, 2); });
  await t.test('C-MIXED-1: b', () => { throw new Error('mixed boom'); });
});
describe('C-SUITE-1: suite', () => { it('C-SUITE-1: deep', () => { assert.deepEqual({ a: 1 }, { a: 2 }); }); });
test('C-TIMEOUT-1: slow', { timeout: 50 }, async () => { await new Promise((r) => setTimeout(r, 2000)); });
test('C-TIMEOUT-2: parent times out', { timeout: 50 }, async (t) => { await t.test('C-TIMEOUT-2: sub', async () => { await new Promise((r) => setTimeout(r, 2000)); }); });
test('C-REJECT-1: rejection', async () => { await Promise.reject(new RangeError('out of range')); });
test('C-REJECTS-1: assert.rejects', async () => { await assert.rejects(Promise.resolve(1)); });
test('C-THROWS-1: assert.throws mismatch', () => { assert.throws(() => { throw new Error('q'); }, /zzz/); });
test('C-CODE-1: code ERR_ASSERTION', () => { throw Object.assign(new Error('by code'), { code: 'ERR_ASSERTION' }); });
test('C-STRING-1: a thrown string', () => { throw 'just a string'; });
test('C-HOOK-1: hook', async (t) => { t.beforeEach(() => { throw new Error('hook boom'); }); await t.test('C-HOOK-1: x', () => {}); });
test('C-LONG-1: long message', () => { throw new Error('x'.repeat(300)); });
test('C-TODO-1: todo', { todo: true }, () => { throw new Error('ignored'); });
test('C-OK-1: passes', () => { assert.equal(1, 1); });
`;

test('classification: assertion failures (also nested in subtests and suites) versus errored tests', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tap-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{ "type": "module" }\n');
    fs.writeFileSync(path.join(dir, 'cases.test.ts'), CASES);
    fs.writeFileSync(path.join(dir, 'broken.test.ts'), "throw new SyntaxError('the file does not load');\n");
    const r = runSupervised(dir, ['--test', '--test-reporter=tap', 'cases.test.ts', 'broken.test.ts'], 60_000);
    assert.notEqual(r.status, 0);
    const got = classifiedFailures(dir, r.output);
    const by = new Map(got.map((f) => [f.name, f]));
    const expect: [string, boolean, string, string[]][] = [
      ['C-ASSERT-1: strictEqual', true, '', ['C-ASSERT-1']],
      ['C-PLAIN-1: helper throws', false, 'helper broke before the unit', ['C-PLAIN-1']],
      ['C-NESTED-1: parent', true, '', ['C-NESTED-1', 'C-NESTED-2']],
      ['C-NESTED-3: parent', false, 'bad type', ['C-NESTED-3', 'C-NESTED-4']],
      ['C-MIXED-1: parent', false, 'mixed boom', ['C-MIXED-1']],
      ['C-SUITE-1: suite', true, '', ['C-SUITE-1']],
      ['C-TIMEOUT-1: slow', false, 'test timed out after 50ms', ['C-TIMEOUT-1']],
      ['C-TIMEOUT-2: parent times out', false, 'test timed out after 50ms', ['C-TIMEOUT-2']],
      ['C-REJECT-1: rejection', false, 'out of range', ['C-REJECT-1']],
      ['C-REJECTS-1: assert.rejects', true, '', ['C-REJECTS-1']],
      ['C-THROWS-1: assert.throws mismatch', true, '', ['C-THROWS-1']],
      ['C-CODE-1: code ERR_ASSERTION', true, '', ['C-CODE-1']],
      ['C-STRING-1: a thrown string', false, 'just a string', ['C-STRING-1']],
      ['C-HOOK-1: hook', false, 'hook boom', ['C-HOOK-1']],
      ['broken.test.ts', false, 'SyntaxError: the file does not load', []],
    ];
    for (const [name, assertion, error, ids] of expect) {
      const f = by.get(name);
      assert.ok(f, `${name} is a failing test (got ${[...by.keys()].join(' | ')})`);
      assert.equal(f.assertion, assertion, name);
      assert.equal(f.error, error, name);
      assert.deepEqual(f.ids, ids, name);
    }
    // the first line of the message, at most 200 characters
    const long = by.get('C-LONG-1: long message');
    assert.ok(long && !long.assertion);
    assert.equal(long.error.length, 200);
    assert.ok(long.error.endsWith('…'));
    // a failing todo and a passing test are not failures
    assert.equal(by.has('C-TODO-1: todo'), false);
    assert.equal(by.has('C-OK-1: passes'), false);
    assert.equal(got.length, expect.length + 1);
    // failingTests (what compare and mutate use) is unchanged in shape
    assert.deepEqual(failingTests(dir, r.output)[0], { name: got[0]?.name, file: got[0]?.file, ids: got[0]?.ids });
    assert.equal(got.find((f) => f.name === 'C-ASSERT-1: strictEqual')?.file, 'cases.test.ts');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verdict: errored checks come first, then unrelated failures, then captured or not', () => {
  const base: RedFirst = { nodeHash: 'h', changed: ['A-1'], failing: [{ name: 'A-1: x', file: 'f', ids: ['A-1'] }], errored: [], acceptedErrored: null, captured: ['A-1'], unrelatedFailures: [], uncapturedReasons: {}, checkFiles: {}, checkHash: 'c' };
  const err = [{ name: 'A-1: y', file: 'f', ids: ['A-1'], error: 'boom' }];
  assert.equal(redFirstVerdict(base), 'captured');
  assert.equal(redFirstVerdict({ ...base, errored: err }), 'errored checks');
  assert.equal(redFirstVerdict({ ...base, errored: err, unrelatedFailures: ['B-1: z'] }), 'errored checks');
  assert.equal(redFirstVerdict({ ...base, unrelatedFailures: ['B-1: z'] }), 'unrelated failures');
  assert.equal(redFirstVerdict({ ...base, errored: err, acceptedErrored: 'why' }), 'captured');
  assert.equal(redFirstVerdict({ ...base, errored: err, acceptedErrored: 'why', unrelatedFailures: ['B-1: z'] }), 'unrelated failures');
  assert.equal(redFirstVerdict({ ...base, failing: [], captured: [] }), 'not captured');
  // captured only when every changed ID is captured, or passed with a recorded reason
  assert.equal(redFirstVerdict({ ...base, changed: ['A-1', 'A-2'] }), 'partly captured');
  assert.equal(redFirstVerdict({ ...base, changed: ['A-1', 'A-2'], uncapturedReasons: { 'A-2': 'reworded only' } }), 'captured');
  assert.equal(redFirstVerdict({ ...base, changed: ['A-1', 'A-2'], failing: [], captured: [] }), 'not captured');
});

// ---------------------------------------------------------------------------
// redfirst and lock --selective

function withLocked(fn: (f: Fixture) => void): void {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    fn(f);
  } finally {
    f.cleanup();
  }
}

const nodeHash = (f: Fixture): string => loadSpec(f.root).nodes.get('alpha')?.hash ?? '';
const editMulReq = (f: Fixture): void => f.edit('spec/nodes/alpha.md', 'returns the product of a and b.', 'returns the product of a and b, truncated toward zero (`Math.trunc`).');
/** The regenerated ALPHA-MUL-1 check, correct: an assertion failure on the old code. */
const editMulTest = (f: Fixture): void => f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(2, 3), 6);', 'assert.equal(mul(2, 3), 6);\n  assert.equal(mul(1.5, 3), 4);');
/** A second ALPHA-MUL-1 check whose own helper throws before it reaches the unit. */
const BROKEN_HELPER = `import test from 'node:test';
import assert from 'node:assert/strict';
import { mul } from '../index.ts';

function vector(name: string): [number, number, number] {
  const table: Record<string, [number, number, number]> = { half: [1.5, 3, 4] };
  const v = table[name];
  if (v === undefined) throw new Error(\`no vector named \${name}\`);
  return v;
}

test('ALPHA-MUL-1: truncates the vector', () => {
  const [a, b, want] = vector('halves');
  assert.equal(mul(a, b), want);
});
`;
const editMulCode = (f: Fixture): void => f.edit('gen/alpha/mul.ts', 'return a * b;', 'return Math.trunc(a * b);');

test('redfirst: a test that throws from its own helper is errored, not a capture; the verdict is errored checks', () => {
  withLocked((f) => {
    editMulReq(f);
    f.write('gen/alpha/check/vector.test.ts', BROKEN_HELPER);
    let r = f.run('redfirst', 'alpha');
    assert.equal(r.code, 1, r.stdout + r.stderr);
    assert.equal(r.stdout, [
      'redfirst alpha: 6/7 passed, 1 failed on the old code; changed: ALPHA-MUL-1',
      'errored — failed without reaching an assertion:',
      '  ERROR  ALPHA-MUL-1: truncates the vector  (gen/alpha/check/vector.test.ts)',
      '         no vector named halves',
      'wrote gen/alpha/redfirst.json',
      'verdict: errored checks — 1 test failed without reaching an assertion: the check itself may be broken; fix or explain before proceeding',
      'next: fix the check (back to the check writer) and run redfirst alpha again; if the old code makes a correct test throw, say why: redfirst alpha --accept-errored "<reason>"',
      '',
    ].join('\n'));
    assert.deepEqual(JSON.parse(f.read('gen/alpha/redfirst.json')), {
      nodeHash: nodeHash(f),
      changed: ['ALPHA-MUL-1'],
      failing: [],
      errored: [{ name: 'ALPHA-MUL-1: truncates the vector', file: 'gen/alpha/check/vector.test.ts', ids: ['ALPHA-MUL-1'], error: 'no vector named halves' }],
      acceptedErrored: null,
      captured: [],
      unrelatedFailures: [],
      uncapturedReasons: {},
      checkFiles: checkFileHashes(f.root, 'alpha'),
      checkHash: filesHash(f.root, 'alpha', 'check'),
    });
    // with a correct test capturing the change beside it: still errored checks, and the capture is recorded
    editMulTest(f);
    r = f.run('redfirst', 'alpha', '--json');
    assert.equal(r.code, 1);
    const j = JSON.parse(r.stdout);
    assert.equal(j.verdict, 'errored checks');
    assert.deepEqual(j.captured, ['ALPHA-MUL-1']);
    assert.deepEqual(j.failing.map((x: { name: string }) => x.name), ['ALPHA-MUL-1: multiplies']);
    assert.deepEqual(j.errored.map((x: { name: string }) => x.name), ['ALPHA-MUL-1: truncates the vector']);
    // with an unrelated assertion failure too: errored checks is reported first
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 6);');
    r = f.run('redfirst', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stdout, / {2}FAIL {2}ALPHA-ADD-1: adds {2}\(gen\/alpha\/check\/add\.test\.ts\) {2}— cites none of the changed IDs\n/);
    assert.match(r.stdout, /verdict: errored checks — /);
    assert.deepEqual(JSON.parse(f.read('gen/alpha/redfirst.json')).unrelatedFailures, ['ALPHA-ADD-1: adds']);
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 6);', 'assert.equal(add(2, 3), 5);');
    // lock --selective refuses on it, as on every verdict but captured
    editMulCode(f);
    r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock alpha --selective: the red-first run was 'errored checks', not 'captured' \(gen\/alpha\/redfirst\.json\)/);
    // fixing the check gives captured
    f.edit('gen/alpha/mul.ts', 'return Math.trunc(a * b);', 'return a * b;');
    f.edit('gen/alpha/check/vector.test.ts', "vector('halves')", "vector('half')");
    r = f.run('redfirst', 'alpha');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /verdict: captured — ALPHA-MUL-1 is captured by failing tests/);
    assert.deepEqual(JSON.parse(f.read('gen/alpha/redfirst.json')).errored, []);
  });
});

test('redfirst: a check file that does not load, and a test that times out, are errored', () => {
  withLocked((f) => {
    editMulReq(f);
    editMulTest(f);
    f.write('gen/alpha/check/broken.test.ts', "import { nothing } from './missing.ts';\nnothing();\n");
    f.write('gen/alpha/check/slow.test.ts', "import test from 'node:test';\nimport { mul } from '../index.ts';\ntest('ALPHA-MUL-1: slow', { timeout: 50 }, async () => {\n  await new Promise((r) => setTimeout(r, 1500));\n  mul(1, 2);\n});\n");
    const r = f.run('redfirst', 'alpha');
    assert.equal(r.code, 1);
    const rf = JSON.parse(f.read('gen/alpha/redfirst.json'));
    assert.deepEqual(rf.errored.map((e: { name: string; ids: string[] }) => [e.name, e.ids]), [['gen/alpha/check/broken.test.ts', []], ['ALPHA-MUL-1: slow', ['ALPHA-MUL-1']]]);
    assert.match(rf.errored[0].error, /^Error \[ERR_MODULE_NOT_FOUND\]: Cannot find module/);
    assert.ok(rf.errored[0].error.length <= 200);
    assert.equal(rf.errored[1].error, 'test timed out after 50ms');
    assert.deepEqual(rf.failing.map((x: { name: string }) => x.name), ['ALPHA-MUL-1: multiplies']);
    assert.deepEqual(rf.unrelatedFailures, [], 'an errored test is not an unrelated failure');
    assert.match(r.stdout, /verdict: errored checks — 2 tests failed without reaching an assertion/);
  });
});

test('redfirst --accept-errored: errored tests count as failing, the reason is recorded and printed at lock time', async () => {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    gitCommitAll(f, 'locked');
    editMulReq(f);
    // A correct test that the old code makes throw: it calls a helper the new behaviour needs.
    f.write('gen/alpha/check/vector.test.ts', `import test from 'node:test';
import assert from 'node:assert/strict';
import { mul } from '../index.ts';

test('ALPHA-MUL-1: the product is an integer', () => {
  const p = mul(1.5, 3);
  if (!Number.isInteger(p)) throw new RangeError(\`not an integer: \${p}\`);
  assert.equal(p, 4);
});
`);
    assert.equal(f.run('redfirst', 'alpha').code, 1);
    const reason = 'the old code returns 4.5, which the test rejects with its own RangeError before asserting';
    let r = f.run('redfirst', 'alpha', '--accept-errored', reason);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.equal(r.stdout, [
      'redfirst alpha: 6/7 passed, 1 failed on the old code; changed: ALPHA-MUL-1',
      'errored — failed without reaching an assertion (accepted as failing):',
      '  ERROR  ALPHA-MUL-1: the product is an integer  (gen/alpha/check/vector.test.ts)',
      '         not an integer: 4.5',
      `accepted: ${reason}`,
      'wrote gen/alpha/redfirst.json',
      'verdict: captured — ALPHA-MUL-1 is captured by failing tests',
      'next: regenerate the code citing ALPHA-MUL-1 (briefs/selective-code.md, given the failing test names above), then: lock --selective alpha',
      '',
    ].join('\n'));
    const rf = JSON.parse(f.read('gen/alpha/redfirst.json'));
    assert.equal(rf.acceptedErrored, reason);
    assert.deepEqual(rf.failing, [{ name: 'ALPHA-MUL-1: the product is an integer', file: 'gen/alpha/check/vector.test.ts', ids: ['ALPHA-MUL-1'] }]);
    assert.deepEqual(rf.errored, [{ ...rf.failing[0], error: 'not an integer: 4.5' }]);
    assert.deepEqual(rf.captured, ['ALPHA-MUL-1']);
    // the = form is the same option
    r = f.run('redfirst', 'alpha', `--accept-errored=${reason}`);
    assert.equal(r.code, 0);
    assert.equal(JSON.parse(f.read('gen/alpha/redfirst.json')).acceptedErrored, reason);
    // the patch, its changed-line mutation, and the lock, which prints the accepted reason
    editMulCode(f);
    assert.equal((await mutateChanged(f, 'alpha')).code, 0);
    r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, new RegExp(`^red-first errored tests accepted as failing: ${reason}\n {2}ERROR {2}ALPHA-MUL-1: the product is an integer {2}\\(gen/alpha/check/vector\\.test\\.ts\\): not an integer: 4\\.5\nmutation of the changed lines`));
    assert.match(r.stdout, /locked gen\/alpha\/ \(8 files, 7 tests passed; selective patch 1 since the last full lock\)/);
  } finally {
    f.cleanup();
  }
});

test('redfirst --accept-errored: usage, and no effect when nothing errored', () => {
  withLocked((f) => {
    editMulReq(f);
    editMulTest(f);
    assert.equal(f.run('redfirst', 'alpha', '--accept-errored').code, 2);
    assert.equal(f.run('redfirst', 'alpha', '--accept-errored', '  ').code, 2);
    assert.equal(f.run('redfirst', 'alpha', '--accept-errored=').code, 2);
    assert.match(f.run('lock', 'alpha', '--accept-errored', 'x').stderr, /unknown option --accept-errored for 'lock'/);
    const r = f.run('redfirst', 'alpha', '--accept-errored', 'nothing to accept');
    assert.equal(r.code, 0);
    assert.match(r.stdout, /note: no test errored, so --accept-errored had no effect\n/);
    assert.equal(JSON.parse(f.read('gen/alpha/redfirst.json')).acceptedErrored, null);
  });
});
