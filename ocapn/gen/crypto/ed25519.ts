// BigInt Edwards25519 arithmetic for public data only (not constant-time).
import { leToBigInt } from './bytes.ts';

const P = 2n ** 255n - 19n;
export const L = 2n ** 252n + 27742317777372353535851937790883648493n;

function mod(a: bigint): bigint {
  const r = a % P;
  return r < 0n ? r + P : r;
}

function powMod(base: bigint, exp: bigint): bigint {
  let result = 1n;
  let b = mod(base);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % P;
    b = (b * b) % P;
    e >>= 1n;
  }
  return result;
}

// d = -121665/121666 mod p
const D = mod(-121665n * powMod(121666n, P - 2n));
const D2 = mod(2n * D);
const SQRT_M1 = powMod(2n, (P - 1n) / 4n);

interface ExtPoint {
  readonly X: bigint;
  readonly Y: bigint;
  readonly Z: bigint;
  readonly T: bigint;
}

const IDENTITY: ExtPoint = { X: 0n, Y: 1n, Z: 1n, T: 0n };

/**
 * Strict RFC 8032 section 5.1.3 decoding of a 32-byte view; undefined when decoding fails.
 */
// req: CRYPTO-PKV-1 — condition 1 (strict decoding, CRYPTO-VER-1 condition 3).
export function decodePoint(bytes: Uint8Array): ExtPoint | undefined {
  const n = leToBigInt(bytes);
  const x0 = n >> 255n;
  const y = n & ((1n << 255n) - 1n);
  if (y >= P) return undefined;
  const y2 = (y * y) % P;
  const u = mod(y2 - 1n);
  const v = mod(D * y2 + 1n);
  const v3 = (v * v % P) * v % P;
  const v7 = (v3 * v3 % P) * v % P;
  let x = (u * v3 % P) * powMod(u * v7, (P - 5n) / 8n) % P;
  const vx2 = v * (x * x % P) % P;
  if (vx2 === u) {
    // keep x
  } else if (vx2 === mod(-u)) {
    x = x * SQRT_M1 % P;
  } else {
    return undefined;
  }
  if (x === 0n && x0 === 1n) return undefined;
  if ((x & 1n) !== x0) x = P - x;
  return { X: x, Y: y, Z: 1n, T: x * y % P };
}

/** RFC 8032 section 5.1.4 complete addition (also used for doubling). */
function add(p1: ExtPoint, p2: ExtPoint): ExtPoint {
  const A = mod((p1.Y - p1.X) * (p2.Y - p2.X));
  const B = mod((p1.Y + p1.X) * (p2.Y + p2.X));
  const C = mod(D2 * p1.T % P * p2.T);
  const Dd = mod(2n * p1.Z * p2.Z);
  const E = mod(B - A);
  const F = mod(Dd - C);
  const G = mod(Dd + C);
  const H = mod(B + A);
  return { X: E * F % P, Y: G * H % P, Z: F * G % P, T: E * H % P };
}

function isIdentity(pt: ExtPoint): boolean {
  return mod(pt.X) === 0n && mod(pt.Y - pt.Z) === 0n;
}

/** [L]pt by double-and-add over the bits of L, from bit 252 down to bit 0. */
function mulByL(pt: ExtPoint): ExtPoint {
  let acc = IDENTITY;
  for (let i = 252n; i >= 0n; i--) {
    acc = add(acc, acc);
    if ((L >> i) & 1n) acc = add(acc, pt);
  }
  return acc;
}

/** CRYPTO-PKV-1: strict decoding, not the identity, [L]A' is the identity. */
export function isPrimeOrderPoint(bytes: Uint8Array): boolean {
  const pt = decodePoint(bytes);
  if (pt === undefined) return false;
  // req: CRYPTO-PKV-1 — condition 2: not the identity.
  if (isIdentity(pt)) return false;
  // req: CRYPTO-PKV-1 — condition 3: in the prime-order subgroup.
  return isIdentity(mulByL(pt));
}
