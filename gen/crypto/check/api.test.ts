// Contract-level behaviour: constants, validation order, results, mutation, determinism, private keys, randomness.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import util from 'node:util';
import {
  PUBLIC_KEY_LENGTH,
  SIGNATURE_LENGTH,
  SEED_LENGTH,
  PUBLIC_ID_LENGTH,
  SESSION_ID_LENGTH,
  GIFT_ID_LENGTH,
  CryptoError,
  PrivateKey,
  systemRandom,
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  isValidPublicKey,
  sign,
  verify,
  signValue,
  verifyValue,
  publicKeyToSyrup,
  publicKeyFromSyrup,
  signatureToSyrup,
  signatureFromSyrup,
  publicId,
  sessionId,
  comparePublicIds,
  generateGiftId,
} from '../index.ts';
import { encode, symbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as ref from './ref.ts';
import { Prng } from './ref.ts';
import * as V from './vectors.data.ts';
import {
  hex,
  toHex,
  callUnknown,
  throwsCrypto,
  throwsType,
  throwsRange,
  throwsExpect,
  assertPlainOwned,
  assertNoSharing,
  bufferOf,
  viewOf,
  fixed,
} from './helpers.ts';
import type { Expect } from './helpers.ts';

const R1 = V.R[0];
const R2 = V.R[1];
if (R1 === undefined || R2 === undefined) throw new Error('vectors');
const kp1 = keyPairFromSeed(hex(R1.seed));

test('CRYPTO-CONST-1: size constants', () => {
  const got = [PUBLIC_KEY_LENGTH, SIGNATURE_LENGTH, SEED_LENGTH, PUBLIC_ID_LENGTH, SESSION_ID_LENGTH, GIFT_ID_LENGTH];
  assert.deepEqual(got, [32, 64, 32, 32, 32, 32]);
  for (const x of got) assert.equal(typeof x, 'number');
});

// ------------------------------------------------------------------ validation order (cross product)

interface Param {
  readonly good: () => unknown;
  readonly faults: readonly { readonly v: () => unknown; readonly ex: Expect; readonly what: string }[];
}
const T: Expect = { kind: 'type' };
function bytesParam(len: number, code: 'PUBLIC_KEY_LENGTH' | 'SIGNATURE_LENGTH' | 'SEED_LENGTH' | 'PUBLIC_ID_LENGTH', good: () => Uint8Array): Param {
  const ex: Expect = { kind: 'crypto', code };
  return {
    good,
    faults: [
      { v: () => toHex(good()), ex: T, what: 'string' },
      { v: () => Array.from(good()), ex: T, what: 'array' },
      { v: () => null, ex: T, what: 'null' },
      { v: () => undefined, ex: T, what: 'undefined' },
      { v: () => new Uint8Array(len - 1), ex, what: `${len - 1} bytes` },
      { v: () => new Uint8Array(len + 1), ex, what: `${len + 1} bytes` },
      { v: () => new Uint8Array(0), ex, what: '0 bytes' },
      { v: () => viewOf(new Uint8Array(len + 1)), ex, what: `${len + 1}-byte view` },
      { v: () => new ArrayBuffer(len), ex: T, what: 'ArrayBuffer' },
      { v: () => new Uint16Array(len / 2), ex: T, what: 'Uint16Array' },
    ],
  };
}
const msgParam: Param = {
  good: () => hex(R2.message),
  faults: [
    { v: () => 'r', ex: T, what: 'string' },
    { v: () => null, ex: T, what: 'null' },
    { v: () => [0x72], ex: T, what: 'array' },
    { v: () => new Uint16Array(1), ex: T, what: 'Uint16Array' },
  ],
};
const keyParam: Param = {
  good: () => kp1.privateKey,
  faults: [
    { v: () => ({}), ex: T, what: '{}' },
    { v: () => null, ex: T, what: 'null' },
    { v: () => structuredClone(kp1.privateKey), ex: T, what: 'structuredClone' },
    { v: () => Object.create(PrivateKey.prototype), ex: T, what: 'Object.create(PrivateKey.prototype)' },
    { v: () => hex(R1.seed), ex: T, what: 'seed bytes' },
  ],
};
const valueParam: Param = {
  good: () => 'hello',
  faults: [{ v: () => undefined, ex: { kind: 'syrup', code: 'INVALID_VALUE' }, what: 'undefined value' }],
};
const randomParam: Param = {
  good: () => fixed(hex(R1.seed)),
  faults: [
    { v: () => 5, ex: T, what: '5' },
    { v: () => null, ex: T, what: 'null' },
    { v: () => 'f', ex: T, what: 'string' },
    { v: () => ({}), ex: T, what: 'object' },
    { v: () => () => new Uint8Array(31), ex: { kind: 'crypto', code: 'RANDOM_SOURCE' }, what: 'short source' },
  ],
};
const pk = (): Uint8Array => hex(R2.publicKey);
const sig = (): Uint8Array => hex(R2.signature);
const id = (): Uint8Array => hex(V.I[0]?.publicId ?? '');

const FUNCS: readonly [string, string, Function, readonly Param[]][] = [
  ['CRYPTO-KEY-2', 'keyPairFromSeed', keyPairFromSeed, [bytesParam(32, 'SEED_LENGTH', () => hex(R1.seed))]],
  ['CRYPTO-KEY-5', 'publicKeyOf', publicKeyOf, [keyParam]],
  ['CRYPTO-PKV-3', 'isValidPublicKey', isValidPublicKey, [bytesParam(32, 'PUBLIC_KEY_LENGTH', pk)]],
  ['CRYPTO-SIGN-2', 'sign', sign, [keyParam, msgParam]],
  ['CRYPTO-VER-3', 'verify', verify, [bytesParam(32, 'PUBLIC_KEY_LENGTH', pk), msgParam, bytesParam(64, 'SIGNATURE_LENGTH', sig)]],
  ['CRYPTO-SIGN-3', 'signValue', signValue, [keyParam, valueParam]],
  ['CRYPTO-VER-4', 'verifyValue', verifyValue, [bytesParam(32, 'PUBLIC_KEY_LENGTH', pk), valueParam, bytesParam(64, 'SIGNATURE_LENGTH', sig)]],
  ['CRYPTO-WIRE-1', 'publicKeyToSyrup', publicKeyToSyrup, [bytesParam(32, 'PUBLIC_KEY_LENGTH', pk)]],
  ['CRYPTO-WIRE-3', 'signatureToSyrup', signatureToSyrup, [bytesParam(64, 'SIGNATURE_LENGTH', sig)]],
  ['CRYPTO-ID-2', 'publicId', publicId, [bytesParam(32, 'PUBLIC_KEY_LENGTH', pk)]],
  ['CRYPTO-SID-3', 'sessionId', sessionId, [bytesParam(32, 'PUBLIC_ID_LENGTH', id), bytesParam(32, 'PUBLIC_ID_LENGTH', id)]],
  ['CRYPTO-CMP-1', 'comparePublicIds', comparePublicIds, [bytesParam(32, 'PUBLIC_ID_LENGTH', id), bytesParam(32, 'PUBLIC_ID_LENGTH', id)]],
  ['CRYPTO-KEY-6', 'generateKeyPair', generateKeyPair, [randomParam]],
  ['CRYPTO-GIFT-1', 'generateGiftId', generateGiftId, [randomParam]],
];

/** The validation order of verifyValue: publicKey, signature, then encode (CRYPTO-VER-4). */
const ORDER: Record<string, readonly number[]> = { verifyValue: [0, 2, 1] };

function orderTest(which: string): void {
  const entry = FUNCS.find((f) => f[1] === which);
  assert.ok(entry !== undefined);
  const [, name, fn, params] = entry;
  {
    const order = ORDER[name] ?? params.map((_, i) => i);
    // every assignment: each parameter good or one of its faults
    const choices = params.map((p) => [-1, ...p.faults.map((_, i) => i)]);
    let combos = 0;
    const rec = (i: number, pick: number[]): void => {
      if (i === params.length) {
        if (pick.every((x) => x === -1)) return;
        combos++;
        const args = pick.map((c, j) => {
          const p = params[j];
          assert.ok(p !== undefined);
          return c === -1 ? p.good() : (p.faults[c]?.v() ?? null);
        });
        const first = order.find((j) => pick[j] !== -1);
        assert.ok(first !== undefined);
        const fault = params[first]?.faults[pick[first] ?? 0];
        assert.ok(fault !== undefined);
        throwsExpect(() => callUnknown(fn, ...args), fault.ex, `${name}(${pick.join(',')}) ${fault.what}`);
        return;
      }
      for (const c of choices[i] ?? []) rec(i + 1, [...pick, c]);
    };
    rec(0, []);
    assert.ok(combos > 0);
  }
}
test('CRYPTO-KEY-2, CRYPTO-ERR-2: keyPairFromSeed reports the first faulty argument in validation order (all fault combinations)', () => orderTest('keyPairFromSeed'));
test('CRYPTO-KEY-5, CRYPTO-ERR-2: publicKeyOf reports the first faulty argument in validation order (all fault combinations)', () => orderTest('publicKeyOf'));
test('CRYPTO-PKV-3, CRYPTO-ERR-2: isValidPublicKey reports the first faulty argument in validation order (all fault combinations)', () => orderTest('isValidPublicKey'));
test('CRYPTO-SIGN-2, CRYPTO-ERR-2: sign reports the first faulty argument in validation order (all fault combinations)', () => orderTest('sign'));
test('CRYPTO-VER-3, CRYPTO-ERR-2: verify reports the first faulty argument in validation order (all fault combinations)', () => orderTest('verify'));
test('CRYPTO-SIGN-3, CRYPTO-ERR-2: signValue reports the first faulty argument in validation order (all fault combinations)', () => orderTest('signValue'));
test('CRYPTO-VER-4, CRYPTO-ERR-2: verifyValue reports the first faulty argument in validation order (all fault combinations)', () => orderTest('verifyValue'));
test('CRYPTO-WIRE-1, CRYPTO-ERR-2: publicKeyToSyrup reports the first faulty argument in validation order (all fault combinations)', () => orderTest('publicKeyToSyrup'));
test('CRYPTO-WIRE-3, CRYPTO-ERR-2: signatureToSyrup reports the first faulty argument in validation order (all fault combinations)', () => orderTest('signatureToSyrup'));
test('CRYPTO-ID-2, CRYPTO-ERR-2: publicId reports the first faulty argument in validation order (all fault combinations)', () => orderTest('publicId'));
test('CRYPTO-SID-3, CRYPTO-ERR-2: sessionId reports the first faulty argument in validation order (all fault combinations)', () => orderTest('sessionId'));
test('CRYPTO-CMP-1, CRYPTO-ERR-2: comparePublicIds reports the first faulty argument in validation order (all fault combinations)', () => orderTest('comparePublicIds'));
test('CRYPTO-KEY-6, CRYPTO-ERR-2: generateKeyPair reports the first faulty argument in validation order (all fault combinations)', () => orderTest('generateKeyPair'));
test('CRYPTO-GIFT-1, CRYPTO-ERR-2: generateGiftId reports the first faulty argument in validation order (all fault combinations)', () => orderTest('generateGiftId'));
test('CRYPTO-ERR-2: every function has a validation-order test', () => assert.equal(FUNCS.length, 14));

test('CRYPTO-RAND-2, CRYPTO-RAND-3: no RandomSource is called when random is invalid, and a valid one is called exactly once with (32)', () => {
  for (const f of [generateKeyPair, generateGiftId]) {
    const src = fixed(new Uint8Array(32).fill(3));
    f(src);
    assert.deepEqual(src.calls, [[32]]);
    const short = fixed(new Uint8Array(31));
    throwsCrypto(() => f(short), 'RANDOM_SOURCE');
    assert.deepEqual(short.calls, [[32]]);
  }
});

test('CRYPTO-RAND-3: non-Uint8Array source results throw RANDOM_SOURCE; Buffers and views are accepted', () => {
  const bad: unknown[] = [undefined, null, [1, 2], new Array(32).fill(0), 'x'.repeat(32), new ArrayBuffer(32), new Uint16Array(16), new Uint8ClampedArray(32), new DataView(new ArrayBuffer(32)), 32];
  for (const r of bad) {
    throwsCrypto(() => callUnknown(generateKeyPair, () => r), 'RANDOM_SOURCE', String(r));
    throwsCrypto(() => callUnknown(generateGiftId, () => r), 'RANDOM_SOURCE', String(r));
  }
  for (const n of [0, 1, 31, 33, 64]) {
    throwsCrypto(() => generateKeyPair(() => new Uint8Array(n)), 'RANDOM_SOURCE');
    throwsCrypto(() => generateGiftId(() => new Uint8Array(n)), 'RANDOM_SOURCE');
    throwsCrypto(() => generateGiftId(() => viewOf(new Uint8Array(n))), 'RANDOM_SOURCE');
  }
  const seed = hex(R1.seed);
  assert.equal(toHex(generateKeyPair(() => bufferOf(seed)).publicKey), R1.publicKey);
  assert.equal(toHex(generateKeyPair(() => viewOf(seed)).publicKey), R1.publicKey);
});

test('CRYPTO-RAND-3: exceptions from the source propagate unchanged (any thrown value)', () => {
  for (const thrown of [new Error('x'), new TypeError('t'), new CryptoError('SEED_LENGTH', 'c'), 42, 'str', undefined]) {
    for (const f of [generateKeyPair, generateGiftId]) {
      let caught: unknown = Symbol('none');
      try {
        f(() => {
          throw thrown;
        });
      } catch (e) {
        caught = e;
      }
      assert.equal(caught, thrown);
    }
  }
});

test('CRYPTO-RAND-3, CRYPTO-KEY-6, CRYPTO-OUT-3: mutating the array a source returned has no effect on the key pair', () => {
  let returned: Uint8Array = new Uint8Array(0);
  const kp = generateKeyPair(() => {
    returned = hex(R1.seed);
    return returned;
  });
  returned.fill(0);
  assert.equal(toHex(kp.publicKey), R1.publicKey);
  assert.equal(toHex(publicKeyOf(kp.privateKey)), R1.publicKey);
  assert.equal(toHex(sign(kp.privateKey, hex(''))), R1.signature);
  // and later results are not affected either
  const kp2 = generateKeyPair(() => returned);
  assert.equal(toHex(kp2.publicKey), toHex(keyPairFromSeed(new Uint8Array(32)).publicKey));
  assert.equal(toHex(sign(kp.privateKey, hex(''))), R1.signature);
});

test('CRYPTO-RAND-2, CRYPTO-KEY-6: generateKeyPair() and generateKeyPair(undefined) give random valid keys', () => {
  const a = generateKeyPair();
  const b = generateKeyPair(undefined);
  assert.notEqual(toHex(a.publicKey), toHex(b.publicKey));
  for (const kp of [a, b]) {
    assert.equal(isValidPublicKey(kp.publicKey), true);
    assert.ok(Object.isFrozen(kp));
    assert.equal(verify(kp.publicKey, hex('aa'), sign(kp.privateKey, hex('aa'))), true);
  }
  const g = generateGiftId(undefined);
  assertPlainOwned(g, 32);
});

test('CRYPTO-RAND-1: systemRandom returns fresh plain arrays of every allowed length and rejects other numbers', () => {
  for (const n of [0, 1, 2, 7, 31, 32, 33, 100, 4096, 65535, 65536]) {
    const a = systemRandom(n);
    assertPlainOwned(a, n);
  }
  const x = systemRandom(32);
  const y = systemRandom(32);
  assert.notEqual(toHex(x), toHex(y));
  assert.notEqual(x.buffer, y.buffer);
  for (const n of [-1, -0.5, 0.5, 1.5, 31.999, 65537, 1e9, 2 ** 53, NaN, Infinity, -Infinity, Number.MIN_VALUE, -65536]) {
    throwsRange(() => systemRandom(n), String(n));
  }
});

test('CRYPTO-GIFT-1, CRYPTO-OUT-1: gift ids are fresh copies, never the source array', () => {
  const rng = new Prng(30);
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const b = rng.bytes(32);
    let ret: Uint8Array = new Uint8Array(0);
    const g = generateGiftId(() => {
      ret = i % 2 === 0 ? Uint8Array.from(b) : viewOf(b);
      return ret;
    });
    assertPlainOwned(g, 32);
    assert.notEqual(g, ret);
    assert.notEqual(g.buffer, ret.buffer);
    assert.equal(toHex(g), toHex(b));
    ret.fill(0);
    assert.equal(toHex(g), toHex(b));
  }
  for (let i = 0; i < 50; i++) seen.add(toHex(generateGiftId()));
  assert.equal(seen.size, 50);
});

