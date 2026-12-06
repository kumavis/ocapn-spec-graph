// MSG-REC-1, MSG-REC-2: every bytes(32) field of desc:handoff-give and desc:handoff-receive is exactly
// 32 bytes on decode: a 31-byte value is BAD_LENGTH (top level, nested in an envelope, and in a walk).
// Kills num-a5ac5afe (gifterSide accepts 31..32) and num-3e5f52fa (receivingSession accepts 31..32).
// Run with MESSAGES_UNIT=<absolute path to gen/messages/index.ts>.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

const unit = process.env['MESSAGES_UNIT'];
if (unit === undefined || unit === '') {
  throw new Error('set MESSAGES_UNIT to the absolute path of the messages unit index.ts under test');
}
const dir = path.dirname(unit);
const M = await import(unit);
const S = await import(path.join(dir, '../syrup/index.ts'));
const C = await import(path.join(dir, '../crypto/index.ts'));
const L = await import(path.join(dir, '../locators/index.ts'));

const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const kp = C.keyPairFromSeed(hex('0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20'));
const LOC_T = L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]);
const b = (n: number, v: number): Uint8Array => new Uint8Array(n).fill(v);

// Wire values built from MSG-REC-1's rows with the dependencies' contracts only.
function giveWire(session: Uint8Array, gifterSide: Uint8Array): unknown {
  return S.record(S.symbol('desc:handoff-give'),
    [C.publicKeyToSyrup(kp.publicKey), L.peerToSyrup(LOC_T), session, gifterSide, b(0, 0)]);
}
function envWire(signed: unknown): unknown {
  return S.record(S.symbol('desc:sig-envelope'), [signed, C.signatureToSyrup(b(64, 0x55))]);
}
function receiveWire(receivingSession: Uint8Array, receivingSide: Uint8Array): unknown {
  return S.record(S.symbol('desc:handoff-receive'),
    [receivingSession, receivingSide, 0n, envWire(giveWire(b(32, 0x11), b(32, 0x22)))]);
}
const isBadLength = (e: unknown): boolean => e instanceof M.MessageError && e.code === 'BAD_LENGTH';

test('MSG-REC-1, MSG-REC-2: 31-byte bytes(32) fields of handoff-give / handoff-receive are BAD_LENGTH on decode', () => {
  // the well-formed values decode
  assert.doesNotThrow(() => M.descFromSyrup(giveWire(b(32, 0x11), b(32, 0x22))));
  assert.doesNotThrow(() => M.descFromSyrup(receiveWire(b(32, 0x33), b(32, 0x44))));
  const cases: Array<[string, unknown]> = [
    ['give.session', giveWire(b(31, 0x11), b(32, 0x22))],
    ['give.gifterSide', giveWire(b(32, 0x11), b(31, 0x22))],
    ['receive.receivingSession', receiveWire(b(31, 0x33), b(32, 0x44))],
    ['receive.receivingSide', receiveWire(b(32, 0x33), b(31, 0x44))],
  ];
  for (const [name, w] of cases) {
    assert.throws(() => M.descFromSyrup(w), isBadLength, `${name} (top level)`);
    assert.throws(() => M.descFromSyrup(envWire(w)), isBadLength, `${name} (inside an envelope)`);
    assert.throws(() => M.collectDescriptors([w]), isBadLength, `${name} (in a walk)`);
  }
});
