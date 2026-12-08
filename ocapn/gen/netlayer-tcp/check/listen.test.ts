import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as net from 'node:net';
import { listenTcp, TcpError } from '../index.ts';
import type { TcpListenOptions, TcpNetlayer } from '../index.ts';
import { peerLocator, formatUri, LocatorError } from '../../locators/index.ts';
import type { FrameDecoderOptions } from '../../messages/index.ts';
import {
  makeRec, N, withScope, portOf, freePort, canBind, plainPeer, settle, within, hint,
} from './harness.ts';
import { rowsOf, rowsCiting, cell, expectedRejection } from './rows.ts';
import { listenModel, Prng } from './model.ts';

const D32 = 'a2ef69ddd5f84840970612ff660f5058';
const x1025 = 'x'.repeat(1025);

// ---------- L ----------

test('TCP-LOC-1: L1 location of a netlayer on port 0', async () => {
  await withScope(async (s) => {
    const nl = await N(s, makeRec(), D32);
    const P = portOf(nl);
    assert.ok(Number.isInteger(P) && P >= 1 && P <= 65535, `P = ${P}`);
    assert.deepEqual(nl.location, peerLocator('tcp-testing-only', D32, [['host', '127.0.0.1'], ['port', String(P)]]));
    assert.equal(formatUri(nl.location), `ocapn://${D32}.tcp-testing-only?host=127.0.0.1&port=${P}`);
  });
});

test('TCP-LOC-1: L2 the host hint is localhost as given', async () => {
  await withScope(async (s) => {
    const nl = await N(s, makeRec(), D32, { host: 'localhost' });
    const P = portOf(nl);
    assert.equal(formatUri(nl.location), `ocapn://${D32}.tcp-testing-only?host=localhost&port=${P}`);
  });
});

test('TCP-LOC-1: L3 a given port is the port hint', async () => {
  await withScope(async (s) => {
    const Q = await freePort();
    const nl = await N(s, makeRec(), 'peer-1', { port: Q });
    assert.deepEqual(nl.location, peerLocator('tcp-testing-only', 'peer-1', [['host', '127.0.0.1'], ['port', String(Q)]]));
  });
});

test('TCP-LISTEN-1: L4 listening on a port in use rejects LISTEN_FAILED with an Error cause', async () => {
  await withScope(async (s) => {
    const Q = await freePort();
    await N(s, makeRec(), 'peer-1', { port: Q });
    const rec2 = makeRec();
    const r = await settle(listenTcp({ host: '127.0.0.1', port: Q, designator: 'x' }, rec2.onConnection), 'L4 listenTcp');
    if (r.ok) s.netlayers.push(r.value);
    assert.equal(r.ok, false, 'listenTcp on a port in use must reject');
    if (!r.ok) {
      assert.ok(r.error instanceof TcpError, 'a TcpError');
      assert.equal(r.error.code, 'LISTEN_FAILED');
      assert.ok(r.error.cause instanceof Error, 'cause instanceof Error');
    }
  });
});

test('TCP-LISTEN-2, TCP-CONN-1: L5 a plain peer connecting gives one inbound open connection', async () => {
  await withScope(async (s) => {
    const seen: { outbound: boolean; open: boolean }[] = [];
    const rec = makeRec({ onConnection: (c) => { seen.push({ outbound: c.outbound, open: c.open }); } });
    const nl = await N(s, rec);
    await plainPeer(portOf(nl), s);
    await rec.conn(0);
    assert.equal(rec.calls.n, 1);
    assert.deepEqual(seen, [{ outbound: false, open: true }]);
  });
});

test('TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1: every row of tables L and LE has a check', () => {
  const done = new Set(['L1', 'L2', 'L3', 'L4', 'L5', ...rowsOf('LE').map((r) => r.id)]);
  for (const r of [...rowsOf('L'), ...rowsOf('LE')]) assert.ok(done.has(r.id), `row ${r.id} has a check`);
});

// ---------- LE ----------