// ------------------------------------------------------------------ results, views, mutation, determinism

interface Case {
  readonly req: string;
  readonly name: string;
  /** Builds fresh args from the plain byte inputs (possibly as views/Buffers via wrap). */
  readonly run: (wrap: (b: Uint8Array) => Uint8Array) => { result: unknown; args: Uint8Array[] };
}
const rngC = new Prng(31);
const seedC = rngC.bytes(32);
const msgC = rngC.bytes(77);
const kpC = keyPairFromSeed(seedC);
const sigC = sign(kpC.privateKey, msgC);
const idA = rngC.bytes(32);
const idB = rngC.bytes(32);
const CASES: Case[] = [
  { req: 'CRYPTO-KEY-1', name: 'keyPairFromSeed', run: (w) => { const s = w(seedC); return { result: keyPairFromSeed(s).publicKey, args: [s] }; } },
  { req: 'CRYPTO-KEY-5', name: 'publicKeyOf', run: () => ({ result: publicKeyOf(kpC.privateKey), args: [] }) },
  { req: 'CRYPTO-SIGN-1', name: 'sign', run: (w) => { const m = w(msgC); return { result: sign(kpC.privateKey, m), args: [m] }; } },
  { req: 'CRYPTO-SIGN-3', name: 'signValue', run: (w) => { const m = w(msgC); return { result: signValue(kpC.privateKey, [m, symbol('x')]), args: [m] }; } },
  { req: 'CRYPTO-ID-1', name: 'publicId', run: (w) => { const p = w(kpC.publicKey); return { result: publicId(p), args: [p] }; } },
  { req: 'CRYPTO-SID-1', name: 'sessionId', run: (w) => { const a = w(idA); const b = w(idB); return { result: sessionId(a, b), args: [a, b] }; } },
  {
    req: 'CRYPTO-WIRE-2',
    name: 'publicKeyFromSyrup',
    run: (w) => {
      const q = w(kpC.publicKey);
      return { result: publicKeyFromSyrup([symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), q]]]), args: [q] };
    },
  },
  {
    req: 'CRYPTO-WIRE-4',
    name: 'signatureFromSyrup',
    run: (w) => {
      const r = w(sigC.subarray(0, 32));
      const s = w(sigC.subarray(32));
      return { result: signatureFromSyrup([symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), s]]]), args: [r, s] };
    },
  },
  { req: 'CRYPTO-GIFT-1', name: 'generateGiftId', run: (w) => { const b = w(idA); return { result: generateGiftId(() => b), args: [b] }; } },
  { req: 'CRYPTO-KEY-6', name: 'generateKeyPair', run: (w) => { const b = w(seedC); return { result: generateKeyPair(() => b).publicKey, args: [b] }; } },
];
const WRAPS: [string, (b: Uint8Array) => Uint8Array][] = [
  ['plain', (b) => Uint8Array.from(b)],
  ['Buffer', bufferOf],
  ['view', (b) => viewOf(b)],
];

