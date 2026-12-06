// The ts target's `init` and `doctor` hooks (setup.ts), through the core's commands: the strict
// tsconfig.json at the spec root, ES modules for gen/ (the root package.json in a new repository,
// a package.json of the spec root's own in a subdirectory), and the packages.
import './host.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { run } from '../../../workflow/tools/specgraph.ts';
import { FIXTURE_TARGETS, REPO } from './fixture.ts';

const TEMPLATE = fs.readFileSync(path.join(import.meta.dirname, '..', 'tsconfig.template.json'), 'utf8');
const NODE_MODULES = [path.join(REPO, 'node_modules'), path.join(REPO, '..', 'node_modules')].find((d) => fs.existsSync(path.join(d, 'typescript'))) ?? '';

/** A new git repository with a package.json, and the installed packages linked in unless `packages` is false. */
function repo(packages = true): { dir: string; read(rel: string): string; cleanup(): void } {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-ts-init-')));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "app" }\n');
  if (packages) fs.symlinkSync(NODE_MODULES, path.join(dir, 'node_modules'), 'dir');
  return { dir, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const tsArg = `ts=${FIXTURE_TARGETS['ts'] ?? ''}`;

test('ts init: spec root . in a new repository: tsconfig.json, "type": "module" in the root package.json', (t) => {
  const r = repo();
  t.after(() => r.cleanup());
  const res = run(['--root', '.', 'init', '--target', tsArg], r.dir);
  assert.equal(res.code, 0, res.stdout + res.stderr);
  assert.equal(r.read('tsconfig.json'), TEMPLATE);
  const pkg = JSON.parse(r.read('package.json')) as Record<string, unknown>; // narrow: the file init wrote
  assert.equal(pkg['type'], 'module');
  assert.equal(pkg['name'], 'app');
  assert.match(res.stdout, /wrote tsconfig\.json \(target ts\)/);
  assert.match(res.stdout, /set "type": "module" in package\.json \(target ts\)/);
  assert.match(res.stdout, /^note: ts: ask the owner which units no-deps, deterministic and non-quadratic cover/m);
  assert.match(res.stdout, /^constraints: 6 /m);
  for (const c of ['typescript', 'boundaries', 'no-deps', 'deterministic', 'non-quadratic', 'traceability']) assert.ok(fs.existsSync(path.join(r.dir, 'spec', 'constraints', `${c}.md`)), c);
  const again = run(['--root', '.', 'init', '--target', tsArg], r.dir);
  assert.match(again.stdout, /^init: nothing to do: the project is already set up$/m);
  const doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 0, doc.stdout);
  assert.match(doc.stdout, /^ok {4}ts: typescript and @types\/node resolve from the target$/m);
  assert.match(doc.stdout, /^ok {4}ts: typescript and @types\/node resolve from the spec root$/m);
  assert.match(doc.stdout, /^ok {4}ts: tsconfig\.json at the spec root is the strict one$/m);
  assert.match(doc.stdout, /^ok {4}ts: gen\/ is ES modules \("type": "module" in package\.json\)$/m);
});

test('ts init: spec root in a subdirectory: a package.json of its own, the root one left alone but for the script', (t) => {
  const r = repo();
  t.after(() => r.cleanup());
  const res = run(['--root', 'specgraph', 'init', '--target', tsArg], r.dir);
  assert.equal(res.code, 0, res.stdout + res.stderr);
  assert.equal(r.read('specgraph/tsconfig.json'), TEMPLATE);
  assert.deepEqual(JSON.parse(r.read('specgraph/package.json')), { private: true, type: 'module' });
  const root = JSON.parse(r.read('package.json')) as Record<string, unknown>; // narrow: the file init wrote
  assert.equal(root['type'], undefined);
  assert.ok(!fs.existsSync(path.join(r.dir, 'tsconfig.json')));
  assert.match(String((root['scripts'] as Record<string, unknown>)['spec']), / --root specgraph$/); // narrow: init added scripts
  const doc = run(['--root', 'specgraph', 'doctor'], r.dir);
  assert.equal(doc.code, 0, doc.stdout);
  assert.match(doc.stdout, /gen\/ is ES modules \("type": "module" in package\.json\)/);
});

test('ts init: a tsconfig.json that differs, and a package.json that says commonjs, are kept and reported', (t) => {
  const r = repo();
  t.after(() => r.cleanup());
  fs.writeFileSync(path.join(r.dir, 'tsconfig.json'), '{}\n');
  fs.writeFileSync(path.join(r.dir, 'package.json'), '{ "name": "app", "type": "commonjs" }\n');
  const res = run(['--root', '.', 'init', '--target', tsArg], r.dir);
  assert.match(res.stdout, /kept tsconfig\.json: it differs from what target ts writes \(not overwritten\)/);
  assert.match(res.stdout, /kept package\.json: "type" is "commonjs", not "module" as target ts asks/);
  assert.equal(r.read('tsconfig.json'), '{}\n');
  const doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 1);
  assert.match(doc.stdout, /^note {2}ts: tsconfig\.json at the spec root differs from this target's tsconfig\.template\.json/m);
  assert.match(doc.stdout, /^FAIL {2}ts: gen\/ is not ES modules: package\.json has no "type": "module" \(run init; where init kept another "type", in a new repository run npm pkg set type=module\)$/m);
  fs.rmSync(path.join(r.dir, 'tsconfig.json'));
  const gone = run(['--root', '.', 'doctor'], r.dir);
  assert.match(gone.stdout, /^FAIL {2}ts: no tsconfig\.json at the spec root \(TS-1, TS-2\)/m);
});

test('ts doctor: packages that do not resolve from the spec root', (t) => {
  const r = repo(false);
  t.after(() => r.cleanup());
  // the repository has no node_modules: the packages resolve from the target (the workflow's checkout), not from the spec root
  // (typescript may still resolve there, from a global installation; @types/node does not)
  if (fs.existsSync(path.join(os.tmpdir(), 'node_modules'))) {
    t.skip('a node_modules directory above the temporary directory resolves the packages');
    return;
  }
  const res = run(['--root', '.', 'init', '--target', tsArg], r.dir);
  assert.match(res.stdout, /^note: ts: (typescript and )?@types\/node do(es)? not resolve from the spec root: npm install --save-dev typescript@~6\.0\.3 @types\/node@~22\.20\.5 at the repository root$/m);
  const doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 1);
  assert.match(doc.stdout, /^ok {4}ts: typescript and @types\/node resolve from the target$/m);
  assert.match(doc.stdout, /^FAIL {2}ts: (typescript and )?@types\/node do(es)? not resolve from the spec root/m);
});
