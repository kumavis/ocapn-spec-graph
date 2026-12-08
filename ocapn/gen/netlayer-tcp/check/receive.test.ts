// Checks of receiving and of how a connection ends, with plain peers on inbound
// connections (TCP-RECV-*, TCP-END-*, TCP-CONN-3, TCP-DET-1; tables X).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MessageError, frame, type Op, type FrameDecoderOptions } from '../../messages/index.ts';
import { row } from './vectors.ts';
import {
  Rec, scoped, within, portOf, send, closeConn, A, B, fA, fB, hex, cat, ascii, turn, waitOps, waitClose,
  assertMessageError, codeOf, type ConnRecord, type RecOptions, type PlainPeer, type Scope,
} from './harness.ts';
import { Prng, expectedStream, randomStream, randomSplits, type OpAction } from './model.ts';

const T = { timeout: 60_000 };

interface Setup {
  readonly rec: Rec;
  readonly cr: ConnRecord;
  readonly p: PlainPeer;
}

async function setup(s: Scope, o: RecOptions = {}, extra: { frameOptions?: FrameDecoderOptions; allowHalfOpen?: boolean } = {}): Promise<Setup> {
  const rec = new Rec(o);
  const n = await s.N(rec, 'd', extra.frameOptions === undefined ? {} : { frameOptions: extra.frameOptions });
  const p = s.peer({ port: portOf(n), allowHalfOpen: extra.allowHalfOpen === true });
  const cr = await rec.conn(0);
  await p.waitConnected();
  return { rec, cr, p };
}

function ids(id: string, expected: readonly string[]): void {
  assert.deepEqual(row(id).ids, expected, `${id} cites ${expected.join(', ')}`);
}

/** The ops, the CloseInfo, and the bytes the peer got before its socket closed. */
async function finish(x: Setup): Promise<void> {
  await waitClose(x.cr);
  await x.p.waitClosed();
  x.rec.assertClean();
  assert.equal(x.cr.closeInfos.length, 1, 'onClose is called once');
}

// ---------- First X table ----------

test('TCP-RECV-1, TCP-END-1: X1 two frames then end of stream', T, () => scoped(async (s) => {
  ids('X1', ['TCP-RECV-1', 'TCP-END-1']);
  const x = await setup(s);
  await x.p.write(cat(fA, fB));
  x.p.end();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A, B]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'end' });
  assert.equal(x.p.received, 0, 'X1: the peer gets nothing');
}));

test('TCP-RECV-1, TCP-DET-1: X2 the same two frames one byte per write', T, () => scoped(async (s) => {
  ids('X2', ['TCP-RECV-1', 'TCP-DET-1']);
  const x = await setup(s);
  const bytes = cat(fA, fB);
  for (let i = 0; i < bytes.length; i++) {
    await x.p.write(bytes.subarray(i, i + 1));
    await turn();
  }
  x.p.end();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A, B]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'end' });
  assert.equal(x.p.received, 0);
}));

test('TCP-END-1: X3 end of stream inside a frame is truncated with the pending count', T, () => scoped(async (s) => {
  ids('X3', ['TCP-END-1']);
  const x = await setup(s);
  await x.p.write(cat(fA, ascii("17:<8'op")));
  x.p.end();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'truncated', pending: 8 });
  assert.equal(x.p.received, 0);
}));

test('TCP-RECV-6, TCP-END-5: X4 a frame error without onFrameError ends the connection; the peer gets end of stream', T, () => scoped(async (s) => {
  ids('X4', ['TCP-RECV-6', 'TCP-END-5']);
  const x = await setup(s);
  await x.p.write(cat(fA, ascii('x')));
  await x.p.waitEnd();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'frame-error');
  assertMessageError(info.error, 'FRAME_SYNTAX', 'X4');
  assert.equal(x.p.received, 0);
}));