function outTest(which: string): void {
  const found: Case | undefined = CASES.find((x) => x.name === which);
  assert.ok(found !== undefined);
  const c: Case = found;
  {
    let expected: string | null = null;
    for (const [wname, w] of WRAPS) {
      const r1: { result: unknown; args: Uint8Array[] } = c.run(w);
      const r2: { result: unknown; args: Uint8Array[] } = c.run(w);
      assert.ok(r1.result instanceof Uint8Array && r2.result instanceof Uint8Array);
      const a = r1.result;
      const b = r2.result;
      assertPlainOwned(a, undefined, `${c.name} ${wname}`);
      assertPlainOwned(b);
      assert.notEqual(a, b);
      assertNoSharing([a, b], [...r1.args, ...r2.args, kpC.publicKey], `${c.name} ${wname}`);
      if (expected === null) expected = toHex(a);
      assert.equal(toHex(a), expected, `${c.name} ${wname}: same bytes for every view kind`);
      assert.equal(toHex(b), expected);
      // arguments unchanged (the views' surrounding junk too)
      for (const arg of wname === 'view' ? r1.args : []) {
        const whole = new Uint8Array(arg.buffer);
        const junk = [...whole.subarray(0, arg.byteOffset), ...whole.subarray(arg.byteOffset + arg.byteLength)];
        assert.ok(junk.every((x) => x === 0xa5), 'surroundings unchanged');
      }
      // mutate arguments afterwards: the result does not change, and a later call is unaffected
      for (const arg of r1.args) arg.fill(0x5a);
      assert.equal(toHex(a), expected);
      const again: unknown = c.run(w).result;
      assert.ok(again instanceof Uint8Array);
      assert.equal(toHex(again), expected);
    }
  }
}
test('CRYPTO-KEY-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: keyPairFromSeed result is fresh and plain, views count, no mutation, deterministic', () => outTest('keyPairFromSeed'));
test('CRYPTO-KEY-5, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: publicKeyOf result is fresh and plain, views count, no mutation, deterministic', () => outTest('publicKeyOf'));
test('CRYPTO-SIGN-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: sign result is fresh and plain, views count, no mutation, deterministic', () => outTest('sign'));
test('CRYPTO-SIGN-3, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: signValue result is fresh and plain, views count, no mutation, deterministic', () => outTest('signValue'));
test('CRYPTO-ID-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: publicId result is fresh and plain, views count, no mutation, deterministic', () => outTest('publicId'));
test('CRYPTO-SID-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: sessionId result is fresh and plain, views count, no mutation, deterministic', () => outTest('sessionId'));
test('CRYPTO-GIFT-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: generateGiftId result is fresh and plain, views count, no mutation, deterministic', () => outTest('generateGiftId'));
test('CRYPTO-KEY-6, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: generateKeyPair result is fresh and plain, views count, no mutation, deterministic', () => outTest('generateKeyPair'));
test('CRYPTO-WIRE-2, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: publicKeyFromSyrup result is fresh and plain, views count, no mutation, deterministic', () => outTest('publicKeyFromSyrup'));
test('CRYPTO-WIRE-4, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-DET-1: signatureFromSyrup result is fresh and plain, views count, no mutation, deterministic', () => outTest('signatureFromSyrup'));
test('CRYPTO-OUT-1: every result case has a test', () => assert.equal(CASES.length, 10));

