// Gap-closing tests from adversarial review (hole netlayer-tcp-0008, mutation round 2026-12-08):
// how connections end and close (TCP-CLOSE-2, TCP-CONN-2, TCP-CONN-3, TCP-END-2, TCP-END-5,
// TCP-END-6). Ported from the reviewer's files under
// spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/: close2-release-after-flush,
// conn2-destroys-socket, conn3-error-after-local, end6-onclose-waits-for-queued-bytes, and the
// CloseInfo test of more-gaps. Kept apart from the blind checks until promoted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { listenTcp, type TcpConnection, type CloseInfo } from '../index.ts';
import { frame, type Op, type MessageError } from '../../messages/index.ts';
import { deferred, turn, within, portOf, fA } from './harness.ts';

// ---------- from close2-release-after-flush ----------

const BIG8: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(8 << 20).fill(0x61)], answerPos: false, resolveMe: false };

test('TCP-CLOSE-2, TCP-END-5: close() fulfils once queued bytes are written, while the peer never ends its side', { timeout: 30_000 }, async () => {
  const got = deferred<TcpConnection>();
  const closed = deferred<CloseInfo>();
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => {
    got.resolve(c);
    return { onOp: () => {}, onClose: (i) => closed.resolve(i) };
  });
  const port = portOf(n);
  const peer = net.connect({ host: '127.0.0.1', port, allowHalfOpen: true });
  peer.pause();
  peer.on('error', () => {});
  const endD = new Promise<void>((r) => peer.on('end', () => r()));
  peer.on('data', () => {});
  let fulfilled = false;
  try {
    await new Promise<void>((r) => peer.once('connect', () => r()));
    const conn = await got.promise;
    conn.send(BIG8);
    const q = n.close();
    void q.then(() => { fulfilled = true; });
    await turn(); await turn();
    assert.equal(fulfilled, false, 'close() waits for the queued bytes');
    peer.resume();
    await endD; // the whole frame, then the unit end of stream
    assert.deepEqual(await closed.promise, { reason: 'local' });
    // The peer never ends its side; close() must fulfil all the same.
    const r = await within(q.then(() => 'ok'), "netlayer.close() to fulfil without waiting for the peer's end of stream", 5_000);
    assert.equal(r, 'ok', 'netlayer.close() fulfils without waiting for the peer\'s end of stream');
    assert.equal(peer.writableEnded, false, 'the peer has not ended its side');
  } finally {
    peer.destroy();
  }
});

// ---------- from conn2-destroys-socket ----------

test('TCP-CONN-2: after an inbound onConnection throws, the socket is destroyed: a half-open peer that writes gets an error and its socket closes', { timeout: 30_000 }, async () => {
  let calls = 0;
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => { calls++; throw new Error('no'); });
  const port = portOf(n);
  const peer = net.connect({ host: '127.0.0.1', port, allowHalfOpen: true });
  const errors: Error[] = [];
  peer.on('error', (e) => errors.push(e));
  const closed = new Promise<void>((r) => peer.on('close', () => r()));
  peer.on('data', () => {});
  let isClosed = false;
  void closed.then(() => { isClosed = true; });
  try {
    await new Promise<void>((r) => peer.on('end', () => r()));
    assert.equal(calls, 1);
    for (let i = 0; i < 50 && !isClosed; i++) {
      peer.write('17:<8\'op:abort3"bye>');
      await new Promise<void>((r) => setTimeout(r, 20));
      await turn();
    }
    assert.equal(isClosed, true, "the peer's socket closes: the unit's socket was destroyed, not left half open");
  } finally {
    peer.destroy();
    void n.close();
  }
});

// ---------- from conn3-error-after-local ----------

test('TCP-CONN-3, TCP-END-2: a reset that arrives after close(), while queued bytes are still unwritten, leaves the CloseInfo local', { timeout: 30_000 }, async () => {
  const closed = deferred<CloseInfo>();
  const got = deferred<TcpConnection>();
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => {
    got.resolve(c);
    return { onOp: () => {}, onClose: (i) => closed.resolve(i) };
  });
  const port = portOf(n);
  const peer = net.connect({ host: '127.0.0.1', port });
  peer.pause();
  peer.on('error', () => {});
  await new Promise<void>((r) => peer.once('connect', () => r()));
  const conn = await got.promise;
  // 16 MiB that a paused peer cannot take: the unit's 'finish' cannot come yet.
  conn.send({ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(16 << 20).fill(0x61)], answerPos: false, resolveMe: false });
  conn.close();
  assert.equal(conn.open, false);
  await new Promise((r) => setImmediate(r));
  peer.resetAndDestroy();
  try {
    const info = await closed.promise;
    assert.deepEqual(info, { reason: 'local' });
  } finally {
    peer.destroy();
    void n.close();
  }
});

