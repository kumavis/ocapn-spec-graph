import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, sign, verify, verifyValue, signValue, publicKeyOf } from '../index.ts';
import { encode, decode } from '../../syrup/index.ts';
import {
  hex,
  toHex,
  concat,
  Prng,
  callUnknown,
  assertCryptoError,
  assertTypeError,
  assertSyrupError,
  assertThrowsExpected,
  nonUint8Arrays,
  outcome,
  TYPE,
  NONE,
  cerr,
  type Expected,
} from './util.ts';
import { R, N, PTABLE, SV, rRow } from './vectors.ts';
import {
  L,
  BASE,
  oracleVerify,
  oracleSign,
  expandSeed,
  nonCanonicalKeys,
  smallOrderEncodings,
  smallOrderPoint,
  decodePoint,
  encodePoint,
  mul,
  add,
  pointEq,
  IDENTITY,
  leToInt,
  intToLe,
  signWith,
  isNonCanonicalKeyByteTest,
  challenge as challengeOf,
} from './ed25519-oracle.ts';
import { kpR, svValues, randomValue } from './fixtures.ts';

function v(pkHex: string, mHex: string, sHex: string): boolean {
  return verify(hex(pkHex), hex(mHex), hex(sHex));
}

/** Unit verify must agree with the oracle and must not throw. */
function agree(pk: Uint8Array, m: Uint8Array, s: Uint8Array, label: string): boolean {
  const want = oracleVerify(pk, m, s);
  let got: unknown;
  try {
    got = verify(pk, m, s);
  } catch (e) {
    assert.fail(`${label}: verify threw ${String(e)} (CRYPTO-VER-3)`);
  }
  assert.equal(got, want, `${label}: pk=${toHex(pk)} m=${toHex(m)} s=${toHex(s)}`);
  return want;
}

// ---------- Tables ----------

for (const r of R) {
  test(`CRYPTO-VER-1, CRYPTO-VER-5: ${r.id} verify(public key, message, signature) is true`, () => {
    assert.equal(v(r.publicKey, r.message, r.signature), true);
  });
}

for (const row of N) {
  test(`CRYPTO-VER-2: ${row.id} ${row.kase}: verify is false and does not throw`, () => {
    let got: unknown;
    assert.doesNotThrow(() => {
      got = v(row.publicKey, row.message, row.signature);
    });
    assert.equal(got, false);
  });
}

for (const row of PTABLE) {
  test(`CRYPTO-VER-1: ${row.id} ${row.kase}: verify is true (no order check)`, () => {
    assert.equal(v(row.publicKey, row.message, row.signature), true);
  });
}

// ---------- T: argument errors ----------

const pk2 = hex(rRow('R2').publicKey);
const m2 = hex(rRow('R2').message);
const s2 = hex(rRow('R2').signature);

test('CRYPTO-VER-3: T1-T3 wrong public key length throws CryptoError PUBLIC_KEY_LENGTH', () => {
  assertCryptoError(() => verify(pk2.subarray(0, 31), m2, s2), 'PUBLIC_KEY_LENGTH', 'T1');
  assertCryptoError(() => verify(hex(rRow('R2').publicKey + '00'), m2, s2), 'PUBLIC_KEY_LENGTH', 'T2');
  assertCryptoError(() => verify(hex(''), m2, s2), 'PUBLIC_KEY_LENGTH', 'T3');
});

test('CRYPTO-VER-3: T4-T6 wrong signature length throws CryptoError SIGNATURE_LENGTH', () => {
  assertCryptoError(() => verify(pk2, m2, s2.subarray(0, 63)), 'SIGNATURE_LENGTH', 'T4');
  assertCryptoError(() => verify(pk2, m2, hex(rRow('R2').signature + '00')), 'SIGNATURE_LENGTH', 'T5');
  assertCryptoError(() => verify(pk2, m2, hex('')), 'SIGNATURE_LENGTH', 'T6');
});

test('CRYPTO-VER-3, CRYPTO-ERR-2: T7 key checked first', () => {
  assertCryptoError(() => verify(hex('00'), m2, hex('00')), 'PUBLIC_KEY_LENGTH', 'T7');
});

