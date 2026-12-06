// Gap (hole crypto-0009): no check verifies a signature under a valid key that is one byte
// pattern away from the encodings CRYPTO-VER-2's byte test rejects: a key with
// A[31] & 0x7f = 0x7f and A[0] >= 0xed but A[1..30] not all 0xff, and a key 01 … 80 whose
// middle bytes are not all zero. Such keys are canonical encodings of prime-order points
// (keys of real seeds), so they are outside the byte test, and verify must return true for
// their own signatures. Ported from the mutation run of 2026-12-06.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, createPublicKey, sign as nodeSign } from 'node:crypto';
import { keyPairFromSeed, sign, verify, verifyValue, signValue, isValidPublicKey } from '../index.ts';
import { hex, toHex } from './helpers.ts';

const PKCS8_PREFIX = hex('302e020100300506032b657004220420');

/** RFC 8032 key derivation and signing, independently of the unit (node:crypto). */
function nodeKey(seed: Uint8Array): { pk: Uint8Array; sig: (m: Uint8Array) => Uint8Array } {
  const k = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: 'der', type: 'pkcs8' });
  const pk = new Uint8Array(createPublicKey(k).export({ format: 'der', type: 'spki' }).subarray(12));
  return { pk, sig: (m) => new Uint8Array(nodeSign(null, m, k)) };
}

// Found by searching seeds SHA-256("adv-crypto-<i>") with node:crypto.
const CASES = [
  // A[0] = f5 >= ed, A[31] = ff (& 7f = 7f), A[1..30] not all ff: y < p, canonical.
  { name: 'f5…ff', seed: '9db43c35361fe644f2692b342baf17907b83c6b785fd10c879506c1b3c6bc4d3',
    pk: 'f530ac13de3fdc759836bf45b014ae564034cd30141566739b2a64b783c4eaff' },
  // A = 01 … 80 with nonzero middle bytes: not the identity, canonical.
  { name: '01…80', seed: '2e4bb1f3ca33842576a30cf6488922dbfdcb581ae52346a2c98f4f41d8bb9c87',
    pk: '017535fb1a85d43e3d43f2eeba26fe87b74d344c076b97c056dd7cc554728a80' },
];

for (const c of CASES) {
  test(`CRYPTO-VER-1, CRYPTO-VER-5, CRYPTO-VER-2, CRYPTO-KEY-1, CRYPTO-PKV-2, CRYPTO-SIGN-1: a canonical prime-order key ${c.name} outside the byte test verifies its own signatures`, () => {
    const seed = hex(c.seed);
    const ref = nodeKey(seed);
    assert.equal(toHex(ref.pk), c.pk, 'precondition: node:crypto derives the expected key');
    const kp = keyPairFromSeed(seed);
    assert.equal(toHex(kp.publicKey), c.pk, 'CRYPTO-KEY-1');
    assert.equal(isValidPublicKey(kp.publicKey), true, 'CRYPTO-PKV-2');
    for (const m of [new Uint8Array(0), hex('72'), hex('00ff00ff')]) {
      const s = sign(kp.privateKey, m);
      assert.equal(toHex(s), toHex(ref.sig(m)), 'CRYPTO-SIGN-1');
      assert.equal(verify(kp.publicKey, m, s), true, `verify, message ${toHex(m)}`);
    }
    assert.equal(verifyValue(kp.publicKey, 'hello', signValue(kp.privateKey, 'hello')), true, 'verifyValue');
  });
}
