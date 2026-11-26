// Unpadded base64url (RFC 4648 §5) with canonical-form checking.

import { fail } from './errors.ts';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const DECODE: Int8Array = (() => {
  const t = new Int8Array(128).fill(-1);
  for (let i = 0; i < 64; i++) t[ALPHABET.charCodeAt(i)] = i;
  return t;
})();

// req: LOC-URIF-5
export function b64u(bytes: Uint8Array): string {
  const parts: string[] = [];
  const n = bytes.length;
  let i = 0;
  for (; i + 3 <= n; i += 3) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    parts.push(
      ALPHABET[(v >> 18) & 63]! + ALPHABET[(v >> 12) & 63]! + ALPHABET[(v >> 6) & 63]! + ALPHABET[v & 63]!,
    );
  }
  const rest = n - i;
  if (rest === 1) {
    const v = bytes[i]! << 16;
    parts.push(ALPHABET[(v >> 18) & 63]! + ALPHABET[(v >> 12) & 63]!);
  } else if (rest === 2) {
    const v = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    parts.push(ALPHABET[(v >> 18) & 63]! + ALPHABET[(v >> 12) & 63]! + ALPHABET[(v >> 6) & 63]!);
  }
  return parts.join('');
}

function sextet(g: string, i: number): number {
  const c = g.charCodeAt(i);
  const v = c < 128 ? DECODE[c]! : -1;
  if (v < 0) fail('BAD_SWISS', 'invalid base64url character');
  return v;
}

/** Inverse of b64u on canonical segments; everything else is BAD_SWISS. */
// req: LOC-URIP-16
export function b64d(g: string): Uint8Array {
  const n = g.length;
  const rem = n % 4;
  if (rem === 1) fail('BAD_SWISS', 'base64url length is 1 mod 4');
  const full = n - rem;
  const out = new Uint8Array((full / 4) * 3 + (rem === 0 ? 0 : rem - 1));
  let o = 0;
  for (let i = 0; i < full; i += 4) {
    const v = (sextet(g, i) << 18) | (sextet(g, i + 1) << 12) | (sextet(g, i + 2) << 6) | sextet(g, i + 3);
    out[o++] = (v >> 16) & 255;
    out[o++] = (v >> 8) & 255;
    out[o++] = v & 255;
  }
  if (rem === 2) {
    const a = sextet(g, full);
    const b = sextet(g, full + 1);
    if ((b & 15) !== 0) fail('BAD_SWISS', 'non-zero unused bits');
    out[o++] = (a << 2) | (b >> 4);
  } else if (rem === 3) {
    const a = sextet(g, full);
    const b = sextet(g, full + 1);
    const c = sextet(g, full + 2);
    if ((c & 3) !== 0) fail('BAD_SWISS', 'non-zero unused bits');
    out[o++] = (a << 2) | (b >> 4);
    out[o++] = ((b & 15) << 4) | (c >> 2);
  }
  return out;
}
