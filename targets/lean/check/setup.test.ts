// fetch-lean without the network (a local archive stands in for the release), and the target's
// `init` and `doctor` hooks through the core's commands.
import './host.ts';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as zlib from 'node:zlib';
import test from 'node:test';
import { run, runAsync } from '../../../workflow/tools/specgraph.ts';
import { LEAN_TOOLCHAIN } from '../lean.ts';
import { FETCHED_MARKER } from '../tools.ts';
import { LEAN_TARGET, leanToolchain, needsLean } from './lean-fixture.ts';

/** A new directory that names the lean target in spec/config.json. */
function project(config: Record<string, unknown> = {}): { dir: string; cleanup(): void } {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-lean-setup-')));
  fs.mkdirSync(path.join(dir, 'spec'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'spec', 'config.json'), JSON.stringify({ targets: { lean: LEAN_TARGET }, defaultTarget: 'lean', ...config }));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

/** A small .tar.zst laid out like the release: <dir>/bin/lean, a script printing a version line. */
function fakeArchive(into: string): { file: string; sha256: string } {
  const tree = path.join(into, 'tree');
  const bin = path.join(tree, LEAN_TOOLCHAIN.dir, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'lean'), '#!/bin/sh\necho "Lean (version 0.0.0-fake)"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'leanchecker'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const tar = path.join(into, 'fake.tar');
  const r = spawnSync('tar', ['-cf', tar, '-C', tree, LEAN_TOOLCHAIN.dir]);
  assert.equal(r.status, 0, String(r.stderr));
  const file = path.join(into, 'fake.tar.zst');
  fs.writeFileSync(file, zlib.zstdCompressSync(fs.readFileSync(tar)));
  return { file, sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex') };
}

test('lean fetch-lean: an archive whose sha256 is not the pinned one writes nothing', async (t) => {
  const p = project();
  t.after(() => p.cleanup());
  const a = fakeArchive(p.dir);
  const r = await runAsync(['--root', p.dir, 'fetch-lean'], p.dir, { extra: { leanToolchainUrl: pathToFileURL(a.file).href } });
  assert.equal(r.code, 1);
  assert.match(r.stderr, new RegExp(`^fetch-lean: file://.* has sha256 ${a.sha256}, not the pinned ${LEAN_TOOLCHAIN.sha256}; nothing written\\n$`));
  assert.ok(!fs.existsSync(path.join(p.dir, '.tools', LEAN_TOOLCHAIN.dir)));
  assert.deepEqual(fs.readdirSync(path.join(p.dir, '.tools')), [], 'no partial download left');
  // a download that fails
  const bad = await runAsync(['--root', p.dir, 'fetch-lean'], p.dir, { extra: { leanToolchainUrl: pathToFileURL(path.join(p.dir, 'missing.tar.zst')).href } });
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /^fetch-lean: download of file:.* failed: .*; \.tools\/lean-4\.37\.0-linux\/ is unchanged\n$/);
});

test('lean fetch-lean: a matching archive is unpacked into .tools/ and marked; a second run has nothing to do; check then refuses a toolchain that is not the pinned one', async (t) => {
  const p = project();
  t.after(() => p.cleanup());
  const a = fakeArchive(p.dir);
  const extra = { leanToolchainUrl: pathToFileURL(a.file).href, leanToolchainSha256: a.sha256 };
  let r = await runAsync(['--root', p.dir, 'fetch-lean'], p.dir, { extra });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^fetched Lean 4\.37\.0 \(archive sha256 [0-9a-f]{12}…\) into \.tools\/lean-4\.37\.0-linux\/\n$/);
  const dest = path.join(p.dir, '.tools', LEAN_TOOLCHAIN.dir);
  assert.equal(fs.readFileSync(path.join(dest, FETCHED_MARKER), 'utf8').trim(), a.sha256);
  assert.ok(fs.existsSync(path.join(dest, 'bin', 'lean')));
  assert.deepEqual(fs.readdirSync(path.join(p.dir, '.tools')), [LEAN_TOOLCHAIN.dir], 'no archive or staging directory left');
  r = await runAsync(['--root', p.dir, 'fetch-lean'], p.dir, { extra });
  assert.match(r.stdout, /^Lean 4\.37\.0 already present: \.tools\/lean-4\.37\.0-linux\/\n$/);
  // the marker names another archive than the pinned one: doctor fails and says so
  const doc = run(['--root', p.dir, 'doctor'], p.dir);
  assert.match(doc.stdout, /FAIL {2}lean: \.tools\/lean-4\.37\.0-linux\/ is not the pinned Lean 4\.37\.0 \(it was fetched from another archive\); run fetch-lean again/);
});

test('lean init: .tools/ ignored and a note to fetch the toolchain; doctor names fetch-lean', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-lean-init-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  spawnSync('git', ['init', '-q'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'package.json'), '{ "name": "app" }\n');
  const res = run(['--root', '.', 'init', '--target', `lean=${LEAN_TARGET}`], dir);
  assert.equal(res.code, 0, res.stdout + res.stderr);
  assert.match(fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'), /^\.tools\/$/m);
  assert.match(res.stdout, /^note: lean: run: npm run spec -- fetch-lean \(once per checkout: it downloads the pinned Lean 4\.37\.0 toolchain/m);
  assert.ok(fs.existsSync(path.join(dir, 'spec', 'constraints', 'lean.md')));
  const doc = run(['--root', '.', 'doctor'], dir);
  assert.equal(doc.code, 1);
  assert.match(doc.stdout, /^FAIL {2}lean: Lean is not installed: no \.tools\/lean-4\.37\.0-linux\/; run: npm run spec -- fetch-lean/m);
});

test('lean doctor: a toolchain the project names', { skip: needsLean() }, (t) => {
  const p = project({ lean: { toolchain: leanToolchain() } });
  t.after(() => p.cleanup());
  const doc = run(['--root', p.dir, 'doctor'], p.dir);
  assert.match(doc.stdout, /^ok {4}lean: Lean \(version 4\.37\.0.*\(lean\.toolchain in spec\/config\.json\)$/m);
});
