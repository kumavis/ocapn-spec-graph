import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, sign, signValue, verifyValue, verify } from '../index.ts';
import { encode, decode, struct, symbol, type SyrupValue } from '../../syrup/index.ts';
import {
  hex,
  toHex,
  Prng,
  callUnknown,
  assertTypeError,
  assertSyrupError,
  assertRangeError,
  assertPlainOwned,
  nonUint8Arrays,
  outcome,
} from './util.ts';
import { R, SV, rRow } from './vectors.ts';
import { oracleSign } from './ed25519-oracle.ts';
import { svValues, kpR, randomValue } from './fixtures.ts';

for (const r of R) {
  test(`CRYPTO-SIGN-1: ${r.id} sign(privateKey, message) equals the RFC 8032 signature`, () => {
    const kp = keyPairFromSeed(hex(r.seed));
    const sig = sign(kp.privateKey, hex(r.message));
    assertPlainOwned(sig, 64, r.id);
    assert.equal(toHex(sig), r.signature);
  });
}

test('CRYPTO-SIGN-1: signatures match an independent BigInt RFC 8032 5.1.6 signer (seeded corpus, lengths 0..300 and 70000)', () => {
  const rng = new Prng(0x5eed0101);
  for (let i = 0; i < 30; i++) {
    const seed = rng.bytes(32);
    const kp = keyPairFromSeed(seed);
    const m = rng.bytes(i === 0 ? 0 : rng.int(300));
    assert.equal(toHex(sign(kp.privateKey, m)), toHex(oracleSign(seed, m)), `seed ${toHex(seed)}`);
  }
  const seed = rng.bytes(32);
  const big = rng.bytes(70000);
  assert.equal(toHex(sign(keyPairFromSeed(seed).privateKey, big)), toHex(oracleSign(seed, big)), 'long message');
});

test('CRYPTO-SIGN-1: signing is deterministic', () => {
  const k = kpR('R3').privateKey;
  const m = hex(rRow('R3').message);
  assert.equal(toHex(sign(k, m)), toHex(sign(k, m)));
});

test('CRYPTO-SIGN-2: sign throws TypeError for a non-Uint8Array message (T19)', () => {
  const k = kpR('R1').privateKey;
  assertTypeError(() => callUnknown(sign, k, [0x72]), 'T19');
  for (const v of nonUint8Arrays()) assertTypeError(() => callUnknown(sign, k, v), String(typeof v));
  assertTypeError(() => callUnknown(sign, k), 'missing message');
});

test('CRYPTO-SIGN-2: privateKey is checked first (TypeError before message problems)', () => {
  assertTypeError(() => callUnknown(sign, {}, 'not bytes'));
  assertTypeError(() => callUnknown(sign));
});

const values = svValues();
const svIds = ['SV1', 'SV2', 'SV3', 'SV4', 'SV5', 'SV6', 'SV7'] as const;

for (const id of svIds) {
  test(`CRYPTO-SIGN-3, CRYPTO-VER-4: ${id} encode, signValue, sign and verifyValue`, () => {
    const row = SV[id];
    const v = values[id]!;
    const k = kpR('R1').privateKey;
    const pk = hex(rRow('R1').publicKey);
    assert.equal(toHex(encode(v)), row.encoded, 'encode(value)');
    const sv = signValue(k, v);
    assertPlainOwned(sv, 64, 'signValue');
    assert.equal(toHex(sv), row.signature, 'signValue');
    assert.equal(toHex(sign(k, hex(row.encoded))), row.signature, 'sign(encoded)');
    assert.equal(verifyValue(pk, v, hex(row.signature)), true, 'verifyValue with R1 key');
    assert.equal(verifyValue(hex(rRow('R2').publicKey), v, hex(row.signature)), false, 'verifyValue with R2 key');
  });
}

