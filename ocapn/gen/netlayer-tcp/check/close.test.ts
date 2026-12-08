// Checks of outbound connections, onConnection, and closing the netlayer
// (TCP-CONN-1, TCP-CONN-2, TCP-CLOSE-2, TCP-CLOSE-3; table O and P1, P2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listenTcp, type TcpConnection } from '../index.ts';
import { row } from './vectors.ts';
import {
  Rec, scoped, within, rejection, assertTcpError, portOf, send, closeConn, connect, closeNet, inUnit, A, B, fA,
  turn, waitOps, waitClose, accepting, deferred, PlainPeer, WAIT_MS,
} from './harness.ts';

const T = { timeout: 60_000 };

function ids(id: string, expected: readonly string[]): void {
  assert.deepEqual(row(id).ids, expected, `${id} cites ${expected.join(', ')}`);
}

test('TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1, TCP-RECV-1: O1 two netlayers exchange operations', T, () => scoped(async (s) => {
  ids('O1', ['TCP-DIAL-2', 'TCP-CONN-1', 'TCP-SEND-1', 'TCP-RECV-1']);
  const sRec = new Rec({ onOp: (op, cr) => { if (op.type === 'op:abort') send(cr.conn, B); } });
  const S = await s.N(sRec, 'server');
  const cRec = new Rec();
  const C = await s.N(cRec, 'client');
  const p = connect(C, S.location);
  const conn = await within(p, 'connect to fulfil');
  assert.equal(cRec.calls, 1, "C's rec was called before connect fulfilled");
  assert.equal(cRec.onConnectionArgs[0], conn, 'connect fulfils with the object given to onConnection');
  assert.equal(conn.outbound, true);
  send(conn, A);
  const sc = await sRec.conn(0);
  assert.equal(sc.conn.outbound, false);
  await waitOps(sc, 1, "S's onOp(A)");
  const cc = await cRec.conn(0);
  await waitOps(cc, 1, "C's onOp(B)");
  assert.deepEqual(sc.ops, [A]);
  assert.deepEqual(cc.ops, [B]);
  sRec.assertClean();
  cRec.assertClean();
}));

test('TCP-CLOSE-2, TCP-CLOSE-3, TCP-END-1: O2 closing S ends both its connections locally; C sees end; S refuses afterwards', T, () => scoped(async (s) => {
  ids('O2', ['TCP-CLOSE-2', 'TCP-CLOSE-3', 'TCP-END-1']);
  const sRec = new Rec({ onOp: (op, cr) => { if (op.type === 'op:abort') send(cr.conn, B); } });
  const S = await s.N(sRec, 'server');
  const cRec = new Rec();
  const C = await s.N(cRec, 'client');
  const conn = await within(connect(C, S.location), 'connect to fulfil');
  send(conn, A);
  const cc = await cRec.conn(0);
  await waitOps(cc, 1, "C's onOp(B)");
  const plain = s.peer({ port: portOf(S) });
  await sRec.conn(1, "S's connection from the plain peer");
  const sLoc = S.location;
  await within(closeNet(S), 'S.close() to fulfil');
  assert.equal(sRec.conns.length, 2);
  for (const c of sRec.conns) {
    assert.equal(c.closeInfos.length, 1, "S's onClose has been called when close fulfils");
    assert.deepEqual(c.closeInfos[0], { reason: 'local' });
  }
  await plain.waitClosed();
  assert.deepEqual(await waitClose(cc), { reason: 'end' });
  const e = await rejection(connect(C, sLoc), 'C.connect(S.location) to reject');
  assertTcpError(e, 'CONNECT_FAILED', 'O2');
  await within(closeNet(S), 'a second S.close() to fulfil');
  sRec.assertClean();
  cRec.assertClean();
}));

