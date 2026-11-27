// Process hygiene: a unit's tests run in a process group of their own, and nothing they
// start outlives the run, whether the tests finish or time out.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import test from 'node:test';
import { runTests } from '../specgraph.ts';
import { type Fixture, makeFixture } from './fixture.ts';

/** True while `pid` is a live process (a zombie counts as gone). */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return !/^\d+ \(.*\) Z/.test(stat);
  } catch {
    return true;
  }
}

/** Wait (up to 5 s) for every pid to be gone; returns those still alive. */
function survivors(pids: number[]): number[] {
  const deadline = Date.now() + 5000;
  const cell = new Int32Array(new SharedArrayBuffer(4));
  let left = pids.filter(alive);
  while (left.length > 0 && Date.now() < deadline) {
    Atomics.wait(cell, 0, 0, 50);
    left = left.filter(alive);
  }
  return left;
}

/**
 * A check file that starts a long-lived grandchild (not detached, not awaited) and records
 * its pid, the test file's pid and the runner's pid in <root>/pids.json.
 */
const spawner = (hang: boolean): string => `import test from 'node:test';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('ALPHA-ADD-1, ALPHA-ADD-2, NQ-1: starts a process', async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  child.unref();
  writeFileSync(join(process.cwd(), 'pids.json'), JSON.stringify([child.pid, process.pid, process.ppid]));
  ${hang ? 'await new Promise(() => { setInterval(() => {}, 1000); });' : ''}
});
`;

function withSpawner(hang: boolean, fn: (f: Fixture) => void): void {
  const f = makeFixture({ 'gen/alpha/check/add.test.ts': spawner(hang) });
  try {
    fn(f);
  } finally {
    // never leave anything behind, even when an assertion failed
    if (f.exists('pids.json')) for (const pid of JSON.parse(f.read('pids.json')) as number[]) if (alive(pid)) process.kill(pid, 'SIGKILL');
    f.cleanup();
  }
}

test('processes: what a test started is killed when the run finishes', () => {
  withSpawner(false, (f) => {
    const r = runTests(f.root, 'alpha');
    assert.equal(r.ok, true, r.output);
    const pids: number[] = JSON.parse(f.read('pids.json'));
    assert.equal(pids.length, 3);
    assert.deepEqual(survivors(pids), []);
  });
});

test('processes: a run that times out has its whole process group killed', () => {
  withSpawner(true, (f) => {
    const t0 = Date.now();
    const r = runTests(f.root, 'alpha', 3000);
    assert.ok(Date.now() - t0 < 60 * 1000, 'the supervisor ends the run, not the backstop');
    assert.equal(r.ok, false);
    assert.match(r.message, /^timed out after 3 s/);
    assert.match(r.output, /# specgraph: tests timed out after 3 s; their process group was killed/);
    const pids: number[] = JSON.parse(f.read('pids.json'));
    assert.deepEqual(survivors(pids), [], 'grandchild, test file and runner are all gone');
  });
});

test('processes: the CLI paths that run tests (check, redfirst) leave nothing running', () => {
  withSpawner(false, (f) => {
    assert.equal(f.run('check', 'alpha').code, 0);
    let pids: number[] = JSON.parse(f.read('pids.json'));
    assert.deepEqual(survivors(pids), []);
    assert.equal(f.run('lock', 'alpha').code, 0);
    f.edit('spec/nodes/alpha.md', 'Adds numbers.', 'Adds two numbers.');
    const r = f.run('redfirst', 'alpha');
    assert.match(r.stdout, /verdict: not captured/);
    pids = JSON.parse(f.read('pids.json'));
    assert.deepEqual(survivors(pids), []);
  });
});