test('CRYPTO-OUT-3: arguments are not mutated (bytes compared before and after every function)', () => {
  const pkb = Uint8Array.from(kpC.publicKey);
  const m = Uint8Array.from(msgC);
  const s = Uint8Array.from(sigC);
  const a = Uint8Array.from(idA);
  const b = Uint8Array.from(idB);
  const snap = (): string => [pkb, m, s, a, b].map(toHex).join('|');
  const before = snap();
  isValidPublicKey(pkb);
  verify(pkb, m, s);
  verifyValue(pkb, [m], s);
  publicKeyToSyrup(pkb);
  signatureToSyrup(s);
  publicId(pkb);
  sessionId(a, b);
  comparePublicIds(a, b);
  sign(kpC.privateKey, m);
  signValue(kpC.privateKey, m);
  assert.equal(snap(), before);
  // a struct value passed to signValue is not mutated or reordered
  const entries: [SyrupValue, SyrupValue][] = [
    [symbol('b'), true],
    [symbol('a'), m],
  ];
  const v = { kind: 'struct' as const, entries };
  signValue(kpC.privateKey, v);
  verifyValue(pkb, v, s);
  assert.equal(entries[0]?.[0], symbol('b'));
  assert.equal(entries.length, 2);
});

test('CRYPTO-DET-1: boolean and number results are the same on repeated calls', () => {
  const rng = new Prng(32);
  for (let i = 0; i < 20; i++) {
    const A = rng.bytes(32);
    assert.equal(isValidPublicKey(A), isValidPublicKey(A));
    const s = rng.bytes(64);
    assert.equal(verify(A, msgC, s), verify(A, msgC, s));
    const x = rng.bytes(32);
    assert.equal(comparePublicIds(A, x), comparePublicIds(A, x));
  }
  assert.equal(verify(kpC.publicKey, msgC, sigC), true);
  assert.equal(verify(kpC.publicKey, msgC, sigC), true);
  assert.equal(verifyValue(kpC.publicKey, msgC, signValue(kpC.privateKey, msgC)), true);
  assert.equal(toHex(signValue(kpC.privateKey, msgC)), toHex(signValue(kpC.privateKey, msgC)));
  assert.equal(toHex(encode(publicKeyToSyrup(kpC.publicKey))), toHex(encode(publicKeyToSyrup(kpC.publicKey))));
  assert.equal(toHex(encode(signatureToSyrup(sigC))), toHex(encode(signatureToSyrup(sigC))));
  // two distinct key pairs from the same seed sign identically
  const k1 = keyPairFromSeed(seedC);
  const k2 = keyPairFromSeed(seedC);
  assert.notEqual(k1, k2);
  assert.notEqual(k1.publicKey, k2.publicKey);
  assert.equal(toHex(sign(k1.privateKey, msgC)), toHex(sign(k2.privateKey, msgC)));
  const g1 = generateGiftId(() => Uint8Array.from(idA));
  const g2 = generateGiftId(() => Uint8Array.from(idA));
  assert.equal(toHex(g1), toHex(g2));
});

