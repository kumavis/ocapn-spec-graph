// Checks of the constants, TcpError, listenTcp and the location
// (TCP-CONST-1, TCP-ERR-1, TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1; tables L and LE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { TCP_TRANSPORT, TcpError, listenTcp, type TcpErrorCode, type TcpListenOptions } from '../index.ts';
import { peerLocator, formatUri, LocatorError } from '../../locators/index.ts';
import { ROWS, row, type VectorRow } from './vectors.ts';
import {
  Rec, scoped, within, rejection, assertTcpError, inUnit, portOf, freePort, accepting, closeNet, codeOf,
} from './harness.ts';
import { Prng, listenFault, randomListenArgs, type ListenArgs } from './model.ts';

const T = { timeout: 60_000 };
const CODES: readonly TcpErrorCode[] = [
  'BAD_LOCATION', 'WRONG_TRANSPORT', 'MISSING_HINT', 'BAD_HINT',
  'LISTEN_FAILED', 'CONNECT_FAILED', 'NETLAYER_CLOSED', 'CONNECTION_CLOSED',
];

test('TCP-CONST-1: TCP_TRANSPORT is the string tcp-testing-only', () => {
  assert.equal(TCP_TRANSPORT, 'tcp-testing-only');
});

test('TCP-ERR-1: new TcpError(code, message, cause) has the class, name, code, message and cause', () => {
  const causes: readonly unknown[] = [new Error('c'), 'str', 0, null, { x: 1 }];
  for (const code of CODES) {
    const e = new TcpError(code, `m-${code}`);
    assert.ok(e instanceof TcpError);
    assert.ok(e instanceof Error);
    assert.equal(e.name, 'TcpError');
    assert.equal(e.code, code);
    assert.equal(e.message, `m-${code}`);
    assert.equal(e.cause, undefined);
    for (const c of causes) {
      const f = new TcpError(code, '', c);
      assert.equal(f.cause, c);
      assert.equal(f.code, code);
      assert.equal(f.message, '');
      assert.equal(f.name, 'TcpError');
    }
    const u = new TcpError(code, 'u', undefined);
    assert.equal(u.cause, undefined);
  }
});

// ---------- Table L ----------

test('TCP-LOC-1: L1 location and its URI for a uuid designator', T, () => scoped(async (s) => {
  const r = row('L1');
  assert.deepEqual(r.ids, ['TCP-LOC-1']);
  const d = 'a2ef69ddd5f84840970612ff660f5058';
  const n = await s.N(new Rec(), d);
  const P = portOf(n);
  assert.ok(Number.isInteger(P) && P >= 1 && P <= 65535, `P is from 1 to 65535: ${P}`);
  assert.deepEqual(n.location, peerLocator('tcp-testing-only', d, [['host', '127.0.0.1'], ['port', String(P)]]));
  assert.equal(formatUri(n.location), `ocapn://${d}.tcp-testing-only?host=127.0.0.1&port=${P}`);
  assert.equal(n.location, n.location, 'the same object on every read');
  assert.ok(Object.isFrozen(n.location), 'location is frozen');
}));

test('TCP-LOC-1: L2 the host hint is the host as given (localhost)', T, () => scoped(async (s) => {
  const d = 'a2ef69ddd5f84840970612ff660f5058';
  const n = await s.N(new Rec(), d, { host: 'localhost' });
  const P = portOf(n);
  assert.equal(formatUri(n.location), `ocapn://${d}.tcp-testing-only?host=localhost&port=${P}`);
  assert.deepEqual(n.location, peerLocator('tcp-testing-only', d, [['host', 'localhost'], ['port', String(P)]]));
}));

test('TCP-LOC-1: L3 a given port is the port hint', T, () => scoped(async (s) => {
  const Q = await freePort();
  const n = await s.N(new Rec(), 'peer-1', { port: Q });
  assert.deepEqual(n.location, peerLocator('tcp-testing-only', 'peer-1', [['host', '127.0.0.1'], ['port', String(Q)]]));
  assert.equal(n.location, n.location);
}));

test('TCP-LISTEN-1: L4 listening on a port in use rejects LISTEN_FAILED with a Node Error cause', T, () => scoped(async (s) => {
  const Q = await freePort();
  await s.N(new Rec(), 'peer-1', { port: Q });
  const rec2 = new Rec();
  const e = await rejection(inUnit(() => listenTcp({ host: '127.0.0.1', port: Q, designator: 'x' }, rec2.handler)), 'L4 listenTcp to reject');
  const te = assertTcpError(e, 'LISTEN_FAILED', 'L4');
  assert.ok(te.cause instanceof Error, 'L4: cause instanceof Error');
}));