const FRAME_ERRORS: ReadonlyArray<{ id: string; bytes: string; code: string; frameOptions?: FrameDecoderOptions; cause?: string }> = [
  { id: 'X5', bytes: '268435457:', code: 'FRAME_TOO_LARGE' },
  { id: 'X6', bytes: '11:', code: 'FRAME_TOO_LARGE', frameOptions: { maxFrameBytes: 10 } },
  { id: 'X7', bytes: '1:t', code: 'NOT_RECORD' },
  { id: 'X8', bytes: '0:', code: 'SYRUP', cause: 'TRUNCATED' },
  { id: 'X9', bytes: '012:', code: 'FRAME_SYNTAX' },
  { id: 'X10', bytes: '12:<5\'op:zz1"x>', code: 'UNKNOWN_OP' },
];

async function runFrameError(fx: (typeof FRAME_ERRORS)[number]): Promise<void> {
  await scoped(async (s) => {
    const r = row(fx.id);
    assert.ok((r.cells['close'] ?? '').includes(fx.code), `${fx.id}: the row's close names ${fx.code}`);
    const x = await setup(s, {}, fx.frameOptions === undefined ? {} : { frameOptions: fx.frameOptions });
    await x.p.write(fx.bytes);
    await finish(x);
    assert.deepEqual(x.cr.ops, []);
    const info = x.cr.closeInfos[0];
    assert.ok(info !== undefined && info.reason === 'frame-error', `${fx.id}: reason frame-error`);
    const e = assertMessageError(info.error, fx.code, fx.id);
    if (fx.cause !== undefined) assert.equal(codeOf(e.cause), fx.cause, `${fx.id}: cause.code`);
    assert.equal(x.p.received, 0);
  });
}

test('TCP-RECV-1, TCP-RECV-6: X5 a length above the default maxFrameBytes is FRAME_TOO_LARGE', T, () => runFrameError(FRAME_ERRORS[0]!));
test('TCP-RECV-1, TCP-RECV-6: X6 the netlayer frameOptions reach the decoder (maxFrameBytes 10)', T, () => runFrameError(FRAME_ERRORS[1]!));
test('TCP-RECV-6: X7 a payload that is not a record is NOT_RECORD', T, () => runFrameError(FRAME_ERRORS[2]!));
test('TCP-RECV-6: X8 an empty payload is SYRUP (TRUNCATED)', T, () => runFrameError(FRAME_ERRORS[3]!));
test('TCP-RECV-6: X9 a leading zero in the length is FRAME_SYNTAX', T, () => runFrameError(FRAME_ERRORS[4]!));
test('TCP-RECV-6: X10 an unknown op label is UNKNOWN_OP', T, () => runFrameError(FRAME_ERRORS[5]!));

test('TCP-END-2: X11 a reset by the peer ends the connection with socket-error', T, () => scoped(async (s) => {
  ids('X11', ['TCP-END-2']);
  const x = await setup(s);
  await x.p.write(fA);
  await waitOps(x.cr, 1, 'A to be passed to onOp');
  x.p.reset();
  const info = await waitClose(x.cr);
  assert.deepEqual(x.cr.ops, [A]);
  assert.equal(info.reason, 'socket-error');
  assert.ok(info.reason === 'socket-error' && info.error instanceof Error, 'X11: error instanceof Error');
  assert.equal(x.cr.conn.open, false);
  await turn();
  assert.equal(x.cr.closeInfos.length, 1);
  x.rec.assertClean();
}));

test('TCP-RECV-2, TCP-RECV-4, TCP-END-5: X12 onOp throws: handler-error with the thrown value; later ops dropped', T, () => scoped(async (s) => {
  ids('X12', ['TCP-RECV-2', 'TCP-RECV-4', 'TCP-END-5']);
  const E = new Error('E');
  const x = await setup(s, { onOp: () => { throw E; } });
  await x.p.write(cat(fA, fB));
  await x.p.waitEnd();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'handler-error');
  assert.equal(info.error, E, 'X12: error === E');
  assert.equal(x.p.received, 0);
}));

test('TCP-RECV-4: a thrown non-Error value is the handler-error error, unchanged', T, () => scoped(async (s) => {
  const thrown = { not: 'an error' };
  const x = await setup(s, { onOp: () => { throw thrown; } });
  await x.p.write(fA);
  await finish(x);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'handler-error');
  assert.equal(info.error, thrown);
}));

