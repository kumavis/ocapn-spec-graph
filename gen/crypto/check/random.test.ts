import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemRandom, generateKeyPair, generateGiftId, keyPairFromSeed, sign, verify } from '../index.ts';
import {
  hex,
  toHex,
  callUnknown,
  assertCryptoError,
  assertTypeError,
  assertRangeError,
  assertPlainOwned,
} from './util.ts';
import { rRow } from './vectors.ts';
import { fixed, recording } from './fixtures.ts';

const seedR1 = rRow('R1').seed;

// ---------- G ----------

test('CRYPTO-KEY-6, CRYPTO-RAND-3: G1 generateKeyPair(fixed(seedR1))', () => {
  const src = fixed(seedR1);
  const kp = generateKeyPair(src.fn);
  assert.equal(toHex(kp.publicKey), rRow('R1').publicKey);
  assert.equal(toHex(sign(kp.privateKey, hex(''))), rRow('R1').signature);
  assert.equal(src.calls.length, 1);
  assert.equal(src.calls[0]!.self, undefined);
  assert.deepEqual(src.calls[0]!.args, [32]);
});

test('CRYPTO-RAND-3: G2 wrong-length source results throw CryptoError RANDOM_SOURCE', () => {
  assertCryptoError(() => generateKeyPair(fixed('00'.repeat(31)).fn), 'RANDOM_SOURCE', '31');
  assertCryptoError(() => generateKeyPair(fixed('00'.repeat(33)).fn), 'RANDOM_SOURCE', '33');
  assertCryptoError(() => generateKeyPair(fixed('').fn), 'RANDOM_SOURCE', '0');
});

test('CRYPTO-RAND-3: G3 non-Uint8Array source results throw CryptoError RANDOM_SOURCE', () => {
  const bad: unknown[] = [
    [1, 2],
    undefined,
    null,
    new Array<number>(32).fill(7),
    new Uint16Array(16),
    new Uint8ClampedArray(32),
    new Int8Array(32),
    new ArrayBuffer(32),
    new DataView(new ArrayBuffer(32)),
    { length: 32, byteLength: 32 },
    '0'.repeat(32),
    32,
  ];
  for (const r of bad) {
    assertCryptoError(() => callUnknown(generateKeyPair, () => r), 'RANDOM_SOURCE', `keypair ${String(r)}`);
    assertCryptoError(() => callUnknown(generateGiftId, () => r), 'RANDOM_SOURCE', `gift ${String(r)}`);
  }
});

test('CRYPTO-RAND-3: G4 an exception from the source propagates unchanged (===)', () => {
  for (const e of [new Error('x'), new TypeError('t'), 'a string', 42, undefined, { custom: true }]) {
    const thrower = (): never => {
      throw e;
    };
    assert.throws(() => generateKeyPair(thrower), (got: unknown) => got === e, 'generateKeyPair');
    assert.throws(() => generateGiftId(thrower), (got: unknown) => got === e, 'generateGiftId');
  }
});

test('CRYPTO-RAND-2: G5 non-function random throws TypeError, before any randomness is requested', () => {
  const bad: unknown[] = [5, null, 'f', true, {}, [], 0n, Symbol('r'), hex(seedR1), { call: () => hex(seedR1) }];
  for (const r of bad) {
    assertTypeError(() => callUnknown(generateKeyPair, r), `keypair ${String(r)}`);
    assertTypeError(() => callUnknown(generateGiftId, r), `gift ${String(r)}`);
  }
});

test('CRYPTO-GIFT-1, CRYPTO-RAND-3: G6 generateGiftId(fixed(07*32)) copies the bytes', () => {
  const src = fixed('07'.repeat(32));
  const id = generateGiftId(src.fn);
  assertPlainOwned(id, 32, 'gift id');
  assert.equal(toHex(id), '07'.repeat(32));
  const returned = src.returned[0]!;
  assert.notEqual(id, returned);
  assert.notEqual(id.buffer, returned.buffer);
  returned.fill(0);
  assert.equal(toHex(id), '07'.repeat(32));
  assert.equal(src.calls.length, 1);
  assert.equal(src.calls[0]!.self, undefined);
  assert.deepEqual(src.calls[0]!.args, [32]);
});

test('CRYPTO-RAND-3, CRYPTO-OUT-2: G7 a 32-byte view into a larger buffer is accepted', () => {
  const id = generateGiftId(() => hex('aa' + '07'.repeat(32) + 'bb').subarray(1, 33));
  assertPlainOwned(id, 32, 'G7');
  assert.equal(toHex(id), '07'.repeat(32));
  const kp = generateKeyPair(() => hex('aa' + seedR1 + 'bb').subarray(1, 33));
  assert.equal(toHex(kp.publicKey), rRow('R1').publicKey);
});

test('CRYPTO-RAND-3, CRYPTO-OUT-1: G8 a Buffer is accepted and the result is a plain Uint8Array', () => {
  const id = generateGiftId(() => Buffer.alloc(32, 9));
  assertPlainOwned(id, 32, 'G8');
  assert.equal(Object.getPrototypeOf(id), Uint8Array.prototype);
  assert.equal(toHex(id), '09'.repeat(32));
  const kp = generateKeyPair(() => Buffer.from(hex(seedR1)));
  assert.equal(toHex(kp.publicKey), rRow('R1').publicKey);
});

