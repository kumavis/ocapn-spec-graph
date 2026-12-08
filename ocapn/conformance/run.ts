// Conformance run: serves the runtime with server.ts, runs the pinned
// ocapn-test-suite against it and prints how many of its tests pass.
//
//   node conformance/run.ts            (npm run progress)
//
// Environment:
//   OCAPN_PEER_MODULE             peer module for the server (default ../gen/peer/index.ts)
//   OCAPN_CONFORMANCE_TRACE       file the server appends every operation sent and received to
//   OCAPN_CONFORMANCE_PYTHON      Python interpreter (default python3)
//   OCAPN_CONFORMANCE_TEST_TIMEOUT  seconds a single test may run without a result (default 90)
//   OCAPN_CONFORMANCE_TIMEOUT     seconds for the whole run (default 600)
//   OCAPN_CONFORMANCE_JOBS        test classes run at the same time (default 4)
//
// The suite's test_runner.py can run a module or a TestCase class but not a
// single test (its loader cannot construct one test by name), so each class is
// run in its own runner process: a test that hangs stops only its own class.
//
// Exit status: 0 when the suite ran, whatever the count; 1 when the harness
// itself failed (suite missing, server did not start or died, runner crashed).

import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const suiteDir = join(here, '..', '.upstream', 'ocapn-test-suite');
const python = process.env['OCAPN_CONFORMANCE_PYTHON'] ?? 'python3';
const seconds = (name: string, dflt: number): number => {
  const v = Number(process.env[name] ?? dflt);
  return Number.isFinite(v) && v > 0 ? v * 1000 : dflt * 1000;
};
const testTimeout = seconds('OCAPN_CONFORMANCE_TEST_TIMEOUT', 90);
const runTimeout = seconds('OCAPN_CONFORMANCE_TIMEOUT', 600);
const jobs = Math.max(1, Math.floor(Number(process.env['OCAPN_CONFORMANCE_JOBS'] ?? 4)) || 4);

type Outcome = 'pass' | 'fail' | 'error' | 'skip';
interface Result { outcome: Outcome; reason: string }

class HarnessError extends Error {}

const children = new Set<ChildProcess>();
/** Kills a child and, for runner processes started detached, its process group. */
function kill(child: ChildProcess, signal: NodeJS.Signals = 'SIGKILL'): void {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  try { process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch { /* gone */ } }
}

// ---------- The suite's tests ----------

/** `module.Class` -> test method names, read from tests/*.py. */
function listTests(): Map<string, string[]> {
  const classes = new Map<string, string[]>();
  for (const file of readdirSync(join(suiteDir, 'tests')).sort()) {
    if (!file.endsWith('.py') || file === '__init__.py') continue;
    const module = file.slice(0, -3);
    let cls: string | undefined;
    for (const line of readFileSync(join(suiteDir, 'tests', file), 'utf8').split('\n')) {
      const c = /^class (\w+)\(/.exec(line);
      if (c) { cls = c[1]; continue; }
      const t = /^ {4}def (test\w*)\(/.exec(line);
      if (t && cls !== undefined) {
        const key = `${module}.${cls}`;
        classes.set(key, [...(classes.get(key) ?? []), t[1] as string]);
      }
    }
  }
  return classes;
}

// ---------- The server ----------

function startServer(): Promise<{ child: ChildProcess; locator: string; stderr: () => string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(here, 'server.ts'), '0'], { stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    let err = '';
    const fail = (why: string): void => {
      clearTimeout(timer);
      kill(child);
      reject(new HarnessError(`server did not start: ${why}${err.trim() ? `\n${err.trim()}` : ''}`));
    };
    const timer = setTimeout(() => fail('no locator within 30s'), 30_000);
    child.stderr!.on('data', (d: Buffer) => { err += d.toString(); });
    child.stdout!.on('data', (d: Buffer) => {
      out += d.toString();
      const line = out.split('\n')[0] ?? '';
      if (out.includes('\n')) {
        clearTimeout(timer);
        if (line.startsWith('ocapn://')) resolve({ child, locator: line.trim(), stderr: () => err });
        else fail(`unexpected first line ${JSON.stringify(line)}`);
      }
    });
    child.on('error', (e) => fail(e.message));
    child.on('exit', (code, signal) => fail(`exited (${signal ?? code})`));
  });
}

