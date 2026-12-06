// Kills cond-6223bedf and guard-b17fc2b8: "a list is a value for which Array.isArray is true" (node,
// Wire representations). A SyrupRecord or SyrupStruct object that also carries `length` and index
// properties is not a list, in any position, and must give MALFORMED_STRUCTURE.
// Unit under test: CRYPTO_UNIT (absolute path to gen/crypto/index.ts); defaults to the original unit.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const UNIT = process.env['CRYPTO_UNIT'] ??
  new URL('../../../../../gen/crypto/index.ts', import.meta.url).href;
const { publicKeyFromSyrup, signatureFromSyrup, CryptoError } = await import(UNIT);

const sym = (n: string): symbol => Symbol.for(n);
const q = new Uint8Array(32).fill(7);
const r = new Uint8Array(32).fill(1);
const s = new Uint8Array(32).fill(2);

/** A record-shaped (or struct-shaped) object that is array-like but not an array. */
function arrayLike(kind: 'record' | 'struct', items: readonly unknown[]): unknown {
  const o: Record<string | number, unknown> =
    kind === 'record' ? { kind, label: sym('x'), fields: [] } : { kind, entries: [] };
  o['length'] = items.length;
  items.forEach((v, i) => { o[i] = v; });
  return o;
}

function malformed(f: (v: unknown) => unknown, v: unknown, what: string): void {
  assert.throws(() => f(v), (e: unknown) => e instanceof CryptoError && e.code === 'MALFORMED_STRUCTURE', what);
}

test('CRYPTO-WIRE-2: an array-like record or struct in any list position is MALFORMED_STRUCTURE', () => {
  const C = [sym('curve'), sym('Ed25519')];
  const F = [sym('flags'), sym('eddsa')];
  const Q = [sym('q'), q];
  const E = [sym('ecc'), C, F, Q];
  assert.deepEqual(Array.from(publicKeyFromSyrup([sym('public-key'), E])), Array.from(q), 'precondition');
  for (const kind of ['record', 'struct'] as const) {
    malformed(publicKeyFromSyrup, arrayLike(kind, [sym('public-key'), E]), `${kind} top`);
    malformed(publicKeyFromSyrup, [sym('public-key'), arrayLike(kind, [sym('ecc'), C, F, Q])], `${kind} e`);
    malformed(publicKeyFromSyrup, [sym('public-key'), [sym('ecc'), arrayLike(kind, C), F, Q]], `${kind} e[1]`);
    malformed(publicKeyFromSyrup, [sym('public-key'), [sym('ecc'), C, arrayLike(kind, F), Q]], `${kind} e[2]`);
    malformed(publicKeyFromSyrup, [sym('public-key'), [sym('ecc'), C, F, arrayLike(kind, Q)]], `${kind} e[3]`);
  }
});

test('CRYPTO-WIRE-4: an array-like record or struct in any list position is MALFORMED_STRUCTURE', () => {
  const R = [sym('r'), r];
  const S = [sym('s'), s];
  assert.equal(signatureFromSyrup([sym('sig-val'), [sym('eddsa'), R, S]]).length, 64, 'precondition');
  for (const kind of ['record', 'struct'] as const) {
    malformed(signatureFromSyrup, arrayLike(kind, [sym('sig-val'), [sym('eddsa'), R, S]]), `${kind} top`);
    malformed(signatureFromSyrup, [sym('sig-val'), arrayLike(kind, [sym('eddsa'), R, S])], `${kind} e`);
    malformed(signatureFromSyrup, [sym('sig-val'), [sym('eddsa'), arrayLike(kind, R), S]], `${kind} e[1]`);
    malformed(signatureFromSyrup, [sym('sig-val'), [sym('eddsa'), R, arrayLike(kind, S)]], `${kind} e[2]`);
  }
});
