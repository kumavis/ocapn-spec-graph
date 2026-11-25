import { test } from 'node:test';
import assert from 'node:assert/strict';
import util from 'node:util';
import {
  keyPairFromSeed,
  generateKeyPair,
  PrivateKey,
  CryptoError,
  sign,
  signValue,
  publicKeyOf,
} from '../index.ts';
import { encode } from '../../syrup/index.ts';
import { hex, toHex, callUnknown, assertCryptoError, assertTypeError, assertSyrupError } from './util.ts';
import { rRow } from './vectors.ts';
import { fixed } from './fixtures.ts';

const seedR1 = rRow('R1').seed;
const m2 = hex(rRow('R2').message);

function genuineKeys(): PrivateKey[] {
  return [
    keyPairFromSeed(hex(seedR1)).privateKey,
    keyPairFromSeed(hex(rRow('R4').seed)).privateKey,
    generateKeyPair(fixed(seedR1).fn).privateKey,
    generateKeyPair().privateKey,
  ];
}

test('CRYPTO-PRIV-1: genuine keys are instanceof PrivateKey', () => {
  for (const k of genuineKeys()) assert.ok(k instanceof PrivateKey);
});

test('CRYPTO-PRIV-1: sign, signValue and publicKeyOf throw TypeError for non-genuine keys (T18, T20)', () => {
  const k = keyPairFromSeed(hex(seedR1)).privateKey;
  const fakes: unknown[] = [
    {},
    null,
    undefined,
    Object.create(PrivateKey.prototype),
    Object.freeze(Object.create(PrivateKey.prototype)),
    structuredClone(k),
    keyPairFromSeed(hex(seedR1)),
    hex(seedR1),
    PrivateKey.prototype,
    PrivateKey,
    0,
    'k',
  ];
  for (const f of fakes) {
    assertTypeError(() => callUnknown(sign, f, m2), `sign ${String(f)}`);
    assertTypeError(() => callUnknown(signValue, f, 'x'), `signValue ${String(f)}`);
    assertTypeError(() => callUnknown(publicKeyOf, f), `publicKeyOf ${String(f)}`);
  }
  // T20: key checked before encoding (undefined would be a SyrupError)
  assertTypeError(() => callUnknown(signValue, {}, undefined), 'T20');
  assertTypeError(() => callUnknown(signValue, {}, undefined, null), 'key before options');
});

test('CRYPTO-PRIV-1: the constructor throws TypeError (T21)', () => {
  assertTypeError(() => Reflect.construct(PrivateKey, []), 'T21');
  assertTypeError(() => Reflect.construct(PrivateKey, [hex(seedR1)]), 'with a seed');
  assertTypeError(() => Reflect.apply(PrivateKey, undefined, []), 'called without new');
});

test('CRYPTO-PRIV-2: no own keys, frozen, prototype PrivateKey.prototype (K1)', () => {
  for (const k of genuineKeys()) {
    assert.deepEqual(Reflect.ownKeys(k), []);
    assert.deepEqual(Object.keys(k), []);
    assert.deepEqual(Object.getOwnPropertyNames(k), []);
    assert.deepEqual(Object.getOwnPropertySymbols(k), []);
    assert.deepEqual(Object.getOwnPropertyDescriptors(k), {});
    assert.deepEqual(Object.entries(k), []);
    const forIn: string[] = [];
    for (const key in k) forIn.push(key);
    assert.deepEqual(forIn, [], 'nothing enumerable, own or inherited');
    assert.ok(Object.isFrozen(k));
    assert.equal(Object.getPrototypeOf(k), PrivateKey.prototype);
  }
});

test('CRYPTO-PRIV-2: PrivateKey.prototype and PrivateKey have exactly the stated own keys', () => {
  const protoKeys = Reflect.ownKeys(PrivateKey.prototype);
  const want = ['constructor', 'toJSON', Symbol.toStringTag, Symbol.for('nodejs.util.inspect.custom')];
  assert.equal(protoKeys.length, want.length, String(protoKeys.map(String)));
  for (const w of want) assert.ok(protoKeys.includes(w), String(w));
  const ctorKeys = Reflect.ownKeys(PrivateKey);
  assert.equal(ctorKeys.length, 3, String(ctorKeys.map(String)));
  for (const w of ['length', 'name', 'prototype']) assert.ok(ctorKeys.includes(w), w);
});

test('CRYPTO-PRIV-2, CRYPTO-PRIV-1: structuredClone(k) is an empty plain object that cannot sign (K6)', () => {
  for (const k of genuineKeys()) {
    const c: unknown = structuredClone(k);
    assert.ok(typeof c === 'object' && c !== null);
    assert.equal(Object.getPrototypeOf(c), Object.prototype);
    assert.deepEqual(Reflect.ownKeys(c), []);
    assertTypeError(() => callUnknown(sign, c, hex('')), 'sign of clone');
  }
});

