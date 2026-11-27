import { CryptoError, type CryptoErrorCode } from './errors.ts';

/** Checks one Uint8Array argument completely (kind, then length). */
// req: CRYPTO-ERR-2 — each argument checked fully before the next, first failure thrown.
export function checkBytes(value: unknown, name: string, length: number, code: CryptoErrorCode): Uint8Array {
  // req: CRYPTO-OUT-2 — any Uint8Array subclass (Buffer) is accepted.
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${name} must be a Uint8Array`);
  }
  if (value.byteLength !== length) {
    throw new CryptoError(code, `${name} must be ${length} bytes, got ${value.byteLength}`);
  }
  return value;
}

export function checkUint8Array(value: unknown, name: string): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${name} must be a Uint8Array`);
  }
  return value;
}

/**
 * A new plain Uint8Array owning its own ArrayBuffer, holding exactly the bytes of the view.
 */
// req: CRYPTO-OUT-1 — plain prototype, byteOffset 0, exclusive buffer, no shared memory.
export function freshCopy(view: Uint8Array): Uint8Array {
  const out = new Uint8Array(view.byteLength);
  out.set(view);
  return out;
}

/** Little-endian unsigned integer of the bytes of the view. */
export function leToBigInt(view: Uint8Array): bigint {
  let n = 0n;
  for (let i = view.byteLength - 1; i >= 0; i--) {
    n = (n << 8n) | BigInt(view[i]!);
  }
  return n;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return out;
}

export function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.byteLength;
  }
  return out;
}
