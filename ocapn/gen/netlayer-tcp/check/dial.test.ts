import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as net from 'node:net';
import { TcpError } from '../index.ts';
import type { TcpNetlayer, TcpConnection } from '../index.ts';
import { peerLocator, LocatorError } from '../../locators/index.ts';
import type { PeerLocator, Hints } from '../../locators/index.ts';
import {
  makeRec, N, withScope, portOf, freePort, settle, within, turns, A,
} from './harness.ts';
import type { Scope } from './harness.ts';
import { rowsOf, rowsCiting, cell, expectedRejection } from './rows.ts';
import { dialModel, randomPeer, Prng } from './model.ts';

const L = (h: Hints): PeerLocator => peerLocator('tcp-testing-only', 'd', h);

/** The peer of each D row whose peer is a plain value. */
const D: Record<string, () => PeerLocator> = {
  D1: () => peerLocator('onion', 'd', false),
  D2: () => peerLocator('TCP-testing-only', 'd', [['host', '127.0.0.1'], ['port', '1']]),
  D3: () => L(false),
  D4: () => L([]),
  D5: () => L([['port', '80']]),
  D6: () => L([['host', '127.0.0.1']]),
  D7: () => L([['host', ''], ['port', '80']]),
  D8: () => L([['host', '127.0.0.1'], ['port', '0']]),
  D9: () => L([['host', '127.0.0.1'], ['port', '65536']]),
  D10: () => L([['host', '127.0.0.1'], ['port', '080']]),
  D11: () => L([['host', '127.0.0.1'], ['port', '+80']]),
  D12: () => L([['host', '127.0.0.1'], ['port', ' 80']]),
  D13: () => L([['host', '127.0.0.1'], ['port', '']]),
  D14: () => L([['host', '127.0.0.1'], ['port', '8e1']]),
  D15: () => L([['host', '127.0.0.1'], ['port', '١']]),
  D16: () => peerLocator('onion', 'd', [['port', 'x']]),
  D17: () => L([['host', ''], ['port', 'x']]),
  D18: () => ({ kind: 'peer', transport: 'tcp.x', designator: 'd', hints: false }),
  D19: () => L([['port', 'x']]),
  D23: () => L([['Host', '127.0.0.1'], ['port', '80']]),
};

function checkError(id: string, error: unknown, outcome: string): void {
  const exp = expectedRejection(outcome);
  assert.ok(error instanceof TcpError, `${id}: a TcpError, got ${String(error)}`);
  assert.equal(error.code, exp.code, `${id}: code`);
  if (exp.causeCode !== undefined) {
    assert.ok(error.cause instanceof LocatorError, `${id}: cause is a LocatorError`);
    assert.equal(error.cause.code, exp.causeCode, `${id}: cause code`);
  }
  if (exp.causeIsError) assert.ok(error.cause instanceof Error, `${id}: cause instanceof Error`);
}

async function rejectsRow(s: Scope, id: string, outcome: string): Promise<void> {
  const make = D[id];
  assert.ok(make !== undefined, `row ${id} has a peer`);
  const rec = makeRec();
  const nl = await N(s, rec);
  let p: Promise<TcpConnection> | undefined;
  assert.doesNotThrow(() => { p = nl.connect(make()); }, `${id}: connect never throws`);
  assert.ok(p !== undefined);
  const r = await settle(p, `${id} connect to settle`);
  assert.equal(r.ok, false, `${id}: connect must reject`);
  if (!r.ok) checkError(id, r.error, outcome);
  await turns(3);
  assert.equal(rec.calls.n, 0, `${id}: no connection was made`);
}

for (const r of rowsCiting('D', 'TCP-DIAL-1')) {
  if (r.id === 'D21') continue;
  test(`TCP-DIAL-1: D vector ${r.id}`, async () => {
    await withScope(async (s) => { await rejectsRow(s, r.id, cell(r, 'outcome')); });
  });
}

for (const r of rowsCiting('D', 'TCP-DIAL-1, TCP-ERR-1')) {
  test(`TCP-DIAL-1, TCP-ERR-1: D vector ${r.id}`, async () => {
    await withScope(async (s) => { await rejectsRow(s, r.id, cell(r, 'outcome')); });
  });
}

test('TCP-DIAL-2, TCP-ERR-1: D20 a port with no listener rejects CONNECT_FAILED with an Error cause', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const Q = await freePort();
    const r = await settle(nl.connect(L([['host', '127.0.0.1'], ['port', String(Q)]])), 'D20 connect');
    assert.equal(r.ok, false);
    if (!r.ok) checkError('D20', r.error, cell(rowsCiting('D', 'TCP-DIAL-2, TCP-ERR-1')[0]!, 'outcome'));
    assert.equal(rec.calls.n, 0, 'onConnection is not called');
  });
});

