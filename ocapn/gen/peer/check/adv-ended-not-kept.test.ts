// Adversary test (hole peer-0013, mutation round 2026-12-08, ended-not-kept), kept apart from the blind
// checks until the node's next revision promotes it.
// PEER-END-1: when a session X of this peer ends holding no gift, "nothing else of X is kept" ("what
// this unit holds for ended sessions is bounded by the gifts they hold"). After an established session
// ends and its end turn has run, and the embedder has dropped the Connection and the Link, the Session
// object is not reachable from the peer: it can be collected.
// The collector: the scenario runs in a child process started with `--expose-gc` (adv-ended-not-kept-gc.ts,
// which calls the exposed gc() five times, 10 ms apart, then counts the WeakRefs still set); this process's
// flags are not changed. The child is not detached, is killed in `finally` and in an `after` hook, has a
// timeout, and exits by itself when its IPC channel to this process closes.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHILD = fileURLToPath(new URL('./adv-ended-not-kept-gc.ts', import.meta.url));
const TIMEOUT_MS = 60000;

const children = new Set<ChildProcess>();
const kill = (c: ChildProcess): void => {
  if (c.exitCode === null && c.signalCode === null) c.kill('SIGKILL');
  children.delete(c);
};
after(() => { for (const c of [...children]) kill(c); });

interface Report { readonly states: readonly (readonly [string, string])[]; readonly alive: number; readonly vatDefined: boolean }

function isReport(v: unknown): v is Report {
  if (typeof v !== 'object' || v === null) return false;
  const states: unknown = Reflect.get(v, 'states');
  return typeof Reflect.get(v, 'alive') === 'number' && typeof Reflect.get(v, 'vatDefined') === 'boolean'
    && Array.isArray(states)
    && states.every((p: unknown) => Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string');
}

function runChild(): Promise<Report> {
  const c = fork(CHILD, [], { execArgv: ['--expose-gc'], stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  children.add(c);
  let output = '';
  c.stdout?.on('data', (d: Buffer) => { output += d.toString(); });
  c.stderr?.on('data', (d: Buffer) => { output += d.toString(); });
  return new Promise<Report>((resolve, reject) => {
    let report: Report | undefined;
    const timer = setTimeout(() => { reject(new Error(`child did not end in ${TIMEOUT_MS} ms\n${output}`)); }, TIMEOUT_MS);
    c.on('message', (m: unknown) => { if (isReport(m)) report = m; });
    c.on('error', (e) => { clearTimeout(timer); reject(e); });
    c.on('close', (code, signal) => {
      clearTimeout(timer);
      if (report !== undefined) resolve(report);
      else reject(new Error(`child ended (code ${code}, signal ${signal}) without a report\n${output}`));
    });
  }).finally(() => { kill(c); });
}

test('PEER-END-1: an ended session that held no gift is not kept by the peer (it can be collected)', async () => {
  const r = await runChild();
  assert.equal(r.states.length, 4);
  for (const [afterStart, afterAbort] of r.states) {
    assert.equal(afterStart, 'established');
    assert.equal(afterAbort, 'ended');
  }
  assert.equal(r.alive, 0, `${r.alive} ended sessions still reachable`);
  assert.ok(r.vatDefined); // the child kept the peer alive to the end
});
