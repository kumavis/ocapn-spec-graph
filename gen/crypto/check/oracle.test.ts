// Property tests against the independent BigInt RFC 8032 reference (ref.ts), fixed seeds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  isValidPublicKey,
  sign,
  verify,
  signValue,
  verifyValue,
  publicId,
  sessionId,
  comparePublicIds,
} from '../index.ts';
import { encode, decode, symbol, struct, record, SyrupError } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as ref from './ref.ts';
import { Prng } from './ref.ts';
import { hex, toHex, fixed } from './helpers.ts';
import * as V from './vectors.data.ts';

function setBit(b: Uint8Array, bit: number): Uint8Array {
  const c = Uint8Array.from(b);
  c[bit >> 3] = (c[bit >> 3] ?? 0) ^ (1 << (bit & 7));
  return c;
}

interface Entry {
  readonly seed: Uint8Array;
  readonly key: ref.RefKey;
  readonly msg: Uint8Array;
  readonly sig: Uint8Array;
}

const corpusRng = new Prng(0xc0ffee);
const CORPUS: Entry[] = [];
for (let i = 0; i < 24; i++) {
  const seed = corpusRng.bytes(32);
  const key = ref.refKeyFromSeed(seed);
  const len = i < 4 ? i : corpusRng.int(300);
  const msg = corpusRng.bytes(len);
  CORPUS.push({ seed, key, msg, sig: ref.refSign(key, msg) });
}

function check(A: Uint8Array, m: Uint8Array, s: Uint8Array, what: string): boolean {
  const want = ref.refVerify(A, m, s);
  let got: boolean;
  try {
    got = verify(A, m, s);
  } catch (e) {
    assert.fail(`${what}: verify threw ${String(e)}`);
  }
  assert.equal(got, want, what);
  return want;
}

// ------------------------------------------------------------------ key derivation and signing

test('CRYPTO-KEY-1, CRYPTO-SIGN-1, CRYPTO-KEY-5: keyPairFromSeed and sign agree with the reference on random seeds and messages', () => {
  const rng = new Prng(1);
  const seeds: Uint8Array[] = [new Uint8Array(32), new Uint8Array(32).fill(0xff), new Uint8Array(32).fill(0x80)];
  for (let i = 0; i < 40; i++) seeds.push(rng.bytes(32));
  for (const seed of seeds) {
    const k = ref.refKeyFromSeed(seed);
    const kp = keyPairFromSeed(seed);
    assert.equal(toHex(kp.publicKey), toHex(k.publicKey), toHex(seed));
    assert.equal(toHex(publicKeyOf(kp.privateKey)), toHex(k.publicKey));
    for (const len of [0, 1, rng.int(64), 64 + rng.int(200), 127, 128, 129, 1000 + rng.int(1500)]) {
      const m = rng.bytes(len);
      assert.equal(toHex(sign(kp.privateKey, m)), toHex(ref.refSign(k, m)), `seed ${toHex(seed)} len ${len}`);
    }
  }
});

test('CRYPTO-PKV-2, CRYPTO-VER-5: keys from random seeds are valid and their signatures verify', () => {
  const rng = new Prng(2);
  for (let i = 0; i < 30; i++) {
    const kp = keyPairFromSeed(rng.bytes(32));
    assert.equal(isValidPublicKey(kp.publicKey), true);
    const m = rng.bytes(rng.int(100));
    assert.equal(verify(publicKeyOf(kp.privateKey), m, sign(kp.privateKey, m)), true);
  }
});

test('CRYPTO-KEY-6: generateKeyPair(random) equals keyPairFromSeed on the source bytes', () => {
  const rng = new Prng(3);
  for (let i = 0; i < 10; i++) {
    const seed = rng.bytes(32);
    const src = fixed(seed);
    const kp = generateKeyPair(src);
    const kq = keyPairFromSeed(seed);
    assert.deepEqual(src.calls, [[32]]);
    assert.equal(toHex(kp.publicKey), toHex(kq.publicKey));
    for (let j = 0; j < 3; j++) {
      const m = rng.bytes(rng.int(80));
      assert.equal(toHex(sign(kp.privateKey, m)), toHex(sign(kq.privateKey, m)));
    }
  }
});

