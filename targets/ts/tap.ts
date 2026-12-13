// The ts target's runs: node --test over a unit's check/**/*.test.ts, read from its TAP output
// (results, failing tests classified as assertion failures or errored, declared tests that never
// reported), and the files a copy of the project needs to run them.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CheckResult, ChecksRun, ClassifiedFailure, FailingTest, TestRun } from '../../workflow/tools/target-api.ts';
import { TEST_TIMEOUT_MS, cmp, firstLine, listFiles, plural, relTo, runSupervised, unitFiles } from './host.ts';
import { RUNNABLE_TEST_RE, TEST_NAME_IDS_RE, analyzeFile } from './analyze.ts';

export function runTests(root: string, id: string, timeoutMs = TEST_TIMEOUT_MS): TestRun {
  return runTestsDetail(root, id, timeoutMs).run;
}

/** A node --test run of a unit: its record, the runner's exit, and the declared tests that never reported. */
interface TestsDetail {
  run: TestRun;
  /** Why the tests did not run to the end ('no check/*.test.ts files', could not start, timed out); null when they did. */
  stopped: string | null;
  /** The runner exited with status 0. */
  exitedOk: boolean;
  unreported: UnreportedTest[];
}

/**
 * `inPlace`: an in-place unit's check files (spec-root-relative), of which the test files node
 * runs (.test.ts, .test.mts, .test.cts, .test.js, .test.mjs, .test.cjs) run;
 * absent, the unit's gen/<id>/check/**\/*.test.ts.
 */
function runTestsDetail(root: string, id: string, timeoutMs = TEST_TIMEOUT_MS, inPlace?: readonly string[]): TestsDetail {
  const files = inPlace !== undefined
    ? inPlace.filter((rel) => RUNNABLE_TEST_RE.test(rel))
    : [...unitFiles(root, id).entries()]
      .filter(([rel]) => rel.startsWith('check/') && rel.endsWith('.test.ts'))
      .map(([, abs]) => relTo(root, abs));
  if (files.length === 0) {
    const message = inPlace !== undefined ? "no test file node runs (.test.ts, .test.js, …) among the unit's checks" : 'no check/*.test.ts files';
    return { run: { ok: false, files, tests: 0, pass: 0, fail: 0, output: '', message }, stopped: message, exitedOk: false, unreported: [] };
  }
  const r = runSupervised(root, ['--test', '--test-reporter=tap', ...files], timeoutMs);
  const output = r.output;
  const num = (k: string): number => Number(new RegExp(`^# ${k} (\\d+)$`, 'm').exec(output)?.[1] ?? '0');
  // A test file that ends before its tests run (process.exit, an early return of the module)
  // exits 0: the exit status alone would count it as passing. Every declared test must report.
  const missing = r.error === '' && r.status !== 124 ? unreportedTestList(root, files, output) : [];
  const unreported = missing.map(fmtUnreported);
  const ok = r.status === 0 && unreported.length === 0;
  const tests = num('tests');
  const pass = num('pass');
  const fail = num('fail') + num('cancelled');
  const never = unreported.length > 0
    ? `; ${plural(unreported.length, 'declared test')} never reported a result (the run ended before ${unreported.length === 1 ? 'it' : 'they'} ran): ${unreported.slice(0, 5).join(', ')}${unreported.length > 5 ? ', …' : ''}`
    : '';
  const message = r.error !== ''
    ? `could not run tests: ${r.error}`
    : r.status === 124 ? `timed out after ${Math.round(timeoutMs / 1000)} s (${pass}/${tests} passed before)` : `${pass}/${tests} passed, ${fail} failed${never}`;
  const stopped = r.error !== '' || r.status === 124 ? message : null;
  return { run: { ok, files, tests, pass, fail, output, message }, stopped, exitedOk: r.error === '' && r.status === 0, unreported: missing };
}

/**
 * The ts target's run of a unit's checks: node --test over check/**\/*.test.ts, read from its
 * TAP output into one result per top-level test (a failing one classified as an assertion
 * failure or errored, citing what its failing subtests cite too), plus one `not-run` per
 * declared test that never reported.
 */
