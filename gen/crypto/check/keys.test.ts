import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  sign,
  verify,
  PrivateKey,
} from '../index.ts';
import {
  hex,
  toHex,
  Prng,
  callUnknown,
  assertCryptoError,
  assertTypeError,
  assertPlainOwned,
  embedded,
  nonUint8Arrays,
} from './util.ts';
import { R, I, rRow } from './vectors.ts';
import { expandSeed } from './ed25519-oracle.ts';
import { fixed } from './fixtures.ts';

for (const r of R) {
  test(`CRYPTO-KEY-1: ${r.id} keyPairFromSeed(seed).publicKey equals the RFC 8032 public key`, () => {
    const kp = keyPairFromSeed(hex(r.seed));
    assert.equal(toHex(kp.publicKey), r.publicKey);
  });
}

for (const row of I.filter((x) => ['I6', 'I7', 'I8'].includes(x.id))) {
  test(`CRYPTO-KEY-1: ${row.id} keyPairFromSeed(seed).publicKey`, () => {
    assert.equal(toHex(keyPairFromSeed(hex(row.seed)).publicKey), row.publicKey);
  });
}

test('CRYPTO-KEY-1: every 32-byte seed is valid; publicKey matches an independent BigInt RFC 8032 5.1.5 derivation (seeded corpus)', () => {
  const rng = new Prng(0x5eed0001);
  const seeds: Uint8Array[] = [new Uint8Array(32), new Uint8Array(32).fill(0xff), new Uint8Array(32).fill(0x80)];
  for (let i = 0; i < 40; i++) seeds.push(rng.bytes(32));
  for (const seed of seeds) {
    const kp = keyPairFromSeed(seed);
    assert.equal(toHex(kp.publicKey), toHex(expandSeed(seed).publicKey), toHex(seed));
  }
});

test('CRYPTO-KEY-2: keyPairFromSeed throws CryptoError SEED_LENGTH for wrong lengths (T12)', () => {
  for (const n of [0, 1, 31, 33, 64]) {
    assertCryptoError(() => keyPairFromSeed(new Uint8Array(n)), 'SEED_LENGTH', `length ${n}`);
  }
  assertCryptoError(() => keyPairFromSeed(new Uint8Array(64).subarray(0, 31)), 'SEED_LENGTH', 'view of 31');
});

test('CRYPTO-KEY-2: keyPairFromSeed throws TypeError for non-Uint8Array seeds (T13)', () => {
  assertTypeError(() => callUnknown(keyPairFromSeed, '00'.repeat(32)), 'T13');
  for (const v of nonUint8Arrays()) assertTypeError(() => callUnknown(keyPairFromSeed, v), String(typeof v));
  assertTypeError(() => callUnknown(keyPairFromSeed), 'missing');
});

function assertKeyPairShape(kp: unknown, label: string): void {
  assert.ok(typeof kp === 'object' && kp !== null, label);
  assert.equal(Object.getPrototypeOf(kp), Object.prototype, `${label}: prototype`);
  assert.ok(Object.isFrozen(kp), `${label}: frozen`);
  assert.deepEqual(Object.keys(kp), ['publicKey', 'privateKey'], `${label}: own enumerable keys in order`);
  for (const k of ['publicKey', 'privateKey']) {
    const d = Object.getOwnPropertyDescriptor(kp, k);
    assert.ok(d !== undefined && 'value' in d && d.enumerable === true, `${label}: ${k} is an enumerable data property`);
  }
  const pk: unknown = Reflect.get(kp, 'publicKey');
  assertPlainOwned(pk, 32, `${label}: publicKey`);
  assert.equal(Object.isFrozen(pk), false, `${label}: publicKey not frozen`);
  const priv: unknown = Reflect.get(kp, 'privateKey');
  assert.ok(priv instanceof PrivateKey, `${label}: privateKey genuine`);
  // genuine: usable by publicKeyOf
  assert.equal(toHex(publicKeyOf(priv)), toHex(pk));
}

test('CRYPTO-KEY-3: a KeyPair is a new frozen plain object with exactly publicKey, privateKey (K7)', () => {
  const a = keyPairFromSeed(hex(rRow('R1').seed));
  const b = keyPairFromSeed(hex(rRow('R1').seed));
  assertKeyPairShape(a, 'keyPairFromSeed');
  assert.notEqual(a, b, 'new object');
  assert.notEqual(a.publicKey, b.publicKey, 'new publicKey');
  assert.notEqual(a.privateKey, b.privateKey, 'new privateKey');
  assertKeyPairShape(generateKeyPair(fixed(rRow('R1').seed).fn), 'generateKeyPair(fixed)');
  assertKeyPairShape(generateKeyPair(), 'generateKeyPair()');
});