test('TCP-CONN-2: O3 an outbound onConnection that throws rejects connect with the thrown value; the server side ends', T, () => scoped(async (s) => {
  ids('O3', ['TCP-CONN-2']);
  const sRec = new Rec();
  const S = await s.N(sRec, 'server');
  const E = new Error('E');
  const cRec = new Rec({ onConnection: () => { throw E; } });
  const C = await s.N(cRec, 'client');
  const e = await rejection(connect(C, S.location), 'connect to reject');
  assert.equal(e, E, 'O3: rejects with E itself');
  const sc = await sRec.conn(0);
  const info = await waitClose(sc, "S's connection to end");
  assert.ok(info.reason === 'end' || info.reason === 'socket-error', `O3: S's connection ends with end or socket-error, got ${info.reason}`);
  assert.equal(cRec.calls, 1);
  assert.equal(cRec.conns.length, 0, 'no handler is called for it');
  await within(closeNet(C), 'C.close() to fulfil');
}));

test('TCP-CONN-2: O4 an inbound onConnection that throws: the plain peer socket closes', T, () => scoped(async (s) => {
  ids('O4', ['TCP-CONN-2']);
  const rec = new Rec({ onConnection: () => { throw new Error('no'); } });
  const S = await s.N(rec, 'server');
  const p = s.peer({ port: portOf(S), writeOnConnect: fA });
  await p.waitClosed();
  assert.equal(rec.calls, 1);
  assert.equal(p.received, 0);
  // close() fulfils: the destroyed socket of TCP-CONN-2 is closed too.
  await within(closeNet(S), 'S.close() to fulfil');
}));

test('TCP-CONN-1, TCP-SEND-1, TCP-CLOSE-2: O5 send from inside onConnection, then close the client netlayer', T, () => scoped(async (s) => {
  ids('O5', ['TCP-CONN-1', 'TCP-SEND-1', 'TCP-CLOSE-2']);
  const sRec = new Rec();
  const S = await s.N(sRec, 'server');
  let sendResult: unknown = 'not called';
  const cRec = new Rec({ onConnection: (conn) => { sendResult = send(conn, A); } });
  const C = await s.N(cRec, 'client');
  await within(connect(C, S.location), 'connect to fulfil');
  assert.equal(sendResult, undefined);
  await within(closeNet(C), 'C.close() to fulfil');
  const sc = await sRec.conn(0);
  const info = await waitClose(sc);
  assert.deepEqual(sc.ops, [A]);
  assert.deepEqual(info, { reason: 'end' });
  sRec.assertClean();
  cRec.assertClean();
}));

test('TCP-END-5, TCP-CLOSE-2: O6 close() fulfils while a closed connection\'s peer never ends its side', T, () => scoped(async (s) => {
  ids('O6', ['TCP-END-5', 'TCP-CLOSE-2']);
  const rec = new Rec();
  const N = await s.N(rec);
  const p = s.peer({ port: portOf(N), allowHalfOpen: true });
  const c = await rec.conn(0);
  closeConn(c.conn);
  await waitClose(c);
  await p.waitEnd();
  await within(closeNet(N), 'N.close() to fulfil while the peer has not ended its side');
  assert.equal(p.sock.writableEnded, false);
}));

test('TCP-CLOSE-2: O7 the listener stops accepting before close() returns', T, () => scoped(async (s) => {
  ids('O7', ['TCP-CLOSE-2']);
  const rec = new Rec();
  const N = await s.N(rec);
  const P = portOf(N);
  const q = closeNet(N);
  const p = new PlainPeer({ port: P });
  s.peers.push(p);
  await within(p.errored.promise, "the plain peer's 'error' (connection refused)");
  await within(q, 'close() to fulfil');
  await turn();
  assert.equal(rec.calls, 0, 'rec is never called');
}));

test('TCP-CLOSE-2: close() ends inbound and outbound connections locally, flushes what was sent, and a later call fulfils no earlier than the first', T, () => scoped(async (s) => {
  const sRec = new Rec();
  const S = await s.N(sRec, 'server');
  const cRec = new Rec();
  const C = await s.N(cRec, 'client');
  const out = await within(connect(C, S.location), 'connect');
  const plain = s.peer({ port: portOf(C) });
  await cRec.conn(1, "C's inbound connection");
  await plain.waitConnected();
  send(out, A);
  const order: number[] = [];
  const p1 = closeNet(C);
  const p2 = closeNet(C);
  void p1.then(() => order.push(1));
  void p2.then(() => order.push(2));
  await within(Promise.all([p1, p2]), 'both close() calls to fulfil');
  assert.equal(order[0], 1, 'the later call fulfils no earlier than the first');
  for (const c of cRec.conns) { assert.equal(c.closeInfos.length, 1); assert.deepEqual(c.closeInfos[0], { reason: 'local' }); }
  const sc = await sRec.conn(0);
  await waitOps(sc, 1);
  assert.deepEqual(sc.ops, [A], 'what was sent before close() is written');
  assert.deepEqual(await waitClose(sc), { reason: 'end' });
  await plain.waitEnd();
  await plain.waitClosed();
  cRec.assertClean();
}));

