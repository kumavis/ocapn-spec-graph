import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, publicId, sessionId, comparePublicIds } from '../index.ts';
import { encode, compareBytes } from '../../syrup/index.ts';
import {
  hex,
  toHex,
  concat,
  ascii,
  sha256,
  Prng,
  callUnknown,
  assertCryptoError,
  assertTypeError,
  assertThrowsExpected,
  assertPlainOwned,
  nonUint8Arrays,
  embedded,
  TYPE,
  NONE,
  cerr,
  type Expected,
} from './util.ts';
import { I, I9, DTABLE, C, iRow, Q1_RAW_HASH_I1 } from './vectors.ts';

// ---------- I ----------

for (const row of I) {
  test(`CRYPTO-ID-1: ${row.id} publicId(keyPairFromSeed(seed).publicKey)`, () => {
    const pk = keyPairFromSeed(hex(row.seed)).publicKey;
    assert.equal(toHex(pk), row.publicKey, 'publicKey');
    // the inner column, from the 35-byte preimage (test-side, checks the transcription)
    const preimage = concat(hex('33323a'), pk);
    assert.equal(preimage.length, 35);
    assert.equal(toHex(encode(pk)), toHex(preimage), 'P is syrup encode(publicKey)');
    assert.equal(toHex(sha256(preimage)), row.inner, 'inner');
    const id = publicId(pk);
    assertPlainOwned(id, 32, row.id);
    assert.equal(toHex(id), row.publicId);
    assert.equal(toHex(publicId(hex(row.publicKey))), row.publicId, 'from the hex column');
  });
}

test('CRYPTO-ID-1: publicId is not SHA-256(SHA-256(raw key)) (Q1 contrast for I1)', () => {
  const pk = hex(iRow('I1').publicKey);
  assert.equal(toHex(sha256(sha256(pk))), Q1_RAW_HASH_I1);
  assert.notEqual(toHex(publicId(pk)), Q1_RAW_HASH_I1);
});

test('CRYPTO-ID-1: publicId equals SHA-256(SHA-256("32:" || key)) and SHA-256(SHA-256(encode(key))) (seeded corpus)', () => {
  const rng = new Prng(0x5eed0301);
  for (let i = 0; i < 200; i++) {
    const k = i < 100 ? rng.bytes(32) : keyPairFromSeed(rng.bytes(32)).publicKey;
    const want = toHex(sha256(sha256(concat(ascii('32:'), k))));
    assert.equal(toHex(publicId(k)), want);
    assert.equal(toHex(sha256(sha256(encode(k)))), want);
  }
});

test('CRYPTO-ID-2: I9 publicId of an off-curve key does not throw and has the stated value', () => {
  const key = hex(I9.key);
  assert.equal(toHex(sha256(concat(hex('33323a'), key))), I9.inner);
  let id: Uint8Array | undefined;
  assert.doesNotThrow(() => {
    id = publicId(key);
  });
  assert.equal(toHex(id!), I9.publicId);
});

test('CRYPTO-ID-2: publicId accepts every 32-byte string, including non-canonical and all-ff encodings', () => {
  for (const k of [new Uint8Array(32), new Uint8Array(32).fill(0xff), hex('ed' + 'ff'.repeat(30) + '7f'), hex('01' + '00'.repeat(30) + '80')]) {
    assert.equal(toHex(publicId(k)), toHex(sha256(sha256(concat(ascii('32:'), k)))));
  }
});

test('CRYPTO-ID-2: publicId throws CryptoError PUBLIC_KEY_LENGTH for wrong lengths (T14)', () => {
  assertCryptoError(() => publicId(new Uint8Array(33)), 'PUBLIC_KEY_LENGTH', 'T14 33');
  assertCryptoError(() => publicId(new Uint8Array(0)), 'PUBLIC_KEY_LENGTH', 'T14 0');
  assertCryptoError(() => publicId(new Uint8Array(31)), 'PUBLIC_KEY_LENGTH', '31');
  assertCryptoError(() => publicId(new Uint8Array(35)), 'PUBLIC_KEY_LENGTH', '35 (looks like an encoding)');
});

test('CRYPTO-ID-2: publicId throws TypeError for non-Uint8Array arguments', () => {
  for (const v of nonUint8Arrays()) assertTypeError(() => callUnknown(publicId, v), String(typeof v));
  assertTypeError(() => callUnknown(publicId), 'missing');
});

// ---------- D ----------

for (const row of DTABLE) {
  test(`CRYPTO-SID-1: ${row.id} sessionId(${row.a}, ${row.b}), with Q and inner checked test-side`, () => {
    const a = hex(iRow(row.a).publicId);
    const b = hex(iRow(row.b).publicId);
    assert.equal(comparePublicIds(a, b), row.cmp, 'cmp column');
    const [lo, hi] = compareBytes(a, b) <= 0 ? [a, b] : [b, a];
    const q = concat(ascii('prot0'), lo, hi);
    assert.equal(q.length, 69);
    assert.equal(toHex(q), row.q, 'Q');
    assert.equal(toHex(sha256(q)), row.inner, 'inner');
    const sid = sessionId(a, b);
    assertPlainOwned(sid, 32, row.id);
    assert.equal(toHex(sid), row.sessionId);
  });
}