test('TCP-RECV-2, TCP-CLOSE-1: X13 onOp closes the connection; the later op is dropped', T, () => scoped(async (s) => {
  ids('X13', ['TCP-RECV-2', 'TCP-CLOSE-1']);
  const x = await setup(s, { onOp: (_op, cr) => { closeConn(cr.conn); } });
  await x.p.write(cat(fA, fB));
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'local' });
  assert.equal(x.p.received, 0);
}));

test('TCP-SEND-1, TCP-END-1, TCP-END-5: X14 the peer ends once it gets the answer to its frame', T, () => scoped(async (s) => {
  ids('X14', ['TCP-SEND-1', 'TCP-END-1', 'TCP-END-5']);
  const x = await setup(s, { onOp: (_op, cr) => { send(cr.conn, B); } });
  void x.p.firstByte.promise.then(() => x.p.end());
  await x.p.write(fA);
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'end' });
  assert.equal(x.p.hex(), hex(fB));
}));

test('TCP-END-1, TCP-END-5, TCP-SEND-3: X15 the peer ends first; what was sent is written, then end of stream', T, () => scoped(async (s) => {
  ids('X15', ['TCP-END-1', 'TCP-END-5', 'TCP-SEND-3']);
  const x = await setup(s);
  send(x.cr.conn, A);
  x.p.end();
  await x.p.waitEnd();
  await finish(x);
  assert.deepEqual(x.cr.ops, []);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'end' });
  assert.equal(x.p.hex(), hex(fA));
}));

// ---------- onFrameError and writes after the end (X20 to X27) ----------

test('TCP-RECV-6, TCP-END-5, TCP-END-6: X20 onFrameError sends; order onOp, onFrameError, onClose; error is the same object', T, () => scoped(async (s) => {
  ids('X20', ['TCP-RECV-6', 'TCP-END-5', 'TCP-END-6']);
  let openInside: boolean | null = null;
  const x = await setup(s, { onFrameError: (_e, cr) => { openInside = cr.conn.open; send(cr.conn, B); } });
  await x.p.write(cat(fA, ascii('x')));
  await x.p.waitEnd();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.equal(x.cr.fe.length, 1);
  const fe0 = assertMessageError(x.cr.fe[0], 'FRAME_SYNTAX', 'X20');
  assert.equal(openInside, true, 'X20: the connection is open inside onFrameError');
  assert.deepEqual(x.cr.events, ['op', 'fe', 'close']);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'frame-error');
  assert.equal(info.error, fe0, 'X20: close error === the fe object');
  assert.equal(x.p.hex(), hex(fB));
}));

test('TCP-RECV-6, TCP-CONN-3: X21 onFrameError sends then closes: the CloseInfo stays local', T, () => scoped(async (s) => {
  ids('X21', ['TCP-RECV-6', 'TCP-CONN-3']);
  const x = await setup(s, { onFrameError: (_e, cr) => { send(cr.conn, A); closeConn(cr.conn); } });
  await x.p.write('12:<5\'op:zz1"x>');
  await x.p.waitEnd();
  await finish(x);
  assert.equal(x.cr.fe.length, 1);
  assertMessageError(x.cr.fe[0], 'UNKNOWN_OP', 'X21');
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'local' });
  assert.equal(x.p.hex(), hex(fA));
}));

test('TCP-RECV-7: X22 onFrameError sends then throws: handler-error, and what it sent is written', T, () => scoped(async (s) => {
  ids('X22', ['TCP-RECV-7']);
  const E = new Error('E');
  const x = await setup(s, { onFrameError: (_e, cr) => { send(cr.conn, B); throw E; } });
  await x.p.write('1:t');
  await x.p.waitEnd();
  await finish(x);
  assert.equal(x.cr.fe.length, 1);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'handler-error');
  assert.equal(info.error, E);
  assert.equal(x.p.hex(), hex(fB));
}));

test('TCP-RECV-2, TCP-RECV-6: X23 onOp closes before the faulty bytes: onFrameError is not called', T, () => scoped(async (s) => {
  ids('X23', ['TCP-RECV-2', 'TCP-RECV-6']);
  const x = await setup(s, { onOp: (_op, cr) => { closeConn(cr.conn); }, onFrameError: () => undefined });
  await x.p.write(cat(fA, ascii('x')));
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.fe, []);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'local' });
  assert.equal(x.p.received, 0);
}));

