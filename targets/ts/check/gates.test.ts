// Gates that must hold for `fresh` to mean what it says: a test file that ends before its tests
// run, a full lock over hand-edited code (drift), symlinks under a unit, constraint checks
// without the tests (check --no-tests), and the dependants' checks after every lock.
import './host.ts';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { readLock } from '../../../workflow/tools/specgraph.ts';
import { unreportedTests } from '../tap.ts';
import { type Fixture, makeFixture } from '../../../workflow/tools/check/fixture.ts';

function withFixture(fn: (f: Fixture) => void, files: Record<string, string> = {}): void {
  const f = makeFixture(files);
  try {
    fn(f);
  } finally {
    f.cleanup();
  }
}

const statusOf = (f: Fixture, id: string) => JSON.parse(f.run('status', '--json').stdout).nodes.find((n: { id: string }) => n.id === id);

/** alpha's checks: the module ends before its tests are registered. */
const EXITS_EARLY = `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../index.ts';
process.exit(0);
test('ALPHA-ADD-1: adds', () => { assert.equal(add(2, 3), 6); });
test('ALPHA-ADD-2: commutes', () => { assert.fail('never'); });
test('NQ-1: constant time', () => { assert.fail('never'); });
`;

test('tests: a test file that exits before its tests run fails the check, and the unit cannot be locked', () => {
  withFixture((f) => {
    f.write('gen/alpha/check/add.test.ts', EXITS_EARLY);
    const j = JSON.parse(f.run('check', '--json', 'alpha').stdout);
    assert.equal(j.ok, false);
    assert.equal(j.units[0].tests.ok, false);
    assert.match(j.units[0].tests.message, /3 declared tests never reported a result \(the run ended before they ran\): gen\/alpha\/check\/add\.test\.ts:5 'ALPHA-ADD-1: adds', gen\/alpha\/check\/add\.test\.ts:6 'ALPHA-ADD-2: commutes', gen\/alpha\/check\/add\.test\.ts:7 'NQ-1: constant time'/);
    const r = f.run('lock', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock alpha: check failed/);
    assert.equal(f.exists('gen/alpha/lock.json'), false);
    // one test cut short is enough
    f.write('gen/alpha/check/add.test.ts', `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../index.ts';
test('ALPHA-ADD-1: adds', () => { assert.equal(add(2, 3), 5); });
test('ALPHA-ADD-2: commutes', () => { assert.equal(add(1, 2), add(2, 1)); process.exit(0); });
test('NQ-1: constant time', () => { assert.ok(true); });
`);
    const k = JSON.parse(f.run('check', '--json', 'alpha').stdout);
    assert.equal(k.ok, false);
    assert.match(k.units[0].tests.message, /never reported a result .*'NQ-1: constant time'/);
  });
});