test('TCP-DIAL-1: D21 connect after close rejects NETLAYER_CLOSED', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const other = await N(s, makeRec(), 'other');
    await within(nl.close(), 'N.close()');
    for (const peer of [other.location, nl.location, peerLocator('onion', 'd', false), L([])]) {
      const r = await settle(nl.connect(peer), 'D21 connect');
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.ok(r.error instanceof TcpError);
        assert.equal(r.error.code, 'NETLAYER_CLOSED');
      }
    }
    assert.equal(rec.calls.n, 0);
  });
});

test('TCP-DIAL-3: D22 close() while connect is opening abandons it with NETLAYER_CLOSED', async () => {
  await withScope(async (s) => {
    const recN = makeRec();
    const nl = await N(s, recN);
    const recM = makeRec();
    const M = await N(s, recM, 'm');
    const p = M.connect(nl.location);
    const closing = M.close();
    const r = await settle(p, 'D22 connect to settle');
    assert.equal(r.ok, false, 'connect rejects');
    if (!r.ok) {
      assert.ok(r.error instanceof TcpError);
      assert.equal(r.error.code, 'NETLAYER_CLOSED');
    }
    await within(closing, 'M.close()');
    // any inbound connection N accepted from the abandoned attempt ends
    for (const c of recN.conns) await within(c.closed, 'the abandoned connection to end at N');
    assert.equal(recM.calls.n, 0, 'M\'s rec was never called');
  });
});

test('TCP-DIAL-1: every D row has a check', () => {
  const done = new Set([...Object.keys(D), 'D20', 'D21', 'D22']);
  for (const r of rowsOf('D')) assert.ok(done.has(r.id), `row ${r.id}`);
});

test('TCP-ERR-1: WRONG_TRANSPORT, MISSING_HINT, BAD_HINT and NETLAYER_CLOSED errors have no cause', async () => {
  await withScope(async (s) => {
    const nl = await N(s, makeRec());
    for (const [peer, code] of [
      [D.D1!(), 'WRONG_TRANSPORT'], [D.D3!(), 'MISSING_HINT'], [D.D7!(), 'BAD_HINT'], [D.D9!(), 'BAD_HINT'],
    ] as const) {
      const r = await settle(nl.connect(peer), 'connect');
      assert.equal(r.ok, false);
      if (!r.ok) {
        assert.ok(r.error instanceof TcpError);
        assert.equal(r.error.code, code);
        assert.equal(r.error.cause, undefined);
      }
    }
    await within(nl.close(), 'close');
    const r = await settle(nl.connect(D.D1!()), 'connect');
    assert.ok(!r.ok && r.error instanceof TcpError && r.error.code === 'NETLAYER_CLOSED');
    if (!r.ok && r.error instanceof TcpError) assert.equal(r.error.cause, undefined);
  });
});

test('TCP-DIAL-1, TCP-DIAL-4: random locators reject as the reference model predicts and the others connect (seeded)', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const r = new Prng(7);
    let dialled = 0;
    const codes = new Set<string>();
    for (let i = 0; i < 150; i++) {
      const peer = randomPeer(r, P);
      const want = dialModel(peer, false);
      const got = await settle(nl.connect(peer), `connect #${i}`);
      const what = `case #${i} ${JSON.stringify(peer)}`;
      if (want === null) {
        assert.equal(got.ok, true, `${what}: connects`);
        if (got.ok) {
          dialled++;
          assert.equal(got.value.outbound, true);
          got.value.close();
        }
      } else {
        codes.add(want);
        assert.equal(got.ok, false, `${what}: rejects ${want}`);
        if (!got.ok) {
          assert.ok(got.error instanceof TcpError, `${what}: TcpError, got ${String(got.error)}`);
          assert.equal(got.error.code, want, what);
          if (want === 'BAD_LOCATION') assert.ok(got.error.cause instanceof LocatorError, `${what}: cause`);
        }
      }
    }
    assert.ok(dialled > 5, 'some locators were valid');
    assert.ok(codes.size >= 4, 'several codes were reached');
    // each valid connect made one outbound and one inbound connection, and no rejected one made any
    await rec.watch.until(() => rec.calls.n >= 2 * dialled, `${2 * dialled} onConnection calls`);
    await turns(5);
    assert.equal(rec.calls.outbound, dialled);
    assert.equal(rec.calls.n, 2 * dialled);
  });
});

