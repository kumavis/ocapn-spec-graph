// The selective-patch counter (lock.json `generation.patches`) and its thresholds.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SELECTIVE, readLock } from '../specgraph.ts';
import { type Fixture, gitCommitAll, makeFixture, mutateChanged } from './fixture.ts';

async function withFixture(fn: (f: Fixture) => void | Promise<void>, files: Record<string, string> = {}): Promise<void> {
  const f = makeFixture(files);
  try {
    await fn(f);
  } finally {
    f.cleanup();
  }
}

/**
 * Commit the locked generation, then change a constraint and run the mutation of the changed
 * lines: the steps a selective lock after a recheck needs. No implementation line changed, so
 * the changed set is empty, and it stays current while the code and checks do.
 */
async function readyForSelective(f: Fixture): Promise<void> {
  gitCommitAll(f, 'locked');
  touchConstraint(f);
  const r = await mutateChanged(f, 'alpha');
  assert.equal(r.code, 0, r.stdout + r.stderr);
}

const patchesOf = (f: Fixture, id: string): number => {
  const l = readLock(f.root, id);
  assert.ok(l !== null && l !== 'invalid');
  return l.generation.patches;
};

/** Set the recorded count directly (lock.json is not one of the unit's hashed files). */
function setPatches(f: Fixture, id: string, n: number | undefined): void {
  const lock = JSON.parse(f.read(`gen/${id}/lock.json`));
  if (n === undefined) delete lock.generation;
  else lock.generation = { ...(lock.generation ?? {}), patches: n };
  f.write(`gen/${id}/lock.json`, JSON.stringify(lock, null, 2) + '\n');
}

/**
 * A constraint change: the unit goes to recheck, which is what a selective lock with an
 * unchanged node follows (a failing recheck, the files it named regenerated).
 */
const touchConstraint = (f: Fixture): void => f.edit('spec/constraints/typescript.md', '# TypeScript', '# TypeScript\n\nA sentence added.');

test('selective: a full lock writes patches 0, --selective increments, a full lock resets', async () => {
  await withFixture(async (f) => {
    let r = f.run('lock', 'alpha');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /; full lock\)/);
    assert.deepEqual(JSON.parse(f.read('gen/alpha/lock.json')).generation, { patches: 0, changed: [] });
    await readyForSelective(f);
    r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^mutation of the changed lines \(against HEAD \([0-9a-f]{12}\)\): no implementation line changed, so no changed-line mutant\nlocked gen\/alpha\/ .*; selective patch 1 since the last full lock\)/);
    assert.equal(patchesOf(f, 'alpha'), 1);
    let s = JSON.parse(f.run('status', '--json').stdout);
    assert.equal(s.nodes[0].patches, 1);
    assert.equal(s.nodes[0].status, 'fresh');
    assert.match(f.run('status').stdout, /alpha\s+fresh\s+1 selective patch since full lock/);
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(patchesOf(f, 'alpha'), 0);
    assert.doesNotMatch(f.run('status').stdout, /selective patch/);
    s = JSON.parse(f.run('status', '--json').stdout);
    assert.equal(s.nodes[0].patches, 0);
  });
});

test('selective: --selective refuses when nothing the unit was locked against changed', async () => {
  await withFixture((f) => {
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(f.run('lock', 'beta').code, 0);
    const before = f.read('gen/alpha/lock.json');
    let r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock alpha --selective: nothing it was locked against changed \(it is fresh\): a selective lock follows a captured red-first run \(redfirst alpha\) after a node edit, or a failing recheck after a constraint change/);
    assert.equal(f.read('gen/alpha/lock.json'), before);
    // a dependant whose dependency's contract changed is rechecked, never patched
    f.edit('spec/nodes/alpha.md', '`add` never throws.', '`add` never throws, ever.');
    assert.equal(f.run('lock', 'alpha').code, 0);
    r = f.run('lock', '--selective', 'beta');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock beta --selective: the node is unchanged and a dependency's contract changed: recheck beta; if its check fails, regenerate it fully/);
  });
});

test('selective: a lock.json without generation counts as 0', async () => {
  await withFixture(async (f) => {
    assert.equal(f.run('lock', 'alpha').code, 0);
    setPatches(f, 'alpha', undefined);
    assert.equal(patchesOf(f, 'alpha'), 0);
    assert.equal(JSON.parse(f.run('status', '--json').stdout).nodes[0].status, 'fresh');
    await readyForSelective(f);
    assert.equal(f.run('lock', '--selective', 'alpha').code, 0);
    assert.equal(patchesOf(f, 'alpha'), 1);
    // a malformed generation makes the lock unreadable
    f.write('gen/alpha/lock.json', f.read('gen/alpha/lock.json').replace('"patches": 1', '"patches": -1'));
    assert.equal(readLock(f.root, 'alpha'), 'invalid');
  });
});