// ------------------------------------------------------------------ verify corpus and mutations

test('CRYPTO-VER-1, CRYPTO-VER-5: valid corpus signatures verify', () => {
  for (const e of CORPUS) assert.equal(check(e.key.publicKey, e.msg, e.sig, 'corpus'), true);
});

test('CRYPTO-VER-1, CRYPTO-VER-2: every single-bit flip of signature and key (two corpus entries) agrees with the reference', () => {
  for (const e of CORPUS.slice(0, 2)) {
    for (let bit = 0; bit < 512; bit++) check(e.key.publicKey, e.msg, setBit(e.sig, bit), `sig bit ${bit}`);
    for (let bit = 0; bit < 256; bit++) check(setBit(e.key.publicKey, bit), e.msg, e.sig, `key bit ${bit}`);
  }
});

test('CRYPTO-VER-1: every single-bit flip of short messages agrees with the reference', () => {
  for (const e of CORPUS.slice(1, 4)) {
    for (let bit = 0; bit < e.msg.length * 8; bit++) {
      assert.equal(check(e.key.publicKey, setBit(e.msg, bit), e.sig, `msg bit ${bit}`), false);
    }
    // appending or dropping a byte
    const longer = ref.concat(e.msg, new Uint8Array([0]));
    assert.equal(check(e.key.publicKey, longer, e.sig, 'msg extended'), false);
    if (e.msg.length > 0) assert.equal(check(e.key.publicKey, e.msg.subarray(1), e.sig, 'msg shortened'), false);
  }
});

test('CRYPTO-VER-1, CRYPTO-VER-2: random single-bit and single-byte mutations of key, message and signature', () => {
  const rng = new Prng(4);
  for (const e of CORPUS) {
    for (let j = 0; j < 12; j++) {
      check(e.key.publicKey, e.msg, setBit(e.sig, rng.int(512)), 'sig bit');
      check(setBit(e.key.publicKey, rng.int(256)), e.msg, e.sig, 'key bit');
      if (e.msg.length > 0) check(e.key.publicKey, setBit(e.msg, rng.int(e.msg.length * 8)), e.sig, 'msg bit');
    }
    for (let j = 0; j < 6; j++) {
      const s = Uint8Array.from(e.sig);
      s[rng.int(64)] = rng.int(256);
      check(e.key.publicKey, e.msg, s, 'sig byte');
      const a = Uint8Array.from(e.key.publicKey);
      a[rng.int(32)] = rng.int(256);
      check(a, e.msg, e.sig, 'key byte');
      if (e.msg.length > 0) {
        const m = Uint8Array.from(e.msg);
        m[rng.int(m.length)] = rng.int(256);
        check(e.key.publicKey, m, e.sig, 'msg byte');
      }
    }
  }
});

test('CRYPTO-VER-2: S + jL (same scalar mod L) and S >= L never verify', () => {
  for (const e of CORPUS.slice(0, 8)) {
    const S = ref.leToBig(e.sig.subarray(32));
    for (let j = 1n; S + j * ref.L < 1n << 256n; j++) {
      const s = ref.concat(e.sig.subarray(0, 32), ref.bigToLe(S + j * ref.L, 32));
      assert.equal(check(e.key.publicKey, e.msg, s, `S + ${j}L`), false);
    }
    for (const big of [ref.L, ref.L + 1n, (1n << 255n), (1n << 256n) - 1n]) {
      assert.equal(check(e.key.publicKey, e.msg, ref.concat(e.sig.subarray(0, 32), ref.bigToLe(big, 32)), 'S big'), false);
    }
    // S = L - 1 is in range: the reference decides (false, the equation fails)
    check(e.key.publicKey, e.msg, ref.concat(e.sig.subarray(0, 32), ref.bigToLe(ref.L - 1n, 32)), 'S = L-1');
  }
});