test('TCP-LISTEN-2, TCP-CONN-1: L5 a plain peer connection is handed to onConnection, inbound and open', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const p = s.peer({ port: portOf(n) });
  const c = await rec.conn(0);
  assert.equal(c.conn.outbound, false);
  assert.equal(c.conn.open, true);
  await p.waitConnected();
  assert.equal(rec.calls, 1);
  rec.assertClean();
}));

test('TCP-LISTEN-1, TCP-LOC-1: L6 port -0 is port 0', T, () => scoped(async (s) => {
  const n = await s.N(new Rec(), 'd', { port: -0 });
  const P = portOf(n);
  assert.ok(Number.isInteger(P) && P >= 1 && P <= 65535, `P is from 1 to 65535: ${P}`);
  assert.deepEqual(n.location, peerLocator('tcp-testing-only', 'd', [['host', '127.0.0.1'], ['port', String(P)]]));
}));

// ---------- Table LE ----------

const x1025 = 'x'.repeat(1025);
const LE_OPTIONS: Readonly<Record<string, Partial<TcpListenOptions>>> = {
  LE1: { port: -1 },
  LE2: { port: 65536 },
  LE3: { port: 1.5 },
  LE4: { host: '' },
  LE5: { frameOptions: { maxFrameBytes: 0 } },
  LE6: { designator: x1025 },
  LE7: { host: '\uD800' },
  LE8: { host: '192.0.2.1' },
  LE9: { port: -1, designator: x1025, frameOptions: { maxFrameBytes: 0 } },
  LE10: { host: '', designator: x1025 },
};

async function runLE(r: VectorRow): Promise<void> {
  const changed = LE_OPTIONS[r.id];
  assert.ok(changed !== undefined, `LE options encoded for ${r.id}`);
  const options: TcpListenOptions = { host: '127.0.0.1', port: 0, designator: 'd', ...changed };
  const outcome = r.cells['outcome'] ?? '';
  const rec = new Rec();
  let p: Promise<unknown>;
  try {
    p = inUnit(() => listenTcp(options, rec.handler));
  } catch (e) {
    assert.fail(`${r.id}: listenTcp threw synchronously (${String(e)}); it must reject`);
  }
  const e = await rejection(p.then(async (n) => {
    // A netlayer that should not exist: close it so the process can exit.
    if (typeof n === 'object' && n !== null && 'close' in n && typeof n.close === 'function') await n.close();
    return n;
  }), `${r.id} listenTcp to reject`);
  if (/rejects `RangeError`/.test(outcome)) {
    assert.ok(e instanceof RangeError, `${r.id}: expected RangeError, got ${String(e)}`);
    return;
  }
  const m = /rejects `TcpError` `([A-Z_]+)`/.exec(outcome);
  const code = CODES.find((c) => m !== null && c === m[1]);
  assert.ok(code !== undefined, `${r.id}: outcome cell names a TcpError code`);
  const te = assertTcpError(e, code, r.id);
  const cm = /`LocatorError` with code `([A-Z_]+)`/.exec(outcome);
  if (cm !== null) {
    assert.ok(te.cause instanceof LocatorError, `${r.id}: cause is a LocatorError`);
    assert.equal(te.cause.code, cm[1], `${r.id}: cause code`);
  }
}

const LE_ROWS = ROWS.filter((r) => r.table === 'LE#1');
const LE_PLAIN = LE_ROWS.filter((r) => r.ids.join(',') === 'TCP-LISTEN-1');
const LE_ERR = LE_ROWS.filter((r) => r.ids.join(',') === 'TCP-LISTEN-1,TCP-ERR-1');
if (LE_PLAIN.length + LE_ERR.length !== LE_ROWS.length || LE_ROWS.length !== 10) throw new Error('LE rows not all encoded');

for (const r of LE_PLAIN) {
  test(`TCP-LISTEN-1: ${r.id} ${r.cells['changed options'] ?? ''} -> ${r.cells['outcome'] ?? ''}`, T, () => runLE(r));
}
for (const r of LE_ERR) {
  test(`TCP-LISTEN-1, TCP-ERR-1: ${r.id} ${r.cells['changed options'] ?? ''} -> ${r.cells['outcome'] ?? ''}`, T, () => runLE(r));
}