test('CRYPTO-VER-3: T8-T11 wrong kinds throw TypeError, in parameter order', () => {
  assertTypeError(() => callUnknown(verify, pk2, 'r', s2), 'T8');
  assertTypeError(() => callUnknown(verify, Array.from(pk2), m2, hex('00')), 'T9');
  assertTypeError(() => callUnknown(verify, pk2, null, hex('00')), 'T10');
  assertTypeError(() => callUnknown(verify, pk2, m2, 0n), 'T11');
});

test('CRYPTO-VER-3, CRYPTO-OUT-2: T22 Buffers accepted', () => {
  assert.equal(verify(pk2, Buffer.from('r'), Buffer.from(s2)), true);
  assert.equal(verify(Buffer.from(pk2), Buffer.from('r'), Buffer.from(s2)), true);
});

test('CRYPTO-VER-3, CRYPTO-OUT-2: T23 views accepted', () => {
  assert.equal(
    verify(hex('00' + rRow('R2').publicKey + '00').subarray(1, 33), hex('007200').subarray(1, 2), s2),
    true,
  );
});

/** Validation model of CRYPTO-VER-3 for (publicKey, message, signature). */
function verifyModel(pk: unknown, m: unknown, s: unknown): Expected {
  if (!(pk instanceof Uint8Array)) return TYPE;
  if (pk.byteLength !== 32) return cerr('PUBLIC_KEY_LENGTH');
  if (!(m instanceof Uint8Array)) return TYPE;
  if (!(s instanceof Uint8Array)) return TYPE;
  if (s.byteLength !== 64) return cerr('SIGNATURE_LENGTH');
  return NONE;
}

test('CRYPTO-VER-3, CRYPTO-ERR-2: verify validation order over a matrix of argument faults', () => {
  const pks: unknown[] = [pk2, Buffer.from(pk2), hex('00'), new Uint8Array(33), 'x', null, new Uint16Array(16), Array.from(pk2)];
  const ms: unknown[] = [m2, new Uint8Array(0), 'r', null, undefined, [0x72], new DataView(new ArrayBuffer(1))];
  const ss: unknown[] = [s2, Buffer.from(s2), hex('00'), new Uint8Array(65), 0n, undefined, new Uint16Array(32)];
  for (const pk of pks) {
    for (const m of ms) {
      for (const s of ss) {
        assertThrowsExpected(() => callUnknown(verify, pk, m, s), verifyModel(pk, m, s), 'verify');
      }
    }
  }
  for (const x of nonUint8Arrays()) {
    assertThrowsExpected(() => callUnknown(verify, x, m2, s2), TYPE, 'publicKey kind');
    assertThrowsExpected(() => callUnknown(verify, pk2, x, s2), TYPE, 'message kind');
    assertThrowsExpected(() => callUnknown(verify, pk2, m2, x), TYPE, 'signature kind');
  }
  assertThrowsExpected(() => callUnknown(verify), TYPE, 'no arguments');
  assertThrowsExpected(() => callUnknown(verify, pk2, m2), TYPE, 'missing signature');
});

test('CRYPTO-VER-3: for right-kind, right-length arguments verify never throws and returns a boolean (garbage corpus)', () => {
  const rng = new Prng(0x5eed0201);
  const specials = [...nonCanonicalKeys(), ...smallOrderEncodings(), new Uint8Array(32).fill(0xff), new Uint8Array(32)];
  const sigSpecials = [new Uint8Array(64).fill(0xff), new Uint8Array(64), concat(new Uint8Array(32).fill(0xff), new Uint8Array(32))];
  for (let i = 0; i < 1500; i++) {
    const pk = i % 3 === 0 ? rng.pick(specials) : rng.bytes(32);
    const s = i % 5 === 0 ? rng.pick(sigSpecials) : rng.bytes(64);
    const m = rng.bytes(rng.int(20));
    let r: unknown;
    try {
      r = verify(pk, m, s);
    } catch (e) {
      assert.fail(`verify threw for pk=${toHex(pk)} s=${toHex(s)}: ${String(e)}`);
    }
    assert.equal(typeof r, 'boolean');
  }
});

// ---------- Oracle comparison ----------

test('CRYPTO-VER-1: verify agrees with an independent strict RFC 8032 oracle on all R, N and P rows', () => {
  for (const row of [...R.map((r) => ({ id: r.id, publicKey: r.publicKey, message: r.message, signature: r.signature })), ...N, ...PTABLE]) {
    agree(hex(row.publicKey), hex(row.message), hex(row.signature), row.id);
  }
});