test('CRYPTO-VER-1, CRYPTO-VER-2: R must be the canonical encoding (identity R with S = k·s, canonical and non-canonical)', () => {
  const idCanon = hex('01' + '00'.repeat(31));
  const idNonCanon = [hex('ee' + 'ff'.repeat(30) + '7f'), hex('01' + '00'.repeat(30) + '80')];
  const rng = new Prng(5);
  for (const e of CORPUS.slice(0, 6)) {
    const m = rng.bytes(rng.int(40));
    for (const R of [idCanon, ...idNonCanon]) {
      const k = ref.challenge(R, e.key.publicKey, m);
      const S = (k * e.key.scalar) % ref.L;
      const sig = ref.concat(R, ref.bigToLe(S, 32));
      const want = R === idCanon;
      assert.equal(check(e.key.publicKey, m, sig, `R=${toHex(R)}`), want);
    }
  }
});

// ------------------------------------------------------------------ special encodings

/** Finds a message whose challenge for R = identity satisfies k ≡ 0 mod order, so [0]B − [k]A = identity. */
function identitySig(A: Uint8Array, order: bigint, tag: number): { m: Uint8Array; sig: Uint8Array } {
  const R = hex('01' + '00'.repeat(31));
  for (let i = 0; ; i++) {
    const m = new Uint8Array([tag, i & 0xff, i >> 8]);
    if (ref.challenge(R, A, m) % order === 0n) return { m, sig: ref.concat(R, new Uint8Array(32)) };
  }
}

test('CRYPTO-VER-2: the 8 small-order keys are rejected even when the equation holds', () => {
  const rng = new Prng(6);
  for (const z of V.Z) {
    const A = hex(z.encoding);
    const Ap = ref.decodePoint(A);
    assert.ok(Ap !== null);
    // S = 0 and R = encoding of −[k]A: the cofactorless equation holds for any message
    for (let j = 0; j < 4; j++) {
      const m = rng.bytes(rng.int(20));
      for (let tries = 0; tries < 64; tries++) {
        const Rcand = ref.encodePoint(ref.mul(BigInt(rng.int(8)), Ap));
        const k = ref.challenge(Rcand, A, m);
        if (toHex(ref.encodePoint(ref.neg(ref.mul(k, Ap)))) === toHex(Rcand)) {
          const sig = ref.concat(Rcand, new Uint8Array(32));
          assert.equal(verify(A, m, sig), false, `${z.id} equation holds`);
          break;
        }
      }
    }
    const { m, sig } = identitySig(A, BigInt(z.order), 1);
    assert.equal(verify(A, m, sig), false, `${z.id} identity signature`);
    assert.equal(ref.refVerify(A, m, sig), false);
    assert.equal(isValidPublicKey(A), false);
  }
});

test('CRYPTO-VER-2, CRYPTO-PKV-1: the 40 non-canonical key encodings (generated) fail verify and isValidPublicKey', () => {
  const all = ref.nonCanonicalEncodings();
  assert.equal(all.length, 40);
  for (const A of all) {
    // the node's byte test
    const a31 = A[31] ?? 0;
    const midFF = A.subarray(1, 31).every((x) => x === 0xff);
    const yGeP = (a31 & 0x7f) === 0x7f && midFF && (A[0] ?? 0) >= 0xed;
    const x0 = toHex(A) === '01' + '00'.repeat(30) + '80' || toHex(A) === 'ec' + 'ff'.repeat(31);
    assert.ok(yGeP || x0, toHex(A));
    assert.equal(ref.decodePoint(A), null);
    assert.equal(isValidPublicKey(A), false, toHex(A));
    const lenient = ref.decodeLenient(A);
    if (lenient !== null && ref.isIdentity(ref.mul(8n, lenient))) {
      // build a signature that holds under the lenient point
      const order = BigInt(ref.pointOrderDividing8(lenient));
      const { m, sig } = identitySig(A, order, 2);
      const k = ref.challenge(sig.subarray(0, 32), A, m);
      assert.ok(ref.isIdentity(ref.mul(k, lenient)));
      assert.equal(verify(A, m, sig), false, `lenient-valid ${toHex(A)}`);
    }
    assert.equal(verify(A, new Uint8Array([0x72]), hex('01' + '00'.repeat(63))), false, toHex(A));
  }
});