export function tsRunChecks(root: string, id: string, timeoutMs = TEST_TIMEOUT_MS, inPlace?: readonly string[]): ChecksRun {
  const d = runTestsDetail(root, id, timeoutMs, inPlace);
  const { run } = d;
  const results: CheckResult[] = [];
  for (const t of tapTopLevel(run.output)) {
    if (t.failed) continue;
    results.push({ name: t.name, file: '', ids: TEST_NAME_IDS_RE.exec(t.name)?.[1]?.split(', ') ?? [], outcome: t.skipped ? 'skipped' : 'pass', error: '' });
  }
  for (const f of classifiedFailures(root, run.output)) results.push({ name: f.name, file: f.file, ids: f.ids, outcome: f.assertion ? 'assertion' : 'errored', error: f.error });
  for (const u of d.unreported) results.push({ name: u.name, file: u.file, ids: u.ids, outcome: 'not-run', error: '' });
  return {
    results,
    ok: d.exitedOk,
    stopped: d.stopped,
    message: run.message,
    files: run.files,
    counts: { tests: run.tests, pass: run.pass, fail: run.fail },
    output: run.output,
    failed: run.output.split('\n').filter((x) => /^\s*not ok /.test(x)).map((x) => x.trim()),
  };
}

/** The top-level results of node's TAP output: name, whether it failed (a failing todo does not), whether skipped or todo. */
function tapTopLevel(output: string): { name: string; failed: boolean; skipped: boolean }[] {
  const out: { name: string; failed: boolean; skipped: boolean }[] = [];
  for (const line of output.split('\n')) {
    const m = /^(not ok|ok) \d+ - (.*)$/.exec(line);
    if (!m) continue;
    let name = m[2] ?? '';
    const directive = / # (SKIP|TODO)\b.*$/i.exec(name);
    if (directive) name = name.slice(0, directive.index);
    out.push({ name: unescapeTap(name), failed: m[1] === 'not ok' && !(directive && /todo/i.test(directive[1] ?? '')), skipped: directive !== null });
  }
  return out;
}

/** The names of every test result line (top-level and nested) of node's TAP output, directives removed. */
function reportedTestNames(output: string): string[] {
  const out: string[] = [];
  for (const line of output.split('\n')) {
    const m = /^ *(?:not ok|ok) \d+ - (.*)$/.exec(line);
    if (!m) continue;
    let name = m[1] ?? '';
    const directive = / # (SKIP|TODO)\b.*$/i.exec(name);
    if (directive) name = name.slice(0, directive.index);
    out.push(unescapeTap(name));
  }
  return out;
}

/**
 * The tests declared in `files` (root-relative test files; read statically) that the TAP output
 * never reports, as `file:line 'name'`. A name written as a template literal is matched by its
 * text before the first substitution; one with no such text cannot be matched and is passed
 * over (the static scan already warns that it cannot be traced). Skipped and todo tests are
 * not required, nor are suites.
 */
export function unreportedTests(root: string, files: string[], output: string): string[] {
  return unreportedTestList(root, files, output).map(fmtUnreported);
}

/** A declared test that never reported a result. */
interface UnreportedTest {
  file: string;
  line: number;
  name: string;
  template: boolean;
  ids: string[];
}

const fmtUnreported = (u: UnreportedTest): string => `${u.file}:${u.line} '${u.name}${u.template ? '…' : ''}'`;

function unreportedTestList(root: string, files: string[], output: string): UnreportedTest[] {
  const reported = reportedTestNames(output);
  const exact = new Set(reported);
  const out: UnreportedTest[] = [];
  for (const rel of files) {
    const fa = analyzeFile(path.join(root, rel), rel, true, { detScan: false, randomness: true });
    for (const c of fa.citations) {
      if (c.kind !== 'test') continue;
      const seen = c.template === true ? c.name === '' || reported.some((n) => n.startsWith(c.name)) : exact.has(c.name);
      if (!seen) out.push({ file: rel, line: c.line, name: c.name, template: c.template === true, ids: [...c.ids].sort(cmp) });
    }
  }
  return out;
}

const unescapeTap = (s: string): string => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));


/** The YAML diagnostics block node's TAP reporter writes after a result line at `indent`. */
function tapDiagnostics(lines: string[], at: number, indent: number): { failureType: string; code: string; error: string; location: string } {
  const res = { failureType: '', code: '', error: '', location: '' };
  const key = new RegExp(`^ {${indent + 2}}([A-Za-z_]+):(?: (.*))?$`);
  if ((lines[at + 1] ?? '') !== `${' '.repeat(indent + 2)}---`) return res;
  const seen = new Set<string>();
  for (let j = at + 2; j < lines.length; j++) {
    const l = lines[j] ?? '';
    if (l === `${' '.repeat(indent + 2)}...`) break;
    const m = key.exec(l);
    if (!m) continue;
    const k = m[1] ?? '';
    // The first occurrence of a key is the test's own; later ones belong to nested values.
    if (seen.has(k)) continue;
    seen.add(k);
    let v = (m[2] ?? '').trim();
    if (/^[|>][-+]?$/.test(v)) {
      // A block scalar: its lines are indented further; the first is what we want.
      v = '';
      for (let i = j + 1; i < lines.length; i++) {
        const b = lines[i] ?? '';
        if (b.trim() === '') continue;
        if ((/^ */.exec(b)?.[0].length ?? 0) <= indent + 2) break;
        v = b.trim();
        break;
      }
    } else if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) v = v.slice(1, -1).replace(/''/g, "'");
    else if (v.startsWith('"') && v.endsWith('"') && v.length >= 2) {
      try {
        v = String(JSON.parse(v));
      } catch {
        v = v.slice(1, -1);
      }
    } else if (v === '~') v = '';
    if (k === 'failureType') res.failureType = v;
    else if (k === 'code') res.code = v;
    else if (k === 'error') res.error = v;
    else if (k === 'location') res.location = v;
  }
  return res;
}