test('CRYPTO-VER-1, CRYPTO-VER-2: verify agrees with the oracle on valid signatures and their single-bit/byte mutations (seeded corpus)', () => {
  const rng = new Prng(0x5eed0202);
  let trues = 0;
  for (let i = 0; i < 36; i++) {
    const seed = rng.bytes(32);
    const kp = keyPairFromSeed(seed);
    const m = rng.bytes(rng.int(64));
    const s = sign(kp.privateKey, m);
    assert.equal(agree(kp.publicKey, m, s, 'valid'), true);
    trues++;
    const flip = (b: Uint8Array, bit: number): Uint8Array => {
      const c = b.slice();
      c[bit >> 3] = c[bit >> 3]! ^ (1 << (bit & 7));
      return c;
    };
    agree(flip(kp.publicKey, rng.int(256)), m, s, 'key bit');
    agree(flip(kp.publicKey, 255), m, s, 'key sign bit');
    agree(kp.publicKey, m.length > 0 ? flip(m, rng.int(m.length * 8)) : hex('00'), s, 'message bit');
    agree(kp.publicKey, concat(m, hex('00')), s, 'message extended');
    agree(kp.publicKey, m, flip(s, rng.int(256)), 'R bit');
    agree(kp.publicKey, m, flip(s, 256 + rng.int(256)), 'S bit');
    agree(kp.publicKey, m, flip(s, 255), 'R sign bit');
    const sb = s.slice();
    sb[rng.int(64)] = rng.int(256);
    agree(kp.publicKey, m, sb, 'sig byte');
    const kb = kp.publicKey.slice();
    kb[rng.int(32)] = rng.int(256);
    agree(kb, m, s, 'key byte');
    // S + L, S + 8L: same scalar mod L, must be rejected
    const S = leToInt(s.subarray(32));
    for (const add2 of [L, 8n * L]) {
      const t = concat(s.subarray(0, 32), intToLe(S + add2));
      assert.equal(agree(kp.publicKey, m, t, 'S + nL'), false);
    }
    // non-canonical R (y + p) of the right point, where representable
    const Ry = leToInt(s.subarray(0, 32)) & ((1n << 255n) - 1n);
    if (Ry < 19n) {
      const t = concat(intToLe(leToInt(s.subarray(0, 32)) + (2n ** 255n - 19n)), s.subarray(32));
      assert.equal(agree(kp.publicKey, m, t, 'non-canonical R'), false);
    }
  }
  assert.ok(trues > 0);
});

/** A message whose challenge for (R, A) satisfies pred, found by counting. */
function findMessage(sig: Uint8Array, pk: Uint8Array, pred: (k: bigint) => boolean, start = 0): Uint8Array | null {
  for (let i = start; i < start + 400; i++) {
    const m = new TextEncoder().encode(`m${i}`);
    const k = challengeOf(sig, pk, m);
    if (pred(k)) return m;
  }
  return null;
}

test('CRYPTO-VER-2: the 40 non-canonical key encodings are rejected even when a lenient decoder would accept the signature', () => {
  const keys = nonCanonicalKeys();
  assert.equal(keys.length, 40);
  let constructed = 0;
  const idSig = concat(encodePoint(IDENTITY), new Uint8Array(32)); // R = identity, S = 0
  for (const a of keys) {
    assert.ok(isNonCanonicalKeyByteTest(a));
    assert.equal(decodePoint(a, true), null, `oracle strict-rejects ${toHex(a)}`);
    const lenient = decodePoint(a, false);
    if (lenient !== null && pointEq(mul(8n, lenient), IDENTITY)) {
      // small order under lenient decoding: [0]B - [k]A' = identity iff k = 0 mod ord(A')
      const m = findMessage(idSig, a, (k) => pointEq(mul(k, lenient), IDENTITY));
      assert.ok(m !== null);
      assert.equal(oracleVerify(a, m, idSig, false), true, 'lenient decoder accepts');
      assert.equal(verify(a, m, idSig), false, `unit rejects ${toHex(a)}`);
      constructed++;
    }
    // any signature at all: false
    assert.equal(verify(a, hex('72'), idSig), false, toHex(a));
    assert.equal(verify(a, m2, s2), false, toHex(a));
  }
  assert.ok(constructed >= 4, `constructed ${constructed} lenient-valid cases`);
});