test('TCP-CLOSE-2: close() on a netlayer without connections fulfils, and close() never throws', T, async () => {
  const rec = new Rec();
  const n = await within(inUnit(() => listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, rec.handler)), 'listenTcp');
  let p: Promise<void> | null = null;
  assert.doesNotThrow(() => { p = closeNet(n); });
  assert.ok(p !== null);
  await within(p, 'close() to fulfil');
  await within(closeNet(n), 'close() again to fulfil');
});

test('TCP-CLOSE-3: P1 a process whose netlayers are closed exits by itself', T, async () => {
  ids('P1', ['TCP-CLOSE-2', 'TCP-CLOSE-3']);
  const child = fileURLToPath(new URL('./child-p1.ts', import.meta.url));
  const proc = spawn(process.execPath, [child], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let out = '';
  proc.stdout.on('data', (b: Buffer) => { out += b.toString(); });
  proc.stderr.on('data', (b: Buffer) => { out += b.toString(); });
  const exited = deferred<number | null>();
  proc.on('exit', (code) => exited.resolve(code));
  try {
    const code = await within(exited.promise, 'the P1 child process to exit by itself', 2 * WAIT_MS);
    assert.equal(code, 0, `P1 child exit code (output: ${out})`);
    assert.match(out, /p1-child-done/);
  } finally {
    if (!exited.settled() && proc.pid !== undefined) {
      try { process.kill(-proc.pid, 'SIGKILL'); } catch { /* already gone */ }
    }
  }
});

test('TCP-CLOSE-3: P2 the port of a closed netlayer is free again and no longer accepting', T, () => scoped(async (s) => {
  ids('P2', ['TCP-CLOSE-3']);
  const rec = new Rec();
  const first = await within(inUnit(() => listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, rec.handler)), 'listenTcp');
  const Q = portOf(first);
  const p = s.peer({ port: Q });
  await rec.conn(0);
  await p.waitConnected();
  await within(closeNet(first), 'close() to fulfil');
  assert.equal(await accepting(Q), false, 'the port is no longer accepting');
  const again = await s.N(new Rec(), 'd', { port: Q });
  assert.equal(portOf(again), Q);
}));

test('TCP-CONN-1: onConnection gets each connection once, open, before any other handler; handlers run outside calls into the unit', T, () => scoped(async (s) => {
  const seen: TcpConnection[] = [];
  const sRec = new Rec({ onConnection: (c) => { seen.push(c); } });
  const S = await s.N(sRec, 'server');
  const C = await s.N(new Rec(), 'client');
  const conns = [];
  for (let i = 0; i < 5; i++) conns.push(await within(connect(C, S.location), `connect ${i}`));
  for (const c of conns) { send(c, A); closeConn(c); }
  for (let i = 0; i < 5; i++) {
    const sc = await sRec.conn(i);
    await waitClose(sc);
    assert.deepEqual(sc.events, ['op', 'close']);
  }
  assert.equal(new Set(seen).size, 5);
  sRec.assertClean();
}));

test('TCP-CLOSE-2, TCP-DIAL-1: a netlayer closed by another one\'s handler refuses connect; handlers may call any netlayer', T, () => scoped(async (s) => {
  const S = await s.N(new Rec(), 'server');
  const other = await s.N(new Rec(), 'other');
  let closeP: Promise<void> | null = null;
  const cRec = new Rec({ onConnection: () => { closeP = closeNet(other); } });
  const C = await s.N(cRec, 'client');
  await within(connect(C, S.location), 'connect');
  assert.ok(closeP !== null);
  await within(closeP, "other's close() called from a handler to fulfil");
  assertTcpError(await rejection(connect(other, S.location), 'connect on the closed netlayer'), 'NETLAYER_CLOSED', 'closed netlayer');
}));