// ---------- from end6-onclose-waits-for-queued-bytes ----------

const BIG16: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(16 << 20).fill(0x61)], answerPos: false, resolveMe: false };
const BIG16_LEN: number = frame(BIG16).length;

interface H {
  readonly onOp?: (op: Op, c: TcpConnection) => void;
  readonly onFrameError?: (e: MessageError, c: TcpConnection) => void;
}

async function scenario(h: H, peerAction: (peer: net.Socket, conn: TcpConnection) => void, expectReason: string): Promise<void> {
  const infos: CloseInfo[] = [];
  const closed = deferred<CloseInfo>();
  const got = deferred<TcpConnection>();
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => {
    got.resolve(c);
    const onOp = (op: Op): void => h.onOp?.(op, c);
    const onClose = (i: CloseInfo): void => { infos.push(i); closed.resolve(i); };
    const onFe = h.onFrameError;
    if (onFe !== undefined) return { onOp, onClose, onFrameError: (e: MessageError) => onFe(e, c) };
    return { onOp, onClose };
  });
  const port = portOf(n);
  const peer = net.connect({ host: '127.0.0.1', port });
  peer.pause();
  peer.on('error', () => {});
  let received = 0;
  let ended = false;
  const endD = new Promise<void>((r) => peer.on('end', () => { ended = true; r(); }));
  peer.on('data', (b: Buffer) => { received += b.length; });
  try {
    await new Promise<void>((r) => peer.once('connect', () => r()));
    const conn = await got.promise;
    peerAction(peer, conn);
    // Wait until the connection has ended, then a few turns more: the 16 MiB cannot all be written yet.
    for (let i = 0; i < 200 && conn.open; i++) await turn();
    assert.equal(conn.open, false, 'the connection has ended');
    for (let i = 0; i < 5; i++) await turn();
    assert.equal(infos.length, 0, 'onClose is not called before the queued bytes are written');
    peer.resume();
    const info = await closed.promise;
    assert.equal(info.reason, expectReason);
    await endD;
    assert.ok(ended);
    assert.ok(received >= BIG16_LEN, 'the peer got the queued frame');
  } finally {
    peer.destroy();
    void n.close();
  }
}

test('TCP-END-6, TCP-RECV-6: after a frame error, onClose waits until what onFrameError sent is written', { timeout: 30_000 }, async () => {
  await scenario({ onFrameError: (_e, c) => { c.send(BIG16); } }, (peer) => { peer.write('1:t'); }, 'frame-error');
});

test('TCP-END-6, TCP-RECV-4: after onOp throws, onClose waits until what onOp sent is written', { timeout: 30_000 }, async () => {
  await scenario({ onOp: (_op, c) => { c.send(BIG16); throw new Error('E'); } }, (peer) => { peer.write(fA); }, 'handler-error');
});

test('TCP-END-6, TCP-END-1: after the peer ends its side, onClose waits until the queued bytes are written', { timeout: 30_000 }, async () => {
  await scenario({}, (peer, conn) => { conn.send(BIG16); peer.end(); }, 'end');
});

test('TCP-END-6, TCP-RECV-7: after onFrameError throws, onClose waits until what it sent is written', { timeout: 30_000 }, async () => {
  await scenario({ onFrameError: (_e, c) => { c.send(BIG16); throw new Error('E'); } }, (peer) => { peer.write('1:t'); }, 'handler-error');
});

// ---------- from more-gaps (CloseInfo) ----------

test('TCP-END-6: the CloseInfo of each connection is a new object, also for { reason: local }', { timeout: 30_000 }, async () => {
  const infos: CloseInfo[] = [];
  const conns: TcpConnection[] = [];
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => { conns.push(c); return { onOp() {}, onClose: (i) => { infos.push(i); } }; });
  const peers = [0, 1].map(() => { const p = net.connect({ host: '127.0.0.1', port: portOf(n) }); p.on('error', () => {}); p.on('data', () => {}); return p; });
  try {
    for (let i = 0; i < 5000 && conns.length < 2; i++) await turn();
    for (const c of conns) c.close();
    for (let i = 0; i < 5000 && infos.length < 2; i++) await turn();
    assert.equal(infos.length, 2);
    assert.deepEqual(infos[0], { reason: 'local' });
    assert.deepEqual(infos[1], { reason: 'local' });
    assert.ok(Object.isFrozen(infos[0]) && Object.isFrozen(infos[1]));
    assert.notEqual(infos[0], infos[1], 'two connections get two CloseInfo objects');
  } finally {
    for (const p of peers) p.destroy();
    void n.close();
  }
});
