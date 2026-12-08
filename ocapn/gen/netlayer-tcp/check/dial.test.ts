// Checks of connect (TCP-DIAL-1 to TCP-DIAL-4; table D).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TcpError, type TcpErrorCode } from '../index.ts';
import { peerLocator, LocatorError, type PeerLocator, type Hints } from '../../locators/index.ts';
import { ROWS, row, type VectorRow } from './vectors.ts';
import {
  Rec, scoped, within, rejection, assertTcpError, portOf, freePort, connect, closeNet, closeConn, codeOf, turn,
} from './harness.ts';
import { Prng, dialFault, randomDialLocator } from './model.ts';

const T = { timeout: 60_000 };
const L = (h: Hints): PeerLocator => peerLocator('tcp-testing-only', 'd', h);
const CODES: readonly TcpErrorCode[] = [
  'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT',
  'LISTEN_FAILED', 'CONNECT_FAILED', 'NETLAYER_CLOSED', 'CONNECTION_CLOSED',
];

const D_PEERS: Readonly<Record<string, () => PeerLocator>> = {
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

function expectedCode(r: VectorRow): TcpErrorCode {
  const m = /^rejects `([A-Z_]+)`/.exec(r.cells['outcome'] ?? '');
  const code = CODES.find((c) => m !== null && c === m[1]);
  assert.ok(code !== undefined, `${r.id}: the outcome cell names a code`);
  return code;
}

async function runD(r: VectorRow): Promise<void> {
  const mk = D_PEERS[r.id];
  assert.ok(mk !== undefined, `locator encoded for ${r.id}`);
  const code = expectedCode(r);
  await scoped(async (s) => {
    const rec = new Rec();
    const n = await s.N(rec);
    let p: Promise<unknown>;
    try {
      p = connect(n, mk());
    } catch (e) {
      assert.fail(`${r.id}: connect threw synchronously (${String(e)}); it must reject`);
    }
    const e = await rejection(p, `${r.id} connect to reject`);
    const te = assertTcpError(e, code, r.id);
    if (code === 'BAD_LOCATION') {
      assert.ok(te.cause instanceof LocatorError, `${r.id}: cause is a LocatorError`);
      const cm = /\(`([A-Z_]+)`\)/.exec(r.cells['outcome'] ?? '');
      if (cm !== null) assert.equal(te.cause.code, cm[1], `${r.id}: cause code`);
    } else {
      assert.equal(te.cause, undefined, `${r.id}: a ${code} error has no cause`);
    }
    // Without opening a connection: nothing reached our own listener either.
    await turn();
    assert.equal(rec.calls, 0, `${r.id}: no connection was made`);
  });
}

const D_ROWS = ROWS.filter((r) => r.table === 'D#1');
const D_PLAIN = D_ROWS.filter((r) => r.ids.join(',') === 'TCP-DIAL-1' && D_PEERS[r.id] !== undefined);
const D_LOC = D_ROWS.filter((r) => r.ids.join(',') === 'TCP-DIAL-1,TCP-ERR-1' && D_PEERS[r.id] !== undefined);
const D_SPECIAL = ['D20', 'D21', 'D22'];
if (D_PLAIN.length + D_LOC.length + D_SPECIAL.length !== D_ROWS.length || D_ROWS.length !== 23) throw new Error('D rows not all encoded');

for (const r of D_PLAIN) {
  test(`TCP-DIAL-1: ${r.id} ${r.cells['peer'] ?? ''} -> ${r.cells['outcome'] ?? ''}`, T, () => runD(r));
}
for (const r of D_LOC) {
  test(`TCP-DIAL-1, TCP-ERR-1: ${r.id} ${r.cells['peer'] ?? ''} -> ${r.cells['outcome'] ?? ''}`, T, () => runD(r));
}

test('TCP-DIAL-2, TCP-ERR-1: D20 a port nothing listens on rejects CONNECT_FAILED with a Node Error cause', T, () => scoped(async (s) => {
  assert.deepEqual(row('D20').ids, ['TCP-DIAL-2', 'TCP-ERR-1']);
  const rec = new Rec();
  const n = await s.N(rec);
  const Q = await freePort();
  const e = await rejection(connect(n, L([['host', '127.0.0.1'], ['port', String(Q)]])), 'D20 connect to reject');
  const te = assertTcpError(e, 'CONNECT_FAILED', 'D20');
  assert.ok(te.cause instanceof Error, 'D20: cause instanceof Error');
  await turn();
  assert.equal(rec.calls, 0, 'D20: onConnection is not called');
}));

test('TCP-DIAL-1: D21 connect after close() rejects NETLAYER_CLOSED, before any locator fault', T, () => scoped(async (s) => {
  const rec = new Rec();
  const other = await s.N(new Rec(), 'other');
  const n = await s.N(rec);
  const loc = n.location;
  await within(closeNet(n), 'close() to fulfil');
  const peers: readonly PeerLocator[] = [
    loc,
    other.location,
    peerLocator('onion', 'd', false),
    { kind: 'peer', transport: 'tcp.x', designator: 'd', hints: false },
    L([['host', ''], ['port', 'x']]),
  ];
  for (const p of peers) {
    const e = await rejection(connect(n, p), 'D21 connect to reject');
    assertTcpError(e, 'NETLAYER_CLOSED', 'D21');
    assert.equal(e instanceof TcpError ? e.cause : 'x', undefined, 'D21: no cause');
  }
  assert.equal(rec.calls, 0);
}));

test('TCP-DIAL-3: D22 close() in the same synchronous code as connect abandons it with NETLAYER_CLOSED', T, () => scoped(async (s) => {
  const nRec = new Rec();
  const n = await s.N(nRec, 'n');
  const mRec = new Rec();
  const m = await s.N(mRec, 'm');
  const p = connect(m, n.location);
  const c = closeNet(m);
  const e = await rejection(p, 'D22 connect to reject');
  assertTcpError(e, 'NETLAYER_CLOSED', 'D22');
  await within(c, "M's close() to fulfil");
  assert.equal(mRec.calls, 0, "D22: M's rec was never called");
  // Whatever N may have accepted ends (the abandoned socket is destroyed).
  for (const cr of nRec.conns) await within(cr.closed, "N's side of the abandoned attempt to end");
}));

test('TCP-DIAL-3: close() while several connects are opening abandons them all', T, () => scoped(async (s) => {
  const n = await s.N(new Rec(), 'n');
  const mRec = new Rec();
  const m = await s.N(mRec, 'm');
  const ps = [connect(m, n.location), connect(m, n.location), connect(m, m.location)];
  const c = closeNet(m);
  for (const p of ps) assertTcpError(await rejection(p, 'connect to reject'), 'NETLAYER_CLOSED', 'abandoned connect');
  await within(c, 'close() to fulfil');
  assert.equal(mRec.calls, 0);
}));

test('TCP-DIAL-2, TCP-DIAL-4: every connect opens a new connection, to the same peer and to the own location; other hints and the designator are not used', T, () => scoped(async (s) => {
  const sRec = new Rec();
  const S = await s.N(sRec, 'server');
  const cRec = new Rec();
  const C = await s.N(cRec, 'client');
  const P = String(portOf(S));
  const c1 = await within(connect(C, S.location), 'first connect');
  const c2 = await within(connect(C, S.location), 'second connect to the same peer');
  const c3 = await within(connect(C, peerLocator('tcp-testing-only', 'someone-else', [['via', 'x'], ['port', P], ['host', '127.0.0.1'], ['HOST', '']])), 'connect with other hints and designator');
  const c4 = await within(connect(C, C.location), 'connect to the own location');
  assert.notEqual(c1, c2);
  assert.notEqual(c2, c3);
  for (const c of [c1, c2, c3, c4]) { assert.equal(c.outbound, true); assert.equal(c.open, true); }
  await sRec.conn(2, "S's third inbound connection");
  // C has 4 outbound connections and 1 inbound (from itself).
  await cRec.conn(4, "C's inbound connection from itself");
  assert.equal(cRec.conns.filter((x) => x.conn.outbound).length, 4);
  assert.equal(cRec.conns.filter((x) => !x.conn.outbound).length, 1);
  assert.equal(sRec.calls, 3);
  for (const c of [c1, c2, c3, c4]) closeConn(c);
  sRec.assertClean();
  cRec.assertClean();
}));

test('TCP-DIAL-2: localhost and IPv4 literal hosts are resolved by Node', T, () => scoped(async (s) => {
  const sRec = new Rec();
  const S = await s.N(sRec, 'server', { host: '127.0.0.1' });
  const C = await s.N(new Rec(), 'client');
  const P = String(portOf(S));
  const c = await within(connect(C, L([['host', '127.0.0.1'], ['port', P]])), 'connect to 127.0.0.1');
  assert.equal(c.outbound, true);
  await sRec.conn(0);
}));

test('TCP-DIAL-1, TCP-DIAL-2, TCP-ERR-1: property: connect rejects with the first fault per the reference model, else connects (seeded)', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const P = portOf(n);
  const r = new Prng(0xd1a1);
  const seen = new Set<string>();
  let ok = 0;
  for (let i = 0; i < 300; i++) {
    const peer = randomDialLocator(r, P);
    const expected = dialFault(peer);
    seen.add(String(expected.code));
    const what = `case ${i}: connect(${JSON.stringify(peer).slice(0, 200)})`;
    const p = connect(n, peer);
    if (expected.code === null) {
      const c = await within(p, `${what} to fulfil`);
      assert.equal(c.outbound, true, what);
      closeConn(c);
      ok++;
      continue;
    }
    const e = await rejection(p, `${what} to reject`);
    const te = assertTcpError(e, expected.code, what);
    if (expected.code === 'BAD_LOCATION') {
      assert.ok(te.cause instanceof LocatorError, `${what}: cause is a LocatorError`);
      assert.equal(codeOf(te.cause), expected.causeCode, `${what}: cause code`);
    }
  }
  for (const c of ['null', 'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT']) assert.ok(seen.has(c), `the generator reached ${c}`);
  // Each successful connect made exactly one outbound and one inbound connection here.
  await rec.conn(2 * ok - 1, `${2 * ok} connections (outbound and inbound) for ${ok} successful connects`);
  assert.equal(rec.conns.filter((x) => x.conn.outbound).length, ok);
}));
