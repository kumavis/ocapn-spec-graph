// Constraint changes: status `recheck` and the `recheck` command.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { loadSpec, readLock } from '../specgraph.ts';
import { type Fixture, makeFixture } from './fixture.ts';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

function withLocked(fn: (f: Fixture) => void, files: Record<string, string> = {}): void {
  const f = makeFixture(files);
  try {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    fn(f);
  } finally {
    f.cleanup();
  }
}

const statuses = (f: Fixture): { id: string; status: string; reasons: string[]; notes: string[]; constraintChanges: { id: string; change: string }[] }[] =>
  JSON.parse(f.run('status', '--json').stdout).nodes;

/** Loosen a constraint without changing any requirement: its hash changes. */
const loosen = (f: Fixture): void => f.edit('spec/constraints/typescript.md', '# TypeScript', '# TypeScript\n\nA sentence added.');

test('recheck status: a changed, added or removed constraint makes a fresh unit recheck, naming the constraints', () => {
  withLocked((f) => {
    loosen(f);
    let s = statuses(f);
    assert.deepEqual(s.map((n) => n.status), ['recheck', 'recheck']);
    assert.deepEqual(s[0]?.reasons, ['constraint typescript changed since lock']);
    assert.deepEqual(s[0]?.constraintChanges, [{ id: 'typescript', change: 'changed' }]);
    const text = f.run('status').stdout;
    assert.match(text, /alpha\s+recheck\s+constraint typescript changed since lock/);
    assert.match(text, /summary: 0 missing, 0 stale-body, 0 stale-dep, 2 recheck, 0 fresh/);
    assert.match(text, /to recheck \(constraints changed; run recheck\): alpha, beta/);
    assert.doesNotMatch(text, /to \(re\)generate/);

    // removed
    f.rm('spec/constraints/deterministic.md');
    s = statuses(f);
    assert.deepEqual(s[0]?.constraintChanges, [{ id: 'deterministic', change: 'removed' }, { id: 'typescript', change: 'changed' }]);
    assert.match(s[0]?.reasons.join('\n') ?? '', /constraint deterministic removed since lock/);

    // added (a constraint whose scope now includes the unit)
    f.write('spec/constraints/extra.md', '---\nid: extra\nkind: constraint\nscope: [alpha]\n---\n# Extra\n\n- **EXTRA-1** Something manual.\n');
    s = statuses(f);
    assert.deepEqual(s[0]?.constraintChanges.map((c) => `${c.id} ${c.change}`), ['deterministic removed', 'extra added', 'typescript changed']);
    assert.deepEqual(s[1]?.constraintChanges.map((c) => c.id), ['deterministic', 'typescript']);
  });
});

test('recheck status: missing, stale-body and stale-dep take precedence; the change stays as a note', () => {
  withLocked((f) => {
    loosen(f);
    f.edit('spec/nodes/alpha.md', 'Adds numbers.', 'Adds two numbers.');
    let s = statuses(f);
    assert.equal(s[0]?.status, 'stale-body');
    assert.deepEqual(s[0]?.reasons, ['node changed since lock']);
    assert.match(s[0]?.notes.join('\n') ?? '', /constraint typescript changed since lock/);
    assert.equal(s[1]?.status, 'recheck');
    f.edit('spec/nodes/alpha.md', '`add` never throws.', '`add` never throws, ever.');
    s = statuses(f);
    assert.equal(s[1]?.status, 'stale-dep');
    f.rm('gen/beta/lock.json');
    assert.equal(statuses(f)[1]?.status, 'missing');
  });
});

