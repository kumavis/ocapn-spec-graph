// Minimal Ed25519 point arithmetic (test side) to build small-order and mixed-order
// public keys and signatures that cofactorless verification accepts (SV13–SV16 kind).
import { createHash } from 'node:crypto';

const P = 2n ** 255n - 19n;
export const ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
function mod(a: bigint, m = P): bigint { const r = a % m; return r < 0n ? r + m : r; }
function pow(b: bigint, e: bigint, m = P): bigint {
  let r = 1n; let x = mod(b, m); let k = e;
  while (k > 0n) { if (k & 1n) r = (r * x) % m; x = (x * x) % m; k >>= 1n; }
  return r;
}
function inv(a: bigint): bigint { return pow(a, P - 2n); }
const D = mod(-121665n * inv(121666n));
const SQRT_M1 = pow(2n, (P - 1n) / 4n);

export interface Pt { readonly x: bigint; readonly y: bigint; readonly z: bigint; readonly t: bigint }
const ZERO: Pt = { x: 0n, y: 1n, z: 1n, t: 0n };

export function add(p: Pt, q: Pt): Pt {
  const a = mod((p.y - p.x) * (q.y - q.x));
  const b = mod((p.y + p.x) * (q.y + q.x));
  const c = mod(p.t * 2n * D * q.t);
  const d = mod(p.z * 2n * q.z);
  const e = b - a; const f = d - c; const g = d + c; const h = b + a;
  return { x: mod(e * f), y: mod(g * h), t: mod(e * h), z: mod(f * g) };
}
export function mul(k: bigint, p: Pt): Pt {
  let r = ZERO; let q = p; let n = k;
  while (n > 0n) { if (n & 1n) r = add(r, q); q = add(q, q); n >>= 1n; }
  return r;
}
function le(b: Uint8Array): bigint {
  let r = 0n;
  for (let i = b.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(b[i] ?? 0);
  return r;
}
function toLe(n: bigint, len: number): Uint8Array {
  const out = new Uint8Array(len); let x = n;
  for (let i = 0; i < len; i++) { out[i] = Number(x & 255n); x >>= 8n; }
  return out;
}
export function encodePt(p: Pt): Uint8Array {
  const zi = inv(p.z);
  const x = mod(p.x * zi); const y = mod(p.y * zi);
  const out = toLe(y, 32);
  if (x & 1n) out[31] = (out[31] ?? 0) | 0x80;
  return out;
}
export function decodePt(b: Uint8Array): Pt {
  const yb = new Uint8Array(b); const sign = ((yb[31] ?? 0) >> 7) & 1;
  yb[31] = (yb[31] ?? 0) & 0x7f;
  const y = le(yb);
  if (y >= P) throw new Error('non-canonical y');
  const u = mod(y * y - 1n); const v = mod(D * y * y + 1n);
  const x2 = mod(u * inv(v));
  let x = pow(x2, (P + 3n) / 8n);
  if (mod(x * x) !== x2) x = mod(x * SQRT_M1);
  if (mod(x * x) !== x2) throw new Error('not on curve');
  if (x === 0n && sign === 1) throw new Error('bad sign');
  if (Number(x & 1n) !== sign) x = P - x;
  return { x, y, z: 1n, t: mod(x * y) };
}
export function eq(p: Pt, q: Pt): boolean {
  return mod(p.x * q.z - q.x * p.z) === 0n && mod(p.y * q.z - q.y * p.z) === 0n;
}
export function isIdentity(p: Pt): boolean { return eq(p, ZERO); }

const BY = mod(4n * inv(5n));
export const BASE = decodePt(toLe(BY, 32));

function sha512(...parts: Uint8Array[]): Uint8Array {
  const h = createHash('sha512');
  for (const p of parts) h.update(p);
  return new Uint8Array(h.digest());
}

/** The 8 small-order points' canonical encodings (computed, not transcribed). */
export const SMALL_ORDER_HEX: readonly string[] = [
  '0100000000000000000000000000000000000000000000000000000000000000',
  'ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f',
  '0000000000000000000000000000000000000000000000000000000000000000',
  '0000000000000000000000000000000000000000000000000000000000000080',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05',
  '26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc85',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a',
  'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac03fa',
];

export function scalarOfSeed(seed: Uint8Array): bigint {
  const h = sha512(seed).subarray(0, 32);
  const a = new Uint8Array(h);
  a[0] = (a[0] ?? 0) & 248; a[31] = ((a[31] ?? 0) & 127) | 64;
  return le(a);
}

/**
 * Key A' = a·B + T (T a torsion point) and a signature over msg that cofactorless
 * verification accepts: R = r·B, S = r + k·a with k ≡ 0 mod 8, so k·T vanishes.
 */
export function mixedKeySign(seed: Uint8Array, torsion: Pt, msg: Uint8Array, salt: number): { publicKey: Uint8Array; signature: Uint8Array } {
  const a = scalarOfSeed(seed);
  const pub = add(mul(a, BASE), torsion);
  const pubEnc = encodePt(pub);
  for (let i = 0; i < 1000; i++) {
    const r = mod(le(sha512(new TextEncoder().encode(`r${salt}/${i}`), msg)), ORDER);
    const R = encodePt(mul(r, BASE));
    const k = mod(le(sha512(R, pubEnc, msg)), ORDER);
    if (k % 8n !== 0n) continue;
    const s = mod(r + k * a, ORDER);
    const sig = new Uint8Array(64);
    sig.set(R, 0); sig.set(toLe(s, 32), 32);
    return { publicKey: pubEnc, signature: sig };
  }
  throw new Error('no k ≡ 0 mod 8 found');
}
