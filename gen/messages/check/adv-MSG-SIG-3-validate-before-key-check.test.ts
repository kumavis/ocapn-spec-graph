// MSG-SIG-3: verifyStartSession validates op as opToSyrup does (throwing its MessageError) BEFORE
// the isValidPublicKey check: an op with a small-order key AND an invalid field throws, it does
// not return false. Kills V03.
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';
import * as C from '../../crypto/index.ts';
import * as L from '../../locators/index.ts';

const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const A = hex('0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20');
const LOC_T = L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]);
const IDENTITY = hex('01' + '00'.repeat(31)); // small-order point: isValidPublicKey false

test('MSG-SIG-3: a small-order key does not hide a validation error', () => {
  const op = M.buildStartSession(C.keyPairFromSeed(A).privateKey, LOC_T);
  assert.equal(C.isValidPublicKey(IDENTITY), false);
  assert.equal(M.verifyStartSession({ ...op, sessionPubkey: IDENTITY }), false);
  const bad = (code: string) => (e: unknown) => e instanceof M.MessageError && e.code === code;
  assert.throws(() => M.verifyStartSession({ ...op, sessionPubkey: IDENTITY, captpVersion: '1.1' }), bad('UNSUPPORTED_VERSION'));
  assert.throws(() => M.verifyStartSession({ ...op, sessionPubkey: IDENTITY, acceptableLocationSig: hex('00') }), bad('BAD_LENGTH'));
  assert.throws(() => M.verifyStartSession({ ...op, sessionPubkey: IDENTITY, acceptableLocation: { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] } }), bad('BAD_LOCATOR'));
});
