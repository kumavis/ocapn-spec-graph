import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TcpError } from '../index.ts';
import type { TcpConnection, CloseInfo } from '../index.ts';
import { MessageError, frame } from '../../messages/index.ts';
import type { Op, FrameDecoderOptions } from '../../messages/index.ts';
import {
  makeRec, N, withScope, portOf, plainPeer, within, turns, writeEach,
  A, B, G, fA, fB, BAD_GET, ascii, cat, hex,
} from './harness.ts';
import type { Rec, ConnRecord, PlainPeer, Scope, RecOptions } from './harness.ts';
import { rowsOf, cell, hexCell, row } from './rows.ts';

interface Setup { rec: Rec; c: ConnRecord; peer: PlainPeer }

async function inbound(
  s: Scope, recOptions: RecOptions = {}, frameOptions?: FrameDecoderOptions, halfOpen = false,
): Promise<Setup> {
  const rec = makeRec(recOptions);
  const nl = frameOptions === undefined ? await N(s, rec) : await N(s, rec, 'd', { frameOptions });
  const peer = await plainPeer(portOf(nl), s, { allowHalfOpen: halfOpen });
  const c = await rec.conn(0, 'the inbound connection');
  return { rec, c, peer };
}

function assertFrameError(info: CloseInfo, code: string): MessageError {
  assert.equal(info.reason, 'frame-error');
  assert.ok(info.reason === 'frame-error');
  assert.ok(info.error instanceof MessageError, 'error instanceof MessageError');
  assert.equal(info.error.code, code);
  return info.error;
}

// ---------- F ----------

const fOps: Record<string, Op> = { F1: A, F2: B, F3: G };

for (const r of rowsOf('F').filter((x) => x.ids.join(', ') === 'TCP-SEND-1, TCP-END-3, TCP-CLOSE-1')) {
  test(`TCP-SEND-1, TCP-END-3, TCP-CLOSE-1: F vector ${r.id}`, async () => { await fRow(r.id); });
}
for (const r of rowsOf('F').filter((x) => x.ids.join(', ') === 'TCP-SEND-1, TCP-END-3')) {
  test(`TCP-SEND-1, TCP-END-3: F vector ${r.id}`, async () => { await fRow(r.id); });
}

async function fRow(id: string): Promise<void> {
  const op = fOps[id];
  assert.ok(op !== undefined);
  const want = hexCell(row(id), 'peer gets (hex)');
  assert.equal(hex(frame(op)), hex(want), `${id}: the table agrees with frame()`);
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    assert.equal(c.conn.send(op), undefined);
    c.conn.close();
    await peer.ended();
    assert.equal(hex(peer.bytes()), hex(want));
    assert.equal(peer.state.bytesAtEnd, want.length, 'all bytes arrive before end of stream');
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
    await peer.closed();
  });
}

test('TCP-SEND-1, TCP-END-3: every F row is run', () => {
  for (const r of rowsOf('F')) assert.ok(fOps[r.id] !== undefined, `row ${r.id}`);
});

// ---------- X1 to X15 ----------

test('TCP-RECV-1, TCP-END-1: X1 two frames then end', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    peer.sock.write(cat(fA, fB));
    peer.sock.end();
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    await peer.closed();
    assert.deepEqual(c.ops, [A, B]);
    assert.equal(peer.bytes().length, 0);
  });
});

test('TCP-RECV-1, TCP-DET-1: X2 one byte per write', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    const all = cat(fA, fB);
    const parts: Uint8Array[] = [];
    for (let i = 0; i < all.length; i++) parts.push(all.subarray(i, i + 1));
    await writeEach(peer, parts);
    peer.sock.end();
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    await peer.closed();
    assert.deepEqual(c.ops, [A, B]);
    assert.equal(peer.bytes().length, 0);
  });
});

test('TCP-END-1: X3 a partial frame at end of stream is truncated with its pending count', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    peer.sock.write(cat(fA, ascii('17:<8\'op')));
    peer.sock.end();
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'truncated', pending: 8 });
    await peer.closed();
    assert.deepEqual(c.ops, [A]);
    assert.equal(peer.bytes().length, 0);
  });
});

test('TCP-RECV-3, TCP-END-3: X4 a frame syntax error after a good frame', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    peer.sock.write(cat(fA, ascii('x')));
    const info = await within(c.closed, 'onClose');
    assertFrameError(info, 'FRAME_SYNTAX');
    assert.deepEqual(c.ops, [A]);
    await peer.ended();
    assert.equal(peer.bytes().length, 0, 'nothing, then end of stream');
    await peer.closed();
  });
});

