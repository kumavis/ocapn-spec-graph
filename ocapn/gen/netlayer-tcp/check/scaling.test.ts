// NQ-1 scaling checks against the bounds of TCP-RES-1: n versus 8n, CPU time
// (process.cpuUsage), the minimum of 5 runs after a warm-up, a ratio below 24,
// a failing comparison repeated 3 times before it is reported.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listenTcp, type TcpNetlayer, type ConnectionHandlers, type TcpConnection } from '../index.ts';
import { frame, type Op } from '../../messages/index.ts';
import { within, deferred, portOf, PlainPeer, fB, closeNet, turn, type Deferred } from './harness.ts';

const RATIO = 24;
const BUDGET = { timeout: 120_000 };

function cpuMicros(): number {
  const u = process.cpuUsage();
  return u.user + u.system;
}

interface Counter { target: number; got: number; done: Deferred<void> }

/** A netlayer whose handlers count onOp calls of the current connection. */
async function counting(): Promise<{ n: TcpNetlayer; next: (target: number) => { counter: Counter; conn: Promise<TcpConnection> } }> {
  let pending: { counter: Counter; conn: Deferred<TcpConnection> } | null = null;
  const onConnection = (conn: TcpConnection): ConnectionHandlers => {
    const slot = pending;
    if (slot === null) return { onOp: () => undefined, onClose: () => undefined };
    pending = null;
    slot.conn.resolve(conn);
    const c = slot.counter;
    return {
      onOp: () => { c.got++; if (c.got === c.target) c.done.resolve(undefined); },
      onClose: () => undefined,
    };
  };
  const n = await within(listenTcp({ host: '127.0.0.1', port: 0, designator: 'scale' }, onConnection), 'listenTcp');
  return {
    n,
    next: (target: number) => {
      const counter: Counter = { target, got: 0, done: deferred<void>() };
      const conn = deferred<TcpConnection>();
      pending = { counter, conn };
      return { counter, conn: conn.promise };
    },
  };
}

async function minOf5(run: () => Promise<number>): Promise<number> {
  await run();
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < 5; i++) best = Math.min(best, await run());
  return best;
}

async function scaling(name: string, n: number, run: (size: number) => Promise<number>): Promise<void> {
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    const small = await minOf5(() => run(n));
    const large = await minOf5(() => run(8 * n));
    const ratio = large / Math.max(small, 1);
    if (process.env['NQ_DEBUG'] !== undefined) process.stderr.write(`${name}: ${small} us vs ${large} us\n`);
    if (ratio < RATIO) return;
    last = `${name}: CPU time ${small} us at n=${n}, ${large} us at 8n=${8 * n}, ratio ${ratio.toFixed(1)} >= ${RATIO}`;
  }
  assert.fail(last);
}

test('NQ-1, TCP-RES-1: receiving n small frames costs O(n) CPU time', BUDGET, async () => {
  const { n: N, next } = await counting();
  try {
    const P = portOf(N);
    await scaling('n frames of fB', 2000, async (count) => {
      const bytes = Buffer.alloc(fB.length * count);
      for (let i = 0; i < count; i++) bytes.set(fB, i * fB.length);
      const { counter, conn } = next(count);
      const p = new PlainPeer({ port: P });
      await p.waitConnected();
      await within(conn, 'the counting connection');
      const t0 = cpuMicros();
      p.sock.write(bytes);
      await within(counter.done.promise, `${count} onOp calls`);
      const t = cpuMicros() - t0;
      p.destroy();
      return t;
    });
  } finally {
    await within(closeNet(N), 'close');
  }
});

test('NQ-1, TCP-RES-1: receiving one frame of n bytes written in many small pieces costs O(n) CPU time', BUDGET, async () => {
  const { n: N, next } = await counting();
  try {
    const P = portOf(N);
    // Each 4 KiB write is followed by an event-loop turn, so that the unit gets many chunks.
    await scaling('one frame of n KiB in 4 KiB writes', 512, async (kib) => {
      const op: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(kib * 1024).fill(0x61)], answerPos: false, resolveMe: false };
      const f = frame(op);
      const { counter, conn } = next(1);
      const p = new PlainPeer({ port: P });
      await p.waitConnected();
      await within(conn, 'the counting connection');
      const t0 = cpuMicros();
      for (let k = 0; k < f.length; k += 4096) {
        p.sock.write(f.subarray(k, Math.min(f.length, k + 4096)));
        await turn();
      }
      await within(counter.done.promise, `the frame of ${kib} KiB`);
      const t = cpuMicros() - t0;
      p.destroy();
      return t;
    });
  } finally {
    await within(closeNet(N), 'close');
  }
});

test('NQ-1, TCP-RES-1: n sends cost O(n) CPU time', BUDGET, async () => {
  const { n: N, next } = await counting();
  try {
    const P = portOf(N);
    await scaling('n sends of B', 2000, async (count) => {
      const { conn } = next(1);
      const p = new PlainPeer({ port: P, onData: () => undefined });
      await p.waitConnected();
      const c = await within(conn, 'the counting connection');
      const B: Op = { type: 'op:gc-answers', answerPositions: [3] };
      const t0 = cpuMicros();
      for (let i = 0; i < count; i++) c.send(B);
      await p.waitBytes(count * fB.length);
      const t = cpuMicros() - t0;
      p.destroy();
      return t;
    });
  } finally {
    await within(closeNet(N), 'close');
  }
});