test('tests: declared names are matched as reported — template literals by their text before the first substitution, skipped tests not required', () => {
  withFixture((f) => {
    f.write('gen/alpha/check/add.test.ts', `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../index.ts';

for (const [a, b] of [[1, 2], [3, 4]] as const) {
  test(\`ALPHA-ADD-1: adds \${a} and \${b}\`, () => {
    assert.equal(add(a, b), a + b);
  });
}
const rows: [number, number][] = [[2, 5]];
for (const r of rows) test(\`\${'ALPHA-ADD-2'}: commutes on \${r[0]}\`, () => assert.equal(add(r[0], r[1]), add(r[1], r[0])));
test('ALPHA-ADD-2: a # and a \\\\ in a name', () => {});
test('ALPHA-ADD-2: skipped', { skip: true }, () => {});
test.todo('ALPHA-ADD-2: later');
test('NQ-1: constant time', async (t) => {
  await t.test('NQ-1: subtest', () => {});
});
`);
    const r = f.run('check', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /pass {3}tests {5}node --test {4}\d+\/\d+ passed, 0 failed\n/);
  });
  // the matching itself
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unreported-'));
  try {
    fs.writeFileSync(path.join(dir, 'a.test.ts'), "import test from 'node:test';\ntest('X-1: one', () => {});\ntest(`X-1: row ${1}`, () => {});\ntest(`${'X'}-2: any`, () => {});\n");
    assert.deepEqual(unreportedTests(dir, ['a.test.ts'], 'ok 1 - X-1: one\nok 2 - X-1: row 1\n'), []);
    assert.deepEqual(unreportedTests(dir, ['a.test.ts'], 'ok 1 - X-1: one\n'), ["a.test.ts:3 'X-1: row …'"]);
    assert.deepEqual(unreportedTests(dir, ['a.test.ts'], ''), ["a.test.ts:2 'X-1: one'", "a.test.ts:3 'X-1: row …'"]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('drift: a hand edit of a locked unit with the node unchanged shows drift, not fresh; a full lock refuses it', () => {
  withFixture((f) => {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    const before = f.read('gen/alpha/lock.json');
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return a + b + 0; // hand edit');
    const s = statusOf(f, 'alpha');
    assert.equal(s.status, 'drift');
    assert.deepEqual(s.reasons, ['files differ from lock: add.ts (modified)']);
    assert.match(f.run('status').stdout, /alpha\s+drift\s+files differ from lock: add\.ts \(modified\)/);
    assert.match(f.run('status').stdout, /summary: 0 missing, 0 stale-body, 0 stale-dep, 0 recheck, 1 drift, 1 fresh/);
    // check files count too
    f.edit('gen/alpha/add.ts', 'return a + b + 0; // hand edit', 'return a + b;');
    assert.equal(statusOf(f, 'alpha').status, 'fresh');
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 5);\n  assert.equal(add(0, 0), 0);');
    assert.equal(statusOf(f, 'alpha').status, 'drift');
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return a + b + 0; // hand edit');
    const r = f.run('lock', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /^refusing to lock alpha: the node is unchanged since the lock and files differ from it: add\.ts \(modified\), check\/add\.test\.ts \(modified\)\. Code is never fixed by hand; restore the locked files\. If they were regenerated under the unchanged node .*: lock --regenerated "<reason>" alpha\n$/);
    assert.equal(f.read('gen/alpha/lock.json'), before, 'the refused lock leaves the lock, and the patch counter, as they were');
    // a plan says what to do
    assert.match(f.run('plan', 'alpha').stdout, /it is drift \(files differ from lock: .*\), not stale-body: .*lock --regenerated "<reason>"/);
    // recheck does not wave it through either
    assert.match(f.run('recheck', 'alpha').stderr, /refusing to recheck alpha: it is drift/);
  });
});

test('drift: lock --regenerated "<reason>" records the reason, resets the generation, and is needed only under the unchanged node', () => {
  withFixture((f) => {
    assert.equal(f.run('lock', 'alpha').code, 0);
    const lock = JSON.parse(f.read('gen/alpha/lock.json'));
    lock.generation = { patches: 2, changed: ['ALPHA-ADD-1'] };
    f.write('gen/alpha/lock.json', JSON.stringify(lock, null, 2) + '\n');
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return b + a;');
    assert.equal(f.run('lock', '--regenerated', '', 'alpha').code, 2, 'an empty reason is a usage error');
    assert.equal(f.run('lock', '--selective', '--regenerated', 'x', 'alpha').code, 2);
    const r = f.run('lock', '--regenerated', 'code-fault hole H-1: add was regenerated from the node', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^regenerated under the unchanged node: code-fault hole H-1: add was regenerated from the node\n {2}files replaced since the previous lock: add\.ts \(modified\)\nlocked gen\/alpha\/ \(4 files, 3 tests passed; full lock, regenerated under the unchanged node\)\n/);
    const l = readLock(f.root, 'alpha');
    assert.ok(l !== null && l !== 'invalid');
    assert.equal(l.regenerated, 'code-fault hole H-1: add was regenerated from the node');
    assert.deepEqual(l.generation, { patches: 0, changed: [] });
    assert.equal(statusOf(f, 'alpha').status, 'fresh');
    // a lock without the field (every lock written before it existed) reads as null
    const l2 = JSON.parse(f.read('gen/alpha/lock.json'));
    delete l2.regenerated;
    f.write('gen/alpha/lock.json', JSON.stringify(l2));
    assert.equal((readLock(f.root, 'alpha') as { regenerated: unknown }).regenerated, null);
    f.write('gen/alpha/lock.json', JSON.stringify({ ...l2, regenerated: 3 }));
    assert.equal(readLock(f.root, 'alpha'), 'invalid');
    f.write('gen/alpha/lock.json', JSON.stringify(l2));
    // nothing differs: a plain relock is allowed, and the flag is not recorded
    const n = f.run('lock', '--regenerated', 'nothing to say', 'alpha');
    assert.equal(n.code, 0);
    assert.match(n.stdout, /^note: --regenerated not recorded/);
    assert.equal(JSON.parse(f.read('gen/alpha/lock.json')).regenerated, undefined);
    // the node changed: a full lock needs no declaration
    f.edit('spec/nodes/alpha.md', 'returns the sum of a and b.', 'returns the sum of a and b, exactly.');
    f.edit('gen/alpha/add.ts', 'return b + a;', 'return a + b;');
    assert.equal(f.run('lock', 'alpha').code, 0);
  });
});

test('symlinks: a symlink under a unit fails the check, so the unit cannot be locked', () => {
  withFixture((f) => {
    const outside = path.join(f.root, 'outside.ts');
    fs.writeFileSync(outside, 'export function add(a: number, b: number): number {\n  return a + b;\n}\n');
    f.write('gen/alpha/add.ts', "// req: ALPHA-ADD-1, ALPHA-ADD-2\nexport { add } from './impl.ts';\n");
    fs.symlinkSync(outside, path.join(f.root, 'gen/alpha/impl.ts'));
    let r = f.run('check', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}SYMLINK {3}- {14}a unit holds no symlinks \(they are neither hashed nor checked\)\n {11}gen\/alpha\/impl\.ts {2}symlink\n/);
    assert.match(f.run('lock', 'alpha').stderr, /refusing to lock alpha: check failed/);
    assert.equal(f.exists('gen/alpha/lock.json'), false);
    // a symlinked directory, in check/ too
    fs.rmSync(path.join(f.root, 'gen/alpha/impl.ts'));
    f.write('gen/alpha/add.ts', "// req: ALPHA-ADD-1, ALPHA-ADD-2\nexport function add(a: number, b: number): number {\n  return a + b;\n}\n");
    fs.mkdirSync(path.join(f.root, 'elsewhere'));
    fs.symlinkSync(path.join(f.root, 'elsewhere'), path.join(f.root, 'gen/alpha/check/more'), 'dir');
    r = f.run('check', 'alpha', '--no-tests');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /gen\/alpha\/check\/more {2}symlink/);
    fs.rmSync(path.join(f.root, 'gen/alpha/check/more'));
    assert.equal(f.run('check', 'alpha').code, 0);
  });
});

test('check --no-tests: the constraint checks only; nothing in check/ runs and no test name is printed', () => {
  withFixture((f) => {
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 6);');
    const full = f.run('check', 'alpha');
    assert.equal(full.code, 1);
    assert.match(full.stdout, /ALPHA-ADD-1: adds/);
    const r = f.run('check', 'alpha', '--no-tests');
    assert.equal(r.code, 0, r.stdout);
    assert.doesNotMatch(r.stdout, /ALPHA-ADD-1: adds|not ok/);
    assert.match(r.stdout, /pass {3}tests {5}node --test {4}skipped/);
    // a constraint failure still fails it
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return (a + b) as number;');
    const t = f.run('check', 'alpha', '--no-tests');
    assert.equal(t.code, 1);
    assert.match(t.stdout, /FAIL {3}TS-3/);
  });
});