const errRows: { id: string; bytes: string; code: string; fo?: FrameDecoderOptions }[] = [
  { id: 'X5', bytes: '268435457:', code: 'FRAME_TOO_LARGE' },
  { id: 'X6', bytes: '11:', code: 'FRAME_TOO_LARGE', fo: { maxFrameBytes: 10 } },
  { id: 'X7', bytes: '1:t', code: 'NOT_RECORD' },
  { id: 'X8', bytes: '0:', code: 'SYRUP' },
  { id: 'X9', bytes: '012:', code: 'FRAME_SYNTAX' },
  { id: 'X10', bytes: '12:<5\'op:zz1"x>', code: 'UNKNOWN_OP' },
];

async function errRow(e: { id: string; bytes: string; code: string; fo?: FrameDecoderOptions }): Promise<void> {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s, {}, e.fo);
    peer.sock.write(ascii(e.bytes));
    const err = assertFrameError(await within(c.closed, `${e.id} onClose`), e.code);
    if (e.id === 'X8') {
      const cause: unknown = err.cause;
      assert.ok(cause instanceof Error);
      assert.equal(Reflect.get(cause, 'code'), 'TRUNCATED');
    }
    assert.deepEqual(c.ops, []);
    await peer.closed();
    assert.equal(peer.bytes().length, 0);
  });
}

test('TCP-RECV-1, TCP-RECV-3: X5 a frame over the default limit', async () => { await errRow(errRows[0]!); });
test('TCP-RECV-1, TCP-RECV-3: X6 a frame over the netlayer\'s maxFrameBytes', async () => { await errRow(errRows[1]!); });
test('TCP-RECV-3: X7 to X10 frames the decoder rejects', async () => {
  for (const e of errRows.slice(2)) await errRow(e);
});

test('TCP-RECV-3: the frame-error error is the decoder\'s MessageError (X5 to X10 table cells agree)', () => {
  for (const e of errRows) assert.ok(cell(row(e.id), 'close').includes(e.code), `${e.id} names ${e.code}`);
});

test('TCP-END-2: X11 a reset by the peer is a socket error', async () => {
  await withScope(async (s) => {
    const { rec, c, peer } = await inbound(s);
    peer.sock.write(fA);
    await rec.ops(c, 1);
    peer.reset();
    const info = await within(c.closed, 'onClose');
    assert.equal(info.reason, 'socket-error');
    assert.ok(info.reason === 'socket-error' && info.error instanceof Error);
    assert.deepEqual(c.ops, [A]);
    assert.equal(c.conn.open, false);
    assert.throws(() => { c.conn.send(B); }, (e: unknown) => e instanceof TcpError && e.code === 'CONNECTION_CLOSED');
  });
});

test('TCP-RECV-2, TCP-RECV-4, TCP-END-3: X12 a throwing onOp ends the connection with handler-error', async () => {
  await withScope(async (s) => {
    const E = new Error('E');
    const { c, peer } = await inbound(s, { onOp: () => { throw E; } });
    peer.sock.write(cat(fA, fB));
    const info = await within(c.closed, 'onClose');
    assert.equal(info.reason, 'handler-error');
    assert.ok(info.reason === 'handler-error');
    assert.equal(info.error, E);
    assert.deepEqual(info, { reason: 'handler-error', error: E });
    assert.deepEqual(c.ops, [A]);
    await peer.ended();
    assert.equal(peer.bytes().length, 0);
    await peer.closed();
  });
});

test('TCP-RECV-2, TCP-CLOSE-1: X13 close() inside onOp drops the later frames of the chunk', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s, { onOp: (_op, r) => { r.conn.close(); } });
    peer.sock.write(cat(fA, fB));
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
    assert.deepEqual(c.ops, [A]);
    await peer.closed();
    assert.equal(peer.bytes().length, 0);
    assert.deepEqual(c.insideAtClose, [null], 'onClose is not called inside onOp');
  });
});

test('TCP-SEND-1, TCP-END-1, TCP-END-3: X14 a send from onOp reaches a peer that has ended', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s, { onOp: (_op, r) => { r.conn.send(B); } });
    peer.sock.once('data', () => { peer.sock.end(); });
    peer.sock.write(fA);
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    await peer.closed();
    assert.deepEqual(c.ops, [A]);
    assert.equal(hex(peer.bytes()), hex(fB));
  });
});