test('recheck: passes, and rewrites only the constraint hashes of the lock', () => {
  withLocked((f) => {
    const before = { alpha: readLock(f.root, 'alpha'), beta: readLock(f.root, 'beta') };
    loosen(f);
    f.rm('spec/constraints/deterministic.md');
    // default: every unit in recheck status
    const r = f.run('recheck');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /rechecked gen\/alpha\/ \(deterministic removed, typescript changed; 3 tests passed\): constraint hashes in lock\.json updated/);
    assert.match(r.stdout, /rechecked gen\/beta\//);
    const spec = loadSpec(f.root);
    for (const id of ['alpha', 'beta'] as const) {
      const old = before[id];
      const now = readLock(f.root, id);
      assert.ok(old !== null && old !== 'invalid' && now !== null && now !== 'invalid');
      assert.equal(now.nodeHash, old.nodeHash);
      assert.deepEqual(now.deps, old.deps);
      assert.deepEqual(now.files, old.files);
      assert.deepEqual(now.generation, old.generation);
      assert.deepEqual(Object.keys(now.constraints), ['boundaries', 'no-deps', 'non-quadratic', 'traceability', 'typescript']);
      assert.equal(now.constraints['typescript'], spec.constraints.get('typescript')?.hash);
      assert.notEqual(now.constraints['typescript'], old.constraints['typescript']);
      assert.equal(now.constraints['boundaries'], old.constraints['boundaries']);
    }
    assert.deepEqual(statuses(f).map((n) => n.status), ['fresh', 'fresh']);
    // nothing left to recheck
    const again = f.run('recheck');
    assert.equal(again.code, 0);
    assert.match(again.stdout, /nothing to recheck/);
    // a fresh unit named explicitly is re-verified, its lock unchanged
    const lockText = f.read('gen/alpha/lock.json');
    const fresh = f.run('recheck', 'alpha');
    assert.equal(fresh.code, 0, fresh.stderr);
    assert.match(fresh.stdout, /rechecked gen\/alpha\/ \(constraints unchanged;/);
    assert.equal(f.read('gen/alpha/lock.json'), lockText);
  });
});

test('recheck: a lock without generation keeps it absent', () => {
  withLocked((f) => {
    const lock = JSON.parse(f.read('gen/alpha/lock.json'));
    delete lock.generation;
    f.write('gen/alpha/lock.json', JSON.stringify(lock, null, 2) + '\n');
    loosen(f);
    assert.equal(f.run('recheck', 'alpha').code, 0);
    const now = JSON.parse(f.read('gen/alpha/lock.json'));
    assert.equal('generation' in now, false);
    assert.deepEqual(Object.keys(now), ['id', 'nodeHash', 'deps', 'constraints', 'files']);
  });
});

test('recheck: a tightened constraint that fails lists requirement IDs with file:line and changes nothing', () => {
  // Locked while the typescript constraint did not cover alpha, with a cast in the code.
  const f = makeFixture({ 'gen/alpha/add.ts': '// req: ALPHA-ADD-1, ALPHA-ADD-2\nexport function add(a: number, b: number): number {\n  return (a + b) as number;\n}\n' });
  try {
    f.edit('spec/constraints/typescript.md', 'scope: all', 'scope: [beta]');
    assert.equal(f.run('lock', 'alpha').code, 0);
    f.edit('spec/constraints/typescript.md', 'scope: [beta]', 'scope: all');
    const s = statuses(f);
    assert.equal(s[0]?.status, 'recheck');
    assert.deepEqual(s[0]?.reasons, ['constraint typescript added since lock']);
    const before = f.read('gen/alpha/lock.json');
    const r = f.run('recheck', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /recheck gen\/alpha\/ {2}FAILED — regenerate the files below/);
    assert.match(r.stdout, /^ {2}TS-3 +gen\/alpha\/add\.ts:3 {2}cast `as number`/m);
    assert.doesNotMatch(r.stdout, /pass /);
    assert.match(r.stderr, /refusing to recheck alpha: check failed; lock\.json unchanged/);
    assert.equal(f.read('gen/alpha/lock.json'), before);
    const j = JSON.parse(f.run('recheck', 'alpha', '--json').stdout);
    assert.equal(j.ok, false);
    assert.equal(j.units[0].refused, 'check failed');
    assert.match(j.units[0].failures.join('\n'), /TS-3/);
  } finally {
    f.cleanup();
  }
});

test('recheck: failing unit tests are listed', () => {
  withLocked((f) => {
    // A constraint change, and a test that fails although the lock records it (so it is no hand edit).
    loosen(f);
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 6);');
    const lock = JSON.parse(f.read('gen/alpha/lock.json'));
    lock.files['check/add.test.ts'] = sha(f.read('gen/alpha/check/add.test.ts'));
    f.write('gen/alpha/lock.json', JSON.stringify(lock, null, 2) + '\n');
    const r = f.run('recheck', 'alpha');
    assert.equal(r.code, 1, r.stdout);
    assert.match(r.stdout, /^ {2}tests +2\/3 passed, 1 failed/m);
    assert.match(r.stdout, /not ok \d+ - ALPHA-ADD-1: adds/);
  });
});

test('recheck: refuses hand edits, stale or missing units, unknown nodes and an invalid graph', () => {
  withLocked((f) => {
    loosen(f);
    // hand edit
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return b + a;');
    const before = f.read('gen/alpha/lock.json');
    let r = f.run('recheck', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to recheck alpha: files differ from lock\.json \(code is never fixed by hand\): add\.ts \(modified\); lock\.json unchanged/);
    assert.equal(f.read('gen/alpha/lock.json'), before);
    f.edit('gen/alpha/add.ts', 'return b + a;', 'return a + b;');

    // stale-body
    f.edit('spec/nodes/alpha.md', 'Adds numbers.', 'Adds two numbers.');
    r = f.run('recheck', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to recheck alpha: it is stale-body \(node changed since lock\), not otherwise fresh: regenerate it/);
    // one refused unit does not stop the others
    r = f.run('recheck', 'alpha', 'beta');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /rechecked gen\/beta\//);
    assert.match(r.stderr, /refusing to recheck alpha/);
    f.edit('spec/nodes/alpha.md', 'Adds two numbers.', 'Adds numbers.');

    // missing
    f.rm('gen/beta/lock.json');
    assert.match(f.run('recheck', 'beta').stderr, /refusing to recheck beta: it is missing \(no lock\.json\)/);
    // unknown node
    assert.match(f.run('recheck', 'gamma').stderr, /refusing to recheck gamma: no behaviour node 'gamma'/);
    // invalid graph
    f.edit('spec/nodes/beta.md', 'depends: [alpha]', 'depends: [alpha, nope]');
    r = f.run('recheck', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to recheck alpha: the spec graph is invalid/);
    assert.equal(f.read('gen/alpha/lock.json'), before);
  });
});

test('recheck status: lock and lock --selective clear it (a lock recomputes every hash)', () => {
  withLocked((f) => {
    loosen(f);
    assert.equal(f.run('lock', '--selective', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    const s = statuses(f);
    assert.deepEqual(s.map((n) => n.status), ['fresh', 'fresh']);
    assert.equal(JSON.parse(f.read('gen/alpha/lock.json')).generation.patches, 1);
  });
});
