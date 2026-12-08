// Gap-closing tests from adversarial review (hole netlayer-tcp-0008, mutation round 2026-12-08):
// receiving (TCP-RECV-1, TCP-RECV-6, TCP-RES-1). Ported from the reviewer's files under
// spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/: recv1-discard-after-end, and the
// receiving tests of more-gaps. Kept apart from the blind checks until promoted.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listenTcp, type CloseInfo } from '../index.ts';
import { peerLocator, type PeerLocator, type HintEntry } from '../../locators/index.ts';
import { deferred, within, portOf, fA, ascii, cat, codeOf } from './harness.ts';

const L = (h: readonly HintEntry[]): PeerLocator => peerLocator('tcp-testing-only', 'd', h);

// ---------- from more-gaps ----------

test('TCP-RECV-6: onFrameError is called synchronously in the event, before a microtask that onOp queued in that event', { timeout: 30_000 }, async () => {
  let openInside: boolean | null = null;
  let fe = 0;
  const infoD = deferred<CloseInfo>();
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => ({
    onOp: () => { queueMicrotask(() => c.close()); },
    onFrameError: () => { fe++; openInside = c.open; },
    onClose: (i) => infoD.resolve(i),
  }));
  const peer = net.connect({ host: '127.0.0.1', port: portOf(n) });
  peer.on('error', () => {});
  try {
    await new Promise<void>((r) => peer.once('connect', () => r()));
    const bytes = cat(fA, ascii('x')); // fA ‖ 'x'
    peer.write(bytes);
    const info = await within(infoD.promise, 'onClose', 10_000);
    if (fe === 0) {
      // The OS split fA from 'x': the microtask closed the connection before 'x' arrived.
      assert.equal(info.reason, 'local');
    } else {
      assert.equal(fe, 1);
      assert.equal(openInside, true, 'onFrameError runs with the connection still open');
      assert.equal(info.reason, 'frame-error');
    }
  } finally {
    peer.destroy();
    void n.close();
  }
});

test('TCP-RECV-1: the netlayer frameOptions reach the decoder of an outbound connection too (maxFrameBytes 10)', { timeout: 30_000 }, async () => {
  const srv = net.createServer((s) => { s.on('error', () => {}); s.on('data', () => {}); s.write('11:'); });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  const addr = srv.address();
  assert.ok(addr !== null && typeof addr === 'object');
  const port = addr.port;
  const infoD = deferred<CloseInfo>();
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd', frameOptions: { maxFrameBytes: 10 } }, () => ({ onOp() {}, onClose: (i) => infoD.resolve(i) }));
  try {
    const c = await n.connect(L([['host', '127.0.0.1'], ['port', String(port)]]));
    assert.equal(c.outbound, true);
    const info = await within(infoD.promise, 'onClose', 10_000);
    assert.equal(info.reason, 'frame-error');
    assert.equal(codeOf('error' in info ? info.error : undefined), 'FRAME_TOO_LARGE');
  } finally {
    void n.close();
    srv.close();
  }
});

// ---------- from recv1-discard-after-end ----------

const CHILD = fileURLToPath(new URL('./adv-child-recv1.ts', import.meta.url));
const children: ChildProcess[] = [];

function killChild(proc: ChildProcess): void {
  if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
}

// Whatever ends the test (its timeout, a failure, cancellation), the child is not left running.
after(() => { for (const proc of children) killChild(proc); });

test('TCP-RECV-1, TCP-RECV-6, TCP-RES-1: bytes that arrive after the end are discarded, not held by a decoder', { timeout: 60_000 }, async () => {
  // Not detached: the child is in this process's group, and is killed below and in the after hook.
  const proc = spawn(process.execPath, ['--expose-gc', CHILD], { stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(proc);
  try {
    let out = '';
    proc.stdout?.on('data', (b: Buffer) => { out += b.toString(); });
    proc.stderr?.on('data', (b: Buffer) => { out += b.toString(); });
    const code = await new Promise<number | null>((r) => proc.on('exit', r));
    assert.equal(code, 0, out);
    const m = /GROWN (-?\d+)/.exec(out);
    assert.ok(m !== null, out);
    const grown = Number(m[1]);
    // 64 MiB were written after the end; holding them would grow memory by about that much.
    assert.ok(grown < 16 * (1 << 20), `the unit holds ${grown} bytes more after 64 MiB arrived after the end`);
  } finally {
    killChild(proc);
  }
});