test('dependants: after a lock, the checks of every locked unit that depends on it run; a failure exits 1 and names it', () => {
  withFixture((f) => {
    assert.equal(f.run('lock', 'alpha').code, 0);
    let r = f.run('lock', 'beta');
    assert.equal(r.code, 0);
    assert.doesNotMatch(r.stdout, /depend on beta/, 'no dependants, nothing run');
    r = f.run('lock', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /checks of the locked units that depend on alpha \(1\):\n {2}beta {2}pass {2}\(1\/1 passed, 0 failed\)\n$/);
    // alpha regenerated under its unchanged node: its own checks pass, beta's do not
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return a === 4 && b === 4 ? 9 : a + b;');
    r = f.run('lock', '--regenerated', 'code-fault hole H-2', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /locked gen\/alpha\//, 'the lock is written');
    assert.match(r.stdout, /checks of the locked units that depend on alpha \(1\):\n {2}beta {2}FAILED {2}\(0\/1 passed, 1 failed\)\n/);
    assert.match(r.stderr, /^lock written, but the checks of 1 dependant of alpha fail against it: beta\. .*run check beta/m);
    assert.equal(statusOf(f, 'alpha').status, 'fresh');
    assert.equal(f.run('check', 'beta').code, 1);
  });
});

test('dependants: transitive, in build order; units without a lock are not run', () => {
  withFixture(
    (f) => {
      assert.equal(f.run('lock', 'alpha').code, 0);
      assert.equal(f.run('lock', 'beta').code, 0);
      // gamma has no lock yet: not run
      let r = f.run('lock', 'alpha');
      assert.match(r.stdout, /depend on alpha \(1\):\n {2}beta /);
      assert.equal(f.run('lock', 'gamma').code, 0);
      r = f.run('lock', 'alpha');
      assert.equal(r.code, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /checks of the locked units that depend on alpha \(2\):\n {2}beta {3}pass .*\n {2}gamma {2}pass /);
    },
    {
      'spec/nodes/gamma.md': `---
id: gamma
kind: behaviour
depends: [beta]
upstream: []
---
# Gamma

Quadruples.

## Contract
\`\`\`ts
export function quad(x: number): number;
\`\`\`

## Requirements
- **GAMMA-Q-1** \`quad(x)\` returns \`double(double(x))\`.

## Vectors
- see tests

## Decisions
None.

## Open questions
None.
`,
      'gen/gamma/index.ts': `import { double } from '../beta/index.ts';

// req: GAMMA-Q-1
export function quad(x: number): number {
  return double(double(x));
}
`,
      'gen/gamma/check/quad.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { quad } from '../index.ts';

test('GAMMA-Q-1, NQ-1: quadruples', () => {
  assert.equal(quad(2), 8);
});
`,
    },
  );
});