test('selective: --selective refuses without a previous lock, and above maxPatches; status warns at warnPatches', async () => {
  await withFixture(async (f) => {
    assert.deepEqual(DEFAULT_SELECTIVE, { warnPatches: 3, maxPatches: 5, warnChanged: 0.25, maxChanged: 0.4 });
    let r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock alpha --selective: gen\/alpha\/ has no lock\.json; the first lock of a unit is a full lock/);
    assert.equal(f.exists('gen/alpha/lock.json'), false);
    assert.equal(f.run('lock', 'alpha').code, 0);

    setPatches(f, 'alpha', 2);
    assert.doesNotMatch(f.run('status').stdout, /warning: gen\/alpha/);
    await readyForSelective(f);
    r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 0);
    assert.match(r.stdout, /warning: alpha has taken 3 selective patches since its last full lock \(warn at 3, refused above 5\)/);
    const st = f.run('status');
    assert.match(st.stdout, /alpha\s+fresh\s+3 selective patches since full lock/);
    assert.match(st.stdout, /warning: gen\/alpha\/lock\.json: alpha has taken 3 selective patches since its last full lock \(warn at 3, refused above 5\); regenerate it fully/);
    assert.equal(st.code, 0, 'a warning, not an error');
    const j = JSON.parse(f.run('status', '--json').stdout);
    assert.match(j.warnings.map((w: { message: string }) => w.message).join('\n'), /alpha has taken 3 selective patches/);

    setPatches(f, 'alpha', 4);
    touchConstraint(f);
    assert.equal(f.run('lock', '--selective', 'alpha').code, 0, 'patch 5 is allowed');
    touchConstraint(f);
    const before = f.read('gen/alpha/lock.json');
    r = f.run('lock', '--selective', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /refusing to lock alpha --selective: it would be selective patch 6 since the last full lock \(maxPatches 5\); regenerate the unit fully and lock it with: lock alpha/);
    assert.equal(f.read('gen/alpha/lock.json'), before);
    // the full lock is always allowed and resets
    assert.equal(f.run('lock', 'alpha').code, 0);
    assert.equal(patchesOf(f, 'alpha'), 0);
    assert.equal(f.run('lock', '--frobnicate', 'alpha').code, 2);
  });
});

test('selective: spec/config.json overrides the thresholds', async () => {
  await withFixture(
    async (f) => {
      const s = JSON.parse(f.run('status', '--json').stdout);
      assert.deepEqual(s.selective, { warnPatches: 1, maxPatches: 2, warnChanged: 0.25, maxChanged: 0.5 });
      assert.deepEqual(s.errors, []);
      assert.equal(f.run('lock', 'alpha').code, 0);
      await readyForSelective(f);
      assert.match(f.run('lock', '--selective', 'alpha').stdout, /warning: alpha has taken 1 selective patch since its last full lock \(warn at 1, refused above 2\)/);
      setPatches(f, 'alpha', 2);
      assert.match(f.run('lock', '--selective', 'alpha').stderr, /selective patch 3 .*\(maxPatches 2\)/);
    },
    { 'spec/config.json': JSON.stringify({ selective: { warnPatches: 1, maxPatches: 2, maxChanged: 0.5 } }) },
  );
});

test('selective: spec/config.json validation errors', async (t) => {
  const cases: [string, string, RegExp][] = [
    ['not JSON', '{', /spec\/config\.json: not valid JSON/],
    ['not an object', '[1]', /spec\/config\.json: must be an object/],
    ['unknown top-level key', '{"selectiv": {}}', /spec\/config\.json: unknown key 'selectiv'/],
    ['selective not an object', '{"selective": 3}', /'selective' must be an object/],
    ['unknown threshold', '{"selective": {"maxPatch": 3}}', /selective\.maxPatch: unknown key/],
    ['negative patches', '{"selective": {"warnPatches": -1}}', /selective\.warnPatches: must be an integer >= 0 \(got -1\)/],
    ['fractional patches', '{"selective": {"maxPatches": 2.5}}', /selective\.maxPatches: must be an integer >= 0/],
    ['fraction above 1', '{"selective": {"maxChanged": 1.5}}', /selective\.maxChanged: must be a fraction in \(0, 1\] \(got 1\.5\)/],
    ['zero fraction', '{"selective": {"warnChanged": 0}}', /selective\.warnChanged: must be a fraction in \(0, 1\] \(got 0\)/],
    ['fraction as string', '{"selective": {"warnChanged": "0.1"}}', /selective\.warnChanged: must be a fraction in \(0, 1\]/],
    ['warn above max', '{"selective": {"warnPatches": 6}}', /selective\.warnPatches \(6\) is above selective\.maxPatches \(5\)/],
    ['warnChanged above maxChanged', '{"selective": {"warnChanged": 0.5}}', /selective\.warnChanged \(0\.5\) is above selective\.maxChanged \(0\.4\)/],
  ];
  for (const [name, content, want] of cases) {
    await t.test(name, async () => {
      await withFixture(
        (f) => {
          const r = f.run('status');
          assert.equal(r.code, 1, r.stdout);
          assert.match(r.stdout, want);
          assert.match(r.stdout, /graph invalid/);
        },
        { 'spec/config.json': content },
      );
    });
  }
});
