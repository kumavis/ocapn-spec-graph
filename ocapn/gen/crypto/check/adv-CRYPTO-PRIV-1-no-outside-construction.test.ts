// Gap: CRYPTO-PRIV-1 / Contract ("Only keyPairFromSeed and generateKeyPair create instances").
// Nothing checks that calling the exported class directly, after keys have been minted,
// cannot yield a key that sign / publicKeyOf accept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PrivateKey, keyPairFromSeed, sign, publicKeyOf } from '../index.ts';

test('CRYPTO-PRIV-1: new PrivateKey() (after keys were created) never yields a genuine key', () => {
  keyPairFromSeed(new Uint8Array(32).fill(5));
  let made: unknown;
  try {
    // narrow: deliberately ill-typed or reflective value for a negative test
    made = Reflect.construct(PrivateKey as unknown as new () => object, []);
  } catch (e) {
    assert.ok(e instanceof TypeError || e instanceof Error);
    return;
  }
  // narrow: deliberately ill-typed or reflective value for a negative test
  assert.throws(() => sign(made as PrivateKey, new Uint8Array(1)), TypeError);
  // narrow: deliberately ill-typed or reflective value for a negative test
  assert.throws(() => publicKeyOf(made as PrivateKey), TypeError);
});