test('CRYPTO-RAND-3: G9 generateGiftId(fixed(07*16)) throws CryptoError RANDOM_SOURCE', () => {
  assertCryptoError(() => generateGiftId(fixed('07'.repeat(16)).fn), 'RANDOM_SOURCE', 'G9');
  assertCryptoError(() => generateGiftId(fixed('07'.repeat(33)).fn), 'RANDOM_SOURCE', '33');
});

test('CRYPTO-GIFT-1, CRYPTO-RAND-2: G10 generateGiftId() twice gives different plain 32-byte arrays', () => {
  const a = generateGiftId();
  const b = generateGiftId();
  const c = generateGiftId(undefined);
  for (const x of [a, b, c]) assertPlainOwned(x, 32, 'default source');
  assert.notEqual(toHex(a), toHex(b));
  assert.notEqual(toHex(a), toHex(c));
  assert.notEqual(a.buffer, b.buffer);
});

test('CRYPTO-KEY-6, CRYPTO-RAND-2: G11 generateKeyPair() signs and verifies', () => {
  const kp = generateKeyPair();
  const m = hex('72');
  assert.equal(verify(kp.publicKey, m, sign(kp.privateKey, m)), true);
});

test('CRYPTO-RAND-1: G12 systemRandom(0), (-0), (32), (65536) return plain arrays of those lengths', () => {
  for (const [n, len] of [
    [0, 0],
    [-0, 0],
    [32, 32],
    [65536, 65536],
    [1, 1],
  ] as const) {
    const r = systemRandom(n);
    assertPlainOwned(r, len, `systemRandom(${n})`);
  }
  const a = systemRandom(32);
  const b = systemRandom(32);
  assert.notEqual(toHex(a), toHex(b), 'random bytes differ');
  assert.notEqual(a.buffer, b.buffer);
  const big = systemRandom(65536);
  const distinct = new Set(big);
  assert.ok(distinct.size > 200, 'looks random');
});

test('CRYPTO-RAND-1: G13 systemRandom throws RangeError for invalid lengths', () => {
  const bad: unknown[] = [-1, 1.5, 65537, NaN, 32n, '32', Infinity, -Infinity, -0.5, 2 ** 53, null, undefined, {}, [32], true, new Number(32)];
  for (const n of bad) assertRangeError(() => callUnknown(systemRandom, n), `systemRandom(${String(n)})`);
  assertRangeError(() => callUnknown(systemRandom), 'no argument');
});

// ---------- RAND-2 / RAND-3 details ----------

test('CRYPTO-RAND-2: a function is used as given, including an arrow function and a bound function', () => {
  const arrowCalls: unknown[][] = [];
  const arrow = (...args: unknown[]): Uint8Array => {
    arrowCalls.push(args);
    return hex(seedR1);
  };
  assert.equal(toHex(generateKeyPair(arrow).publicKey), rRow('R1').publicKey);
  assert.deepEqual(arrowCalls, [[32]]);
  const obj = { tag: 'bound' };
  const selves: unknown[] = [];
  const bound = function (this: unknown): Uint8Array {
    selves.push(this);
    return hex('05'.repeat(32));
  }.bind(obj);
  assert.equal(toHex(generateGiftId(bound)), '05'.repeat(32));
  assert.deepEqual(selves, [obj]);
});

test('CRYPTO-RAND-3: the source is called exactly once, as a plain function with argument 32 (generateGiftId and generateKeyPair)', () => {
  const g = recording(() => new Uint8Array(32));
  callUnknown(generateGiftId, g.fn);
  const k = recording(() => new Uint8Array(32));
  callUnknown(generateKeyPair, k.fn);
  for (const r of [g, k]) {
    assert.equal(r.calls.length, 1);
    assert.equal(r.calls[0]!.self, undefined);
    assert.deepEqual(r.calls[0]!.args, [32]);
  }
  // also on failure paths: a bad result is not retried
  const bad = recording(() => new Uint8Array(31));
  assertCryptoError(() => callUnknown(generateGiftId, bad.fn), 'RANDOM_SOURCE');
  assert.equal(bad.calls.length, 1);
});

test('CRYPTO-RAND-3: the returned array is copied immediately and never referred to again', () => {
  const src = fixed(seedR1);
  const kp = generateKeyPair(src.fn);
  const returned = src.returned[0]!;
  returned.fill(0x42);
  assert.equal(toHex(kp.publicKey), rRow('R1').publicKey);
  assert.equal(toHex(sign(kp.privateKey, hex(''))), rRow('R1').signature);
  assert.notEqual(kp.publicKey.buffer, returned.buffer);
  const big = new Uint8Array(100).fill(3);
  const id = generateGiftId(() => big.subarray(10, 42));
  big.fill(4);
  assert.equal(toHex(id), '03'.repeat(32));
  assert.notEqual(id.buffer, big.buffer);
});

test('CRYPTO-DET-1: generateKeyPair and generateGiftId with sources returning the same bytes give identical results', () => {
  const a = generateKeyPair(fixed(seedR1).fn);
  const b = generateKeyPair(fixed(seedR1).fn);
  assert.equal(toHex(a.publicKey), toHex(b.publicKey));
  const m = hex('0102');
  assert.equal(toHex(sign(a.privateKey, m)), toHex(sign(b.privateKey, m)));
  assert.equal(toHex(sign(a.privateKey, m)), toHex(sign(keyPairFromSeed(hex(seedR1)).privateKey, m)));
  assert.equal(toHex(generateGiftId(fixed('ab'.repeat(32)).fn)), toHex(generateGiftId(fixed('ab'.repeat(32)).fn)));
});