test('CRYPTO-OUT-1: results of different calls never share memory with each other', () => {
  const outs: Uint8Array[] = [
    keyPairFromSeed(seedC).publicKey,
    keyPairFromSeed(seedC).publicKey,
    publicKeyOf(kpC.privateKey),
    publicKeyOf(kpC.privateKey),
    sign(kpC.privateKey, msgC),
    sign(kpC.privateKey, msgC),
    publicId(kpC.publicKey),
    publicId(kpC.publicKey),
    sessionId(idA, idB),
    sessionId(idB, idA),
    sessionId(idA, idA),
    publicKeyFromSyrup(publicKeyToSyrup(kpC.publicKey)),
    signatureFromSyrup(signatureToSyrup(sigC)),
    generateGiftId(),
    systemRandom(32),
    systemRandom(32),
  ];
  for (const o of outs) assertPlainOwned(o);
  assertNoSharing(outs, []);
});

// ------------------------------------------------------------------ key pairs and private keys

test('CRYPTO-KEY-3: KeyPair is a new frozen object with exactly publicKey and privateKey', () => {
  const rng = new Prng(33);
  for (let i = 0; i < 5; i++) {
    const seed = rng.bytes(32);
    for (const kp of [keyPairFromSeed(seed), generateKeyPair(() => Uint8Array.from(seed))]) {
      assert.ok(Object.isFrozen(kp));
      assert.deepEqual(new Set(Reflect.ownKeys(kp)), new Set(['publicKey', 'privateKey']));
      assert.equal(Reflect.ownKeys(kp).length, 2);
      assertPlainOwned(kp.publicKey, 32);
      assertNoSharing([kp.publicKey], [seed]);
      assert.ok(kp.privateKey instanceof PrivateKey);
      assert.deepEqual(Reflect.ownKeys(kp.privateKey), []);
    }
    assert.notEqual(keyPairFromSeed(seed), keyPairFromSeed(seed));
  }
});

