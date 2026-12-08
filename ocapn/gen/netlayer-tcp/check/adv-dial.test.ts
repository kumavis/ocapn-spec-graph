// Gap-closing tests from adversarial review (hole netlayer-tcp-0008, mutation round 2026-12-08):
// connect (TCP-DIAL-1, TCP-DIAL-2, TCP-CLOSE-2). Ported from the reviewer's files under
// spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/: dial-boundaries, dial1-closed-opens-nothing,
// and the dialling tests of more-gaps. Kept apart from the blind checks until promoted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { listenTcp, TcpError, type TcpConnection, type ConnectionHandlers } from '../index.ts';
import { peerLocator, type PeerLocator, type HintEntry } from '../../locators/index.ts';
import { turn, within, portOf } from './harness.ts';

const L = (h: readonly HintEntry[]): PeerLocator => peerLocator('tcp-testing-only', 'd', h);
const handlers: ConnectionHandlers = { onOp: () => {}, onClose: () => {} };

/** The rejection value of `p`, or undefined when it fulfils. */
async function rejectionOf(p: Promise<unknown>): Promise<unknown> {
  try { await p; } catch (e) { return e; }
  return undefined;
}

// ---------- from dial-boundaries ----------

test('TCP-DIAL-1: port hint 65535 is in range: connect does not reject BAD_HINT', { timeout: 30_000 }, async () => {
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => handlers);
  try {
    const p = n.connect(L([['host', '127.0.0.1'], ['port', '65535']]));
    const e = await rejectionOf(p.then((c: TcpConnection) => { c.close(); }));
    if (e !== undefined) {
      assert.ok(e instanceof TcpError);
      assert.notEqual(e.code, 'BAD_HINT');
      assert.equal(e.code, 'CONNECT_FAILED');
    }
  } finally {
    // Bounded, and a timeout here is not a failure (as in the original).
    await within(n.close(), 'close() at the end of the test', 10_000).catch(() => undefined);
  }
});

test('TCP-DIAL-1: a port hint with a leading zero naming a listening port rejects BAD_HINT and opens no connection', { timeout: 30_000 }, async () => {
  let otherCalls = 0;
  const other = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'o' }, () => { otherCalls++; return handlers; });
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => handlers);
  let probe: net.Socket | null = null;
  try {
    const e = await rejectionOf(n.connect(L([['host', '127.0.0.1'], ['port', '0' + String(portOf(other))]])));
    assert.ok(e instanceof TcpError);
    assert.equal(e.code, 'BAD_HINT');
    probe = net.connect({ host: '127.0.0.1', port: portOf(other) });
    probe.on('error', () => {});
    for (let i = 0; i < 2000 && otherCalls === 0; i++) await turn();
    for (let i = 0; i < 20; i++) await turn();
    assert.equal(otherCalls, 1, 'only the probe connection reached the peer');
  } finally {
    probe?.destroy();
    void n.close();
    void other.close();
  }
});

test('TCP-DIAL-2, TCP-CLOSE-2: a host Node refuses at once rejects CONNECT_FAILED, and close() still fulfils', { timeout: 30_000 }, async () => {
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => handlers);
  const e = await rejectionOf(n.connect(L([['host', 'a\u0000b'], ['port', '80']])));
  assert.ok(e instanceof TcpError);
  assert.equal(e.code, 'CONNECT_FAILED');
  assert.ok(e.cause instanceof Error);
  assert.equal(await within(n.close().then(() => 'ok'), 'netlayer.close() to fulfil', 5_000), 'ok', 'netlayer.close() fulfils');
});

// ---------- from dial1-closed-opens-nothing ----------

test('TCP-DIAL-1: connect after close() opens no connection, even to a valid, listening peer', { timeout: 30_000 }, async () => {
  let otherCalls = 0;
  const other = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'other' }, () => {
    otherCalls++;
    return { onOp: () => {}, onClose: () => {} };
  });
  let nCalls = 0;
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'n' }, () => {
    nCalls++;
    return { onOp: () => {}, onClose: () => {} };
  });
  let probe2: net.Socket | null = null;
  try {
    await n.close();
    let err: unknown = null;
    try { await n.connect(other.location); } catch (e) { err = e; }
    assert.ok(err instanceof TcpError);
    assert.equal(err.code, 'NETLAYER_CLOSED');
    // A plain probe connection to `other`, made after the rejection; once it is handed to
    // other's onConnection, any connection the closed netlayer opened before it has been too.
    const port = portOf(other);
    probe2 = net.connect({ host: '127.0.0.1', port });
    probe2.on('error', () => {});
    for (let i = 0; i < 2000 && otherCalls === 0; i++) await turn();
    for (let i = 0; i < 20; i++) await turn();
    assert.equal(otherCalls, 1, 'only the probe connection reached the peer');
    assert.equal(nCalls, 0);
  } finally {
    probe2?.destroy();
    void other.close();
  }
});

// ---------- from more-gaps ----------

test('TCP-DIAL-1: a missing port hint is reported before an empty host hint (MISSING_HINT, not BAD_HINT)', { timeout: 30_000 }, async () => {
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => ({ onOp() {}, onClose() {} }));
  try {
    let e: unknown = null;
    try { await n.connect(L([['host', '']])); } catch (x) { e = x; }
    assert.ok(e instanceof TcpError);
    assert.equal(e.code, 'MISSING_HINT');
  } finally {
    await n.close();
  }
});

test('TCP-DIAL-2: connect dials the host hint, not a fixed address (127.0.0.2, where nothing listens, is refused)', { timeout: 30_000 }, async () => {
  let calls = 0;
  const n = await listenTcp({ host: '127.0.0.1', port: 0, designator: 'd' }, () => { calls++; return { onOp() {}, onClose() {} }; });
  try {
    let e: unknown = null;
    let c: TcpConnection | null = null;
    try { c = await within(n.connect(L([['host', '127.0.0.2'], ['port', String(portOf(n))]])), 'connect', 10_000); } catch (x) { e = x; }
    if (c !== null) c.close();
    assert.ok(e instanceof TcpError, `connect to 127.0.0.2 fulfilled or failed otherwise: ${String(e)}`);
    assert.equal(e.code, 'CONNECT_FAILED');
    assert.equal(calls, 0);
  } finally {
    void n.close();
  }
});