/** The first line of a message, at most `n` characters. */
const messageLine = (s: string, n = 200): string => firstLine((s.split('\n')[0] ?? '').trim(), n);

/** The failing top-level tests of node's TAP output, each classified as an assertion failure or errored, sorted by file and name. */
export function classifiedFailures(root: string, output: string): ClassifiedFailure[] {
  const lines = output.split('\n');
  const out: ClassifiedFailure[] = [];
  let pending = new Set<string>();
  /** Failing nested tests (not the suites or tests that failed only through them) since the last top-level result. */
  let nested: { assertion: boolean; error: string }[] = [];
  /** `# ...` lines since the last top-level result: where a file that does not load leaves its error. */
  let comments: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    if (/^# /.test(line)) comments.push(line.slice(2));
    const m = /^( *)(not ok|ok) \d+ - (.*)$/.exec(line);
    if (!m) continue;
    const indent = (m[1] ?? '').length;
    let name = m[3] ?? '';
    const directive = / # (SKIP|TODO)\b.*$/i.exec(name);
    if (directive) name = name.slice(0, directive.index);
    name = unescapeTap(name);
    const failed = m[2] === 'not ok' && !(directive && /todo/i.test(directive[1] ?? ''));
    const ids = TEST_NAME_IDS_RE.exec(name)?.[1]?.split(', ') ?? [];
    const diag = failed ? tapDiagnostics(lines, i, indent) : null;
    if (indent > 0) {
      if (failed && diag) {
        for (const x of ids) pending.add(x);
        if (diag.failureType !== 'subtestsFailed') nested.push({ assertion: diag.code === 'ERR_ASSERTION', error: diag.code === 'ERR_ASSERTION' ? '' : messageLine(diag.error || diag.failureType) });
      }
      continue;
    }
    if (failed && diag) {
      const abs = diag.location.replace(/:\d+:\d+$/, '');
      const file = abs === '' ? '' : path.isAbsolute(abs) ? relTo(root, abs) : abs;
      let assertion: boolean;
      let error = '';
      if (diag.failureType === 'subtestsFailed') {
        const bad = nested.find((x) => !x.assertion);
        assertion = nested.length > 0 && bad === undefined;
        if (!assertion) error = bad?.error ?? messageLine(diag.error);
      } else {
        const bad = nested.find((x) => !x.assertion);
        assertion = diag.code === 'ERR_ASSERTION' && bad === undefined;
        if (!assertion) {
          error = diag.code === 'ERR_ASSERTION' ? (bad?.error ?? '') : messageLine(diag.error || diag.failureType);
          // A file that does not load: node reports 'test failed'; the error it printed is in the comments before.
          const thrown = comments.find((c) => /^[A-Za-z]*Error\b/.test(c));
          if (diag.code !== 'ERR_ASSERTION' && nested.length === 0 && thrown !== undefined && /^test failed$/.test(diag.error)) error = messageLine(thrown);
        }
      }
      out.push({ name, file, ids: [...new Set([...ids, ...pending])].sort(cmp), assertion, error });
    }
    pending = new Set();
    nested = [];
    comments = [];
  }
  return out.sort((a, b) => cmp(a.file, b.file) || cmp(a.name, b.name));
}

/** The failing top-level tests of node's TAP output, sorted by file and name. */
export function failingTests(root: string, output: string): FailingTest[] {
  return classifiedFailures(root, output).map(({ name, file, ids }) => ({ name, file, ids }));
}

/** The nearest node_modules directory at or above `root`, or null. */
export function findNodeModules(root: string): string | null {
  for (let d = path.resolve(root); ; d = path.dirname(d)) {
    const nm = path.join(d, 'node_modules');
    if (fs.existsSync(nm) && fs.statSync(nm).isDirectory()) return nm;
    if (path.dirname(d) === d) return null;
  }
}

/** The unit's test files (check/**\/*.test.ts) as paths relative to a tree laid out like the project. */
export function testFilesOf(treeRoot: string, id: string): string[] {
  return listFiles(path.join(treeRoot, 'gen', id, 'check'))
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => relTo(treeRoot, f));
}

