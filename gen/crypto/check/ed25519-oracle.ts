// Independent BigInt transcription of RFC 8032 sections 5.1.2-5.1.7 (Ed25519),
// used as an oracle by the crypto checks. Strict decoding, cofactorless
// verification, S < L: exactly CRYPTO-VER-1. A lenient decoder (y mod p,
// x0 ignored when x = 0) is provided only to construct adversarial cases.
import { sha512 } from './util.ts';

export const P = 2n ** 255n - 19n;
export const L = 2n ** 252n + 27742317777372353535851937790883648493n;

function mod(a: bigint, m: bigint = P): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function pow(b: bigint, e: bigint, m: bigint = P): bigint {
  let r = 1n;
  b = mod(b, m);
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return r;
}

function inv(a: bigint): bigint {
  return pow(a, P - 2n);
}

export const D = mod(-121665n * inv(121666n));
const D2 = mod(2n * D);
const SQRT_M1 = pow(2n, (P - 1n) / 4n);

/** Extended homogeneous coordinates (RFC 8032 5.1.4). */
export interface Point {
  readonly X: bigint;
  readonly Y: bigint;
  readonly Z: bigint;
  readonly T: bigint;
}

export const IDENTITY: Point = { X: 0n, Y: 1n, Z: 1n, T: 0n };

export function add(p: Point, q: Point): Point {
  const A = mod((p.Y - p.X) * (q.Y - q.X));
  const B = mod((p.Y + p.X) * (q.Y + q.X));
  const C = mod(p.T * D2 * q.T);
  const Dd = mod(p.Z * 2n * q.Z);
  const E = B - A;
  const F = Dd - C;
  const G = Dd + C;
  const H = B + A;
  return { X: mod(E * F), Y: mod(G * H), T: mod(E * H), Z: mod(F * G) };
}

function double(p: Point): Point {
  const A = mod(p.X * p.X);
  const B = mod(p.Y * p.Y);
  const C = mod(2n * p.Z * p.Z);
  const H = A + B;
  const E = H - mod((p.X + p.Y) * (p.X + p.Y));
  const G = A - B;
  const F = C + G;
  return { X: mod(E * F), Y: mod(G * H), T: mod(E * H), Z: mod(F * G) };
}

export function negate(p: Point): Point {
  return { X: mod(-p.X), Y: p.Y, Z: p.Z, T: mod(-p.T) };
}

export function mul(k: bigint, p: Point): Point {
  let r = IDENTITY;
  let q = p;
  while (k > 0n) {
    if (k & 1n) r = add(r, q);
    q = double(q);
    k >>= 1n;
  }
  return r;
}

/** [a]P1 + [b]P2 by Shamir's trick. */
function mul2(a: bigint, p1: Point, b: bigint, p2: Point): Point {
  const both = add(p1, p2);
  const n = Math.max(a.toString(2).length, b.toString(2).length);
  let r = IDENTITY;
  for (let i = n - 1; i >= 0; i--) {
    r = double(r);
    const bi = BigInt(i);
    const x = (a >> bi) & 1n;
    const y = (b >> bi) & 1n;
    if (x && y) r = add(r, both);
    else if (x) r = add(r, p1);
    else if (y) r = add(r, p2);
  }
  return r;
}

export function leToInt(b: Uint8Array): bigint {
  let r = 0n;
  for (let i = b.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(b[i]!);
  return r;
}

export function intToLe(n: bigint, len = 32): Uint8Array {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Number(n & 0xffn);
    n >>= 8n;
  }
  return out;
}

export function encodePoint(p: Point): Uint8Array {
  const zi = inv(p.Z);
  const x = mod(p.X * zi);
  const y = mod(p.Y * zi);
  return intToLe(y | ((x & 1n) << 255n));
}

/** RFC 8032 5.1.3. strict: y >= p fails, x = 0 with x0 = 1 fails.
 *  lenient: y is reduced mod p and x0 is ignored when x = 0. */
export function decodePoint(bytes: Uint8Array, strict: boolean): Point | null {
  if (bytes.length !== 32) return null;
  const n = leToInt(bytes);
  const x0 = n >> 255n;
  let y = n & ((1n << 255n) - 1n);
  if (y >= P) {
    if (strict) return null;
    y -= P;
  }
  const y2 = mod(y * y);
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const x2 = mod(u * inv(v));
  if (x2 === 0n) {
    if (x0 === 1n && strict) return null;
    return { X: 0n, Y: y, Z: 1n, T: 0n };
  }
  let x = pow(x2, (P + 3n) / 8n);
  if (mod(x * x - x2) !== 0n) x = mod(x * SQRT_M1);
  if (mod(x * x - x2) !== 0n) return null;
  if ((x & 1n) !== x0) x = P - x;
  return { X: x, Y: y, Z: 1n, T: mod(x * y) };
}

export const BASE: Point = decodePoint(intToLe(mod(4n * inv(5n))), true)!;

export function pointEq(p: Point, q: Point): boolean {
  return mod(p.X * q.Z - q.X * p.Z) === 0n && mod(p.Y * q.Z - q.Y * p.Z) === 0n;
}

export interface ExpandedKey {
  readonly scalar: bigint;
  readonly prefix: Uint8Array;
  readonly publicKey: Uint8Array;
}

