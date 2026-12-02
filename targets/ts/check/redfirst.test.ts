// The selective path's parts that rest on how the ts target runs and mutates checks: a failing
// subtest counts for its test, adv-*.test.ts files may be added after a red-first run, and the
// number mutants of an unused new file. The rest of the path is the core's
// (workflow/tools/check/redfirst.test.ts, on the text target).
import './host.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFileHashes, filesHash, loadSpec, readLock } from '../../../workflow/tools/specgraph.ts';
import { ALPHA5_FILES, type Fixture, gitCommitAll, makeFixture, mutateChanged, runIn } from './fixture.ts';

function withLocked(fn: (f: Fixture) => void, files: Record<string, string> = {}): void {
  const f = makeFixture({ ...ALPHA5_FILES, ...files });
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    fn(f);
  } finally {
    f.cleanup();
  }
}

/** withLocked, with the locked generation committed: the ref a selective patch's changed lines are taken against. */
async function withCommitted(fn: (f: Fixture) => Promise<void>): Promise<void> {
  const f = makeFixture(ALPHA5_FILES);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    gitCommitAll(f, 'locked');
    await fn(f);
  } finally {
    f.cleanup();
  }
}

const nodeHash = (f: Fixture): string => loadSpec(f.root).nodes.get('alpha')?.hash ?? '';
/** What redfirst.json records of the check files it ran: alpha's as they stand. */
const checks = (f: Fixture) => ({ checkFiles: checkFileHashes(f.root, 'alpha'), checkHash: filesHash(f.root, 'alpha', 'check') });
const lockOf = (f: Fixture) => {
  const l = readLock(f.root, 'alpha');
  assert.ok(l !== null && l !== 'invalid');
  return l;
};
const statusOf = (f: Fixture, id = 'alpha') => JSON.parse(f.run('status', '--json').stdout).nodes.find((n: { id: string }) => n.id === id);

/** A behaviour change of ALPHA-MUL-1 in the node. */
const editMulReq = (f: Fixture): void => f.edit('spec/nodes/alpha.md', 'returns the product of a and b.', 'returns the product of a and b, truncated toward zero (`Math.trunc`).');
/** The regenerated ALPHA-MUL-1 check: tells old from new (fails on the old code). */
const editMulTest = (f: Fixture): void => f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(2, 3), 6);', 'assert.equal(mul(2, 3), 6);\n  assert.equal(mul(1.5, 3), 4);');
/** The regenerated code citing ALPHA-MUL-1. */
const editMulCode = (f: Fixture): void => f.edit('gen/alpha/mul.ts', 'return a * b;', 'return Math.trunc(a * b);');

function setGeneration(f: Fixture, g: { patches: number; changed: string[] }): void {
  const lock = JSON.parse(f.read('gen/alpha/lock.json'));
  lock.generation = g;
  f.write('gen/alpha/lock.json', JSON.stringify(lock, null, 2) + '\n');
}


test('redfirst: partly captured — a changed ID no failing test captures is not passed without a recorded reason; subtests count for their parent', () => {
  withLocked((f) => {
    editMulReq(f);
    f.edit('spec/nodes/alpha.md', 'returns the negation of x.', 'returns the negation of x, written -x.');
    // ALPHA-MUL-1's failure is in a subtest of a test that cites it in its own name
    f.edit('gen/alpha/check/more.test.ts', "test('ALPHA-MUL-1: multiplies', () => {\n  assert.equal(mul(2, 3), 6);\n});", "test('ALPHA-MUL-1: multiplies', async (t) => {\n  await t.test('ALPHA-MUL-1: truncates', () => {\n    assert.equal(mul(1.5, 3), 4);\n  });\n});");
    let r = f.run('redfirst', 'alpha');
    assert.equal(r.code, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /verdict: partly captured — ALPHA-MUL-1 is captured by failing tests; not captured by any failing test: ALPHA-NEG-1\nnext: get a test that tells old from new written for ALPHA-NEG-1 and run redfirst alpha again; or, where a changed requirement needs none \(reworded only\), say why: redfirst alpha --uncaptured ALPHA-NEG-1="<reason>"\n$/);
    let rf = JSON.parse(f.read('gen/alpha/redfirst.json'));
    assert.deepEqual(rf.changed, ['ALPHA-MUL-1', 'ALPHA-NEG-1']);
    assert.deepEqual(rf.failing, [{ name: 'ALPHA-MUL-1: multiplies', file: 'gen/alpha/check/more.test.ts', ids: ['ALPHA-MUL-1'] }]);
    assert.deepEqual(rf.captured, ['ALPHA-MUL-1']);
    assert.deepEqual(rf.uncapturedReasons, {});
    // the selective lock refuses it
    f.edit('gen/alpha/mul.ts', 'return a * b;', 'return Math.trunc(a * b);');
    assert.match(f.run('lock', '--selective', 'alpha').stderr, /the red-first run was 'partly captured', not 'captured'/);
    f.edit('gen/alpha/mul.ts', 'return Math.trunc(a * b);', 'return a * b;');
    // a reason for the uncaptured ID, recorded: captured
    assert.equal(f.run('redfirst', 'alpha', '--uncaptured', 'ALPHA-NOPE-1=x').code, 1);
    assert.match(f.run('redfirst', 'alpha', '--uncaptured', 'ALPHA-NOPE-1=x').stderr, /--uncaptured names ALPHA-NOPE-1, not a changed requirement \(changed: ALPHA-MUL-1, ALPHA-NEG-1\)/);
    assert.equal(f.run('redfirst', 'alpha', '--uncaptured', 'ALPHA-NEG-1').code, 2);
    r = f.run('redfirst', 'alpha', '--uncaptured', 'ALPHA-NEG-1=reworded only: -x is the negation', '--uncaptured', 'ALPHA-MUL-1=not needed');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /note: ALPHA-MUL-1 is captured, so --uncaptured for it was not recorded\nuncaptured, with a reason: ALPHA-NEG-1: reworded only: -x is the negation\n/);
    assert.match(r.stdout, /verdict: captured — ALPHA-MUL-1 is captured by failing tests\n {2}not captured by any failing test, with a recorded reason: ALPHA-NEG-1\n/);
    rf = JSON.parse(f.read('gen/alpha/redfirst.json'));
    assert.deepEqual(rf.uncapturedReasons, { 'ALPHA-NEG-1': 'reworded only: -x is the negation' });
  });
});