test('TCP-DIAL-1: after close every random locator rejects NETLAYER_CLOSED first (seeded)', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    await within(nl.close(), 'close');
    const r = new Prng(8);
    for (let i = 0; i < 60; i++) {
      const peer = randomPeer(r, P);
      assert.equal(dialModel(peer, true), 'NETLAYER_CLOSED');
      const got = await settle(nl.connect(peer), 'connect');
      assert.ok(!got.ok && got.error instanceof TcpError && got.error.code === 'NETLAYER_CLOSED', `case #${i}`);
    }
    assert.equal(rec.calls.n, 0);
  });
});

// ---------- TCP-DIAL-2 ----------

test('TCP-DIAL-2: connect fulfils with the object given to onConnection, called after connect returned', async () => {
  await withScope(async (s) => {
    const S = await N(s, makeRec(), 'server');
    let inCall = false;
    let calledInside = false;
    const given: TcpConnection[] = [];
    const recC = makeRec({ onConnection: (c) => { if (inCall) calledInside = true; given.push(c); } });
    const C = await N(s, recC, 'client');
    inCall = true;
    const p = C.connect(S.location);
    inCall = false;
    const conn = await within(p, 'connect');
    assert.equal(calledInside, false, 'onConnection is not called synchronously inside connect');
    assert.equal(given.length, 1);
    assert.equal(given[0], conn);
    assert.equal(conn.outbound, true);
    assert.equal(conn.open, true);
  });
});

test('TCP-DIAL-2: the host hint is resolved by Node (a name)', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server', { host: 'localhost' });
    const C = await N(s, makeRec(), 'client');
    const conn = await within(C.connect(S.location), 'connect to localhost');
    assert.equal(conn.outbound, true);
    await recS.conn(0, 'the inbound connection at S');
  });
});

test('TCP-DIAL-2: the host hint may be an IPv6 literal', async (t) => {
  const probe = net.createServer();
  const ok = await within(new Promise<boolean>((r) => {
    probe.once('error', () => { r(false); });
    probe.listen(0, '::1', () => { r(true); });
  }), 'an IPv6 probe');
  if (ok) await new Promise<void>((r) => { probe.close(() => { r(); }); });
  if (!ok) { t.skip('no IPv6 loopback here'); return; }
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server', { host: '::1' });
    const C = await N(s, makeRec(), 'client');
    const conn = await within(C.connect(peerLocator('tcp-testing-only', 'server', [['host', '::1'], ['port', String(portOf(S))]])), 'connect to ::1');
    assert.equal(conn.outbound, true);
    await recS.conn(0);
  });
});

// ---------- TCP-DIAL-4 ----------

test('TCP-DIAL-4: every connect opens a new connection, also to the same peer and to the own location', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const recC = makeRec();
    const C: TcpNetlayer = await N(s, recC, 'client');
    const c1 = await within(C.connect(S.location), 'connect #1');
    const c2 = await within(C.connect(S.location), 'connect #2');
    assert.notEqual(c1, c2);
    await recS.watch.until(() => recS.calls.n === 2, 'two inbound connections at S');
    const self = await within(C.connect(C.location), 'connect to own location');
    assert.equal(self.outbound, true);
    await recC.watch.until(() => recC.calls.inbound === 1, 'the inbound half of the self connection');
    assert.equal(recC.calls.outbound, 3);
    // operations flow on the self connection
    self.send(A);
    const inbound = recC.conns.find((c) => !c.conn.outbound);
    assert.ok(inbound !== undefined);
    await recC.ops(inbound, 1);
    assert.deepEqual(inbound.ops, [A]);
  });
});

test('TCP-DIAL-4: other hints and the designator are not used', async () => {
  await withScope(async (s) => {
    const recS = makeRec();
    const S = await N(s, recS, 'server');
    const C = await N(s, makeRec(), 'client');
    const P = String(portOf(S));
    const peers = [
      peerLocator('tcp-testing-only', 'not-the-server', [['host', '127.0.0.1'], ['port', P]]),
      peerLocator('tcp-testing-only', 'server', [['host', '127.0.0.1'], ['port', P], ['extra', 'y'], ['hostname', 'nowhere.invalid']]),
      peerLocator('tcp-testing-only', '', [['port', P], ['zzz', ''], ['host', '127.0.0.1']]),
    ];
    for (const p of peers) {
      const conn = await within(C.connect(p), `connect to ${JSON.stringify(p)}`);
      assert.equal(conn.outbound, true);
    }
    await recS.watch.until(() => recS.calls.n === peers.length, `${peers.length} inbound connections at S`);
  });
});