/** RFC 8032 5.1.5. */
export function expandSeed(seed: Uint8Array): ExpandedKey {
  const h = sha512(seed);
  const a = h.slice(0, 32);
  a[0] = a[0]! & 0xf8;
  a[31] = (a[31]! & 0x7f) | 0x40;
  const scalar = leToInt(a);
  return { scalar, prefix: h.slice(32, 64), publicKey: encodePoint(mul(scalar, BASE)) };
}

function hashToScalar(...parts: readonly Uint8Array[]): bigint {
  let n = 0;
  for (const p of parts) n += p.length;
  const buf = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    buf.set(p, o);
    o += p.length;
  }
  return mod(leToInt(sha512(buf)), L);
}

/** RFC 8032 5.1.6 with an explicit scalar, prefix and public key bytes. */
export function signWith(scalar: bigint, prefix: Uint8Array, publicKey: Uint8Array, msg: Uint8Array): Uint8Array {
  const r = hashToScalar(prefix, msg);
  const R = encodePoint(mul(r, BASE));
  const k = hashToScalar(R, publicKey, msg);
  const S = mod(r + k * scalar, L);
  const out = new Uint8Array(64);
  out.set(R, 0);
  out.set(intToLe(S), 32);
  return out;
}

export function oracleSign(seed: Uint8Array, msg: Uint8Array): Uint8Array {
  const e = expandSeed(seed);
  return signWith(e.scalar, e.prefix, e.publicKey, msg);
}

/** k = SHA-512(R || A || M) mod L. */
export function challenge(sig: Uint8Array, publicKey: Uint8Array, msg: Uint8Array): bigint {
  return hashToScalar(sig.subarray(0, 32), publicKey, msg);
}

/** CRYPTO-VER-1 (strict = true). With strict = false the key is decoded leniently
 *  (everything else unchanged), modelling a lenient platform. */
export function oracleVerify(publicKey: Uint8Array, msg: Uint8Array, sig: Uint8Array, strict = true): boolean {
  if (publicKey.length !== 32 || sig.length !== 64) throw new Error('oracle: bad lengths');
  const S = leToInt(sig.subarray(32, 64));
  if (S >= L) return false;
  const A = decodePoint(publicKey, strict);
  if (A === null) return false;
  const k = challenge(sig, publicKey, msg);
  const Q = mul2(S, BASE, k, negate(A));
  const enc = encodePoint(Q);
  const R = sig.subarray(0, 32);
  for (let i = 0; i < 32; i++) if (enc[i] !== R[i]) return false;
  return true;
}

/** The cofactored equation [8][S]B = [8]R' + [8][k]A' (R' and A' decoded strictly). */
export function oracleVerifyCofactored(publicKey: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  const S = leToInt(sig.subarray(32, 64));
  if (S >= L) return false;
  const A = decodePoint(publicKey, true);
  const R = decodePoint(sig.subarray(0, 32), true);
  if (A === null || R === null) return false;
  const k = challenge(sig, publicKey, msg);
  const lhs = mul(8n, mul(S, BASE));
  const rhs = mul(8n, add(R, mul(k, A)));
  return pointEq(lhs, rhs);
}

/** The CRYPTO-VER-2 byte test: the 40 non-canonical public key encodings. */
export function isNonCanonicalKeyByteTest(a: Uint8Array): boolean {
  if (a.length !== 32) return false;
  let mid = true;
  for (let i = 1; i <= 30; i++) if (a[i] !== 0xff) mid = false;
  if ((a[31]! & 0x7f) === 0x7f && mid && a[0]! >= 0xed) return true;
  let zeros = true;
  for (let i = 1; i <= 30; i++) if (a[i] !== 0) zeros = false;
  if (a[0] === 0x01 && zeros && a[31] === 0x80) return true;
  if (a[0] === 0xec && mid && a[31] === 0xff) return true;
  return false;
}

/** All 40 encodings matched by the byte test, in a fixed order. */
export function nonCanonicalKeys(): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let b0 = 0xed; b0 <= 0xff; b0++) {
    for (const top of [0x7f, 0xff]) {
      const a = new Uint8Array(32).fill(0xff);
      a[0] = b0;
      a[31] = top;
      out.push(a);
    }
  }
  const one = new Uint8Array(32);
  one[0] = 0x01;
  one[31] = 0x80;
  out.push(one);
  const m1 = new Uint8Array(32).fill(0xff);
  m1[0] = 0xec;
  out.push(m1);
  return out;
}

/** The 8 points of order dividing 8, canonically encoded. */
export function smallOrderEncodings(): Uint8Array[] {
  // N25's order-8 point T (spec table N notes).
  const tBytes = new Uint8Array(32);
  const tHex = 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a';
  for (let i = 0; i < 32; i++) tBytes[i] = parseInt(tHex.slice(2 * i, 2 * i + 2), 16);
  const T = decodePoint(tBytes, true)!;
  const out: Uint8Array[] = [];
  for (let i = 0n; i < 8n; i++) out.push(encodePoint(mul(i, T)));
  return out;
}

export function smallOrderPoint(i: bigint): Point {
  return decodePoint(smallOrderEncodings()[Number(i)]!, true)!;
}