test('CRYPTO-KEY-4: a PrivateKey holds its own copy (seed and publicKey mutated after the call)', () => {
  const rng = new Prng(34);
  for (let i = 0; i < 5; i++) {
    const seed = rng.bytes(32);
    const want = ref.refKeyFromSeed(seed);
    const s = Uint8Array.from(seed);
    const w = viewOf(seed);
    const kpA = keyPairFromSeed(s);
    const kpB = keyPairFromSeed(w);
    s.fill(0);
    w.fill(0xff);
    kpA.publicKey.fill(1);
    kpB.publicKey.fill(2);
    const m = rng.bytes(9);
    for (const kp of [kpA, kpB]) {
      assert.equal(toHex(publicKeyOf(kp.privateKey)), toHex(want.publicKey));
      assert.equal(toHex(sign(kp.privateKey, m)), toHex(ref.refSign(want, m)));
    }
    // a returned publicKeyOf array, mutated, does not affect later results
    const p = publicKeyOf(kpA.privateKey);
    p.fill(0);
    assert.equal(toHex(publicKeyOf(kpA.privateKey)), toHex(want.publicKey));
  }
});

test('CRYPTO-PRIV-1: sign, signValue and publicKeyOf reject non-genuine keys with TypeError', () => {
  const fakes: unknown[] = [
    {},
    null,
    undefined,
    structuredClone(kp1.privateKey),
    Object.create(PrivateKey.prototype),
    Object.create(kp1.privateKey),
    kp1,
    kp1.publicKey,
    hex(R1.seed),
    'key',
    1,
  ];
  for (const f of fakes) {
    throwsType(() => callUnknown(sign, f, hex('')), String(f));
    throwsType(() => callUnknown(signValue, f, 'x'), String(f));
    throwsType(() => callUnknown(publicKeyOf, f), String(f));
  }
  assert.ok(Object.create(PrivateKey.prototype) instanceof PrivateKey);
  assert.ok(kp1.privateKey instanceof PrivateKey);
  assert.ok(generateKeyPair().privateKey instanceof PrivateKey);
});

