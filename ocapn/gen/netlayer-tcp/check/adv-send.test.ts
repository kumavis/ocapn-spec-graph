// Gap-closing test from adversarial review (hole netlayer-tcp-0008, mutation round 2026-12-08):
// TCP-SEND-3, 64 MiB of frames to a paused peer. Ported from the reviewer's more-gaps file under
// spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/. Kept in a file of its own, like big.test.ts,
// so that its memory is not held by other checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { listenTcp, type TcpConnection } from '../index.ts';
import { frame, type Op } from '../../messages/index.ts';
import { turn, within, portOf } from './harness.ts';

test('TCP-SEND-3: frames sent while the socket cannot take them are queued, not discarded (64 MiB to a paused peer)', { timeout: 60_000 }, async () => {
  const got: { conn: TcpConnection | null } = { conn: null };
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, (c) => { got.conn = c; return { onOp() {}, onClose() {} }; });
  const peer = net.connect({ host: '127.0.0.1', port: portOf(n) });
  peer.pause();
  peer.on('error', () => {});
  let received = 0;
  peer.on('data', (b: Buffer) => { received += b.length; });
  const ended = new Promise<void>((r) => peer.on('end', () => r()));
  try {
    await new Promise<void>((r) => peer.once('connect', () => r()));
    for (let i = 0; i < 5000 && got.conn === null; i++) await turn();
    const conn = got.conn;
    assert.ok(conn !== null, 'the connection was handed to onConnection');
    let expected = 0;
    for (let i = 0; i < 64; i++) {
      const op: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(1 << 20).fill(0x61 + (i % 20))], answerPos: false, resolveMe: false };
      expected += frame(op).length;
      conn.send(op);
    }
    conn.close();
    peer.resume();
    await within(ended, "the peer gets the unit's end of stream", 40_000);
    assert.equal(received, expected, 'every frame sent is written');
  } finally {
    peer.destroy();
    void n.close();
  }
});
