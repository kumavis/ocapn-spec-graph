// The targets a project names in spec/config.json ("targets", "defaultTarget"): loaded from
// their modules, used for nodes and constraints, and refused when they cannot be; and the
// errors of a project that names none.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import { loadSpec } from '../specgraph.ts';
import { type Fixture, REPO, makeFixture } from './fixture.ts';

const errorsOf = (f: Fixture): string[] => loadSpec(f.root).errors.map((e) => `${e.file}: ${e.message}`);
/** A module path relative to the fixture's spec root, as a project writes it. */
const rel = (f: Fixture, p: string): string => path.relative(f.root, path.join(REPO, '..', 'targets', p)).split(path.sep).join('/');
const config = (f: Fixture, v: unknown): void => f.write('spec/config.json', JSON.stringify(v));

function withFixture(fn: (f: Fixture) => void): void {
  const f = makeFixture();
  try {
    fn(f);
  } finally {
    f.cleanup();
  }
}

test('targets config: the named modules are the targets; the project checks as with the built-in ones', () => {
  withFixture((f) => {
    const before = f.run('--json', 'status').stdout;
    config(f, { targets: { ts: rel(f, 'ts/target.ts'), tla: rel(f, 'tla/target.ts') }, defaultTarget: 'ts' });
    const spec = loadSpec(f.root);
    assert.deepEqual(spec.errors, []);
    assert.deepEqual([spec.targetList.map((t) => t.name), spec.defaultTarget], [['ts', 'tla'], 'ts']);
    assert.equal(f.run('--json', 'status').stdout, before);
    const r = f.run('check', '--allow-unlocked-changes');
    assert.equal(r.code, 0, r.stdout);
  });
});

test('targets config: only the named targets exist; a node or constraint without one needs defaultTarget', () => {
  withFixture((f) => {
    config(f, { targets: { ts: rel(f, 'ts/target.ts') }, defaultTarget: 'ts' });
    f.edit('spec/nodes/alpha.md', 'depends: []', 'depends: []\ntarget: tla');
    assert.ok(errorsOf(f).includes('spec/nodes/alpha.md: \'target\' must be one of ts (got "tla")'), errorsOf(f).join('\n'));
    f.edit('spec/nodes/alpha.md', 'depends: []\ntarget: tla', 'depends: []');
    config(f, { targets: { ts: rel(f, 'ts/target.ts') } });
    const e = errorsOf(f);
    assert.ok(e.includes('spec/nodes/alpha.md: no \'target\', and spec/config.json names no "defaultTarget"'), e.join('\n'));
    assert.ok(e.some((x) => /^spec\/constraints\/typescript\.md: no 'targets', and spec\/config\.json names no "defaultTarget"$/.test(x)), e.join('\n'));
  });
});

test('targets config: modules that cannot be targets are refused, naming the path and the cause', () => {
  withFixture((f) => {
    f.write('tgt/none.ts', 'export const x = 1;\n');
    f.write('tgt/api.ts', 'export default (_host: unknown, name: string) => ({ api: 99, name });\n');
    f.write('tgt/tla.ts', 'await Promise.resolve();\nexport default () => ({});\n');
    fs.mkdirSync(path.join(f.root, 'node_modules', 'x'), { recursive: true });
    config(f, { targets: { ts: rel(f, 'ts/target.ts'), gone: 'tgt/gone.ts', none: 'tgt/none.ts', api: 'tgt/api.ts', awaits: 'tgt/tla.ts', npm: 'node_modules/x/t.ts', Bad: 'x.ts' }, defaultTarget: 'ts' });
    const e = errorsOf(f);
    for (const want of [
      "spec/config.json: target 'gone': tgt/gone.ts does not exist",
      "spec/config.json: target 'none': tgt/none.ts has no default export that makes the target (a TargetFactory of tools/target-api.ts)",
      "spec/config.json: target 'api': implements target API 99, not 1",
      "spec/config.json: target 'awaits': tgt/tla.ts uses top-level await, so it cannot be loaded synchronously",
      "spec/config.json: target 'npm': node_modules/x/t.ts is under node_modules, where Node does not run TypeScript: copy the target directory into the repository, as for workflow/",
      "spec/config.json: target 'Bad': a target name is lowercase letters, digits and hyphens, starting with a letter",
    ]) assert.ok(e.includes(want), `${want}\n--- got:\n${e.join('\n')}`);
  });
});

test('targets config: two targets may not claim one command or evidence directory; defaultTarget names one of them', () => {
  withFixture((f) => {
    config(f, { targets: { a: rel(f, 'tla/target.ts'), b: rel(f, 'tla/target.ts'), ts: rel(f, 'ts/target.ts') }, defaultTarget: 'c' });
    const e = errorsOf(f);
    assert.ok(e.includes("spec/config.json: targets 'a' and 'b' both claim the command 'fetch-tools'"), e.join('\n'));
    assert.ok(e.includes("spec/config.json: targets 'a' and 'b' both claim the evidence directory 'traces'"), e.join('\n'));
    assert.ok(e.includes("spec/config.json: 'defaultTarget' names 'c', which is not a configured target (a, b, ts)"), e.join('\n'));
  });
});

test('targets config: the keys a config may hold, with and without "targets"', () => {
  withFixture((f) => {
    config(f, { other: 1 });
    assert.ok(errorsOf(f).includes("spec/config.json: unknown key 'other' (expected selective, targets, defaultTarget)"));
    config(f, { targets: { ts: rel(f, 'ts/target.ts'), tla: rel(f, 'tla/target.ts') }, defaultTarget: 'ts', tla: { workers: 1 }, other: 1 });
    assert.deepEqual(errorsOf(f), ["spec/config.json: unknown key 'other' (expected selective, targets, defaultTarget, tla)"]);
  });
});