test('CRYPTO-PRIV-2: genuine keys have no own properties; structuredClone yields an empty object', () => {
  for (const k of [kp1.privateKey, generateKeyPair().privateKey, keyPairFromSeed(new Uint8Array(32)).privateKey]) {
    assert.deepEqual(Reflect.ownKeys(k), []);
    const c: unknown = structuredClone(k);
    assert.ok(typeof c === 'object' && c !== null);
    assert.deepEqual(Reflect.ownKeys(c), []);
  }
});

test('CRYPTO-PRIV-3: toJSON throws PRIVATE_KEY_EXPORT, directly and through JSON.stringify of containers', () => {
  const k = kp1.privateKey;
  throwsCrypto(() => k.toJSON(), 'PRIVATE_KEY_EXPORT');
  throwsCrypto(() => JSON.stringify(k), 'PRIVATE_KEY_EXPORT');
  throwsCrypto(() => JSON.stringify([1, { deep: [k] }]), 'PRIVATE_KEY_EXPORT');
  throwsCrypto(() => JSON.stringify(kp1), 'PRIVATE_KEY_EXPORT');
  throwsCrypto(() => JSON.stringify(generateKeyPair().privateKey), 'PRIVATE_KEY_EXPORT');
});

test('CRYPTO-PRIV-4: renderings of random keys contain none of their key material strings', () => {
  const rng = new Prng(35);
  for (let i = 0; i < 6; i++) {
    const seed = rng.bytes(32);
    const kp = keyPairFromSeed(seed);
    const r = ref.refKeyFromSeed(seed);
    const bad: string[] = [];
    for (const p of [r.seed, r.h.subarray(0, 32), r.h.subarray(32, 64), ref.bigToLe(r.scalar, 32)]) {
      bad.push(toHex(p.subarray(0, 8)), Array.from(p.subarray(0, 8)).join(','), Buffer.from(p).toString('base64').slice(0, 8));
    }
    const k = kp.privateKey;
    const outs = [
      util.inspect(k),
      util.inspect(k, { showHidden: true, depth: Infinity, getters: true }),
      util.inspect({ k }),
      util.format('%o', k),
      String(k),
      util.inspect(kp, { showHidden: true, depth: Infinity, getters: true }),
    ];
    for (const o of outs) {
      const flat = o.replace(/\s/g, '');
      for (const b of bad) assert.ok(!flat.includes(b), `${o} contains ${b}`);
    }
  }
});

