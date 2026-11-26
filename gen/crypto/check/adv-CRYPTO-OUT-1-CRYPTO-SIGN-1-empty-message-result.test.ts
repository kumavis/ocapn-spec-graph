// Gap: the Results rule is checked for sign only on non-empty messages; the empty message
// (vector R1, explicitly allowed by CRYPTO-SIGN-1) must also give a plain, owned Uint8Array.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, sign, signValue } from '../index.ts';

function plainOwned(x: Uint8Array, len: number) {
  assert.equal(Object.getPrototypeOf(x), Uint8Array.prototype);
  assert.equal(x.byteOffset, 0);
  assert.equal(x.byteLength, x.buffer.byteLength);
  assert.equal(x.length, len);
}

test('CRYPTO-OUT-1, CRYPTO-SIGN-1: sign of the empty message (and of short messages) is a plain owned Uint8Array', () => {
  const k = keyPairFromSeed(new Uint8Array(32)).privateKey;
  for (let n = 0; n < 4; n++) plainOwned(sign(k, new Uint8Array(n)), 64);
  plainOwned(sign(k, Buffer.alloc(0)), 64);
  plainOwned(signValue(k, new Uint8Array(0)), 64);
});
