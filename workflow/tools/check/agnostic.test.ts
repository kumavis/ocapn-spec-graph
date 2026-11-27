// The workflow refers to no particular project: no file under workflow/ may
// name the project it was first used for, or carry an absolute path from the
// machine it was written on.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import test from 'node:test';
import { REPO } from './fixture.ts';

/**
 * Terms of the first project built with the workflow, as regex sources. Each
 * is written with one letter in a character class so that a plain grep for the
 * term does not find this file.
 */
const PROJECT_TERMS = ['ocap[n]', 'syru[p]', 'capt[p]', 'locato[r]', 'gobli[n]s', 'end[o]', 'sturdyre[f]', 'swis[s]', 'netlaye[r]'];
const PROJECT_RE = new RegExp(PROJECT_TERMS.join('|'), 'i');
/** Absolute paths of a particular machine or session. */
const ABSOLUTE_RE = /\/(home|tmp)\//;

const SELF = path.resolve(import.meta.filename);

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (e.isFile() && path.resolve(p) !== SELF) out.push(p);
  }
  return out;
}

test('workflow files name no project and carry no absolute paths', () => {
  const all = files(REPO);
  assert.ok(all.length > 10, `expected to scan the workflow directory, found ${all.length} files`);
  const findings: string[] = [];
  for (const f of all) {
    const rel = path.relative(REPO, f);
    if (PROJECT_RE.test(rel)) findings.push(`${rel}: file name matches a project term`);
    const lines = fs.readFileSync(f, 'utf8').split('\n');
    lines.forEach((l, i) => {
      const m = PROJECT_RE.exec(l);
      if (m) findings.push(`${rel}:${i + 1}: project term '${m[0]}'`);
      const a = ABSOLUTE_RE.exec(l);
      if (a) findings.push(`${rel}:${i + 1}: absolute path '${a[0]}'`);
    });
  }
  assert.deepEqual(findings, []);
});
