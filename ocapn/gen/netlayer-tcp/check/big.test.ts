// Vector Q1: a 64 MiB frame to a peer that is not reading (TCP-SEND-3, TCP-END-6, TCP-CLOSE-2).
// Kept in a file of its own so that its memory (about 200 MB) is not held by other checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frame, type Op } from '../../messages/index.ts';
import { row } from './vectors.ts';
import { Rec, scoped, within, portOf, send, closeConn, closeNet, turn, waitClose, deferred, WAIT_MS } from './harness.ts';

test('TCP-SEND-3, TCP-END-6, TCP-CLOSE-2: Q1 a 64 MiB frame to a paused peer holds back onClose and close() until the peer reads it', { timeout: 180_000 }, () => scoped(async (s) => {
  assert.deepEqual(row('Q1').ids, ['TCP-SEND-3', 'TCP-END-6', 'TCP-CLOSE-2']);
  const rec = new Rec();
  const N = await s.N(rec);
  const h = new Uint8Array(67108864).fill(0x61);
  const H: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [h], answerPos: false, resolveMe: false };
  const expected = frame(H);
  assert.equal(expected.length, 67108919, 'frame(H) is 67108919 bytes');
  const expectedBuf = Buffer.from(expected.buffer, expected.byteOffset, expected.byteLength);
  let offset = 0;
  let mismatch: string | null = null;
  const p = s.peer({
    port: portOf(N),
    pauseAtOnce: true,
    onData: (chunk) => {
      if (mismatch === null) {
        if (offset + chunk.length > expectedBuf.length) mismatch = `more than ${expectedBuf.length} bytes received`;
        else if (!chunk.equals(expectedBuf.subarray(offset, offset + chunk.length))) mismatch = `bytes differ in [${offset}, ${offset + chunk.length})`;
      }
      offset += chunk.length;
    },
  });
  const cr = await rec.conn(0);
  await p.waitConnected();
  assert.equal(send(cr.conn, H), undefined, 'send returns without waiting');
  closeConn(cr.conn);
  const qDone = deferred<void>();
  const q = closeNet(N);
  void q.then(() => qDone.resolve(undefined));
  await turn();
  await turn();
  assert.equal(cr.closeInfos.length, 0, 'onClose has not been called before the peer resumes');
  assert.equal(qDone.settled(), false, 'close() has not fulfilled before the peer resumes');
  p.sock.resume();
  await p.waitEnd('the whole frame and then end of stream at the peer', 8 * WAIT_MS);
  assert.equal(mismatch, null, mismatch ?? '');
  assert.equal(offset, expected.length, 'the peer gets exactly frame(H)');
  assert.deepEqual(await waitClose(cr), { reason: 'local' });
  await within(q, 'close() to fulfil', 4 * WAIT_MS);
  rec.assertClean();
}));