test('CRYPTO-VER-2: the CRYPTO-VER-2 byte test matches strict decoding failure for y >= p and x = 0 sign (random keys)', () => {
  const rng = new Prng(7);
  for (let i = 0; i < 400; i++) {
    const A = rng.bytes(32);
    if (i % 4 === 0) {
      A.fill(0xff, 1, 31);
      A[31] = (A[31] ?? 0) | 0x7f;
    }
    const y = ref.leToBig(A) & ((1n << 255n) - 1n);
    const byteTest = ((A[31] ?? 0) & 0x7f) === 0x7f && A.subarray(1, 31).every((x) => x === 0xff) && (A[0] ?? 0) >= 0xed;
    assert.equal(byteTest, y >= ref.P);
  }
});

test('CRYPTO-VER-1, CRYPTO-PKV-1: mixed-order keys (valid key + each small-order point) — isValidPublicKey false, verify per the cofactorless equation', () => {
  let trues = 0;
  let falses = 0;
  const torsion = V.Z.map((z) => ({ id: z.id, order: BigInt(z.order), p: ref.decodePoint(hex(z.encoding)) }));
  for (const e of CORPUS.slice(0, 4)) {
    const base = ref.mulBase(e.key.scalar);
    for (const t of torsion) {
      if (t.p === null || t.order === 1n) continue;
      const Ab = ref.encodePoint(ref.add(base, t.p));
      assert.equal(isValidPublicKey(Ab), false, `mixed ${t.id}`);
      assert.equal(ref.refIsValid(Ab), false);
      for (let j = 0; j < 12; j++) {
        const m = new Uint8Array([j, 0x55]);
        const sig = ref.refSignRaw(e.key.scalar, e.key.prefix, Ab, m);
        const k = ref.challenge(sig.subarray(0, 32), Ab, m);
        const want = k % t.order === 0n;
        assert.equal(check(Ab, m, sig, `mixed ${t.id} m${j}`), want);
        if (want) trues++;
        else falses++;
      }
    }
  }
  assert.ok(trues > 0 && falses > 0, `both outcomes seen (${trues}/${falses})`);
});

test('CRYPTO-PKV-1: isValidPublicKey agrees with the reference on random 32-byte strings, subgroup points and mixed points', () => {
  const rng = new Prng(8);
  let valid = 0;
  for (let i = 0; i < 150; i++) {
    const A = rng.bytes(32);
    const want = ref.refIsValid(A);
    if (want) valid++;
    assert.equal(isValidPublicKey(A), want, toHex(A));
  }
  const tors = ref.torsionPoints();
  for (let i = 0; i < 40; i++) {
    const s = ref.leToBig(rng.bytes(32)) % ref.L;
    const Ppt = ref.mulBase(s === 0n ? 1n : s);
    assert.equal(isValidPublicKey(ref.encodePoint(Ppt)), true);
    const t = tors[1 + rng.int(7)];
    assert.ok(t !== undefined);
    assert.equal(isValidPublicKey(ref.encodePoint(ref.add(Ppt, t))), false);
  }
  // small scalars, including L-1 ([L-1]B = -B)
  for (const s of [1n, 2n, 3n, 8n, ref.L - 1n, ref.L - 2n]) assert.equal(isValidPublicKey(ref.encodePoint(ref.mulBase(s))), true);
  assert.ok(valid === 0 || valid < 150);
});

test('CRYPTO-VER-1, CRYPTO-VER-3: verify with random 32-byte keys and random signatures agrees with the reference and never throws', () => {
  const rng = new Prng(9);
  for (let i = 0; i < 150; i++) {
    const A = rng.bytes(32);
    const s = rng.bytes(64);
    if (i % 2 === 0) s[63] = (s[63] ?? 0) & 0x0f; // S < L likely
    check(A, rng.bytes(rng.int(10)), s, 'random');
  }
  // random keys with a corpus signature
  for (let i = 0; i < 50; i++) {
    const e = rng.pick(CORPUS);
    check(rng.bytes(32), e.msg, e.sig, 'random key, real sig');
  }
});

// ------------------------------------------------------------------ identifiers