test('lock --selective: warns about changed implementation files that cite none of the changed IDs', async () => {
  await withCommitted(async (f) => {
    editMulReq(f);
    editMulTest(f);
    assert.equal(f.run('redfirst', 'alpha').code, 0);
    editMulCode(f);
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return b + a;');
    f.write('gen/alpha/util.ts', 'export const one = 1;\n');
    f.rm('gen/alpha/types.ts');
    // the new file is changed wholly; nothing uses it, so its two num mutants survive until classed
    let m = await mutateChanged(f, 'alpha');
    assert.equal(m.code, 1, m.stdout + m.stderr);
    const surv: { id: string; file: string }[] = JSON.parse(f.read('gen/alpha/mutation.json')).mutants.filter((y: { outcome: string }) => y.outcome === 'survived');
    assert.deepEqual(surv.map((x) => x.file), ['util.ts', 'util.ts']);
    m = await runIn(f, ['mutate', 'alpha', ...surv.flatMap((x) => ['--classify', `${x.id}=equivalent`, '--note', 'nothing uses util.ts'])]);
    assert.equal(m.code, 0, m.stdout + m.stderr);
    const r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /warning: implementation files changed that cite none of the changed requirements \(ALPHA-MUL-1\): add\.ts \(modified\), types\.ts \(removed\), util\.ts \(added\)/);
    assert.doesNotMatch(r.stdout, /mul\.ts/);
  });
});


test('lock --selective: the red-first evidence is bound to the checks that produced it', async () => {
  await withCommitted(async (f) => {
    // captured with the regenerated check; then the check is put back to assert the OLD behaviour
    f.edit('spec/nodes/alpha.md', '- **ALPHA-MUL-2** `mul(a, 0)` is 0 for every positive a.', '- **ALPHA-MUL-2** `mul(a, 0)` is -1 for every positive a.');
    const orig = f.read('gen/alpha/check/more.test.ts');
    f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(5, 0), 0);', 'assert.equal(mul(5, 0), -1);');
    assert.match(f.run('redfirst', 'alpha').stdout, /verdict: captured/);
    f.write('gen/alpha/check/more.test.ts', orig);
    assert.match(f.run('lock', '--selective', 'alpha').stderr, /the check files differ from the ones the red-first run ran: check\/more\.test\.ts \(modified\)/);
    // with a code change, the checks that pass are not the ones that failed red-first
    f.edit('gen/alpha/neg.ts', 'return -x;', 'return 0 - x;');
    assert.equal((await mutateChanged(f, 'alpha')).code, 0);
    let r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 1);
    assert.equal(r.stderr, 'refusing to lock alpha --selective: the check files differ from the ones the red-first run ran: check/more.test.ts (modified); after it only adv-*.test.ts files may be added. Put the checks back, or run redfirst alpha again on the old code\n');
    // any other added check file is refused too
    f.edit('gen/alpha/check/more.test.ts', 'assert.equal(mul(5, 0), 0);', 'assert.equal(mul(5, 0), -1);');
    f.write('gen/alpha/check/extra.test.ts', "import test from 'node:test';\ntest('ALPHA-NEG-1: extra', () => {});\n");
    r = f.run('lock', '--selective', 'alpha');
    assert.match(r.stderr, /the check files differ from the ones the red-first run ran: check\/extra\.test\.ts \(added\)/);
    assert.equal(statusOf(f).status, 'stale-body');
  });
});

