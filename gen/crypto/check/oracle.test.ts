// Self-checks of the independent oracle against the spec tables, so that the
// oracle comparisons in verify.test.ts rest on a checked oracle. These do not
// call the unit except where named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hex, toHex, Prng } from './util.ts';
import { R, N, PTABLE, T8, I, N_PLATFORM_TRUE } from './vectors.ts';
import {
  oracleVerify,
  oracleVerifyCofactored,
  oracleSign,
  expandSeed,
  nonCanonicalKeys,
  decodePoint,
  encodePoint,
  isNonCanonicalKeyByteTest,
  smallOrderEncodings,
  P,
  L,
  D,
} from './ed25519-oracle.ts';

test('CRYPTO-VER-1: oracle self-check: notation constants p, L, d', () => {
  assert.equal(P, 2n ** 255n - 19n);
  assert.equal(L, 2n ** 252n + 27742317777372353535851937790883648493n);
  assert.equal((D * 121666n + 121665n) % P, 0n);
});

test('CRYPTO-KEY-1, CRYPTO-SIGN-1: oracle self-check: R rows derive and sign as tabulated', () => {
  for (const r of R) {
    assert.equal(toHex(expandSeed(hex(r.seed)).publicKey), r.publicKey, r.id);
    assert.equal(toHex(oracleSign(hex(r.seed), hex(r.message))), r.signature, r.id);
  }
  for (const row of I) assert.equal(toHex(expandSeed(hex(row.seed)).publicKey), row.publicKey, row.id);
});

test('CRYPTO-VER-1, CRYPTO-VER-2: oracle self-check: R and P true, N false; N19-N22 true under lenient decoding; N25 cofactored-only', () => {
  for (const r of R) assert.equal(oracleVerify(hex(r.publicKey), hex(r.message), hex(r.signature)), true, r.id);
  for (const p of PTABLE) assert.equal(oracleVerify(hex(p.publicKey), hex(p.message), hex(p.signature)), true, p.id);
  for (const n of N) {
    assert.equal(oracleVerify(hex(n.publicKey), hex(n.message), hex(n.signature)), false, n.id);
  }
  for (const id of N_PLATFORM_TRUE) {
    const n = N.find((x) => x.id === id)!;
    assert.equal(oracleVerify(hex(n.publicKey), hex(n.message), hex(n.signature), false), true, `${id} lenient`);
  }
  const n25 = N.find((x) => x.id === 'N25')!;
  assert.equal(oracleVerifyCofactored(hex(n25.publicKey), hex(n25.message), hex(n25.signature)), true, 'N25 cofactored');
});

test('CRYPTO-VER-2: oracle self-check: the byte test matches exactly the 40 keys strict decoding rejects as non-canonical', () => {
  const keys = nonCanonicalKeys();
  assert.equal(new Set(keys.map(toHex)).size, 40);
  for (const a of keys) {
    assert.ok(isNonCanonicalKeyByteTest(a));
    assert.equal(decodePoint(a, true), null);
  }
  // every strictly decodable encoding re-encodes to itself; lenient-only ones are byte-test hits
  const rng = new Prng(0x5eed0601);
  const cands = [...keys, ...smallOrderEncodings(), hex(T8)];
  for (let i = 0; i < 300; i++) cands.push(rng.bytes(32));
  for (const a of cands) {
    const s = decodePoint(a, true);
    if (s !== null) assert.equal(toHex(encodePoint(s)), toHex(a));
    const l = decodePoint(a, false);
    if (l !== null && s === null) assert.ok(isNonCanonicalKeyByteTest(a), `lenient-only ${toHex(a)}`);
    if (l !== null && toHex(encodePoint(l)) !== toHex(a)) assert.ok(isNonCanonicalKeyByteTest(a), toHex(a));
  }
});