test('TCP-LISTEN-1: nothing is bound when listenTcp rejects for a fault of steps 1 to 4', T, async () => {
  const Q = await freePort();
  const faults: ReadonlyArray<Partial<TcpListenOptions>> = [
    { host: '' },
    { frameOptions: { maxDepth: 1001 } },
    { designator: x1025 },
    { host: '\uD800' },
  ];
  for (const f of faults) {
    const rec = new Rec();
    const e = await rejection(inUnit(() => listenTcp({ host: '127.0.0.1', port: Q, designator: 'd', ...f }, rec.handler)), `listenTcp(${JSON.stringify(f)}) to reject`);
    assert.ok(e instanceof RangeError || e instanceof TcpError, `rejects RangeError or TcpError: ${String(e)}`);
    assert.equal(await accepting(Q), false, `port ${Q} is not accepting after the rejection (${JSON.stringify(f)})`);
  }
  // And the port can be bound: listenTcp left nothing behind on it.
  const srv = net.createServer();
  await within(new Promise<void>((res, rej) => { srv.once('error', rej); srv.listen(Q, '127.0.0.1', () => res()); }), `a server to listen on ${Q}`);
  await within(new Promise<void>((res) => srv.close(() => res())), 'the server to close');
});

test('TCP-LISTEN-1: property: rejections follow the first fault in order, per the reference model (seeded)', T, async () => {
  const r = new Prng(0x11573e);
  const seen = new Set<string>();
  for (let i = 0; i < 150; i++) {
    const args: ListenArgs = randomListenArgs(r);
    const expected = listenFault(args);
    seen.add(expected.kind);
    const rec = new Rec();
    const what = `case ${i}: listenTcp(${JSON.stringify({ ...args, host: args.host.slice(0, 20), designator: args.designator.slice(0, 20) })})`;
    const p = inUnit(() => listenTcp(args, rec.handler));
    if (expected.kind === 'none') {
      const n = await within(p, `${what} to fulfil`);
      const P = portOf(n);
      assert.deepEqual(n.location, peerLocator('tcp-testing-only', args.designator, [['host', args.host], ['port', String(P)]]), what);
      await within(closeNet(n), `${what}: close`);
      continue;
    }
    const e = await rejection(p, `${what} to reject`);
    if (expected.kind === 'RangeError') {
      assert.ok(e instanceof RangeError, `${what}: expected RangeError, got ${String(e)}`);
    } else {
      const te = assertTcpError(e, 'BAD_LOCATION', what);
      assert.ok(te.cause instanceof LocatorError, `${what}: cause is a LocatorError`);
      assert.equal(codeOf(te.cause), expected.causeCode, `${what}: cause code`);
    }
  }
  assert.deepEqual([...seen].sort(), ['BAD_LOCATION', 'RangeError', 'none'], 'the generator reached every outcome');
});

test('TCP-LISTEN-1: frame options are those of createFrameDecoder; valid ones are accepted', T, () => scoped(async (s) => {
  for (const fo of [{ maxFrameBytes: 1 }, { maxFrameBytes: 2 ** 30 }, { maxDepth: 0 }, { maxIntegerDigits: 100000 }, {}]) {
    await s.N(new Rec(), 'd', { frameOptions: fo });
  }
}));

test('TCP-LISTEN-2, TCP-RES-2: every connection is accepted, from any local source address, with no connection limit', T, () => scoped(async (s) => {
  const rec = new Rec();
  const n = await s.N(rec);
  const P = portOf(n);
  const count = 120;
  for (let i = 0; i < count; i++) s.peer({ port: P });
  // A connection from another loopback source address (Linux routes all of 127/8 to lo).
  const other = net.connect({ host: '127.0.0.1', port: P, localAddress: '127.0.0.2' });
  other.on('error', () => undefined);
  const otherOk = await within(new Promise<boolean>((res) => { other.once('connect', () => res(true)); other.once('error', () => res(false)); }), 'a connection from 127.0.0.2');
  const expected = otherOk ? count + 1 : count;
  await rec.conn(expected - 1, `${expected} connections handed to onConnection`);
  assert.equal(rec.calls, expected);
  for (const c of rec.conns) assert.equal(c.conn.open, true);
  other.destroy();
  rec.assertClean();
}));
