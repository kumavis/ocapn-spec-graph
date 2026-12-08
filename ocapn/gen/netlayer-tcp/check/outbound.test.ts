import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { listenTcp, TcpError } from '../index.ts';
import type { TcpConnection } from '../index.ts';
import {
  makeRec, N, withScope, portOf, plainPeer, within, settle, turns, refused, canBind,
  A, B, fA, hex,
} from './harness.ts';
import { rowsOf } from './rows.ts';

test('TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1, TCP-RECV-1: O1 an outbound connection exchanges operations both ways', async () => {
  await withScope(async (s) => {
    const recS = makeRec({ onOp: (op, r) => { if (op.type === 'op:abort') r.conn.send(B); } });
    const S = await N(s, recS, 'server');
    let fulfilled = false;
    const seenBeforeFulfil: TcpConnection[] = [];
    const recC = makeRec({ onConnection: (c) => { if (!fulfilled) seenBeforeFulfil.push(c); } });
    const C = await N(s, recC, 'client');
    const conn = await within(C.connect(S.location), 'connect');
    fulfilled = true;
    assert.equal(seenBeforeFulfil.length, 1);
    assert.equal(seenBeforeFulfil[0], conn, 'C\'s rec was called with conn before connect fulfilled');
    assert.equal(conn.outbound, true);
    conn.send(A);
    const sConn = await recS.conn(0);
    assert.equal(sConn.conn.outbound, false);
    await recS.ops(sConn, 1);
    const cConn = await recC.conn(0);
    await recC.ops(cConn, 1);
    assert.deepEqual(sConn.ops, [A]);
    assert.deepEqual(cConn.ops, [B]);
  });
});

test('TCP-CLOSE-2, TCP-CLOSE-3, TCP-END-1: O2 closing a netlayer closes all its connections', async () => {
  await withScope(async (s) => {
    const recS = makeRec({ onOp: (op, r) => { if (op.type === 'op:abort') r.conn.send(B); } });
    const S = await N(s, recS, 'server');
    const recC = makeRec();
    const C = await N(s, recC, 'client');
    const conn = await within(C.connect(S.location), 'connect');
    conn.send(A);
    const cConn = await recC.conn(0);
    await recC.ops(cConn, 1);
    const peer = await plainPeer(portOf(S), s);
    await recS.watch.until(() => recS.conns.length === 2, 'both connections at S');
    await within(S.close(), 'S.close()');
    assert.equal(recS.conns.length, 2);
    for (const c of recS.conns) assert.deepEqual(c.closes, [{ reason: 'local' }], 'S\'s onClose was called when close fulfilled');
    await peer.closed();
    assert.deepEqual(await within(cConn.closed, 'C\'s onClose'), { reason: 'end' });
    const r = await settle(C.connect(S.location), 'connect to a closed netlayer');
    assert.ok(!r.ok && r.error instanceof TcpError && r.error.code === 'CONNECT_FAILED', 'connect rejects CONNECT_FAILED');
    await within(S.close(), 'a second S.close()');
  });
});

test('TCP-CONN-2: O3 an outbound onConnection that throws rejects connect with the thrown value', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const E = { thrown: 'E' };
    let calls = 0;
    const recC = makeRec({ onConnection: () => { calls++; throw E; } });
    const C = await N(s, recC, 'client');
    const r = await settle(C.connect(S.location), 'connect');
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.error, E, 'rejects with E itself');
    assert.equal(calls, 1);
    assert.equal(recC.conns.length, 0);
    const sc = await recS.conn(0);
    const info = await within(sc.closed, 'S\'s connection to end');
    assert.ok(info.reason === 'end' || info.reason === 'socket-error', `end or socket-error, got ${info.reason}`);
  });
});

test('TCP-CONN-2: O4 an inbound onConnection that throws destroys the connection', async () => {
  await withScope(async (s) => {
    const recS = makeRec({ onConnection: () => { throw new Error('no'); } });
    const S = await N(s, recS, 'server');
    const peer = await plainPeer(portOf(S), s);
    peer.sock.write(fA);
    await peer.closed();
    assert.equal(recS.calls.n, 1);
    // the netlayer keeps listening
    const peer2 = await plainPeer(portOf(S), s);
    await recS.watch.until(() => recS.calls.n === 2, 'a second onConnection call');
    peer2.sock.destroy();
  });
});

test('TCP-CONN-1, TCP-SEND-1, TCP-CLOSE-2: O5 send from inside onConnection, then close the netlayer', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const recC = makeRec({ onConnection: (c) => { c.send(A); } });
    const C = await N(s, recC, 'client');
    await within(C.connect(S.location), 'connect');
    await within(C.close(), 'C.close()');
    const sc = await recS.conn(0);
    assert.deepEqual(await within(sc.closed, 'S\'s onClose'), { reason: 'end' });
    assert.deepEqual(sc.ops, [A]);
  });
});