test('CRYPTO-VER-1: special key encodings (small-order points, y >= p, x = 0 with sign bit, all-ff) agree with the oracle', () => {
  const small = smallOrderEncodings();
  const nonCanon = nonCanonicalKeys();
  const Rs = [...small, ...nonCanon.slice(0, 4), nonCanon[38]!, nonCanon[39]!, encodePoint(BASE)];
  let trues = 0;
  for (const a of [...small, ...nonCanon.filter((_x, i) => i % 6 === 0 || i >= 38)]) {
    for (const r of Rs) {
      for (const S of [0n, 1n, L]) {
        const sig = concat(r, intToLe(S));
        for (const m of [hex(''), hex('72')]) {
          if (agree(a, m, sig, 'special')) trues++;
        }
        // a message that makes the cofactorless equation hold for small-order A, R = identity, S = 0
        const A = decodePoint(a, true);
        if (S === 0n && toHex(r) === toHex(small[0]!) && A !== null) {
          const m = findMessage(sig, a, (k) => pointEq(mul(k, A), IDENTITY));
          if (m !== null && agree(a, m, sig, 'special, k = 0 mod ord')) trues++;
        }
      }
    }
  }
  assert.ok(trues >= 8, `some special cases verify (${trues})`);
});

test('CRYPTO-VER-1: mixed-order keys [s]B + T verify exactly when the cofactorless equation holds (oracle comparison)', () => {
  const rng = new Prng(0x5eed0203);
  let trues = 0;
  let falses = 0;
  for (let i = 1n; i < 8n; i++) {
    const seed = rng.bytes(32);
    const e = expandSeed(seed);
    const A = add(mul(e.scalar, BASE), smallOrderPoint(i));
    const aBytes = encodePoint(A);
    for (let j = 0; j < 12; j++) {
      const m = new TextEncoder().encode(`mix${i}-${j}`);
      const s = signWith(e.scalar, e.prefix, aBytes, m);
      if (agree(aBytes, m, s, `mixed i=${i}`)) trues++;
      else falses++;
    }
  }
  assert.ok(trues > 0 && falses > 0, `trues ${trues} falses ${falses}`);
});

test('CRYPTO-VER-1: verify agrees with the oracle on S + L and other out-of-range S for the R vectors', () => {
  for (const r of R) {
    const s = hex(r.signature);
    const S = leToInt(s.subarray(32));
    for (const s2v of [S + L, S + 8n * L, L, L - 1n, 2n ** 256n - 1n, 2n ** 255n + S]) {
      if (s2v >= 2n ** 256n) continue;
      agree(hex(r.publicKey), hex(r.message), concat(s.subarray(0, 32), intToLe(s2v)), `${r.id} S=${s2v}`);
    }
  }
});

// ---------- verifyValue ----------

test('CRYPTO-VER-4: SV-E3 publicKey, then signature, are checked before encode', () => {
  const sv1 = hex(SV.SV1.signature);
  const pk = hex(rRow('R1').publicKey);
  assertCryptoError(() => callUnknown(verifyValue, hex('00'), undefined, sv1), 'PUBLIC_KEY_LENGTH', 'SV-E3 key');
  assertCryptoError(() => callUnknown(verifyValue, pk, undefined, hex('00')), 'SIGNATURE_LENGTH', 'SV-E3 signature');
});

test('CRYPTO-VER-4: SV-E2 encode errors propagate from verifyValue', () => {
  const pk = hex(rRow('R1').publicKey);
  assertSyrupError(() => callUnknown(verifyValue, pk, undefined, hex(SV.SV1.signature)), 'INVALID_VALUE');
  assertSyrupError(() => verifyValue(pk, [[]], hex(SV.SV1.signature), { maxDepth: 1 }), 'LIMIT_DEPTH');
});