test('TCP-END-1: X24 a truncated stream is not told to onFrameError', T, () => scoped(async (s) => {
  ids('X24', ['TCP-END-1']);
  const x = await setup(s, { onFrameError: () => undefined });
  await x.p.write(cat(fA, ascii("17:<8'op")));
  x.p.end();
  await finish(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.fe, []);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'truncated', pending: 8 });
}));

/** X25/X26: once the unit's end of stream has reached the peer and onClose has been called,
 *  write(fB ‖ 'zz') three times (each waiting for its callback and a setImmediate), then write(fB), then end(). */
async function writesAfterTheEnd(x: Setup): Promise<void> {
  await x.p.waitEnd();
  await waitClose(x.cr);
  for (let i = 0; i < 3; i++) {
    await x.p.write(cat(fB, ascii('zz')), `write ${i + 1} after the end to complete without error`);
    await turn();
  }
  await x.p.write(fB, 'the last write after the end to complete without error');
  x.p.end();
  const hadError = await x.p.waitClosed();
  assert.equal(hadError, false, "the peer's socket closes with hadError false");
  assert.deepEqual(x.p.errors, [], "the peer reports no 'error'");
}

test('TCP-END-5: X25 a peer that writes after the unit ends gets no error; its bytes are discarded', T, () => scoped(async (s) => {
  ids('X25', ['TCP-END-5']);
  const x = await setup(s, { onOp: (_op, cr) => { closeConn(cr.conn); } }, { allowHalfOpen: true });
  await x.p.write(fA);
  await writesAfterTheEnd(x);
  assert.deepEqual(x.cr.ops, [A]);
  assert.deepEqual(x.cr.closeInfos[0], { reason: 'local' });
  assert.equal(x.p.received, 0);
  x.rec.assertClean();
}));

test('TCP-RECV-6, TCP-END-5: X26 after a frame error and an answer, writes after the end get no error', T, () => scoped(async (s) => {
  ids('X26', ['TCP-RECV-6', 'TCP-END-5']);
  const x = await setup(s, { onFrameError: (_e, cr) => { send(cr.conn, A); } }, { allowHalfOpen: true });
  await x.p.write('1:t');
  await writesAfterTheEnd(x);
  const info = x.cr.closeInfos[0];
  assert.ok(info !== undefined && info.reason === 'frame-error');
  assertMessageError(info.error, 'NOT_RECORD', 'X26');
  assert.equal(x.p.hex(), hex(fA));
  x.rec.assertClean();
}));

test('TCP-END-6: X27 onClose does not wait for the peer to end its side', T, () => scoped(async (s) => {
  ids('X27', ['TCP-END-6']);
  const x = await setup(s, {}, { allowHalfOpen: true });
  send(x.cr.conn, A);
  closeConn(x.cr.conn);
  const info = await waitClose(x.cr);
  assert.deepEqual(info, { reason: 'local' });
  assert.equal(x.p.sock.writableEnded, false, 'the peer has not ended its side when onClose is called');
  await x.p.waitEnd();
  x.p.end();
  const hadError = await x.p.waitClosed();
  assert.equal(hadError, false);
  assert.deepEqual(x.p.errors, []);
  assert.equal(x.p.hex(), hex(fA));
  x.rec.assertClean();
}));

// ---------- More receiving ----------

test('TCP-RECV-5: each operation is delivered once its last byte has arrived, without waiting for more bytes', T, () => scoped(async (s) => {
  const x = await setup(s);
  const seq: Op[] = [];
  for (let i = 0; i < 40; i++) {
    const op: Op = i % 2 === 0 ? A : { type: 'op:gc-answers', answerPositions: [i] };
    seq.push(op);
    await x.p.write(frame(op));
    await waitOps(x.cr, i + 1, `op ${i} to reach onOp before any later byte is sent`);
  }
  assert.deepEqual(x.cr.ops, seq);
  x.p.end();
  await finish(x);
}));

