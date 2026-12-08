// TCP-RES-2: the unit starts no timer (no connect, idle or close timeout).
// The spy must be imported before the unit.
import { unitTimerCalls } from './timer-spy.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  Rec, scoped, within, rejection, portOf, send, closeConn, connect, closeNet, A, B, fA, cat, ascii, waitOps, waitClose,
  freePort,
} from './harness.ts';
import { peerLocator } from '../../locators/index.ts';

test('TCP-RES-2: listening, dialling, sending, receiving, every kind of end and closing start no timer', { timeout: 120_000 }, () => scoped(async (s) => {
  const sRec = new Rec({
    onOp: (op, cr) => { if (op.type === 'op:gc-answers') closeConn(cr.conn); else send(cr.conn, B); },
    onFrameError: (_e, cr) => { send(cr.conn, A); },
  });
  const S = await s.N(sRec, 'server');
  const cRec = new Rec();
  const C = await s.N(cRec, 'client');
  // Outbound and inbound connections, a failed dial.
  const out = await within(connect(C, S.location), 'connect');
  send(out, A);
  const cc = await cRec.conn(0);
  await waitOps(cc, 1, "C's onOp(B)");
  assertCode(await rejection(connect(C, peerLocator('tcp-testing-only', 'd', [['host', '127.0.0.1'], ['port', String(await freePort())]])), 'a failed connect'), 'CONNECT_FAILED');
  // A frame error on a plain peer's connection, then a peer that keeps its side open.
  const p1 = s.peer({ port: portOf(S), allowHalfOpen: true });
  await p1.write(cat(fA, ascii('x')));
  await p1.waitEnd();
  // A local close whose peer has not ended its side (TCP-END-5 keeps the socket).
  const p2 = s.peer({ port: portOf(S), allowHalfOpen: true });
  await p2.write(ascii('22:<13\'op:gc-answers[3+]>'));
  await p2.waitEnd();
  // A truncated end.
  const p3 = s.peer({ port: portOf(S) });
  await p3.write(ascii('5:<'));
  p3.end();
  await p3.waitClosed();
  // An idle connection.
  const p4 = s.peer({ port: portOf(S) });
  await p4.waitConnected();
  await sRec.conn(4, 'the idle connection');
  for (let i = 0; i < 4; i++) {
    const cr = sRec.conns[i];
    if (cr !== undefined && i > 0 && i < 4) await waitClose(cr);
  }
  assert.deepEqual(unitTimerCalls, [], 'the unit started no timer while connections were open');
  await within(closeNet(S), 'S.close()');
  await within(closeNet(C), 'C.close()');
  assert.deepEqual(unitTimerCalls, [], 'the unit started no timer');
}));

function assertCode(e: unknown, code: string): void {
  assert.ok(typeof e === 'object' && e !== null && 'code' in e && e.code === code, `expected code ${code}`);
}
