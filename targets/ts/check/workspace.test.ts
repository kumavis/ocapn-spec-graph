// Workspaces and provenance (workflow/tools/workspace.ts) for ts units: the views hold what the
// target needs besides gen/ (its tree's prepare: package.json, tsconfig.json, the installed
// packages), so the implementer's typecheck runs in its workspace; the round trip (workspace for
// both roles, collect both, check, lock) records the blind split.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, describe, test } from 'node:test';
import { treeFiles } from '../../../workflow/tools/workspace.ts';
import { GOOD_FILES, makeFixture, workDir } from './fixture.ts';

describe('ts: workspaces for both roles, collected, checked and locked', () => {
  const f = makeFixture({ 'spec/nodes/alpha.md': GOOD_FILES['spec/nodes/alpha.md'] ?? '', 'spec/nodes/beta.md': GOOD_FILES['spec/nodes/beta.md'] ?? '' }, { bare: true });
  const dirs: string[] = [];
  after(() => {
    f.cleanup();
    for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  });
  const workspace = (role: string, unit: string): string => {
    const d = workDir();
    dirs.push(d);
    const ws = path.join(d, role);
    const r = f.run('workspace', role, unit, '--out', ws);
    assert.equal(r.code, 0, r.stderr);
    return ws;
  };

  for (const unit of ['alpha', 'beta']) {
    test(`${unit}: the implementer typechecks in its workspace; collected, the unit locks with the blind split recorded`, () => {
      const impl = workspace('implementer', unit);
      const chk = workspace('check-writer', unit);
      const held = Object.keys(treeFiles(impl));
      for (const p of ['package.json', 'tsconfig.json', 'node_modules']) assert.ok(held.includes(p), p);
      assert.ok(!held.some((p) => p.startsWith(`gen/${unit}/`)));
      if (unit === 'beta') assert.ok(held.includes('gen/alpha/index.ts') && !held.some((p) => p.startsWith('gen/alpha/check/')));
      assert.ok(!Object.keys(treeFiles(chk)).some((p) => p.startsWith(`gen/${unit}/`) && !p.startsWith(`gen/${unit}/check/`)));
      for (const [rel, text] of Object.entries(GOOD_FILES)) {
        if (!rel.startsWith(`gen/${unit}/`)) continue;
        const to = path.join(rel.includes('/check/') ? chk : impl, rel);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, text);
      }
      const own = f.run('--root', impl, 'check', unit, '--no-tests', '--allow-unlocked-changes');
      assert.match(own.stdout, /pass {3}TS-1 /);
      assert.match(own.stdout, /pass {3}TRACE-2 /);
      for (const [role, dir] of [['implementer', impl], ['check-writer', chk]] as const) {
        const c = f.run('collect', role, unit, '--from', dir, '--model', 'm');
        assert.equal(c.code, 0, c.stderr);
      }
      const ck = f.run('check', unit);
      assert.equal(ck.code, 0, ck.stdout);
      const l = f.run('lock', unit);
      assert.equal(l.code, 0, l.stderr);
      assert.match(l.stdout, /^blind split: recorded \(\d+ implementation files?, 1 check file; no view held the other side's files\)$/m);
    });
  }
});
