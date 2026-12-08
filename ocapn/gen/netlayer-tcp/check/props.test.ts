// Property checks against the reference model (model.ts), seeded.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TcpError } from '../index.ts';
import type { CloseInfo } from '../index.ts';
import { MessageError } from '../../messages/index.ts';
import type { FrameDecoderOptions, Op } from '../../messages/index.ts';
import {
  makeRec, N, withScope, portOf, plainPeer, within, writeEach, cat, hex,
} from './harness.ts';
import {
  Prng, streamModel, randomOp, randomBadOp, frameOrThrow, randomChunks,
} from './model.ts';
import type { ClosePrediction } from './model.ts';

function randomStream(r: Prng): Uint8Array {
  const n = r.int(6);
  const frames: Uint8Array[] = [];
  for (let i = 0; i < n; i++) {
    const f = frameOrThrow(randomOp(r));
    if (f.ok) frames.push(f.bytes);
  }
  let bytes = cat(...frames);
  switch (r.int(6)) {
    case 0: break;
    case 1: bytes = bytes.subarray(0, r.int(bytes.length + 1)); break;
    case 2: bytes = cat(bytes, new Uint8Array(Buffer.from(r.str('0123456789:<>x\'"[]+-', 1, 6), 'latin1'))); break;
    case 3: {
      if (bytes.length > 0) {
        const c = new Uint8Array(bytes);
        c[r.int(c.length)] = r.int(256);
        bytes = c;
      }
      break;
    }
    case 4: {
      const at = r.int(bytes.length + 1);
      bytes = cat(bytes.subarray(0, at), new Uint8Array([r.int(256), r.int(256)]), bytes.subarray(at));
      break;
    }
    default: bytes = cat(bytes, new Uint8Array(Buffer.from(`${r.int(30)}:`, 'latin1'))); break;
  }
  return bytes;
}

function closeMatches(info: CloseInfo, want: ClosePrediction): void {
  assert.equal(info.reason, want.reason);
  if (want.reason === 'truncated') assert.deepEqual(info, { reason: 'truncated', pending: want.pending });
  if (want.reason === 'end') assert.deepEqual(info, { reason: 'end' });
  if (want.reason === 'frame-error') {
    assert.ok(info.reason === 'frame-error' && info.error instanceof MessageError, 'a MessageError');
    assert.equal(info.error.code, want.code);
  }
}

async function streamCase(seed: number, cases: number, minReasons: number, frameOptions?: FrameDecoderOptions): Promise<void> {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = frameOptions === undefined ? await N(s, rec) : await N(s, rec, 'd', { frameOptions });
    const P = portOf(nl);
    const r = new Prng(seed);
    const reasons = new Set<string>();
    for (let i = 0; i < cases; i++) {
      const bytes = randomStream(r);
      const want = streamModel(bytes, frameOptions);
      reasons.add(want.close.reason);
      const chunks = randomChunks(r, bytes, 8);
      const peer = await plainPeer(P, s);
      const c = await rec.conn(i, `connection #${i}`);
      await writeEach(peer, chunks);
      if (!peer.sock.destroyed) peer.sock.end();
      const info = await within(c.closed, `onClose of case #${i}`);
      const what = `case #${i} bytes ${hex(bytes)}`;
      assert.deepEqual(c.ops, want.ops, `${what}: ops`);
      closeMatches(info, want.close);
      assert.equal(peer.bytes().length, 0, `${what}: the unit wrote nothing`);
      await peer.closed();
    }
    assert.ok(reasons.size >= minReasons, `the generator reached ${minReasons} of end, truncated and frame-error: ${[...reasons].join(',')}`);
  });
}

test('TCP-RECV-1, TCP-RECV-3, TCP-END-1, TCP-DET-1: random streams in random chunks give the model\'s ops and CloseInfo (seed 3)', async () => {
  await streamCase(3, 60, 3);
});

test('TCP-RECV-1, TCP-RECV-3, TCP-END-1, TCP-DET-1: the same with frameOptions maxFrameBytes 24 (seed 4)', async () => {
  await streamCase(4, 40, 2, { maxFrameBytes: 24 });
});

test('TCP-DET-1: the same stream split differently gives the same ops and CloseInfo (seed 5)', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const r = new Prng(5);
    let k = 0;
    for (let i = 0; i < 8; i++) {
      const bytes = randomStream(r);
      const results: { ops: Op[]; info: CloseInfo }[] = [];
      for (let j = 0; j < 4; j++) {
        const peer = await plainPeer(P, s);
        const c = await rec.conn(k++);
        await writeEach(peer, j === 0 ? [bytes] : randomChunks(r, bytes, 20));
        if (!peer.sock.destroyed) peer.sock.end();
        const info = await within(c.closed, 'onClose');
        results.push({ ops: c.ops, info });
        await peer.closed();
      }
      const first = results[0]!;
      for (const x of results) {
        assert.deepEqual(x.ops, first.ops);
        assert.equal(x.info.reason, first.info.reason);
        if (x.info.reason === 'truncated' && first.info.reason === 'truncated') assert.equal(x.info.pending, first.info.pending);
        if (x.info.reason === 'frame-error' && first.info.reason === 'frame-error') assert.equal(x.info.error.code, first.info.error.code);
      }
    }
  });
});

test('TCP-SEND-1, TCP-SEND-2: random sends write exactly the frames of the valid ops, in order (seed 6)', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const r = new Prng(6);
    for (let i = 0; i < 25; i++) {
      const peer = await plainPeer(P, s);
      const c = await rec.conn(i);
      const expected: Uint8Array[] = [];
      const n = r.int(12);
      for (let j = 0; j < n; j++) {
        const op = r.bool(0.2) ? randomBadOp(r) : randomOp(r);
        const before = structuredClone(op);
        const f = frameOrThrow(op);
        if (f.ok) {
          assert.equal(c.conn.send(op), undefined);
          expected.push(f.bytes);
        } else {
          const want = f.error;
          assert.throws(() => { c.conn.send(op); }, (e: unknown) => {
            assert.ok(e instanceof MessageError && want instanceof MessageError, 'the MessageError frame() throws');
            assert.equal(e.code, want.code);
            return true;
          });
          assert.equal(c.conn.open, true, 'state unchanged after a rejected send');
        }
        assert.deepEqual(op, before, 'send does not mutate its op');
      }
      c.conn.close();
      assert.throws(() => { c.conn.send(randomOp(r)); }, (e: unknown) => e instanceof TcpError && e.code === 'CONNECTION_CLOSED');
      await peer.ended();
      await peer.closed();
      assert.equal(hex(peer.bytes()), hex(cat(...expected)), `case #${i}`);
      assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
    }
  });
});

test('TCP-SEND-1, TCP-RECV-1: random ops sent between two netlayers arrive in order (seed 9)', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const recC = makeRec();
    const C = await N(s, recC, 'client');
    const conn = await within(C.connect(S.location), 'connect');
    const r = new Prng(9);
    const sent: Op[] = [];
    for (let i = 0; i < 300; i++) {
      const op = randomOp(r);
      if (frameOrThrow(op).ok) { conn.send(op); sent.push(op); }
    }
    const sc = await recS.conn(0);
    await recS.ops(sc, sent.length, `${sent.length} ops at S`);
    assert.deepEqual(sc.ops, sent);
  });
});