function stopServer(child: ChildProcess): Promise<void> {
  return new Promise((resolve) => {
    if (child.exitCode !== null || child.signalCode !== null) { resolve(); return; }
    const force = setTimeout(() => kill(child), 5_000);
    child.once('exit', () => { clearTimeout(force); resolve(); });
    child.kill('SIGTERM');
  });
}

// ---------- One runner process per test class ----------

const VERBOSE_NAME = /^(test\w*) \(tests\.([\w.]+)\)(?: \.\.\. (.*))?$/;
const VERBOSE_RESULT = / \.\.\. (ok|FAIL|ERROR|skipped.*|expected failure|unexpected success)$/;

function outcomeOf(word: string): Outcome {
  if (word === 'ok' || word === 'expected failure') return 'pass';
  if (word.startsWith('skipped')) return 'skip';
  if (word === 'ERROR') return 'error';
  return 'fail';
}

/** Per-test results from the runner's verbose output (stderr and stdout interleaved). */
function parseRunner(text: string): { results: Map<string, Result>; current: string | undefined; finished: boolean } {
  const results = new Map<string, Result>();
  const record = (id: string, outcome: Outcome): void => {
    const prev = results.get(id);
    if (prev === undefined || prev.outcome === 'pass') results.set(id, { outcome, reason: '' });
  };
  let current: string | undefined;
  const lines = text.split('\n');
  for (const line of lines) {
    const n = VERBOSE_NAME.exec(line);
    if (n) {
      current = n[2];
      const inline = n[3] !== undefined ? /^(ok|FAIL|ERROR|skipped.*|expected failure|unexpected success)$/.exec(n[3]) : null;
      if (inline && current !== undefined) { record(current, outcomeOf(inline[1] as string)); current = undefined; }
      continue;
    }
    const r = VERBOSE_RESULT.exec(line);
    if (r && current !== undefined) { record(current, outcomeOf(r[1] as string)); current = undefined; }
  }
  // Reasons: the last line of the first traceback block reported for each test.
  for (let i = 0; i < lines.length; i++) {
    const h = /^(?:ERROR|FAIL): \w+ \(tests\.([\w.]+)\)/.exec(lines[i] as string);
    if (!h) continue;
    let last = '';
    let where = '';
    for (let j = i + 1; j < lines.length && !/^={10,}$/.test(lines[j] as string) && !/^Ran \d+ tests? in/.test(lines[j] as string); j++) {
      const l = (lines[j] as string).trim();
      const f = /^File "(?:.*\/)?([^/"]+)", line (\d+), in (\w+)/.exec(l);
      if (f) where = `${f[1]}:${f[2]} ${f[3]}`;
      else if (l !== '' && !/^-{10,}$/.test(l) && !/^[~^ ]+$/.test(l)) last = l;
    }
    if (where !== '') last = `${last} (at ${where})`;
    const res = results.get(h[1] as string);
    if (res && res.reason === '') res.reason = last;
  }
  if (current !== undefined && results.has(current)) current = undefined;
  return { results, current, finished: /^Ran \d+ tests? in/m.test(text) };
}

interface ClassRun { results: Map<string, Result>; hung: string | undefined; stopped: boolean }