async function x15(s: Scope): Promise<Setup> {
  const set = await inbound(s, { onConnection: (conn) => { conn.send(A); } });
  set.peer.sock.end();
  await set.peer.ended('end of stream from the unit');
  return set;
}

test('TCP-END-1, TCP-END-3, TCP-SEND-3: X15 a peer that ends its sending side gets the queued frame, then end of stream', async () => {
  await withScope(async (s) => {
    const { c, peer } = await x15(s);
    assert.equal(hex(peer.bytes()), hex(fA));
    assert.equal(peer.state.bytesAtEnd, fA.length);
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    assert.deepEqual(c.ops, []);
    await peer.closed();
  });
});

test('TCP-RECV-1, TCP-RECV-2, TCP-RECV-3, TCP-RECV-4, TCP-END-1, TCP-END-2, TCP-END-3: every X row has a check', () => {
  const done = new Set(['X1', 'X2', 'X3', 'X4', 'X5', 'X6', 'X7', 'X8', 'X9', 'X10', 'X11', 'X12', 'X13', 'X14', 'X15', 'X16', 'X17', 'X18', 'X19']);
  for (const r of rowsOf('X')) assert.ok(done.has(r.id), `row ${r.id}`);
});

// ---------- X16 to X19 ----------

test('TCP-SEND-2, TCP-CLOSE-1, TCP-END-4: X16 a send the messages contract rejects writes nothing', async () => {
  await withScope(async (s) => {
    const { rec, c, peer } = await inbound(s);
    const conn: TcpConnection = c.conn;
    assert.throws(() => { conn.send(BAD_GET); }, (e: unknown) => e instanceof MessageError && e.code === 'OUT_OF_RANGE');
    assert.equal(conn.open, true);
    conn.send(A);
    rec.during('close', () => { conn.close(); });
    rec.during('close', () => { conn.close(); });
    await peer.ended();
    assert.equal(hex(peer.bytes()), hex(fA));
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
    await peer.closed();
    await turns(5);
    assert.equal(c.closes.length, 1, 'onClose is called once');
    assert.deepEqual(c.insideAtClose, [null]);
  });
});

test('TCP-CLOSE-1, TCP-END-4: X17 close() ends the connection at once and onClose comes later', async () => {
  await withScope(async (s) => {
    const { rec, c } = await inbound(s);
    const r = rec.during('close', () => c.conn.close());
    assert.equal(r, undefined);
    assert.equal(c.conn.open, false);
    assert.equal(c.closes.length, 0, 'onClose has not been called when close returns');
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'local' });
    assert.deepEqual(c.insideAtClose, [null]);
  });
});

test('TCP-SEND-2: X18 send on a closed connection throws CONNECTION_CLOSED before validating the op', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    c.conn.close();
    assert.throws(() => { c.conn.send(BAD_GET); }, (e: unknown) => e instanceof TcpError && e.code === 'CONNECTION_CLOSED');
    assert.throws(() => { c.conn.send(A); }, (e: unknown) => e instanceof TcpError && e.code === 'CONNECTION_CLOSED');
    await peer.closed();
    assert.equal(peer.bytes().length, 0);
  });
});

test('TCP-CONN-3, TCP-SEND-2: X19 after the peer\'s end the connection is not open and send throws', async () => {
  await withScope(async (s) => {
    const { c } = await x15(s);
    assert.equal(c.conn.open, false);
    assert.throws(() => { c.conn.send(B); }, (e: unknown) => e instanceof TcpError && e.code === 'CONNECTION_CLOSED');
    await within(c.closed, 'onClose');
  });
});

// ---------- further checks ----------

test('TCP-CONN-3, TCP-END-4: open is true in onOp and false in onClose, and each CloseInfo is new and frozen, for every reason', async () => {
  await withScope(async (s) => {
    const infos: CloseInfo[] = [];
    const scenarios: [string, (st: Setup) => void | Promise<void>, RecOptions][] = [
      ['local', (st) => { st.c.conn.close(); }, {}],
      ['end', (st) => { st.peer.sock.write(fA); st.peer.sock.end(); }, {}],
      ['truncated', (st) => { st.peer.sock.write(ascii('5:')); st.peer.sock.end(); }, {}],
      ['frame-error', (st) => { st.peer.sock.write(cat(fA, ascii('?'))); }, {}],
      ['handler-error', (st) => { st.peer.sock.write(fA); }, { onOp: () => { throw new RangeError('h'); } }],
      ['socket-error', async (st) => { st.peer.sock.write(fA); await st.rec.ops(st.c, 1); st.peer.reset(); }, {}],
      ['local', (st) => { st.peer.sock.write(fA); }, { onOp: (_o, r) => { r.conn.close(); } }],
    ];
    for (const [reason, act, opts] of scenarios) {
      const st = await inbound(s, opts);
      assert.equal(st.c.conn.open, true);
      await act(st);
      const info = await within(st.c.closed, `onClose (${reason})`);
      assert.equal(info.reason, reason);
      assert.ok(Object.isFrozen(info), `${reason}: CloseInfo is frozen`);
      assert.deepEqual(st.c.openInOnClose, [false], `${reason}: open is false in onClose`);
      assert.ok(st.c.openInOnOp.every((o) => o), `${reason}: open is true in onOp`);
      assert.equal(st.c.conn.open, false);
      for (const other of infos) assert.notEqual(info, other, 'a new CloseInfo');
      infos.push(info);
    }
  });
});

