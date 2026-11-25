import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PUBLIC_KEY_LENGTH,
  SIGNATURE_LENGTH,
  SEED_LENGTH,
  PUBLIC_ID_LENGTH,
  SESSION_ID_LENGTH,
  GIFT_ID_LENGTH,
  CryptoError,
  type CryptoErrorCode,
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  sign,
  signValue,
  publicId,
  generateGiftId,
  systemRandom,
  PrivateKey,
} from '../index.ts';
import { encode } from '../../syrup/index.ts';
import {
  hex,
  callUnknown,
  assertThrowsExpected,
  outcome,
  nonUint8Arrays,
  TYPE,
  NONE,
  RANGE,
  cerr,
  type Expected,
} from './util.ts';
import { rRow } from './vectors.ts';

test('CRYPTO-CONST-1: size constants are the numbers 32, 64, 32, 32, 32, 32', () => {
  const got: unknown[] = [PUBLIC_KEY_LENGTH, SIGNATURE_LENGTH, SEED_LENGTH, PUBLIC_ID_LENGTH, SESSION_ID_LENGTH, GIFT_ID_LENGTH];
  assert.deepEqual(got, [32, 64, 32, 32, 32, 32]);
  for (const g of got) assert.equal(typeof g, 'number');
});

const CODES: readonly CryptoErrorCode[] = [
  'PUBLIC_KEY_LENGTH',
  'SIGNATURE_LENGTH',
  'SEED_LENGTH',
  'PUBLIC_ID_LENGTH',
  'RANDOM_SOURCE',
  'PRIVATE_KEY_EXPORT',
];

test('CRYPTO-ERR-1: CryptoError is an Error subclass with name CryptoError and the constructor code and message', () => {
  for (const code of CODES) {
    const e = new CryptoError(code, `msg ${code}`);
    assert.ok(e instanceof CryptoError);
    assert.ok(e instanceof Error);
    assert.equal(Object.getPrototypeOf(CryptoError.prototype), Error.prototype);
    assert.equal(e.name, 'CryptoError');
    assert.equal(e.code, code);
    assert.equal(e.message, `msg ${code}`);
    assert.equal(Object.prototype.toString.call(e), '[object Error]');
  }
  assert.equal(new CryptoError('SEED_LENGTH', '').message, '');
});

test('CRYPTO-ERR-1, CRYPTO-ERR-2: thrown CryptoErrors are Error instances named CryptoError', () => {
  try {
    keyPairFromSeed(new Uint8Array(1));
    assert.fail('no throw');
  } catch (e) {
    assert.ok(e instanceof CryptoError && e instanceof Error);
    assert.equal(e.name, 'CryptoError');
    assert.equal(e.code, 'SEED_LENGTH');
  }
});

// ---------- The Throws rule as a model, for every function ----------

const k = keyPairFromSeed(hex(rRow('R1').seed)).privateKey;
const m = hex('72');

function u8(x: unknown, len: number | null, code: CryptoErrorCode | null): Expected | null {
  if (!(x instanceof Uint8Array)) return TYPE;
  if (len !== null && x.byteLength !== len && code !== null) return cerr(code);
  return null;
}

function priv(x: unknown): Expected | null {
  // genuine keys in this test are exactly `k` and keys from keyPairFromSeed/generateKeyPair below
  return genuine.has(x) ? null : TYPE;
}

const genuine = new Set<unknown>([k, keyPairFromSeed(new Uint8Array(32)).privateKey, generateKeyPair().privateKey]);

const byteArgs: unknown[] = [
  ...nonUint8Arrays(),
  new Uint8Array(0),
  new Uint8Array(1),
  new Uint8Array(31),
  new Uint8Array(32),
  Buffer.alloc(32),
  new Uint8Array(64).subarray(16, 48),
  new Uint8Array(33),
  new Uint8Array(64),
  new Uint8Array(65),
];

const keyArgs: unknown[] = [
  ...genuine,
  {},
  null,
  undefined,
  Object.create(PrivateKey.prototype),
  structuredClone(k),
  hex(rRow('R1').seed),
  'k',
];

test('CRYPTO-ERR-2, CRYPTO-KEY-2: keyPairFromSeed throws only TypeError or SEED_LENGTH, per the model', () => {
  for (const s of byteArgs) assertThrowsExpected(() => callUnknown(keyPairFromSeed, s), u8(s, 32, 'SEED_LENGTH') ?? NONE, String(s));
});