function runClass(locator: string, cls: string, deadline: { stopped: boolean; on: Set<() => void> }): Promise<ClassRun> {
  return new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PYTHONPATH: [join(here, 'pystub'), process.env['PYTHONPATH']].filter(Boolean).join(delimiter),
      PYTHONDONTWRITEBYTECODE: '1',
    };
    const child = spawn(python, ['-B', 'test_runner.py', locator, '--test-module', `tests.${cls}`, '-v'], {
      cwd: suiteDir, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.add(child);
    let text = '';
    let hung = false;
    let watchdog = setTimeout(() => { hung = true; kill(child); }, testTimeout);
    const progress = (d: Buffer): void => {
      text += d.toString();
      clearTimeout(watchdog);
      watchdog = setTimeout(() => { hung = true; kill(child); }, testTimeout);
    };
    const onDeadline = (): void => { kill(child); };
    deadline.on.add(onDeadline);
    child.stdout!.on('data', progress);
    child.stderr!.on('data', progress);
    child.on('error', (e) => { clearTimeout(watchdog); reject(new HarnessError(`could not run ${python}: ${e.message}`)); });
    child.on('close', () => {
      clearTimeout(watchdog);
      deadline.on.delete(onDeadline);
      children.delete(child);
      const parsed = parseRunner(text);
      const stopped = hung || deadline.stopped;
      if (!stopped && !parsed.finished) {
        reject(new HarnessError(`test runner crashed on tests.${cls}:\n${text.trim().split('\n').slice(-20).join('\n')}`));
        return;
      }
      resolve({ results: parsed.results, hung: hung ? (parsed.current ?? '(before the first test)') : undefined, stopped });
    });
  });
}

// ---------- Main ----------

async function main(): Promise<number> {
  if (!existsSync(join(suiteDir, 'test_runner.py'))) {
    throw new HarnessError(`ocapn-test-suite not found at ${suiteDir}: run npm run spec:fetch-upstream`);
  }
  const classes = listTests();
  if (classes.size === 0) throw new HarnessError(`no tests found under ${join(suiteDir, 'tests')}`);

  const server = await startServer();
  let serverDied = false;
  const deadline = { stopped: false, on: new Set<() => void>() };
  const fire = (): void => { deadline.stopped = true; for (const f of deadline.on) f(); };
  server.child.on('exit', () => { serverDied = true; fire(); });
  const runTimer = setTimeout(fire, runTimeout);

  const results = new Map<string, Result>();
  const pending = [...classes.keys()];
  try {
    const worker = async (): Promise<void> => {
      for (let cls = pending.shift(); cls !== undefined; cls = pending.shift()) {
        if (deadline.stopped) { break; }
        const run = await runClass(server.locator, cls, deadline);
        for (const [id, r] of run.results) results.set(id, r);
        for (const name of classes.get(cls) ?? []) {
          const id = `${cls}.${name}`;
          if (results.has(id)) continue;
          const reason = run.hung === id ? `hung: no result within ${testTimeout / 1000}s`
            : run.hung !== undefined ? `not run: ${run.hung} hung in the same runner`
            : run.stopped ? `not run: whole run stopped after ${runTimeout / 1000}s`
            : 'not reported by the runner';
          results.set(id, { outcome: 'error', reason });
          if (run.hung === id) console.error(`conformance: hung: ${id}`);
        }
      }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
  } finally {
    clearTimeout(runTimer);
    server.child.removeAllListeners('exit');
    if (!serverDied) await stopServer(server.child);
  }
  if (serverDied) throw new HarnessError(`server exited during the run:\n${server.stderr().trim()}`);
  for (const cls of pending) {
    for (const name of classes.get(cls) ?? []) {
      results.set(`${cls}.${name}`, { outcome: 'error', reason: `not run: whole run stopped after ${runTimeout / 1000}s` });
    }
  }
  if (deadline.stopped) console.error(`conformance: whole run stopped after ${runTimeout / 1000}s`);

  const ids = [...results.keys()].sort();
  const width = Math.max(...ids.map((id) => id.length));
  for (const id of ids) {
    const r = results.get(id) as Result;
    console.log(r.reason ? `${id.padEnd(width)}  ${r.outcome.padEnd(5)}  ${r.reason}` : `${id.padEnd(width)}  ${r.outcome}`);
  }
  const passed = ids.filter((id) => results.get(id)?.outcome === 'pass').length;
  console.log(`conformance: ${passed}/${ids.length} tests pass`);
  return 0;
}

const abort = (): void => { for (const c of children) kill(c); process.exit(130); };
process.once('SIGINT', abort);
process.once('SIGTERM', abort);

main().then(
  (code) => { process.exitCode = code; },
  (e: unknown) => {
    for (const c of children) kill(c);
    console.error(`conformance: harness failed: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  },
);
