// Resource checks: scaling (NQ-1 with the bounds TCP-RES-1 states), unbounded
// queues and connections, no timers. CPU time via process.cpuUsage.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { frame } from '../../messages/index.ts';
import type { Op } from '../../messages/index.ts';
import {
  makeRec, N, withScope, portOf, plainPeer, within, catList, A,
} from './harness.ts';
import type { Scope } from './harness.ts';

const RATIO = 24;
const BUDGET_MS = 90_000;

function cpuMs(): number {
  const u = process.cpuUsage();
  return (u.user + u.system) / 1000;
}

async function measure(run: () => Promise<void>): Promise<number> {
  const t0 = cpuMs();
  await run();
  return Math.max(cpuMs() - t0, 0.5);
}

/** Runs n and 8n after a warm-up; asserts the ratio of CPU times is below RATIO. */
async function scaling(name: string, n: number, run: (n: number) => Promise<void>): Promise<void> {
  await run(n);
  const small = Math.min(await measure(() => run(n)), await measure(() => run(n)));
  const large = await measure(() => run(8 * n));
  assert.ok(large / small < RATIO, `${name}: CPU ${large.toFixed(1)} ms at 8n against ${small.toFixed(1)} ms at n (ratio ${(large / small).toFixed(1)}, bound ${RATIO})`);
}

/** A peer sends `bytes` in pieces of `piece` bytes, then end; resolves on onClose. */
async function receive(s: Scope, bytes: Uint8Array, piece: number, wantOps: number): Promise<void> {
  const rec = makeRec();
  const nl = await N(s, rec);
  const peer = await plainPeer(portOf(nl), s);
  const c = await rec.conn(0);
  for (let i = 0; i < bytes.length; i += piece) peer.sock.write(bytes.subarray(i, i + piece));
  peer.sock.end();
  const info = await within(c.closed, 'onClose', BUDGET_MS);
  assert.equal(info.reason, 'end');
  assert.equal(c.ops.length, wantOps);
  await within(nl.close(), 'close');
}

test('NQ-1, TCP-RES-1: receiving n versus 8n small frames in one stream', { timeout: 4 * BUDGET_MS }, async () => {
  const one = frame(A);
  await withScope(async (s) => {
    await scaling('small frames', 4000, async (n) => {
      const parts: Uint8Array[] = [];
      for (let i = 0; i < n; i++) parts.push(one);
      await receive(s, catList(parts), 65536, n);
    });
  });
});

test('NQ-1, TCP-RES-1: receiving one frame of n versus 8n bytes in many chunks', { timeout: 4 * BUDGET_MS }, async () => {
  await withScope(async (s) => {
    await scaling('one large frame', 1 << 20, async (n) => {
      const op: Op = { type: 'op:abort', reason: 'a'.repeat(n) };
      await receive(s, frame(op), 8192, 1);
    });
  });
});

test('NQ-1, TCP-RES-1: n versus 8n sends while the peer is not reading, then flushed', { timeout: 4 * BUDGET_MS }, async () => {
  await withScope(async (s) => {
    const op: Op = { type: 'op:abort', reason: 'x'.repeat(200) };
    const f = frame(op);
    await scaling('queued sends', 3000, async (n) => {
      const rec = makeRec();
      const nl = await N(s, rec);
      const peer = await plainPeer(portOf(nl), s);
      peer.sock.pause();
      const c = await rec.conn(0);
      for (let i = 0; i < n; i++) c.conn.send(op);
      c.conn.close();
      peer.sock.resume();
      await peer.ended(`end of stream after ${n} frames`);
      assert.equal(peer.bytes().length, n * f.length);
      await within(c.closed, 'onClose', BUDGET_MS);
      await within(nl.close(), 'close');
    });
  });
});

test('TCP-SEND-3, TCP-RES-2: sends to a peer that does not read are queued without limit and written in order', { timeout: BUDGET_MS }, async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const peer = await plainPeer(portOf(nl), s);
    peer.sock.pause();
    const c = await rec.conn(0);
    const frames: Uint8Array[] = [];
    // about 24 MiB, far beyond the socket buffers
    for (let i = 0; i < 3000; i++) {
      const op: Op = { type: 'op:abort', reason: `${i}:`.padEnd(8192, 'q') };
      frames.push(frame(op));
      assert.equal(c.conn.send(op), undefined);
    }
    assert.equal(c.conn.open, true);
    c.conn.close();
    peer.sock.resume();
    await peer.ended('end of stream after the queued frames');
    const want = catList(frames);
    const got = peer.bytes();
    assert.equal(got.length, want.length);
    assert.ok(Buffer.from(got).equals(Buffer.from(want)), 'the bytes are the frames in order');
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
  });
});

test('TCP-RES-2: no limit on the number of connections', { timeout: BUDGET_MS }, async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const peers = [];
    for (let i = 0; i < 200; i++) peers.push(plainPeer(P, s));
    await within(Promise.all(peers), '200 connections');
    await rec.watch.until(() => rec.calls.n === 200, '200 onConnection calls');
    for (const c of rec.conns) assert.equal(c.conn.open, true);
  });
});

test('TCP-RES-1: a chunk holding many frames is delivered without deep recursion', { timeout: BUDGET_MS }, async () => {
  await withScope(async (s) => {
    const one = frame(A);
    const n = 200_000;
    const parts: Uint8Array[] = [];
    for (let i = 0; i < n; i++) parts.push(one);
    await receive(s, catList(parts), 1 << 22, n);
  });
});

test('TCP-RES-2: no timer is active while connections are open and idle', async () => {
  const file = fileURLToPath(new URL('./child.ts', import.meta.url));
  const child = spawn(process.execPath, [file, 'timers'], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
  child.stderr.on('data', (d: Buffer) => { err += d.toString(); });
  const code = await within(new Promise<number | null>((r) => { child.on('exit', (c) => { r(c); }); }), 'the child to exit', 20_000)
    .catch((e: unknown) => { child.kill('SIGKILL'); throw e; });
  assert.equal(code, 0, `child exit (stderr: ${err})`);
  assert.match(out, /timers 0\n/, `no Timeout resources: ${out}`);
});