test('TCP-CONN-3: the first end fixes the CloseInfo; later bytes, end of stream or a reset do not change it', async () => {
  await withScope(async (s) => {
    const st = await inbound(s);
    st.c.conn.close();
    st.peer.sock.write(fA);
    st.peer.sock.write(ascii('garbage'));
    st.peer.sock.end();
    assert.deepEqual(await within(st.c.closed, 'onClose'), { reason: 'local' });
    await st.peer.closed();
    await turns(5);
    assert.equal(st.c.closes.length, 1);
    assert.deepEqual(st.c.ops, [], 'bytes received after the end are discarded');
  });
});

test('TCP-RECV-1, TCP-CONN-1: bytes sent at once on connect reach onOp; delivered ops are frozen and in order', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const ops: Op[] = [A, G, B, A, G];
    const peer = await plainPeer(portOf(nl), s);
    peer.sock.write(cat(...ops.map((o) => frame(o))));
    peer.sock.end();
    const c = await rec.conn(0);
    assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    assert.deepEqual(c.ops, ops);
    for (const o of c.ops) assert.ok(Object.isFrozen(o));
    assert.deepEqual(c.events, ['op', 'op', 'op', 'op', 'op', 'close']);
  });
});

test('TCP-RECV-5: the onOp calls of one chunk run in the same event, before any microtask', async () => {
  await withScope(async (s) => {
    const marks: string[] = [];
    const { c, peer } = await inbound(s, {
      onOp: (op) => {
        marks.push(op.type);
        if (marks.length === 1) queueMicrotask(() => { marks.push('microtask'); });
      },
    });
    peer.sock.write(cat(fA, fB, fA));
    await within(new Promise<void>((r) => { const t = (): void => { if (marks.length >= 4) r(); else setImmediate(t); }; t(); }), 'three ops and a microtask');
    assert.deepEqual(marks, ['op:abort', 'op:gc-answers', 'op:abort', 'microtask']);
    assert.equal(c.ops.length, 3);
  });
});

test('TCP-END-3: the unit closes its socket without waiting for the peer to end its side', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s, {}, undefined, true);
    c.conn.send(A);
    c.conn.close();
    await peer.ended();
    assert.equal(hex(peer.bytes()), hex(fA));
    // the peer (allowHalfOpen) never ends its side; the unit still closes and reports
    assert.deepEqual(await within(c.closed, 'onClose while the peer keeps its side open'), { reason: 'local' });
    assert.equal(peer.sock.writableEnded, false);
  });
});

test('TCP-END-4: onClose is never called inside send, close or onOp, and comes after every onOp', async () => {
  await withScope(async (s) => {
    const st = await inbound(s, { onOp: (_o, r) => { r.conn.send(B); if (r.ops.length === 3) r.conn.close(); } });
    st.peer.sock.write(cat(fA, fA, fA, fA));
    await within(st.c.closed, 'onClose');
    assert.deepEqual(st.c.insideAtClose, [null]);
    assert.deepEqual(st.c.events, ['op', 'op', 'op', 'close']);
    await st.peer.closed();
    assert.equal(hex(st.peer.bytes()), hex(cat(fB, fB, fB)));
  });
});

test('TCP-SEND-1: send returns undefined and does not mutate the op', async () => {
  await withScope(async (s) => {
    const { c, peer } = await inbound(s);
    const op: Op = { type: 'op:gc-answers', answerPositions: [1, 2, 3] };
    const copy = structuredClone(op);
    assert.equal(c.conn.send(op), undefined);
    assert.deepEqual(op, copy);
    c.conn.close();
    await peer.closed();
    assert.equal(hex(peer.bytes()), hex(frame(copy)));
  });
});
