// CRYPTO-WIRE-4: e[1] must be headed by sym('r') and e[2] by sym('s'); duplicated tags are malformed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signatureFromSyrup, CryptoError } from '../index.ts';

const s = (n: string) => Symbol.for(n);
const a = new Uint8Array(32).fill(1);
const b = new Uint8Array(32).fill(2);
const malformed = (e: unknown) => e instanceof CryptoError && e.code === 'MALFORMED_STRUCTURE';

test('CRYPTO-WIRE-4: [s, ...] in the r position (or [r, ...] in the s position) is MALFORMED_STRUCTURE', () => {
  for (const [t1, t2] of [['s', 's'], ['r', 'r'], ['s', 'r'], ['q', 's'], ['r', 'q']]) {
    // narrow: deliberately ill-typed or reflective value for a negative test
    assert.throws(() => signatureFromSyrup([s('sig-val'), [s('eddsa'), [s(t1!), a], [s(t2!), b]]] as never), malformed, `${t1},${t2}`);
  }
});