test('CRYPTO-PRIV-3: toJSON and JSON.stringify throw CryptoError PRIVATE_KEY_EXPORT (K2)', () => {
  for (const k of genuineKeys()) {
    assertCryptoError(() => k.toJSON(), 'PRIVATE_KEY_EXPORT', 'toJSON()');
    assertCryptoError(() => Reflect.apply(k.toJSON, k, ['', 1, {}]), 'PRIVATE_KEY_EXPORT', 'toJSON(args)');
    assertCryptoError(() => JSON.stringify(k), 'PRIVATE_KEY_EXPORT', 'JSON.stringify(k)');
    assertCryptoError(() => JSON.stringify({ a: [k] }), 'PRIVATE_KEY_EXPORT', 'nested');
    assertCryptoError(() => JSON.stringify([k], null, 2), 'PRIVATE_KEY_EXPORT', 'array, indented');
    assertCryptoError(() => JSON.stringify({ k }, (_key, v: unknown) => v), 'PRIVATE_KEY_EXPORT', 'with replacer');
  }
});

test('CRYPTO-PRIV-3: PrivateKey.prototype.toJSON always throws PRIVATE_KEY_EXPORT, whatever this is', () => {
  // Contract: "Always throws CryptoError 'PRIVATE_KEY_EXPORT'."
  for (const self of [undefined, {}, PrivateKey.prototype, Object.create(PrivateKey.prototype)]) {
    assertCryptoError(() => Reflect.apply(PrivateKey.prototype.toJSON, self, []), 'PRIVATE_KEY_EXPORT', String(self));
  }
});

test('CRYPTO-PRIV-4: toString forms are [object PrivateKey] (K4)', () => {
  for (const k of genuineKeys()) {
    assert.equal(Object.prototype.toString.call(k), '[object PrivateKey]');
    assert.equal(String(k), '[object PrivateKey]');
    assert.equal(`${k}`, '[object PrivateKey]');
  }
});

test('CRYPTO-PRIV-4: util.inspect(k) and util.inspect({ k }) are exact (K3)', () => {
  for (const k of genuineKeys()) {
    assert.equal(util.inspect(k), 'PrivateKey <redacted>');
    assert.equal(util.inspect({ k }), '{ k: PrivateKey <redacted> }');
  }
});

test('CRYPTO-PRIV-4, CRYPTO-PRIV-2: no inspection or formatting variant reveals key material', () => {
  const seed = hex(seedR1);
  const kp = keyPairFromSeed(seed);
  const k = kp.privateKey;
  const seedHex = toHex(seed);
  const seedDec = Array.from(seed.subarray(0, 4)).join(', ');
  const seedB64 = Buffer.from(seed).toString('base64').slice(0, 12);
  const forms: string[] = [
    util.inspect(k, { showHidden: true }),
    util.inspect(k, { showHidden: true, depth: Infinity, getters: true, showProxy: true }),
    util.inspect(k, { customInspect: true, colors: true }),
    util.inspect([k, { deep: { k } }], { depth: Infinity, showHidden: true }),
    util.format('%o %O %s %j', k, k, k, 'x'),
    util.format('%o', { k }),
  ];
  for (const f of forms) {
    assert.ok(!f.includes(seedHex), f);
    assert.ok(!f.includes(seedDec), f);
    assert.ok(!f.includes(seedB64), f);
    assert.ok(!f.toLowerCase().includes(seedHex.slice(0, 8)), f);
  }
});

test('CRYPTO-PRIV-5: no kind property, own or inherited; syrup encode(k) throws SyrupError INVALID_VALUE (K5)', () => {
  for (const k of genuineKeys()) {
    assert.equal('kind' in k, false);
    assert.equal(Reflect.get(k, 'kind'), undefined);
    assertSyrupError(() => callUnknown(encode, k), 'INVALID_VALUE', 'encode(k)');
  }
});

test('CRYPTO-PRIV-3, CRYPTO-ERR-1: the thrown export error is a CryptoError with name CryptoError', () => {
  const k = keyPairFromSeed(hex(seedR1)).privateKey;
  try {
    JSON.stringify(k);
    assert.fail('did not throw');
  } catch (e) {
    assert.ok(e instanceof CryptoError);
    assert.ok(e instanceof Error);
    assert.equal(e.name, 'CryptoError');
    assert.equal(e.code, 'PRIVATE_KEY_EXPORT');
  }
});