test('CRYPTO-ERR-2, CRYPTO-ID-2: publicId throws only TypeError or PUBLIC_KEY_LENGTH, per the model', () => {
  for (const s of byteArgs) assertThrowsExpected(() => callUnknown(publicId, s), u8(s, 32, 'PUBLIC_KEY_LENGTH') ?? NONE, String(s));
});

test('CRYPTO-ERR-2, CRYPTO-KEY-5: publicKeyOf throws only TypeError, per the model', () => {
  for (const x of keyArgs) assertThrowsExpected(() => callUnknown(publicKeyOf, x), priv(x) ?? NONE, String(x));
});

test('CRYPTO-ERR-2, CRYPTO-SIGN-2: sign validates privateKey then message, per the model', () => {
  for (const x of keyArgs) {
    for (const msg of byteArgs) {
      const want = priv(x) ?? u8(msg, null, null) ?? NONE;
      assertThrowsExpected(() => callUnknown(sign, x, msg), want, `${String(x)} ${String(msg)}`);
    }
  }
});

test('CRYPTO-ERR-2, CRYPTO-SIGN-3: signValue validates privateKey then throws what encode throws, per the model', () => {
  const values: unknown[] = ['x', undefined, null, {}, [[]], m, Symbol('v'), [1n, 'a']];
  const opts: unknown[] = [undefined, null, { maxDepth: 1 }, { maxDepth: 2000 }, { maxDepth: 0 }, 7];
  for (const x of keyArgs) {
    for (const v of values) {
      for (const o of opts) {
        let want: Expected;
        const p = priv(x);
        if (p !== null) want = p;
        else {
          const e = outcome(() => callUnknown(encode, v, o));
          assert.notEqual(e.kind, 'other', 'encode follows its own Throws rule');
          want = e.kind === 'other' ? NONE : e;
        }
        assertThrowsExpected(() => callUnknown(signValue, x, v, o), want, `${String(x)} ${String(v)} ${JSON.stringify(o)}`);
      }
    }
  }
});

test('CRYPTO-ERR-2, CRYPTO-RAND-2, CRYPTO-RAND-3: generateKeyPair and generateGiftId throw per the model', () => {
  const sources: [unknown, Expected][] = [
    [undefined, NONE],
    [() => new Uint8Array(32), NONE],
    [() => Buffer.alloc(32), NONE],
    [() => new Uint8Array(31), cerr('RANDOM_SOURCE')],
    [() => 'x', cerr('RANDOM_SOURCE')],
    [() => null, cerr('RANDOM_SOURCE')],
    [null, TYPE],
    [0, TYPE],
    [{}, TYPE],
    ['f', TYPE],
    [() => systemRandom(-1), RANGE], // whatever the source throws, unchanged
  ];
  for (const [src, want] of sources) {
    assertThrowsExpected(() => callUnknown(generateKeyPair, src), want, `keypair ${String(src)}`);
    assertThrowsExpected(() => callUnknown(generateGiftId, src), want, `gift ${String(src)}`);
  }
});

test('CRYPTO-ERR-2, CRYPTO-RAND-1: systemRandom throws only RangeError', () => {
  const args: unknown[] = [0, 32, 65536, -1, 65537, 0.5, NaN, '1', 1n, null, undefined, {}, Symbol('n')];
  for (const n of args) {
    const ok = typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 65536;
    assertThrowsExpected(() => callUnknown(systemRandom, n), ok ? NONE : RANGE, String(n));
  }
});

test('CRYPTO-ERR-2, CRYPTO-PRIV-3: toJSON throws only CryptoError PRIVATE_KEY_EXPORT, whatever its arguments', () => {
  for (const args of [[], [''], ['k', 1], [undefined, null, {}]]) {
    for (const key of genuine) {
      assertThrowsExpected(() => Reflect.apply(PrivateKey.prototype.toJSON, key, args), cerr('PRIVATE_KEY_EXPORT'), 'toJSON');
    }
  }
});

test('CRYPTO-ERR-2, CRYPTO-PRIV-1: new PrivateKey() throws TypeError whatever the arguments', () => {
  for (const args of [[], [hex(rRow('R1').seed)], [k], [Symbol('x')]]) {
    assertThrowsExpected(() => Reflect.construct(PrivateKey, args), TYPE, 'construct');
  }
});

test('CRYPTO-ERR-2: a message of a wrong kind is a TypeError and never reaches signing', () => {
  assertThrowsExpected(() => callUnknown(sign, k, m.buffer), TYPE, 'ArrayBuffer message');
  assertThrowsExpected(() => callUnknown(sign, k, new Uint8ClampedArray(m)), TYPE, 'Uint8ClampedArray message');
});