test('CRYPTO-KEY-4: mutating the seed or the returned publicKey changes nothing (K8)', () => {
  const r1 = rRow('R1');
  const s = hex(r1.seed);
  const kp2 = keyPairFromSeed(s);
  s.fill(0);
  kp2.publicKey.fill(0);
  assert.equal(toHex(sign(kp2.privateKey, hex(''))), r1.signature);
  assert.equal(toHex(publicKeyOf(kp2.privateKey)), r1.publicKey);
  // also through generateKeyPair: the RandomSource's array and the publicKey
  const src = fixed(r1.seed);
  const kp3 = generateKeyPair(src.fn);
  src.returned[0]!.fill(0xee);
  kp3.publicKey.fill(0);
  assert.equal(toHex(sign(kp3.privateKey, hex(''))), r1.signature);
  assert.equal(toHex(publicKeyOf(kp3.privateKey)), r1.publicKey);
  // a seed view inside a larger buffer: mutating the whole buffer afterwards
  const view = embedded(hex(r1.seed));
  const kp4 = keyPairFromSeed(view);
  new Uint8Array(view.buffer).fill(1);
  assert.equal(toHex(sign(kp4.privateKey, hex(''))), r1.signature);
});

test('CRYPTO-KEY-5: publicKeyOf returns a new 32-byte array equal to the KeyPair publicKey (K9)', () => {
  for (const r of R) {
    const kp = keyPairFromSeed(hex(r.seed));
    const a = publicKeyOf(kp.privateKey);
    const b = publicKeyOf(kp.privateKey);
    assert.notEqual(a, b);
    assert.notEqual(a, kp.publicKey);
    assert.notEqual(a.buffer, b.buffer);
    assert.notEqual(a.buffer, kp.publicKey.buffer);
    assertPlainOwned(a, 32, r.id);
    assert.equal(toHex(a), r.publicKey);
    assert.equal(toHex(b), r.publicKey);
    a.fill(0);
    assert.equal(toHex(publicKeyOf(kp.privateKey)), r.publicKey, 'mutating a result changes nothing');
  }
});

test('CRYPTO-KEY-5: publicKeyOf throws TypeError for anything but a genuine PrivateKey', () => {
  const k = keyPairFromSeed(hex(rRow('R1').seed)).privateKey;
  const fakes: unknown[] = [
    undefined,
    null,
    {},
    Object.create(PrivateKey.prototype),
    Object.freeze(Object.create(PrivateKey.prototype)),
    structuredClone(k),
    hex(rRow('R1').seed),
    keyPairFromSeed(hex(rRow('R1').seed)),
    PrivateKey,
    PrivateKey.prototype,
    'k',
    1,
  ];
  for (const f of fakes) assertTypeError(() => callUnknown(publicKeyOf, f), String(f));
  assertTypeError(() => callUnknown(publicKeyOf), 'missing');
});

test('CRYPTO-KEY-6: generateKeyPair(fixed(seedR1)) is keyPairFromSeed(seedR1); one call, this undefined, args [32] (G1)', () => {
  const r1 = rRow('R1');
  const src = fixed(r1.seed);
  const kp = generateKeyPair(src.fn);
  assert.equal(toHex(kp.publicKey), r1.publicKey);
  assert.equal(toHex(sign(kp.privateKey, hex(''))), r1.signature);
  assert.equal(src.calls.length, 1);
  assert.equal(src.calls[0]!.self, undefined);
  assert.deepEqual(src.calls[0]!.args, [32]);
});

test('CRYPTO-KEY-6: generateKeyPair(random) is indistinguishable from keyPairFromSeed(random bytes) (seeded corpus)', () => {
  const rng = new Prng(0x5eed0002);
  for (let i = 0; i < 20; i++) {
    const seed = rng.bytes(32);
    const a = generateKeyPair(fixed(toHex(seed)).fn);
    const b = keyPairFromSeed(seed);
    assert.equal(toHex(a.publicKey), toHex(b.publicKey));
    for (let j = 0; j < 3; j++) {
      const m = rng.bytes(rng.int(80));
      assert.equal(toHex(sign(a.privateKey, m)), toHex(sign(b.privateKey, m)));
    }
  }
});

test('CRYPTO-KEY-6: generateKeyPair() and generateKeyPair(undefined) use systemRandom and give working, distinct keys (G11)', () => {
  const m = hex('72');
  const kps = [generateKeyPair(), generateKeyPair(undefined), Reflect.apply(generateKeyPair, undefined, [])];
  const seen = new Set<string>();
  for (const kp of kps) {
    assert.ok(kp !== null && typeof kp === 'object');
    const pk: unknown = Reflect.get(kp, 'publicKey');
    const priv: unknown = Reflect.get(kp, 'privateKey');
    assertPlainOwned(pk, 32, 'publicKey');
    assert.ok(priv instanceof PrivateKey);
    assert.equal(verify(pk, m, sign(priv, m)), true);
    seen.add(toHex(pk));
  }
  assert.equal(seen.size, 3, 'fresh randomness per call');
});