interface LeInput { host?: string; port?: number; designator?: string; frameOptions?: FrameDecoderOptions }
const LE: Record<string, LeInput> = {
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

function leOptions(i: LeInput, port = 0): TcpListenOptions {
  const base = { host: i.host ?? '127.0.0.1', port: i.port ?? port, designator: i.designator ?? 'd' };
  return i.frameOptions === undefined ? base : { ...base, frameOptions: i.frameOptions };
}

async function checkRejection(id: string, options: TcpListenOptions, outcome: string): Promise<void> {
  const exp = expectedRejection(outcome);
  const rec = makeRec();
  let p: Promise<TcpNetlayer> | undefined;
  assert.doesNotThrow(() => { p = listenTcp(options, rec.onConnection); }, `${id}: listenTcp never throws`);
  assert.ok(p !== undefined);
  const r = await settle(p, `${id} listenTcp to settle`);
  if (r.ok) await within(r.value.close(), 'closing an unexpected netlayer');
  assert.equal(r.ok, false, `${id}: listenTcp must reject`);
  if (r.ok) return;
  if (exp.cls === 'RangeError') {
    assert.ok(r.error instanceof RangeError, `${id}: a RangeError, got ${String(r.error)}`);
    return;
  }
  assert.ok(r.error instanceof TcpError, `${id}: a TcpError, got ${String(r.error)}`);
  assert.equal(r.error.code, exp.code, `${id}: code`);
  if (exp.causeCode !== undefined) {
    assert.ok(r.error.cause instanceof LocatorError, `${id}: cause is a LocatorError`);
    assert.equal(r.error.cause.code, exp.causeCode, `${id}: cause code`);
  }
  if (exp.causeIsError || exp.code === 'LISTEN_FAILED') assert.ok(r.error.cause instanceof Error, `${id}: cause instanceof Error`);
}

for (const r of rowsCiting('LE', 'TCP-LISTEN-1')) {
  test(`TCP-LISTEN-1: LE vector ${r.id}`, async () => {
    const input = LE[r.id];
    assert.ok(input !== undefined, `row ${r.id} has an input`);
    await checkRejection(r.id, leOptions(input), cell(r, 'outcome'));
  });
}

for (const r of rowsCiting('LE', 'TCP-LISTEN-1, TCP-ERR-1')) {
  test(`TCP-LISTEN-1, TCP-ERR-1: LE vector ${r.id}`, async () => {
    const input = LE[r.id];
    assert.ok(input !== undefined, `row ${r.id} has an input`);
    await checkRejection(r.id, leOptions(input), cell(r, 'outcome'));
  });
}

test('TCP-LISTEN-1: every LE row is run by one of the loops above', () => {
  const run = new Set([...rowsCiting('LE', 'TCP-LISTEN-1'), ...rowsCiting('LE', 'TCP-LISTEN-1, TCP-ERR-1')].map((r) => r.id));
  for (const r of rowsOf('LE')) assert.ok(run.has(r.id), `LE row ${r.id}`);
});

test('TCP-LISTEN-1: nothing is bound when listenTcp rejects for a host, frame option or location fault', async () => {
  const faults: LeInput[] = [
    { host: '' }, { frameOptions: { maxFrameBytes: 0 } }, { frameOptions: { maxDepth: 1001 } },
    { designator: x1025 }, { host: '\uD800' }, { host: '', designator: x1025 },
  ];
  for (const f of faults) {
    const Q = await freePort();
    const rec = makeRec();
    const r = await settle(listenTcp(leOptions(f, Q), rec.onConnection), 'listenTcp to reject');
    if (r.ok) await within(r.value.close(), 'closing an unexpected netlayer');
    assert.equal(r.ok, false, `rejects for ${JSON.stringify(f)}`);
    assert.ok(await canBind(Q), `port ${Q} is still free after the rejection for ${JSON.stringify(f)}`);
  }
});

test('TCP-LISTEN-1: the order of faults follows the reference model on random options (seeded)', async () => {
  const r = new Prng(1);
  const ports = [0, 0, 0, 0, 0, 0, -1, 65536, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 70000.5, -0.5];
  const hosts = ['127.0.0.1', '127.0.0.1', '127.0.0.1', '', '\uD800'];
  const designators = ['d', 'peer-1', x1025, 'x'.repeat(1024)];
  const frames: (FrameDecoderOptions | undefined)[] = [
    undefined, {}, { maxFrameBytes: 10 }, { maxFrameBytes: 0 }, { maxDepth: 1001 }, { maxIntegerDigits: 0 },
    { maxFrameBytes: 2 ** 30 + 1 }, { maxFrameBytes: 2 ** 30 },
  ];
  let binds = 0;
  for (let i = 0; i < 150; i++) {
    const fo = r.pick(frames);
    const base = { host: r.pick(hosts), port: r.pick(ports), designator: r.pick(designators) };
    const options: TcpListenOptions = fo === undefined ? base : { ...base, frameOptions: fo };
    const want = listenModel(options);
    const rec = makeRec();
    const got = await settle(listenTcp(options, rec.onConnection), `listenTcp #${i}`);
    const what = `case #${i} ${JSON.stringify(options)}`;
    if (want.kind === 'bind') {
      assert.equal(got.ok, true, `${what}: fulfils`);
      if (got.ok) { binds++; await within(got.value.close(), 'netlayer.close()'); }
      continue;
    }
    if (got.ok) await within(got.value.close(), 'closing an unexpected netlayer');
    assert.equal(got.ok, false, `${what}: rejects`);
    if (got.ok) continue;
    if (want.kind === 'RangeError') {
      assert.ok(got.error instanceof RangeError, `${what}: RangeError, got ${String(got.error)}`);
    } else {
      assert.ok(got.error instanceof TcpError, `${what}: TcpError`);
      assert.equal(got.error.code, 'BAD_LOCATION', what);
      assert.ok(got.error.cause instanceof LocatorError, `${what}: LocatorError cause`);
      assert.equal(got.error.cause.code, want.causeCode, what);
    }
  }
  assert.ok(binds > 5, 'the generator reached valid options');
});

// ---------- TCP-LISTEN-2 ----------

test('TCP-LISTEN-2: every connection is accepted, whatever its source address, and the unit sends nothing first', async () => {
  await withScope(async (s) => {
    const rec = makeRec();
    const nl = await N(s, rec);
    const P = portOf(nl);
    const peers = [];
    for (let i = 0; i < 6; i++) peers.push(await plainPeer(P, s));
    // a source address other than 127.0.0.1 (Linux routes all of 127/8 to loopback)
    const other = net.connect({ host: '127.0.0.1', port: P, localAddress: '127.0.0.2' });
    other.on('error', () => undefined);
    await within(new Promise<void>((res) => { other.once('connect', () => { res(); }); }), 'a connection from 127.0.0.2');
    await rec.watch.until(() => rec.calls.n === 7, '7 onConnection calls');
    for (const c of rec.conns) assert.equal(c.conn.outbound, false);
    other.end();
    for (const p of peers) p.sock.end();
    for (const p of peers) await p.closed();
    for (const p of peers) assert.equal(p.bytes().length, 0, 'the unit wrote no byte');
    for (const c of rec.conns) assert.deepEqual(await within(c.closed, 'onClose'), { reason: 'end' });
    other.destroy();
  });
});

test('TCP-LOC-1: location is the same frozen object on every read, with exactly the host and port hints', async () => {
  await withScope(async (s) => {
    const nl = await N(s, makeRec(), 'peer-1');
    const a = nl.location;
    const b = nl.location;
    assert.equal(a, b);
    assert.ok(Object.isFrozen(a));
    const hints = a.hints;
    assert.ok(hints !== false);
    {
      assert.ok(Object.isFrozen(hints));
      assert.equal(hints.length, 2);
      for (const e of hints) assert.ok(Object.isFrozen(e));
    }
    assert.equal(hint(a, 'host'), '127.0.0.1');
    assert.match(hint(a, 'port') ?? '', /^[1-9][0-9]*$/);
  });
});

test('TCP-LOC-1: a port given as a number above 0 is its decimal form (several ports)', async () => {
  await withScope(async (s) => {
    for (let i = 0; i < 3; i++) {
      const Q = await freePort();
      const nl = await N(s, makeRec(), 'd', { port: Q });
      assert.equal(hint(nl.location, 'port'), String(Q));
      assert.equal(portOf(nl), Q);
    }
  });
});