test('CRYPTO-SID-2: D1 and D2 are byte-identical; D8 (equal IDs) is not an error', () => {
  const a = hex(iRow('I1').publicId);
  const b = hex(iRow('I2').publicId);
  assert.equal(toHex(sessionId(a, b)), toHex(sessionId(b, a)));
  const d8 = DTABLE.find((d) => d.id === 'D8')!;
  assert.equal(toHex(sessionId(a, a)), d8.sessionId);
  assert.equal(toHex(sessionId(a, a.slice())), d8.sessionId, 'equal bytes, distinct arrays');
});

test('CRYPTO-SID-1, CRYPTO-SID-2: sessionId equals own SHA-256 computation and is argument-order independent (seeded corpus)', () => {
  const rng = new Prng(0x5eed0302);
  for (let i = 0; i < 300; i++) {
    const a = rng.bytes(32);
    // sometimes share a long prefix, sometimes equal
    const b = i % 10 === 0 ? a.slice() : i % 3 === 0 ? concat(a.subarray(0, 31), rng.bytes(1)) : rng.bytes(32);
    const [lo, hi] = compareBytes(a, b) <= 0 ? [a, b] : [b, a];
    const want = toHex(sha256(sha256(concat(ascii('prot0'), lo, hi))));
    assert.equal(toHex(sessionId(a, b)), want);
    assert.equal(toHex(sessionId(b, a)), want);
  }
});

test('CRYPTO-SID-1: lower/higher are by unsigned bytewise order (high-bit bytes sort above low ones)', () => {
  const a = hex('80' + '00'.repeat(31));
  const b = hex('7f' + 'ff'.repeat(31));
  const want = toHex(sha256(sha256(concat(ascii('prot0'), b, a))));
  assert.equal(toHex(sessionId(a, b)), want);
  assert.equal(toHex(sessionId(b, a)), want);
});

function idModel(a: unknown, b: unknown): Expected {
  for (const x of [a, b]) {
    if (!(x instanceof Uint8Array)) return TYPE;
    if (x.byteLength !== 32) return cerr('PUBLIC_ID_LENGTH');
  }
  return NONE;
}

test('CRYPTO-SID-3: T15, T16 sessionId length errors and first-argument-first order', () => {
  assertCryptoError(() => sessionId(new Uint8Array(31), new Uint8Array(32)), 'PUBLIC_ID_LENGTH', 'T15a');
  assertCryptoError(() => sessionId(new Uint8Array(32), new Uint8Array(64)), 'PUBLIC_ID_LENGTH', 'T15b');
  assertCryptoError(() => callUnknown(sessionId, new Uint8Array(31), 5), 'PUBLIC_ID_LENGTH', 'T16');
});

const idArgs: unknown[] = [new Uint8Array(32), Buffer.alloc(32, 1), new Uint8Array(31), new Uint8Array(33), new Uint8Array(0), 5, null, undefined, 'x'.repeat(32), new Uint16Array(16), Array.from(new Uint8Array(32))];

test('CRYPTO-SID-3, CRYPTO-ERR-2: sessionId validation over a matrix of faults', () => {
  for (const a of idArgs) for (const b of idArgs) assertThrowsExpected(() => callUnknown(sessionId, a, b), idModel(a, b), 'sessionId');
  for (const v of nonUint8Arrays()) {
    assertTypeError(() => callUnknown(sessionId, v, new Uint8Array(32)));
    assertTypeError(() => callUnknown(sessionId, new Uint8Array(32), v));
  }
});

// ---------- C ----------

for (const row of C) {
  test(`CRYPTO-CMP-1: ${row.id} comparePublicIds is ${row.result}, as is compareBytes(encode(a), encode(b))`, () => {
    const a = hex(row.a);
    const b = hex(row.b);
    assert.equal(comparePublicIds(a, b), row.result);
    assert.equal(compareBytes(encode(a), encode(b)), row.result);
  });
}

test('CRYPTO-CMP-1: comparePublicIds equals compareBytes on raw and on encoded IDs (seeded corpus)', () => {
  const rng = new Prng(0x5eed0303);
  for (let i = 0; i < 500; i++) {
    const a = rng.bytes(32);
    const b = i % 7 === 0 ? a.slice() : i % 2 === 0 ? concat(a.subarray(0, rng.int(32)), rng.bytes(32)).subarray(0, 32) : rng.bytes(32);
    const r = comparePublicIds(a, b);
    assert.ok(r === -1 || r === 0 || r === 1);
    assert.equal(r, compareBytes(a, b));
    assert.equal(r, compareBytes(encode(a), encode(b)));
    assert.equal(comparePublicIds(b, a), -r === 0 ? 0 : -r);
  }
});

test('CRYPTO-CMP-1: T17 and validation order as sessionId', () => {
  assertCryptoError(() => comparePublicIds(new Uint8Array(32), new Uint8Array(33)), 'PUBLIC_ID_LENGTH', 'T17');
  for (const a of idArgs) for (const b of idArgs) assertThrowsExpected(() => callUnknown(comparePublicIds, a, b), idModel(a, b), 'comparePublicIds');
});

test('CRYPTO-CMP-1, CRYPTO-OUT-2: views and Buffers compare by their view bytes only', () => {
  const a = hex(iRow('I1').publicId);
  const b = hex(iRow('I2').publicId);
  assert.equal(comparePublicIds(embedded(a, 1, 1, 0x00), embedded(b, 7, 2, 0xff)), 1);
  assert.equal(comparePublicIds(Buffer.from(a), a), 0);
  assert.equal(toHex(sessionId(embedded(a), Buffer.from(b))), toHex(sessionId(a, b)));
  assert.equal(toHex(publicId(embedded(hex(iRow('I1').publicKey)))), iRow('I1').publicId);
});