test('CRYPTO-SIGN-3: struct entry order does not affect the signature (SV4 = SV5, shuffled corpus)', () => {
  const k = kpR('R1').privateKey;
  assert.equal(toHex(signValue(k, values['SV4']!)), toHex(signValue(k, values['SV5']!)));
  const rng = new Prng(0x5eed0102);
  const entries: (readonly [SyrupValue, SyrupValue])[] = [];
  for (let i = 0; i < 12; i++) entries.push([symbol(`key${i}`), BigInt(i)]);
  const base = toHex(signValue(k, struct(entries)));
  for (let t = 0; t < 5; t++) {
    const shuffled = entries.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[j]!;
      shuffled[j] = tmp;
    }
    assert.equal(toHex(signValue(k, struct(shuffled))), base);
  }
});

test('CRYPTO-SIGN-3: errors from encode propagate unchanged (SV-E2)', () => {
  const k = kpR('R1').privateKey;
  assertSyrupError(() => callUnknown(signValue, k, undefined), 'INVALID_VALUE', 'undefined');
  assertSyrupError(() => signValue(k, [[]], { maxDepth: 1 }), 'LIMIT_DEPTH', 'maxDepth 1');
  assertRangeError(() => callUnknown(signValue, k, 'x', null), 'options null');
  assertRangeError(() => signValue(k, 'x', { maxDepth: -1 }), 'maxDepth -1');
  assertRangeError(() => signValue(k, 'x', { maxDepth: 1001 }), 'maxDepth 1001');
  assertSyrupError(() => signValue(k, '\ud800'), 'LONE_SURROGATE', 'lone surrogate');
  assertSyrupError(
    () =>
      signValue(
        k,
        struct([
          ['a', 1n],
          ['a', 2n],
        ]),
      ),
    'DUPLICATE_KEY',
    'duplicate key',
  );
});

test('CRYPTO-SIGN-3: signValue throws exactly what encode throws, for a matrix of bad values and options', () => {
  const k = kpR('R1').privateKey;
  const badValues: unknown[] = [undefined, null, {}, Symbol('x'), () => 1, [undefined], 1.5, 'ok', [[[[]]]]];
  const opts: unknown[] = [undefined, null, {}, { maxDepth: 2 }, { maxDepth: 0 }, { maxDepth: 1.5 }, 'x', []];
  for (const v of badValues) {
    for (const o of opts) {
      const want = outcome(() => callUnknown(encode, v, o));
      const got = outcome(() => callUnknown(signValue, k, v, o));
      assert.deepEqual(got, want, `value ${String(v)} options ${JSON.stringify(o)}`);
    }
  }
});

test('CRYPTO-SIGN-3: options pass through to encode (deep value needs a larger maxDepth)', () => {
  const k = kpR('R1').privateKey;
  let deep: SyrupValue = [];
  for (let i = 0; i < 200; i++) deep = [deep];
  assertSyrupError(() => signValue(k, deep), 'LIMIT_DEPTH', 'default maxDepth');
  const s = signValue(k, deep, { maxDepth: 300 });
  assert.equal(toHex(s), toHex(sign(k, encode(deep, { maxDepth: 300 }))));
  assert.equal(verifyValue(hex(rRow('R1').publicKey), deep, s, { maxDepth: 300 }), true);
  const shallow: SyrupValue = [[1n]];
  assert.equal(toHex(signValue(k, shallow, { maxDepth: 2 })), toHex(sign(k, encode(shallow))));
});

test('CRYPTO-SIGN-3: signValue(k, v) equals sign(k, encode(v)) for random values (seeded corpus)', () => {
  const rng = new Prng(0x5eed0103);
  const kp = kpR('R2');
  for (let i = 0; i < 40; i++) {
    const v = randomValue(rng, 3);
    const s = signValue(kp.privateKey, v);
    assert.equal(toHex(s), toHex(sign(kp.privateKey, encode(v))));
    assert.equal(verify(kp.publicKey, encode(v), s), true);
    // round trip through decode (CRYPTO-VER-5, SYRUP-DEC-17)
    assert.equal(verifyValue(kp.publicKey, decode(encode(v)), s), true);
  }
});
