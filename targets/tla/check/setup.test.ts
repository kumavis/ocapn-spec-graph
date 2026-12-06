// The tla target's `init` and `doctor` hooks (setup.ts), through the core's commands: the ignore
// line of .tools/, the note to run fetch-tools, Java and the fetched tools.
import './host.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { run } from '../../../workflow/tools/specgraph.ts';
import { FIXTURE_TARGETS } from '../../ts/check/fixture.ts';
import { javaMajor } from '../setup.ts';
import { TLA_TOOLS, javaVersion } from '../tla.ts';
import { tlaJar } from './tla-fixture.ts';

/** A new git repository with a package.json. */
function repo(): { dir: string; read(rel: string): string; cleanup(): void } {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tla-init-')));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "app" }\n');
  return { dir, read: (rel) => fs.readFileSync(path.join(dir, rel), 'utf8'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

const tlaArg = `tla=${FIXTURE_TARGETS['tla'] ?? ''}`;

test('tla init: alone in a subdirectory spec root: the default target, .tools/ ignored, a note to fetch the tools', (t) => {
  const r = repo();
  t.after(() => r.cleanup());
  const res = run(['--root', 'specgraph', 'init', '--target', tlaArg], r.dir);
  assert.equal(res.code, 0, res.stdout + res.stderr);
  assert.equal(JSON.parse(r.read('specgraph/spec/config.json'))['defaultTarget'], 'tla');
  assert.equal(r.read('.gitignore'), 'node_modules/\n.upstream/\n.tools/\n');
  assert.match(res.stdout, /^note: tla: run: npm run spec -- fetch-tools \(once per checkout: it downloads the pinned TLA\+ tools into \.tools\/; TLC also needs Java 11 or later\)$/m);
  assert.match(res.stdout, /^constraints: 2 \(tla: TLA-1/m);
  // nothing for the spec root besides its layout: no file of the target's
  assert.deepEqual(fs.readdirSync(path.join(r.dir, 'specgraph')).sort(), ['gen', 'spec']);
  const again = run(['--root', 'specgraph', 'init', '--target', tlaArg], r.dir);
  assert.match(again.stdout, /^init: nothing to do: the project is already set up$/m);
});

test('tla doctor: Java, and the tools fetched or not', async (t) => {
  if (javaVersion('java') === null) {
    t.skip('Java is not available');
    return;
  }
  const r = repo();
  t.after(() => r.cleanup());
  run(['--root', '.', 'init', '--target', tlaArg], r.dir);
  let doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 1);
  assert.match(doc.stdout, /^ok {4}tla: .*version "[^"]+".* \(11 or later\)$/m);
  assert.match(doc.stdout, /^FAIL {2}tla: the TLA\+ tools are not fetched: no \.tools\/tla2tools-v1\.7\.4\.jar; run: npm run spec -- fetch-tools$/m);
  // a jar that is not the pinned one
  fs.mkdirSync(path.join(r.dir, '.tools'));
  fs.writeFileSync(path.join(r.dir, '.tools', TLA_TOOLS.file), 'not a jar');
  doc = run(['--root', '.', 'doctor'], r.dir);
  assert.match(doc.stdout, /^FAIL {2}tla: \.tools\/tla2tools-v1\.7\.4\.jar is not the pinned tla2tools\.jar v1\.7\.4 \(its sha256 differs\); run fetch-tools again$/m);
  const jar = await tlaJar();
  if (jar === null) return; // the download failed: tla-fixture.ts said so
  fs.copyFileSync(jar, path.join(r.dir, '.tools', TLA_TOOLS.file));
  doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 0, doc.stdout);
  assert.match(doc.stdout, /^ok {4}tla: the TLA\+ tools are fetched: \.tools\/tla2tools-v1\.7\.4\.jar \(v1\.7\.4, sha256 checked\)$/m);
  // with the tools present, init no longer asks for them
  const again = run(['--root', '.', 'init'], r.dir);
  assert.doesNotMatch(again.stdout, /fetch-tools/);
});

test('tla doctor: a Java executable that is not there', (t) => {
  const r = repo();
  t.after(() => r.cleanup());
  run(['--root', '.', 'init', '--target', tlaArg], r.dir);
  const cfg = JSON.parse(r.read('spec/config.json')) as Record<string, unknown>; // narrow: the file init wrote
  fs.writeFileSync(path.join(r.dir, 'spec', 'config.json'), JSON.stringify({ ...cfg, tla: { java: 'no-such-java-executable' } }));
  const doc = run(['--root', '.', 'doctor'], r.dir);
  assert.equal(doc.code, 1);
  assert.match(doc.stdout, /^FAIL {2}tla: Java was not found \(tried 'no-such-java-executable'\): TLC needs a Java runtime, 11 or later/m);
});

test('tla: the major version of a java -version line', () => {
  assert.equal(javaMajor('openjdk version "21.0.13.1" 2026-11-17'), 21);
  assert.equal(javaMajor('openjdk version "11" 2018-09-25'), 11);
  assert.equal(javaMajor('java version "1.8.0_402"'), 8);
  assert.equal(javaMajor('java'), null);
});
