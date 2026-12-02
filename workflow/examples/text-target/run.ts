// The text target's checker: `node run.ts <unit dir> <check file>...`, run from the project
// root (or a copy of it). Reads the unit's implementation (its *.txt files outside check/,
// citation lines left out) and runs each check line of the check files, in order; prints
// `{"results":[{ name, file, ids, outcome, error }]}` on one line and exits 0. A `stop` line
// ends the run: the checks after it report nothing (the target counts them as not run).

import * as fs from 'node:fs';
import * as path from 'node:path';

const ID = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
const CHECK = new RegExp(`^(${ID}(?:\\s*,\\s*${ID})*)\\s*:\\s*(\\S+)\\s*(.*)$`);

const [unitDir = '', ...checkFiles] = process.argv.slice(2);

const implLines: string[] = [];
const walk = (dir: string): void => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && p !== path.join(unitDir, 'check')) walk(p);
    else if (e.isFile() && e.name.endsWith('.txt')) {
      for (const l of fs.readFileSync(p, 'utf8').split('\n')) if (!/^\s*req(-none)?:/.test(l)) implLines.push(l);
    }
  }
};
walk(unitDir);

type Outcome = 'pass' | 'assertion' | 'errored' | 'skipped';
const results: { name: string; file: string; ids: string[]; outcome: Outcome; error: string }[] = [];
run: for (const file of checkFiles) {
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const t = raw.trim();
    if (t === '' || t.startsWith('#')) continue;
    if (t === 'stop') break run;
    const skip = /^skip\s+(.*)$/.exec(t);
    const m = CHECK.exec(skip ? (skip[1] ?? '') : t);
    const ids = m ? [...new Set((m[1] ?? '').split(/\s*,\s*/))].sort() : [];
    const result = (outcome: Outcome, error = ''): void => {
      results.push({ name: t, file, ids, outcome, error });
    };
    if (skip) result('skipped');
    else if (!m) result('errored', `malformed check line: ${t}`);
    else if (m[2] === 'contains') result(implLines.some((l) => l.includes(m[3] ?? '')) ? 'pass' : 'assertion');
    else if (m[2] === 'lacks') result(implLines.some((l) => l.includes(m[3] ?? '')) ? 'assertion' : 'pass');
    else result('errored', `unknown verb '${m[2] ?? ''}' (expected contains or lacks)`);
  }
}
process.stdout.write(`${JSON.stringify({ results })}\n`);