test('CRYPTO-VER-4, CRYPTO-ERR-2: verifyValue validation order over a matrix of faults', () => {
  const pk = hex(rRow('R1').publicKey);
  const sig = hex(SV.SV1.signature);
  const pks: unknown[] = [pk, hex('00'), 'x', undefined];
  const vals: unknown[] = ['hello', undefined, [[[]]], {}];
  const sigs: unknown[] = [sig, hex('00'), null, new Uint16Array(32)];
  const opts: unknown[] = [undefined, null, { maxDepth: 1 }, { maxDepth: -1 }];
  for (const p of pks) {
    for (const val of vals) {
      for (const s of sigs) {
        for (const o of opts) {
          let want: Expected;
          if (!(p instanceof Uint8Array)) want = TYPE;
          else if (p.byteLength !== 32) want = cerr('PUBLIC_KEY_LENGTH');
          else if (!(s instanceof Uint8Array)) want = TYPE;
          else if (s.byteLength !== 64) want = cerr('SIGNATURE_LENGTH');
          else {
            const enc = outcome(() => callUnknown(encode, val, o));
            assert.notEqual(enc.kind, 'other');
            want = enc.kind === 'other' ? NONE : enc;
          }
          assertThrowsExpected(() => callUnknown(verifyValue, p, val, s, o), want, `vv ${String(p)} ${String(val)} ${String(s)} ${JSON.stringify(o)}`);
        }
      }
    }
  }
});

test('CRYPTO-VER-4: verifyValue(pk, v, s, o) equals verify(pk, encode(v, o), s) (seeded corpus)', () => {
  const rng = new Prng(0x5eed0204);
  const kp = kpR('R1');
  for (let i = 0; i < 40; i++) {
    const val = randomValue(rng, 3);
    const good = signValue(kp.privateKey, val);
    const bad = good.slice();
    const bi = rng.int(64);
    bad[bi] = bad[bi]! ^ (1 << rng.int(8));
    for (const s of [good, bad, rng.bytes(64)]) {
      assert.equal(verifyValue(kp.publicKey, val, s), verify(kp.publicKey, encode(val), s));
      assert.equal(verifyValue(kp.publicKey, val, s, { maxDepth: 10 }), verify(kp.publicKey, encode(val, { maxDepth: 10 }), s));
    }
  }
});

test('CRYPTO-VER-4, CRYPTO-OUT-2: verifyValue accepts Buffer and view arguments', () => {
  const pk = hex(rRow('R1').publicKey);
  const sig = hex(SV.SV1.signature);
  const vals = svValues();
  assert.equal(verifyValue(Buffer.from(pk), vals['SV1']!, Buffer.from(sig)), true);
  assert.equal(verifyValue(concat(hex('ff'), pk).subarray(1), vals['SV1']!, concat(sig, hex('00')).subarray(0, 64)), true);
});

// ---------- CRYPTO-VER-5 ----------

test('CRYPTO-VER-5: SV-E1 verifyValue(pk, decode(SV3.encoded), SV3.signature) is true', () => {
  const pk = hex(rRow('R1').publicKey);
  assert.equal(verifyValue(pk, decode(hex(SV.SV3.encoded)), hex(SV.SV3.signature)), true);
});

test('CRYPTO-VER-5: verify(publicKeyOf(k), m, sign(k, m)) for random keys and messages (seeded corpus)', () => {
  const rng = new Prng(0x5eed0205);
  for (let i = 0; i < 60; i++) {
    const kp = keyPairFromSeed(rng.bytes(32));
    const m = rng.bytes(rng.int(i < 5 ? 1 : 500));
    assert.equal(verify(kp.publicKey, m, sign(kp.privateKey, m)), true);
    assert.equal(verify(publicKeyOf(kp.privateKey), m, sign(kp.privateKey, m)), true);
  }
  for (let i = 0; i < 10; i++) {
    const seed = rng.bytes(32);
    const m = rng.bytes(rng.int(100));
    assert.equal(verify(expandSeed(seed).publicKey, m, oracleSign(seed, m)), true, 'oracle-made signature');
  }
});

test('CRYPTO-VER-5: verifyValue(pk, v, signValue(k, v)) and decode equivalence for random values (seeded corpus)', () => {
  const rng = new Prng(0x5eed0206);
  const kp = keyPairFromSeed(rng.bytes(32));
  for (let i = 0; i < 50; i++) {
    const val = randomValue(rng, 4);
    assert.equal(verifyValue(kp.publicKey, val, signValue(kp.privateKey, val)), true);
    const b = encode(val);
    for (const s of [sign(kp.privateKey, b), rng.bytes(64)]) {
      assert.equal(verifyValue(kp.publicKey, decode(b), s), verify(kp.publicKey, b, s));
    }
  }
});