test('TCP-RECV-5, TCP-SEND-3: reading goes on while the unit cannot write to a peer that is not reading', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n), pauseAtOnce: true });
  const cr = await rec.conn(0);
  await p.waitConnected();
  const big: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(1 << 20).fill(0x63)], answerPos: false, resolveMe: false };
  for (let i = 0; i < 16; i++) send(cr.conn, big);
  const count = 3000;
  const frames: Uint8Array[] = [];
  for (let i = 0; i < count; i++) frames.push(frame({ type: 'op:gc-answers', answerPositions: [i] }));
  p.sock.write(cat(...frames));
  await waitOps(cr, count, `${count} ops while the peer is not reading`);
  assert.equal(p.received, 0, 'the peer has read nothing');
  for (let i = 0; i < count; i++) assert.deepEqual(cr.ops[i], { type: 'op:gc-answers', answerPositions: [i] });
  p.destroy();
  await waitClose(cr);
}));

test('TCP-RECV-1, TCP-CONN-1: bytes the peer sends at once on connecting are read only after onConnection', T, () => scoped(async (s) => {
  let handed = 0;
  let opsAtConnection = -1;
  const rec: Rec = new Rec({ onConnection: () => { handed++; opsAtConnection = rec.conns.reduce((k, c) => k + c.ops.length, 0); } });
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n), writeOnConnect: cat(fA, fB, fA) });
  const cr = await rec.conn(0);
  await waitOps(cr, 3);
  assert.equal(handed, 1);
  assert.equal(opsAtConnection, 0);
  assert.deepEqual(cr.ops, [A, B, A]);
  assert.deepEqual(cr.events, ['op', 'op', 'op']);
  p.end();
  assert.deepEqual(await waitClose(cr), { reason: 'end' });
}));

test('TCP-END-6: every CloseInfo is new and frozen; onClose once per connection', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const peers = [s.peer({ port: portOf(n) }), s.peer({ port: portOf(n) }), s.peer({ port: portOf(n) })];
  const crs = [await rec.conn(0), await rec.conn(1), await rec.conn(2)];
  for (const p of peers) await p.waitConnected();
  for (const p of peers) p.end();
  const infos = [];
  for (const cr of crs) infos.push(await waitClose(cr));
  for (const i of infos) { assert.ok(Object.isFrozen(i)); assert.deepEqual(i, { reason: 'end' }); }
  assert.notEqual(infos[0], infos[1]);
  assert.notEqual(infos[1], infos[2]);
  assert.notEqual(infos[0], infos[2]);
  rec.assertClean();
}));

test('TCP-END-1: an end of stream after a peer ends only its sending side ends the connection; the unit then ends its side', T, () => scoped(async (s) => {
  const x = await setup(s, {}, { allowHalfOpen: true });
  await x.p.write(fA);
  x.p.end();
  const info = await waitClose(x.cr);
  assert.deepEqual(info, { reason: 'end' });
  await x.p.waitEnd("the unit's end of stream after the peer's half-close");
  await x.p.waitClosed();
  assert.deepEqual(x.cr.ops, [A]);
}));

// ---------- Property: outcomes follow the frame decoder, whatever the chunking ----------