test('CRYPTO-PRIV-5: syrup encode of a genuine key throws INVALID_VALUE (also through signValue/verifyValue)', () => {
  for (const v of [kp1.privateKey, generateKeyPair().privateKey]) {
    assert.throws(
      () => callUnknown(encode, v),
      (e: unknown) => e instanceof Error && e.name === 'SyrupError' && Reflect.get(e, 'code') === 'INVALID_VALUE',
    );
  }
  assert.throws(
    () => callUnknown(signValue, kp1.privateKey, kp1.privateKey),
    (e: unknown) => e instanceof Error && e.name === 'SyrupError' && Reflect.get(e, 'code') === 'INVALID_VALUE',
  );
});

// ------------------------------------------------------------------ verify / isValidPublicKey never throw

test('CRYPTO-VER-3, CRYPTO-PKV-3: verify and isValidPublicKey never throw for right kinds and lengths (random and extreme bytes)', () => {
  const rng = new Prng(36);
  const patterns = [0x00, 0xff, 0x7f, 0x80, 0x01, 0xed, 0xee];
  const keys: Uint8Array[] = [];
  for (const p of patterns) keys.push(new Uint8Array(32).fill(p));
  for (let i = 0; i < 30; i++) keys.push(rng.bytes(32));
  const sigs: Uint8Array[] = [];
  for (const p of patterns) sigs.push(new Uint8Array(64).fill(p));
  for (let i = 0; i < 10; i++) sigs.push(rng.bytes(64));
  for (const A of keys) {
    assert.equal(typeof isValidPublicKey(A), 'boolean');
    assert.equal(typeof isValidPublicKey(bufferOf(A)), 'boolean');
    for (const s of sigs) {
      const m = rng.bytes(rng.int(5));
      const out = verify(A, m, s);
      assert.equal(out, ref.refVerify(A, m, s));
      assert.equal(verify(viewOf(A), viewOf(m), bufferOf(s)), out);
    }
  }
});

test('CRYPTO-SID-2, CRYPTO-CMP-1: equal Public Identifiers are not an error; compare returns 0', () => {
  const a = Uint8Array.from(idA);
  assert.equal(comparePublicIds(a, viewOf(a)), 0);
  assert.equal(toHex(sessionId(a, bufferOf(a))), toHex(ref.sha256(ref.sha256(ref.concat(ref.ascii('prot0'), a, a)))));
});