function runChild(mode: string): Promise<{ code: number | null; out: string; err: string }> {
  const file = fileURLToPath(new URL('./child.ts', import.meta.url));
  const child = spawn(process.execPath, [file, mode], { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  let err = '';
  child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
  child.stderr.on('data', (d: Buffer) => { err += d.toString(); });
  const done = new Promise<{ code: number | null; out: string; err: string }>((res) => {
    child.on('exit', (code) => { res({ code, out, err }); });
  });
  return within(done, `the child process (${mode}) to exit by itself`, 20_000).catch((e: unknown) => {
    child.kill('SIGKILL');
    throw e;
  });
}

test('TCP-CLOSE-2, TCP-CLOSE-3: P1 a process whose netlayers are closed exits by itself', async () => {
  const r = await runChild('p1');
  assert.equal(r.code, 0, `child exit code (stderr: ${r.err})`);
  assert.match(r.out, /p1 done/);
});

test('TCP-CLOSE-3: P2 the port of a closed netlayer is free again', async () => {
  await withScope(async (s) => {
    const nl = await N(s, makeRec());
    const Q = portOf(nl);
    const peer = await plainPeer(Q, s);
    await within(nl.close(), 'close');
    await peer.closed();
    assert.ok(await refused(Q), 'the port no longer accepts');
    const again = await within(listenTcp({ host: '127.0.0.1', port: Q, designator: 'd' }, makeRec().onConnection), 'listen on the same port');
    s.netlayers.push(again);
    assert.equal(portOf(again), Q);
  });
});

test('TCP-CLOSE-2, TCP-CLOSE-3: every O and P row has a check', () => {
  const done = new Set(['O1', 'O2', 'O3', 'O4', 'O5', 'P1', 'P2']);
  for (const r of rowsOf('O')) assert.ok(done.has(r.id), `row ${r.id}`);
});

// ---------- TCP-CLOSE-2 ----------

test('TCP-CLOSE-2: close stops accepting before it returns', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const closing = nl.close();
    // a connection attempted after close() returned is not handed to onConnection
    // (whether the attempt is refused or accepted and dropped by the OS is not asserted)
    await refused(P);
    await within(closing, 'close');
    await turns(3);
    assert.equal(rec.calls.n, 0);
    assert.ok(await canBind(P), 'the port is free after close fulfilled');
  });
});

test('TCP-CLOSE-2: close() calls close() on every open connection, inbound and outbound, and fulfils after every onClose', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const recC = makeRec();
    const C = await N(s, recC, 'client');
    await within(C.connect(S.location), 'connect #1');
    await within(C.connect(S.location), 'connect #2');
    await within(C.connect(C.location), 'connect to self');
    const peer = await plainPeer(portOf(C), s);
    await recC.watch.until(() => recC.conns.length === 5, '5 connections at C');
    await recS.watch.until(() => recS.conns.length === 2, '2 connections at S');
    for (const c of recC.conns) c.conn.send(A);
    const closing = recC.during('netlayer.close', () => C.close());
    for (const c of recC.conns) assert.equal(c.conn.open, false, 'connections are closed when close returns');
    await within(closing, 'C.close()');
    for (const c of recC.conns) {
      assert.deepEqual(c.closes, [{ reason: 'local' }]);
      assert.deepEqual(c.insideAtClose, [null], 'onClose is not called inside netlayer.close');
    }
    // the queued frames were flushed before end of stream (TCP-END-3 via close())
    await peer.ended();
    assert.equal(hex(peer.bytes()), hex(fA));
    for (const c of recS.conns) {
      assert.deepEqual(await within(c.closed, 'S\'s onClose'), { reason: 'end' });
      assert.deepEqual(c.ops, [A]);
    }
  });
});

test('TCP-CLOSE-2: a later close() starts nothing new and fulfils no earlier than the first', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    await plainPeer(portOf(nl), s);
    await rec.conn(0);
    const order: string[] = [];
    const first = nl.close().then(() => { order.push('first'); });
    const second = nl.close().then(() => { order.push('second'); });
    await within(Promise.all([first, second]), 'both close() calls');
    assert.deepEqual(order, ['first', 'second']);
    await within(nl.close(), 'a third close()');
    assert.equal(rec.conns[0]!.closes.length, 1);
  });
});

test('TCP-CLOSE-2: close() abandons several connects in progress', async () => {
  await withScope(async (s) => {
    const S = await N(s, makeRec(), 'server');
    const recM = makeRec();
    const M = await N(s, recM, 'm');
    const ps = [M.connect(S.location), M.connect(S.location), M.connect(M.location)];
    const closing = M.close();
    for (const p of ps) {
      const r = await settle(p, 'connect');
      assert.ok(!r.ok && r.error instanceof TcpError && r.error.code === 'NETLAYER_CLOSED');
    }
    await within(closing, 'M.close()');
    assert.equal(recM.calls.n, 0);
  });
});

test('TCP-CLOSE-2: TcpNetlayer.close and TcpConnection.close never throw, also when called from handlers', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const recC = makeRec({ onOp: (_o, r) => { r.conn.close(); void C.close(); r.conn.close(); } });
    const C = await N(s, recC, 'client');
    const conn = await within(S.connect(C.location), 'connect');
    conn.send(A);
    const cc = await recC.conn(0);
    assert.deepEqual(await within(cc.closed, 'onClose'), { reason: 'local' });
    await within(C.close(), 'C.close()');
    assert.doesNotThrow(() => { conn.close(); conn.close(); });
  });
});