test('TCP-DET-1, TCP-RECV-1, TCP-RECV-2, TCP-RECV-4, TCP-RECV-6, TCP-END-1: property: ops, frame error and CloseInfo follow the reference model for random streams and splits (seeded)', T, () => scoped(async (s) => {
  const r = new Prng(0xde71);
  const optionSets: ReadonlyArray<FrameDecoderOptions | undefined> = [undefined, { maxFrameBytes: 30 }, { maxDepth: 1 }];
  const reasons = new Set<string>();
  for (let i = 0; i < 100; i++) {
    const frameOptions = r.pick(optionSets);
    const bytes = randomStream(r);
    const hasFe = r.bool();
    let action: OpAction = null;
    if (r.bool(0.4)) action = { at: r.int(3), kind: r.bool() ? 'throw' : 'close' };
    const expected = expectedStream(bytes, frameOptions, action, hasFe);
    reasons.add(expected.reason);
    const thrown = new Error(`thrown ${i}`);
    const onOp = action === null ? undefined : (_op: Op, cr: ConnRecord): void => {
      if (cr.ops.length - 1 !== action.at) return;
      if (action.kind === 'throw') throw thrown;
      closeConn(cr.conn);
    };
    const o: RecOptions = {
      ...(onOp === undefined ? {} : { onOp }),
      ...(hasFe ? { onFrameError: () => undefined } : {}),
    };
    const rec = new Rec(o);
    const n = await s.N(rec, 'd', frameOptions === undefined ? {} : { frameOptions });
    const p = s.peer({ port: portOf(n) });
    const cr = await rec.conn(0);
    await p.waitConnected();
    const cuts = [0, ...randomSplits(r, bytes.length, 5), bytes.length];
    for (let k = 0; k + 1 < cuts.length; k++) {
      if (p.sock.writableEnded || p.sock.destroyed) break;
      p.sock.write(bytes.subarray(cuts[k]!, cuts[k + 1]!));
      await turn();
    }
    if (!p.sock.writableEnded && !p.sock.destroyed) p.end();
    const what = `case ${i} (${hex(bytes).slice(0, 80)}, cuts ${cuts.join(',')}, action ${JSON.stringify(action)}, onFrameError ${hasFe}, options ${JSON.stringify(frameOptions)})`;
    const info = await within(cr.closed, `${what}: onClose`);
    await p.waitClosed(`${what}: the peer's close`);
    assert.deepEqual(cr.ops, expected.ops, `${what}: ops`);
    assert.deepEqual(cr.fe.map((e) => e.code), expected.fe, `${what}: onFrameError calls`);
    assert.equal(info.reason, expected.reason, `${what}: reason`);
    if (info.reason === 'truncated') assert.equal(info.pending, expected.pending, `${what}: pending`);
    if (info.reason === 'frame-error') {
      assert.ok(info.error instanceof MessageError, `${what}: frame-error error is a MessageError`);
      assert.equal(info.error.code, expected.code, `${what}: MessageError code`);
      if (hasFe) assert.equal(info.error, cr.fe[0], `${what}: the same object as onFrameError got`);
    }
    if (info.reason === 'handler-error') assert.equal(info.error, thrown, `${what}: the thrown value`);
    assert.equal(p.received, 0, `${what}: the unit writes nothing of its own`);
    rec.assertClean();
    await within(s.nets.pop()!.close(), `${what}: netlayer close`);
  }
  for (const reason of ['end', 'truncated', 'frame-error', 'handler-error', 'local']) assert.ok(reasons.has(reason), `the generator reached ${reason}`);
}));

// ---------- Withdrawn requirements (TRACE-1 asks every ID to start a test name) ----------
// Each asserts what the withdrawn text says of its replacement.

test('TCP-RECV-3, TCP-RECV-6, TCP-RECV-7: (withdrawn) its replacements let the embedder send after a frame error', T, () => scoped(async (s) => {
  const x = await setup(s, { onFrameError: (_e, cr) => { send(cr.conn, A); send(cr.conn, B); } });
  await x.p.write('0:');
  await x.p.waitEnd();
  await finish(x);
  assert.equal(x.cr.fe.length, 1);
  assert.equal(x.p.hex(), hex(cat(fA, fB)));
}));

test('TCP-END-3, TCP-END-5: (withdrawn) under its replacement the socket is kept until the peer ends its side', T, () => scoped(async (s) => {
  const x = await setup(s, {}, { allowHalfOpen: true });
  closeConn(x.cr.conn);
  await x.p.waitEnd();
  await waitClose(x.cr);
  await turn();
  assert.equal(x.p.closedD.settled(), false, "the peer's socket stays open while it has not ended its side");
  // Writes after the end: a released socket would answer them with a reset.
  await writesAfterTheEnd(x);
  assert.equal(x.p.received, 0);
}));

test('TCP-END-4, TCP-END-6: (withdrawn) under its replacement onClose does not wait for the socket to close', T, () => scoped(async (s) => {
  const x = await setup(s, {}, { allowHalfOpen: true });
  closeConn(x.cr.conn);
  const info = await waitClose(x.cr);
  assert.deepEqual(info, { reason: 'local' });
  assert.equal(x.p.closedD.settled(), false, 'onClose came while the socket is still open (the peer has not ended)');
  await x.p.waitEnd();
  x.p.end();
  await x.p.waitClosed();
}));
