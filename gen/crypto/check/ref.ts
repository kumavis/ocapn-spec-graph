// Independent reference model for the crypto node, used as an oracle by the checks.
// Written from RFC 8032 and FIPS 180-4 and the node's text only; it shares no code with the unit.
// Everything here is slow, simple BigInt / 32-bit arithmetic.

// ---------------------------------------------------------------- bytes

export function hex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(s)) throw new Error(`bad hex ${s}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}

export function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

export function ascii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Unsigned lexicographic comparison (own transcription). */
export function refCompare(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

export function leToBig(b: Uint8Array): bigint {
  let r = 0n;
  for (let i = b.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(b[i] ?? 0);
  return r;
}

export function bigToLe(x: bigint, len: number): Uint8Array {
  const out = new Uint8Array(len);
  let v = x;
  for (let i = 0; i < len; i++) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  if (v !== 0n) throw new Error('bigToLe overflow');
  return out;
}

// ---------------------------------------------------------------- SHA-256 (FIPS 180-4)

const K256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return ((x >>> n) | (x << (32 - n))) >>> 0;
}

function pad(msg: Uint8Array, block: number, lenBytes: number): Uint8Array {
  const bitLen = BigInt(msg.length) * 8n;
  let total = msg.length + 1 + lenBytes;
  total = Math.ceil(total / block) * block;
  const out = new Uint8Array(total);
  out.set(msg);
  out[msg.length] = 0x80;
  let v = bitLen;
  for (let i = total - 1; i >= total - lenBytes; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

export function sha256(msg: Uint8Array): Uint8Array {
  const H = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const m = pad(msg, 64, 8);
  const W = new Uint32Array(64);
  for (let off = 0; off < m.length; off += 64) {
    for (let t = 0; t < 16; t++) {
      const j = off + 4 * t;
      W[t] = (((m[j] ?? 0) << 24) | ((m[j + 1] ?? 0) << 16) | ((m[j + 2] ?? 0) << 8) | (m[j + 3] ?? 0)) >>> 0;
    }
    for (let t = 16; t < 64; t++) {
      const w15 = W[t - 15] ?? 0;
      const w2 = W[t - 2] ?? 0;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      W[t] = ((W[t - 16] ?? 0) + s0 + (W[t - 7] ?? 0) + s1) >>> 0;
    }
    let a = H[0] ?? 0, b = H[1] ?? 0, c = H[2] ?? 0, d = H[3] ?? 0;
    let e = H[4] ?? 0, f = H[5] ?? 0, g = H[6] ?? 0, h = H[7] ?? 0;
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + (K256[t] ?? 0) + (W[t] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] ?? 0) + a;
    H[1] = (H[1] ?? 0) + b;
    H[2] = (H[2] ?? 0) + c;
    H[3] = (H[3] ?? 0) + d;
    H[4] = (H[4] ?? 0) + e;
    H[5] = (H[5] ?? 0) + f;
    H[6] = (H[6] ?? 0) + g;
    H[7] = (H[7] ?? 0) + h;
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const v = H[i] ?? 0;
    out[4 * i] = v >>> 24;
    out[4 * i + 1] = (v >>> 16) & 0xff;
    out[4 * i + 2] = (v >>> 8) & 0xff;
    out[4 * i + 3] = v & 0xff;
  }
  return out;
}

// ---------------------------------------------------------------- SHA-512 (FIPS 180-4, BigInt words)

const K512 = [
  '428a2f98d728ae22', '7137449123ef65cd', 'b5c0fbcfec4d3b2f', 'e9b5dba58189dbbc', '3956c25bf348b538',
  '59f111f1b605d019', '923f82a4af194f9b', 'ab1c5ed5da6d8118', 'd807aa98a3030242', '12835b0145706fbe',
  '243185be4ee4b28c', '550c7dc3d5ffb4e2', '72be5d74f27b896f', '80deb1fe3b1696b1', '9bdc06a725c71235',
  'c19bf174cf692694', 'e49b69c19ef14ad2', 'efbe4786384f25e3', '0fc19dc68b8cd5b5', '240ca1cc77ac9c65',
  '2de92c6f592b0275', '4a7484aa6ea6e483', '5cb0a9dcbd41fbd4', '76f988da831153b5', '983e5152ee66dfab',
  'a831c66d2db43210', 'b00327c898fb213f', 'bf597fc7beef0ee4', 'c6e00bf33da88fc2', 'd5a79147930aa725',
  '06ca6351e003826f', '142929670a0e6e70', '27b70a8546d22ffc', '2e1b21385c26c926', '4d2c6dfc5ac42aed',
  '53380d139d95b3df', '650a73548baf63de', '766a0abb3c77b2a8', '81c2c92e47edaee6', '92722c851482353b',
  'a2bfe8a14cf10364', 'a81a664bbc423001', 'c24b8b70d0f89791', 'c76c51a30654be30', 'd192e819d6ef5218',
  'd69906245565a910', 'f40e35855771202a', '106aa07032bbd1b8', '19a4c116b8d2d0c8', '1e376c085141ab53',
  '2748774cdf8eeb99', '34b0bcb5e19b48a8', '391c0cb3c5c95a63', '4ed8aa4ae3418acb', '5b9cca4f7763e373',
  '682e6ff3d6b2b8a3', '748f82ee5defb2fc', '78a5636f43172f60', '84c87814a1f0ab72', '8cc702081a6439ec',
  '90befffa23631e28', 'a4506cebde82bde9', 'bef9a3f7b2c67915', 'c67178f2e372532b', 'ca273eceea26619c',
  'd186b8c721c0c207', 'eada7dd6cde0eb1e', 'f57d4f7fee6ed178', '06f067aa72176fba', '0a637dc5a2c898a6',
  '113f9804bef90dae', '1b710b35131c471b', '28db77f523047d84', '32caab7b40c72493', '3c9ebe0a15c9bebc',
  '431d67c49c100d4c', '4cc5d4becb3e42b6', '597f299cfc657e2a', '5fcb6fab3ad6faec', '6c44198c4a475817',
].map((s) => BigInt('0x' + s));

const M64 = (1n << 64n) - 1n;
function rotr64(x: bigint, n: bigint): bigint {
  return ((x >> n) | (x << (64n - n))) & M64;
}

export function sha512(msg: Uint8Array): Uint8Array {
  const H = [
    '6a09e667f3bcc908', 'bb67ae8584caa73b', '3c6ef372fe94f82b', 'a54ff53a5f1d36f1', '510e527fade682d1',
    '9b05688c2b3e6c1f', '1f83d9abfb41bd6b', '5be0cd19137e2179',
  ].map((s) => BigInt('0x' + s));
  const m = pad(msg, 128, 16);
  const W: bigint[] = new Array<bigint>(80).fill(0n);
  for (let off = 0; off < m.length; off += 128) {
    for (let t = 0; t < 16; t++) {
      let w = 0n;
      for (let j = 0; j < 8; j++) w = (w << 8n) | BigInt(m[off + 8 * t + j] ?? 0);
      W[t] = w;
    }
    for (let t = 16; t < 80; t++) {
      const w15 = W[t - 15] ?? 0n;
      const w2 = W[t - 2] ?? 0n;
      const s0 = rotr64(w15, 1n) ^ rotr64(w15, 8n) ^ (w15 >> 7n);
      const s1 = rotr64(w2, 19n) ^ rotr64(w2, 61n) ^ (w2 >> 6n);
      W[t] = ((W[t - 16] ?? 0n) + s0 + (W[t - 7] ?? 0n) + s1) & M64;
    }
    let a: bigint = H[0] ?? 0n, b: bigint = H[1] ?? 0n, c: bigint = H[2] ?? 0n, d: bigint = H[3] ?? 0n;
    let e: bigint = H[4] ?? 0n, f: bigint = H[5] ?? 0n, g: bigint = H[6] ?? 0n, h: bigint = H[7] ?? 0n;
    for (let t = 0; t < 80; t++) {
      const S1 = rotr64(e, 14n) ^ rotr64(e, 18n) ^ rotr64(e, 41n);
      const ch = (e & f) ^ (~e & M64 & g);
      const t1 = (h + S1 + ch + (K512[t] ?? 0n) + (W[t] ?? 0n)) & M64;
      const S0 = rotr64(a, 28n) ^ rotr64(a, 34n) ^ rotr64(a, 39n);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) & M64;
      h = g;
      g = f;
      f = e;
      e = (d + t1) & M64;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) & M64;
    }
    const add = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) H[i] = ((H[i] ?? 0n) + (add[i] ?? 0n)) & M64;
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 8; i++) {
    let v = H[i] ?? 0n;
    for (let j = 7; j >= 0; j--) {
      out[8 * i + j] = Number(v & 0xffn);
      v >>= 8n;
    }
  }
  return out;
}

// ---------------------------------------------------------------- Ed25519 (RFC 8032 section 5.1)

export const P = (1n << 255n) - 19n;
export const L = (1n << 252n) + 27742317777372353535851937790883648493n;

function mod(a: bigint, m: bigint = P): bigint {
  const r = a % m;
  return r < 0n ? r + m : r;
}

function powMod(b: bigint, e: bigint, m: bigint = P): bigint {
  let r = 1n;
  let x = mod(b, m);
  let k = e;
  while (k > 0n) {
    if (k & 1n) r = (r * x) % m;
    x = (x * x) % m;
    k >>= 1n;
  }
  return r;
}

function inv(a: bigint): bigint {
  return powMod(a, P - 2n);
}

export const D_CONST = mod(-121665n * inv(121666n));
const SQRT_M1 = powMod(2n, (P - 1n) / 4n);

/** Projective extended point (X:Y:Z:T). */
export interface Pt {
  readonly X: bigint;
  readonly Y: bigint;
  readonly Z: bigint;
  readonly T: bigint;
}

export const IDENTITY: Pt = { X: 0n, Y: 1n, Z: 1n, T: 0n };

function fromAffine(x: bigint, y: bigint): Pt {
  return { X: x, Y: y, Z: 1n, T: mod(x * y) };
}

// Base point: y = 4/5, x even (RFC 8032 section 5.1).
const BY = mod(4n * inv(5n));
const BX = recoverX(BY, 0);
if (BX === null) throw new Error('base point');
export const BASE: Pt = fromAffine(BX, BY);

/** x from y and sign by x^2 = (y^2-1)/(d y^2+1); null when no root, or x = 0 with sign 1. */
function recoverX(y: bigint, sign: number): bigint | null {
  if (y >= P) return null;
  const x2 = mod((y * y - 1n) * inv(D_CONST * y * y + 1n));
  if (x2 === 0n) return sign === 1 ? null : 0n;
  let x = powMod(x2, (P + 3n) / 8n);
  if (mod(x * x - x2) !== 0n) x = mod(x * SQRT_M1);
  if (mod(x * x - x2) !== 0n) return null;
  if (Number(x & 1n) !== sign) x = P - x;
  return x;
}

/** Strict RFC 8032 5.1.3 decoding. */
export function decodePoint(b: Uint8Array): Pt | null {
  if (b.length !== 32) return null;
  const v = leToBig(b);
  const sign = Number(v >> 255n);
  const y = v & ((1n << 255n) - 1n);
  const x = recoverX(y, sign);
  return x === null ? null : fromAffine(x, y);
}

export function encodePoint(p: Pt): Uint8Array {
  const zi = inv(p.Z);
  const x = mod(p.X * zi);
  const y = mod(p.Y * zi);
  return bigToLe(y | ((x & 1n) << 255n), 32);
}

const D2 = mod(2n * D_CONST);

export function add(p: Pt, q: Pt): Pt {
  const a = mod((p.Y - p.X) * (q.Y - q.X));
  const b = mod((p.Y + p.X) * (q.Y + q.X));
  const c = mod(p.T * D2 * q.T);
  const d = mod(2n * p.Z * q.Z);
  const e = b - a;
  const f = d - c;
  const g = d + c;
  const h = b + a;
  return { X: mod(e * f), Y: mod(g * h), Z: mod(f * g), T: mod(e * h) };
}

/** Dedicated doubling (dbl-2008-hwcd, a = -1). */
export function dbl(p: Pt): Pt {
  const a = mod(p.X * p.X);
  const b = mod(p.Y * p.Y);
  const c = mod(2n * p.Z * p.Z);
  const h = a + b;
  const e = h - mod((p.X + p.Y) * (p.X + p.Y));
  const g = a - b;
  const f = c + g;
  return { X: mod(e * f), Y: mod(g * h), Z: mod(f * g), T: mod(e * h) };
}

export function neg(p: Pt): Pt {
  return { X: mod(-p.X), Y: p.Y, Z: p.Z, T: mod(-p.T) };
}

export function mul(k: bigint, p: Pt): Pt {
  let r = IDENTITY;
  let q = p;
  let n = k;
  while (n > 0n) {
    if (n & 1n) r = add(r, q);
    q = dbl(q);
    n >>= 1n;
  }
  return r;
}

export function isIdentity(p: Pt): boolean {
  return mod(p.X) === 0n && mod(p.Y - p.Z) === 0n;
}

export function ptEqual(p: Pt, q: Pt): boolean {
  return mod(p.X * q.Z - q.X * p.Z) === 0n && mod(p.Y * q.Z - q.Y * p.Z) === 0n;
}

/** Is a point on the curve (affine check). */
export function onCurve(p: Pt): boolean {
  const zi = inv(p.Z);
  const x = mod(p.X * zi);
  const y = mod(p.Y * zi);
  return mod(-x * x + y * y - 1n - D_CONST * x * x * y * y) === 0n;
}

// base point table for faster [k]B
const BASE_POW: Pt[] = [];
{
  let q = BASE;
  for (let i = 0; i < 256; i++) {
    BASE_POW.push(q);
    q = dbl(q);
  }
}
export function mulBase(k: bigint): Pt {
  let r = IDENTITY;
  let n = k;
  for (let i = 0; n > 0n; i++, n >>= 1n) if (n & 1n) r = add(r, BASE_POW[i] ?? IDENTITY);
  return r;
}

export interface RefKey {
  readonly seed: Uint8Array;
  readonly scalar: bigint;
  readonly prefix: Uint8Array;
  readonly publicKey: Uint8Array;
  readonly h: Uint8Array;
}

export function clamp(h32: Uint8Array): bigint {
  const a = Uint8Array.from(h32);
  a[0] = (a[0] ?? 0) & 0xf8;
  a[31] = ((a[31] ?? 0) & 0x7f) | 0x40;
  return leToBig(a);
}

export function refKeyFromSeed(seed: Uint8Array): RefKey {
  const h = sha512(seed);
  const scalar = clamp(h.subarray(0, 32));
  return {
    seed: Uint8Array.from(seed),
    scalar,
    prefix: h.slice(32, 64),
    publicKey: encodePoint(mulBase(scalar)),
    h,
  };
}

/** RFC 8032 5.1.6 with an explicit scalar, prefix and public-key bytes (lets tests sign over odd keys). */
export function refSignRaw(scalar: bigint, prefix: Uint8Array, publicKey: Uint8Array, msg: Uint8Array): Uint8Array {
  const r = mod(leToBig(sha512(concat(prefix, msg))), L);
  const R = encodePoint(mulBase(r));
  const k = mod(leToBig(sha512(concat(R, publicKey, msg))), L);
  const S = mod(r + k * scalar, L);
  return concat(R, bigToLe(S, 32));
}

export function refSign(key: RefKey, msg: Uint8Array): Uint8Array {
  return refSignRaw(key.scalar, key.prefix, key.publicKey, msg);
}

export function challenge(R: Uint8Array, A: Uint8Array, msg: Uint8Array): bigint {
  return mod(leToBig(sha512(concat(R, A, msg))), L);
}

/** Small order: decodes and [8]A is the identity. */
export function isSmallOrder(A: Uint8Array): boolean {
  const p = decodePoint(A);
  return p !== null && isIdentity(mul(8n, p));
}

/** The node's verify (CRYPTO-VER-1), computed from first principles. */
export function refVerify(A: Uint8Array, msg: Uint8Array, sig: Uint8Array): boolean {
  if (A.length !== 32 || sig.length !== 64) throw new Error('refVerify lengths');
  const Rb = sig.subarray(0, 32);
  const S = leToBig(sig.subarray(32, 64));
  if (S >= L) return false;
  const Ap = decodePoint(A);
  if (Ap === null) return false;
  if (isIdentity(mul(8n, Ap))) return false; // the 8 small-order points (canonical, as decoding is strict)
  const k = challenge(Rb, A, msg);
  const lhs = add(mulBase(S), neg(mul(k, Ap)));
  return bytesEqual(encodePoint(lhs), Rb);
}

/** The node's isValidPublicKey (CRYPTO-PKV-1). */
export function refIsValid(A: Uint8Array): boolean {
  const p = decodePoint(A);
  if (p === null) return false;
  if (isIdentity(p)) return false;
  return isIdentity(mul(L, p));
}

/** All 8 points of order dividing 8, by multiplying a generator of the torsion group. */
export function torsionPoints(): Pt[] {
  // find a point of order 8: take a point T on the curve, compute [L]T (kills the prime part); keep if order 8.
  for (let y = 2n; ; y++) {
    const x = recoverX(y, 0);
    if (x === null) continue;
    const t = mul(L, fromAffine(x, y));
    if (!isIdentity(mul(4n, t))) {
      const pts: Pt[] = [];
      let q = IDENTITY;
      for (let i = 0; i < 8; i++) {
        pts.push(q);
        q = add(q, t);
      }
      return pts;
    }
  }
}

export function pointOrderDividing8(p: Pt): number {
  for (const o of [1n, 2n, 4n, 8n]) if (isIdentity(mul(o, p))) return Number(o);
  return -1;
}

/** The 40 non-canonical encodings: y >= p (38) and x = 0 with sign bit 1 (2). Generated, not copied. */
export function nonCanonicalEncodings(): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let y = P; y < 1n << 255n; y++) {
    out.push(bigToLe(y, 32));
    out.push(bigToLe(y | (1n << 255n), 32));
  }
  // x = 0 exactly when y^2 = 1, i.e. y = 1 or y = p - 1
  out.push(bigToLe(1n | (1n << 255n), 32));
  out.push(bigToLe((P - 1n) | (1n << 255n), 32));
  return out;
}

/** Lenient decoding: y reduced mod p, x0 ignored when x = 0 (to build signatures over the decoded point). */
export function decodeLenient(b: Uint8Array): Pt | null {
  const v = leToBig(b);
  const sign = Number(v >> 255n);
  const y = mod(v & ((1n << 255n) - 1n));
  const x = recoverX(y, sign) ?? recoverX(y, 0);
  return x === null ? null : fromAffine(x, y);
}

// ---------------------------------------------------------------- the node's derived functions

/** Own construction of the Syrup bytes of publicKeyToSyrup(pk) (CRYPTO-WIRE-1), by hand. */
export function refPublicKeySyrupBytes(pk: Uint8Array): Uint8Array {
  const sym = (n: string): Uint8Array => concat(ascii(String(n.length) + "'"), ascii(n));
  const bs = (b: Uint8Array): Uint8Array => concat(ascii(String(b.length) + ':'), b);
  const list = (...xs: Uint8Array[]): Uint8Array => concat(ascii('['), ...xs, ascii(']'));
  return list(
    sym('public-key'),
    list(sym('ecc'), list(sym('curve'), sym('Ed25519')), list(sym('flags'), sym('eddsa')), list(sym('q'), bs(pk))),
  );
}

export function refSignatureSyrupBytes(sig: Uint8Array): Uint8Array {
  const sym = (n: string): Uint8Array => concat(ascii(String(n.length) + "'"), ascii(n));
  const bs = (b: Uint8Array): Uint8Array => concat(ascii(String(b.length) + ':'), b);
  const list = (...xs: Uint8Array[]): Uint8Array => concat(ascii('['), ...xs, ascii(']'));
  return list(
    sym('sig-val'),
    list(sym('eddsa'), list(sym('r'), bs(sig.subarray(0, 32))), list(sym('s'), bs(sig.subarray(32, 64)))),
  );
}

export function refPublicId(pk: Uint8Array): Uint8Array {
  return sha256(sha256(refPublicKeySyrupBytes(pk)));
}

export function refSessionPreimage(a: Uint8Array, b: Uint8Array): Uint8Array {
  const [lo, hi] = refCompare(a, b) <= 0 ? [a, b] : [b, a];
  return concat(ascii('prot0'), lo, hi);
}

export function refSessionId(a: Uint8Array, b: Uint8Array): Uint8Array {
  return sha256(sha256(refSessionPreimage(a, b)));
}

// ---------------------------------------------------------------- wire structure reference

const isArr = (v: unknown): v is readonly unknown[] => Array.isArray(v);

function pair(v: unknown, head: symbol): unknown[] | null {
  if (!isArr(v) || v.length !== 2 || v[0] !== head) return null;
  return [v[0], v[1]];
}

function bytes32(v: unknown): Uint8Array | null {
  return v instanceof Uint8Array && v.byteLength === 32 ? v : null;
}

/** CRYPTO-WIRE-2: the 32 q bytes, or null for MALFORMED_STRUCTURE. */
export function refPublicKeyFromSyrup(value: unknown): Uint8Array | null {
  const top = pair(value, Symbol.for('public-key'));
  if (top === null) return null;
  const e = top[1];
  if (!isArr(e) || e.length !== 4 || e[0] !== Symbol.for('ecc')) return null;
  const c = pair(e[1], Symbol.for('curve'));
  if (c === null || c[1] !== Symbol.for('Ed25519')) return null;
  const f = pair(e[2], Symbol.for('flags'));
  if (f === null || f[1] !== Symbol.for('eddsa')) return null;
  const q = pair(e[3], Symbol.for('q'));
  if (q === null) return null;
  const b = bytes32(q[1]);
  return b === null ? null : Uint8Array.from(b);
}

/** CRYPTO-WIRE-4: r ‖ s, or null for MALFORMED_STRUCTURE. */
export function refSignatureFromSyrup(value: unknown): Uint8Array | null {
  const top = pair(value, Symbol.for('sig-val'));
  if (top === null) return null;
  const e = top[1];
  if (!isArr(e) || e.length !== 3 || e[0] !== Symbol.for('eddsa')) return null;
  const r = pair(e[1], Symbol.for('r'));
  const s = pair(e[2], Symbol.for('s'));
  if (r === null || s === null) return null;
  const rb = bytes32(r[1]);
  const sb = bytes32(s[1]);
  if (rb === null || sb === null) return null;
  return concat(rb, sb);
}

// ---------------------------------------------------------------- deterministic PRNG

/** xoshiro128** seeded by splitmix32; fixed seeds make every property test reproducible. */
export class Prng {
  #s: Uint32Array;
  constructor(seed: number) {
    let x = seed >>> 0;
    const next = (): number => {
      x = (x + 0x9e3779b9) >>> 0;
      let z = x;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      return (z ^ (z >>> 16)) >>> 0;
    };
    this.#s = new Uint32Array([next(), next(), next(), next()]);
  }
  u32(): number {
    const s = this.#s;
    const s0 = s[0] ?? 0, s1 = s[1] ?? 0, s2 = s[2] ?? 0, s3 = s[3] ?? 0;
    const r = Math.imul(rotl(Math.imul(s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (s1 << 9) >>> 0;
    let n2 = (s2 ^ s0) >>> 0;
    let n3 = (s3 ^ s1) >>> 0;
    const n1 = (s1 ^ n2) >>> 0;
    const n0 = (s0 ^ n3) >>> 0;
    n2 = (n2 ^ t) >>> 0;
    n3 = rotl(n3, 11);
    s[0] = n0;
    s[1] = n1;
    s[2] = n2;
    s[3] = n3;
    return r;
  }
  int(n: number): number {
    return this.u32() % n;
  }
  bytes(n: number): Uint8Array {
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.u32() & 0xff;
    return out;
  }
  pick<T>(xs: readonly T[]): T {
    const v = xs[this.int(xs.length)];
    if (v === undefined) throw new Error('pick from empty');
    return v;
  }
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}
