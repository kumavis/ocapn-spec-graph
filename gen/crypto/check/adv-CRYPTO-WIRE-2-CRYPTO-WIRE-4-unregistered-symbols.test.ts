// Gap: every symbol position of the two wire structures must be compared with `===` against
// Symbol.for(n). An unregistered Symbol(n) with the same description must be rejected.
// (The suite only checks this for 'public-key' at the top level; the fuzz rarely hits the others.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicKeyFromSyrup, signatureFromSyrup, CryptoError } from '../index.ts';

const s = (n: string) => Symbol.for(n);
const q = new Uint8Array(32).fill(7);
const r = new Uint8Array(32).fill(1);
const sb = new Uint8Array(32).fill(2);

function pk(names: string[], fake: number): unknown {
  const m = names.map((n, i) => (i === fake ? Symbol(n) : s(n)));
  return [m[0], [m[1], [m[2], m[3]], [m[4], m[5]], [m[6], q]]];
}
function sig(names: string[], fake: number): unknown {
  const m = names.map((n, i) => (i === fake ? Symbol(n) : s(n)));
  return [m[0], [m[1], [m[2], r], [m[3], sb]]];
}
const malformed = (e: unknown) => e instanceof CryptoError && e.code === 'MALFORMED_STRUCTURE';

test('CRYPTO-WIRE-2: an unregistered Symbol in any symbol position is MALFORMED_STRUCTURE', () => {
  const names = ['public-key', 'ecc', 'curve', 'Ed25519', 'flags', 'eddsa', 'q'];
  // narrow: deliberately ill-typed or reflective value for a negative test
  assert.deepEqual([...publicKeyFromSyrup(pk(names, -1) as never)], [...q]);
  // narrow: deliberately ill-typed or reflective value for a negative test
  for (let i = 0; i < names.length; i++) assert.throws(() => publicKeyFromSyrup(pk(names, i) as never), malformed, names[i]);
});

test('CRYPTO-WIRE-4: an unregistered Symbol in any symbol position is MALFORMED_STRUCTURE', () => {
  const names = ['sig-val', 'eddsa', 'r', 's'];
  // narrow: deliberately ill-typed or reflective value for a negative test
  assert.equal(signatureFromSyrup(sig(names, -1) as never).length, 64);
  // narrow: deliberately ill-typed or reflective value for a negative test
  for (let i = 0; i < names.length; i++) assert.throws(() => signatureFromSyrup(sig(names, i) as never), malformed, names[i]);
});