test('CRYPTO-ID-1, CRYPTO-ID-2: publicId equals SHA-256(SHA-256(own Syrup bytes)) for random 32-byte strings', () => {
  const rng = new Prng(10);
  for (let i = 0; i < 100; i++) {
    const pk = rng.bytes(32);
    assert.equal(toHex(publicId(pk)), toHex(ref.refPublicId(pk)));
  }
});

test('CRYPTO-SID-1, CRYPTO-SID-2, CRYPTO-CMP-1: sessionId and comparePublicIds agree with the reference', () => {
  const rng = new Prng(11);
  for (let i = 0; i < 200; i++) {
    const a = rng.bytes(32);
    const b = Uint8Array.from(a);
    const mode = rng.int(4);
    if (mode === 0) b.set(rng.bytes(32));
    else if (mode === 1) b[rng.int(32)] = rng.int(256);
    else if (mode === 2) b[31] = (b[31] ?? 0) ^ 1;
    // mode 3: equal
    assert.equal(comparePublicIds(a, b), ref.refCompare(a, b));
    assert.equal(comparePublicIds(b, a), ref.refCompare(b, a));
    const sid = sessionId(a, b);
    assert.equal(toHex(sid), toHex(ref.refSessionId(a, b)));
    assert.equal(toHex(sessionId(b, a)), toHex(sid));
  }
});

// ------------------------------------------------------------------ values

function randValue(rng: Prng, depth: number): SyrupValue {
  const kind = rng.int(depth > 2 ? 6 : 9);
  switch (kind) {
    case 0:
      return rng.int(2) === 0;
    case 1:
      return BigInt(rng.int(2000)) - 1000n;
    case 2:
      return rng.int(1000) / 8;
    case 3:
      return 'str' + String(rng.int(100));
    case 4:
      return symbol('sym' + String(rng.int(20)));
    case 5:
      return rng.bytes(rng.int(40));
    case 6: {
      const n = rng.int(4);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(randValue(rng, depth + 1));
      return out;
    }
    case 7: {
      const n = rng.int(4);
      const entries: [SyrupValue, SyrupValue][] = [];
      for (let i = 0; i < n; i++) entries.push([String(i) + 'k' + String(rng.int(5)), randValue(rng, depth + 1)]);
      return struct(entries);
    }
    default: {
      const n = rng.int(3);
      const fields: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fields.push(randValue(rng, depth + 1));
      return record(symbol('lbl'), fields);
    }
  }
}

test('CRYPTO-SIGN-3, CRYPTO-VER-4, CRYPTO-VER-5: signValue/verifyValue equal sign/verify over encode, on random values', () => {
  const rng = new Prng(12);
  const kp = keyPairFromSeed(rng.bytes(32));
  const other = keyPairFromSeed(rng.bytes(32)).publicKey;
  for (let i = 0; i < 120; i++) {
    const v = randValue(rng, 0);
    let enc: Uint8Array;
    try {
      enc = encode(v);
    } catch (e) {
      assert.ok(e instanceof SyrupError);
      const code = e.code;
      assert.throws(() => signValue(kp.privateKey, v), (x: unknown) => x instanceof SyrupError && x.code === code);
      continue;
    }
    const s = signValue(kp.privateKey, v);
    assert.equal(toHex(s), toHex(sign(kp.privateKey, enc)));
    assert.equal(verifyValue(kp.publicKey, v, s), true);
    assert.equal(verifyValue(other, v, s), false);
    // decode equivalence: verifyValue(pk, decode(b), s) === verify(pk, b, s)
    const dv = decode(enc);
    assert.equal(verifyValue(kp.publicKey, dv, s), verify(kp.publicKey, enc, s));
    const bad = Uint8Array.from(s);
    const bi = rng.int(64);
    bad[bi] = (bad[bi] ?? 0) ^ (1 << rng.int(8));
    assert.equal(verifyValue(kp.publicKey, dv, bad), verify(kp.publicKey, enc, bad));
    const rnd = rng.bytes(64);
    assert.equal(verifyValue(kp.publicKey, dv, rnd), verify(kp.publicKey, enc, rnd));
  }
});
