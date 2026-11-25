import assert from 'node:assert/strict';
import * as path from 'node:path';
import test from 'node:test';
import { run } from '../specgraph.ts';
import { GOOD_FILES, makeFixture } from './fixture.ts';

test('trace: requirement ID -> text, node, impl and tests', () => {
  const f = makeFixture({
    'gen/alpha/index.ts': `// req-none: ALPHA-ADD-2 — + is commutative\n` + (GOOD_FILES['gen/alpha/index.ts'] ?? ''),
  });
  try {
    const r = f.run('trace', 'ALPHA-ADD-2');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /^ALPHA-ADD-2 {2}\(behaviour alpha, spec\/nodes\/alpha\.md:20\)$/m);
    assert.match(r.stdout, /`add` is commutative for all finite inputs\./);
    assert.match(r.stdout, /implementation \(2\):\n {2}gen\/alpha\/add\.ts:1\n {2}gen\/alpha\/index\.ts:1 {2}req-none — \+ is commutative/);
    assert.match(r.stdout, /tests \(1\):\n {2}gen\/alpha\/check\/add\.test\.ts:9 {2}ALPHA-ADD-2: commutes/);

    const j = JSON.parse(f.run('trace', 'BETA-DBL-1', '--json').stdout);
    assert.equal(j.known, true);
    assert.equal(j.requirement.owner, 'beta');
    assert.deepEqual(j.impl.map((h: { file: string; line: number }) => `${h.file}:${h.line}`), ['gen/beta/index.ts:3']);
    assert.deepEqual(j.tests.map((h: { name: string }) => h.name), ['BETA-DBL-1, NQ-1: doubles']);

    // constraint IDs are traceable too
    const nq = JSON.parse(f.run('trace', 'NQ-1', '--json').stdout);
    assert.equal(nq.requirement.ownerKind, 'constraint');
    assert.equal(nq.tests.length, 2);
  } finally {
    f.cleanup();
  }
});

test('trace: unknown requirement ID exits non-zero but still lists citations', () => {
  const f = makeFixture();
  try {
    f.edit('gen/alpha/add.ts', '// req: ALPHA-ADD-1, ALPHA-ADD-2', '// req: ALPHA-ADD-1, ALPHA-ADD-2, ALPHA-OLD-3');
    const r = f.run('trace', 'ALPHA-OLD-3');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /not a requirement ID in the spec[\s\S]*gen\/alpha\/add\.ts:1/);
  } finally {
    f.cleanup();
  }
});

test('trace: file path -> cited requirement IDs with text', () => {
  const f = makeFixture();
  try {
    const r = f.run('trace', 'gen/alpha/check/add.test.ts');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /3 requirement ID\(s\)/);
    assert.match(r.stdout, /ALPHA-ADD-1 {2}\(line 5; alpha, spec\/nodes\/alpha\.md:19\)\n {4}`add\(a, b\)` returns the sum of a and b\./);
    assert.match(r.stdout, /NQ-1 {2}\(line 13; non-quadratic/);

    // path:line -> nearest preceding citation (a test name here)
    const j = JSON.parse(f.run('trace', 'gen/alpha/check/add.test.ts:11', '--json').stdout);
    assert.deepEqual(j.ids.map((i: { id: string }) => i.id), ['ALPHA-ADD-2']);

    // path:line in impl -> the contiguous run of // req: comments above it
    f.write('gen/alpha/add.ts', `// req: ALPHA-ADD-1\n// req: ALPHA-ADD-2\nexport function add(a: number, b: number): number {\n  return a + b;\n}\n`);
    const k = JSON.parse(f.run('trace', 'gen/alpha/add.ts:4', '--json').stdout);
    assert.deepEqual(k.ids.map((i: { id: string }) => i.id), ['ALPHA-ADD-1', 'ALPHA-ADD-2']);

    // a path relative to the cwd
    const abs = run(['--root', f.root, 'trace', 'add.ts'], path.join(f.root, 'gen', 'alpha'));
    assert.equal(abs.code, 0, abs.stderr);
    assert.match(abs.stdout, /^gen\/alpha\/add\.ts: 2 requirement ID\(s\)/);

    // a spec file lists the requirements it defines
    const md = JSON.parse(f.run('trace', 'spec/nodes/alpha.md:21', '--json').stdout);
    assert.deepEqual(md.ids.map((i: { id: string }) => i.id), ['ALPHA-ADD-2']);

    assert.equal(f.run('trace', 'gen/alpha/nope.ts').code, 1);
  } finally {
    f.cleanup();
  }
});
