// Checks of send and conn.close (TCP-SEND-1 to TCP-SEND-3, TCP-CLOSE-1; tables F and X16 to X19).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { TcpError } from '../index.ts';
import { frame, MessageError, type Op } from '../../messages/index.ts';
import { peerLocator } from '../../locators/index.ts';
import { ROWS, row, type VectorRow } from './vectors.ts';
import {
  Rec, scoped, within, assertTcpError, portOf, send, closeConn, connect, A, B, G, fA, fB, BAD_GET, hex, cat, turn,
  waitClose, assertMessageError, deferred,
} from './harness.ts';

const T = { timeout: 60_000 };

// ---------- Table F ----------

const F_OPS: Readonly<Record<string, Op>> = { F1: A, F2: B, F3: G };

async function runF(r: VectorRow): Promise<void> {
  const op = F_OPS[r.id];
  assert.ok(op !== undefined, `op encoded for ${r.id}`);
  const expectedHex = (r.cells['peer gets (hex)'] ?? '').replaceAll('`', '');
  assert.equal(hex(frame(op)), expectedHex, `${r.id}: the table's hex is frame(op)`);
  await scoped(async (s) => {
    const rec = new Rec();
    const n = await s.N(rec);
    const p = s.peer({ port: portOf(n) });
    const c = await rec.conn(0);
    assert.equal(send(c.conn, op), undefined, `${r.id}: send returns undefined`);
    assert.equal(closeConn(c.conn), undefined, `${r.id}: close returns undefined`);
    await p.waitEnd();
    assert.equal(p.hex(), expectedHex, `${r.id}: the peer gets exactly frame(op)`);
    assert.deepEqual(await waitClose(c), { reason: 'local' });
    await p.waitClosed();
    rec.assertClean();
  });
}

const F_ROWS = ROWS.filter((r) => r.table === 'F#1');
if (F_ROWS.length !== 3 || F_ROWS.some((r) => F_OPS[r.id] === undefined)) throw new Error('F rows not all encoded');
for (const r of F_ROWS) {
  test(`TCP-SEND-1, TCP-END-5, TCP-CLOSE-1: ${r.id} send(${r.cells['op'] ?? ''}) then close(): the peer gets ${r.cells['ASCII'] ?? ''} then end of stream`, T, () => runF(r));
}

// ---------- X16 to X19 ----------

test('TCP-SEND-2, TCP-CLOSE-1, TCP-END-6: X16 a send that frame rejects throws its MessageError and changes nothing; close twice calls onClose once', T, () => scoped(async (s) => {
  assert.deepEqual(row('X16').ids, ['TCP-SEND-2', 'TCP-CLOSE-1', 'TCP-END-6']);
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  let thrown: unknown = null;
  try {
    send(c.conn, BAD_GET);
  } catch (e) {
    thrown = e;
  }
  assertMessageError(thrown, 'OUT_OF_RANGE', 'X16 first send');
  assert.equal(c.conn.open, true, 'X16: open stays true');
  send(c.conn, A);
  assert.equal(closeConn(c.conn), undefined);
  assert.equal(closeConn(c.conn), undefined);
  await p.waitEnd();
  assert.equal(p.hex(), hex(fA), 'X16: the peer gets fA only');
  assert.deepEqual(await waitClose(c), { reason: 'local' });
  await p.waitClosed();
  await turn();
  assert.equal(c.closeInfos.length, 1, 'X16: onClose is called once');
  rec.assertClean();
}));

test('TCP-SEND-2: the value frame throws is rethrown unchanged (the same object frame throws)', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  let fromFrame: unknown = null;
  try { frame(BAD_GET); } catch (e) { fromFrame = e; }
  assert.ok(fromFrame instanceof MessageError);
  let fromSend: unknown = null;
  try { send(c.conn, BAD_GET); } catch (e) { fromSend = e; }
  assert.ok(fromSend instanceof MessageError, 'send throws what frame throws');
  assert.equal(fromSend.code, fromFrame.code);
  assert.ok(!(fromSend instanceof TcpError));
}));

test('TCP-CLOSE-1, TCP-END-6: X17 close() ends the connection before returning; onClose comes later', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  assert.equal(c.conn.open, true);
  closeConn(c.conn);
  assert.equal(c.conn.open, false, 'X17: open is false when close returns');
  assert.equal(c.closeInfos.length, 0, 'X17: onClose has not been called when close returns');
  assert.deepEqual(await waitClose(c), { reason: 'local' });
  await p.waitClosed();
  rec.assertClean();
}));

