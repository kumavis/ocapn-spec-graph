// Gap-closing tests from adversarial review (hole netlayer-tcp-0008, mutation round 2026-12-08):
// the port boundaries of listenTcp (TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1). Ported from the
// reviewer's files listen1-port-65535 and listen2-port-1 under
// spec/holes/evidence/netlayer-tcp/mutation-2026-12-08/. Kept apart from the blind checks until promoted.
// These two bind fixed ports by design (65535, and 1 when the process may bind it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { listenTcp, TcpError, type TcpNetlayer } from '../index.ts';

const portHint = (n: TcpNetlayer): string | undefined => {
  const hints = n.location.hints;
  return hints === false ? undefined : hints.find((h) => h[0] === 'port')?.[1];
};

// ---------- from listen1-port-65535 ----------

test('TCP-LISTEN-1, TCP-LOC-1: port 65535 is accepted (no RangeError)', { timeout: 30_000 }, async () => {
  let n: TcpNetlayer | null = null;
  let err: unknown = null;
  try {
    n = await listenTcp({ host: '127.0.0.1', port: 65535, designator: 'd' }, () => ({ onOp() {}, onClose() {} }));
  } catch (e) {
    err = e;
  }
  try {
    if (n === null) {
      assert.ok(!(err instanceof RangeError), `rejected with a RangeError: ${String(err)}`);
      assert.ok(err instanceof TcpError && err.code === 'LISTEN_FAILED', String(err));
    } else {
      assert.equal(portHint(n), '65535');
    }
  } finally {
    if (n !== null) await n.close();
  }
});

// ---------- from listen2-port-1 ----------

test('TCP-LISTEN-2, TCP-LOC-1: listenTcp on port 1 listens on port 1', { timeout: 30_000 }, async (t) => {
  let calls = 0;
  let gotConn: () => void = () => undefined;
  const hasConn = new Promise<void>((r) => { gotConn = r; });
  let n: TcpNetlayer;
  try {
    n = await listenTcp({ host: '127.0.0.1', port: 1, designator: 'd' }, () => { calls++; gotConn(); return { onOp() {}, onClose() {} }; });
  } catch (e) {
    assert.ok(e instanceof TcpError && e.code === 'LISTEN_FAILED', String(e));
    t.skip('port 1 cannot be listened on here (no privilege, or in use)');
    return;
  }
  const peer = net.connect({ host: '127.0.0.1', port: 1 });
  const outcome = new Promise<string>((r) => { peer.on('error', () => r('refused')); void hasConn.then(() => r('accepted')); });
  try {
    assert.equal(portHint(n), '1');
    assert.equal(await outcome, 'accepted', 'a connection to 127.0.0.1:1 reaches onConnection');
    assert.equal(calls, 1);
  } finally {
    peer.destroy();
    await n.close();
  }
});