test('TCP-SEND-2: X18 send on a closed connection throws CONNECTION_CLOSED before frame is tried', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  closeConn(c.conn);
  let thrown: unknown = null;
  try { send(c.conn, BAD_GET); } catch (e) { thrown = e; }
  const te = assertTcpError(thrown, 'CONNECTION_CLOSED', 'X18');
  assert.equal(te.cause, undefined);
  thrown = null;
  try { send(c.conn, A); } catch (e) { thrown = e; }
  assertTcpError(thrown, 'CONNECTION_CLOSED', 'X18 valid op');
  await p.waitEnd();
  assert.equal(p.received, 0, 'X18: nothing is written');
  await waitClose(c);
}));

test('TCP-CONN-3, TCP-SEND-2: X19 after the peer ends, open is false and send throws CONNECTION_CLOSED', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  send(c.conn, A);
  await p.waitConnected();
  p.end();
  await p.waitEnd();
  assert.equal(c.conn.open, false, 'X19: open is false');
  let thrown: unknown = null;
  try { send(c.conn, B); } catch (e) { thrown = e; }
  assertTcpError(thrown, 'CONNECTION_CLOSED', 'X19');
  assert.deepEqual(await waitClose(c), { reason: 'end' });
  assert.equal(p.hex(), hex(fA));
}));

// ---------- More sending ----------

test('TCP-SEND-1: successive sends are written in order with no byte between them, and send returns undefined', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  const seq: Op[] = [];
  for (let i = 0; i < 200; i++) seq.push(i % 3 === 0 ? A : i % 3 === 1 ? B : G);
  for (const op of seq) assert.equal(send(c.conn, op), undefined);
  const expected = cat(...seq.map((op) => frame(op)));
  await p.waitBytes(expected.length);
  closeConn(c.conn);
  await p.waitEnd();
  assert.equal(p.hex(), hex(expected));
}));

test('TCP-SEND-1, TCP-DIAL-2: on an outbound connection to a plain server, the unit writes exactly the frames sent and nothing else', T, () => scoped(async (s) => {
  const got: Buffer[] = [];
  let ended = false;
  const endD = deferred<void>();
  const srv = net.createServer((sock) => {
    sock.on('data', (b: Buffer) => got.push(b));
    sock.on('end', () => { ended = true; endD.resolve(undefined); sock.end(); });
    sock.on('error', () => undefined);
  });
  s.servers.push(srv);
  await within(new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r())), 'the plain server to listen');
  const addr = srv.address();
  assert.ok(addr !== null && typeof addr === 'object');
  const rec = new Rec();
  const n = await s.N(rec);
  const c = await within(connect(n, peerLocator('tcp-testing-only', 'srv', [['host', '127.0.0.1'], ['port', String(addr.port)]])), 'connect to the plain server');
  assert.equal(c.outbound, true);
  send(c, B);
  send(c, A);
  closeConn(c);
  await within(endD.promise, "the plain server to get the unit's end of stream");
  assert.ok(ended);
  assert.equal(Buffer.concat(got).toString('hex'), hex(cat(fB, fA)));
  const cr = rec.conns[0];
  assert.ok(cr !== undefined && cr.conn === c);
  assert.deepEqual(await waitClose(cr), { reason: 'local' });
}));

test('TCP-SEND-3: sends to a peer that is not reading are queued and all written, in order, once it reads', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n), pauseAtOnce: true });
  const c = await rec.conn(0);
  await p.waitConnected();
  const big: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(4096).fill(0x62)], answerPos: false, resolveMe: false };
  const fBig = frame(big);
  const count = 1000;
  for (let i = 0; i < count; i++) assert.equal(send(c.conn, i % 2 === 0 ? big : A), undefined);
  closeConn(c.conn);
  await turn();
  await turn();
  p.sock.resume();
  const total = (count / 2) * (fBig.length + fA.length);
  await p.waitBytes(total, `${total} bytes at the plain peer`);
  await p.waitEnd();
  const got = p.bytes();
  assert.equal(got.length, total);
  let k = 0;
  for (let i = 0; i < count; i++) {
    const f = i % 2 === 0 ? fBig : fA;
    assert.ok(Buffer.from(got.buffer, got.byteOffset + k, f.length).equals(f), `frame ${i} at offset ${k}`);
    k += f.length;
  }
  assert.deepEqual(await waitClose(c), { reason: 'local' });
}));

test('TCP-SEND-1: send does not mutate the Op it is given', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  const bytes = new Uint8Array([1, 2, 3]);
  const positions = [5, 6];
  const op1: Op = { type: 'op:gc-answers', answerPositions: positions };
  const op2: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [bytes, 'x'], answerPos: 2, resolveMe: false };
  const before = JSON.stringify([op1, Array.from(bytes)]);
  send(c.conn, op1);
  send(c.conn, op2);
  assert.equal(JSON.stringify([op1, Array.from(bytes)]), before);
  assert.deepEqual(positions, [5, 6]);
  closeConn(c.conn);
  await p.waitEnd();
  assert.equal(p.hex(), hex(cat(frame(op1), frame(op2))));
}));
