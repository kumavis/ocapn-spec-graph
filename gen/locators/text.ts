// Text primitives: UTF-8 length, percent-encoding, percent-decoding and
// strict UTF-8 decoding, all defined by this node rather than a URL library.

import { fail } from './errors.ts';

// req: LOC-DEF-1 — UTF-8 length of a well-formed string; -1 if not well-formed.
// (String.prototype.isWellFormed is ES2024 and not in the configured lib, so
// the surrogate pairing is checked by hand in the same single pass.)
export function utf8LengthOrIll(s: string): number {
  let n = 0;
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < len ? s.charCodeAt(i + 1) : 0;
      if (d < 0xdc00 || d > 0xdfff) return -1;
      n += 4;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return -1;
    else n += 3;
  }
  return n;
}

const encoder = new TextEncoder();

/** UTF-8 encoding of a well-formed string. */
export function utf8Encode(s: string): Uint8Array {
  return encoder.encode(s);
}

// ---------- character classes (LOC-URIP-*, LOC-URIF-1) ----------

function table(chars: string): readonly boolean[] {
  const t: boolean[] = new Array<boolean>(128).fill(false);
  for (let i = 0; i < chars.length; i++) t[chars.charCodeAt(i)] = true;
  return t;
}

const UNRESERVED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
const SUB_DELIMS = "!$&'()*+,;=";

// req: LOC-URIF-1 — the unreserved set written raw
const UNRESERVED_T = table(UNRESERVED);
// req: LOC-URIP-5 — authority characters
export const AUTHORITY_T = table(UNRESERVED + SUB_DELIMS + '%');
// req: LOC-URIP-11 — swiss segment characters
export const SEGMENT_T = table(UNRESERVED + SUB_DELIMS + ':@%');
// req: LOC-URIP-13 — query characters
export const QUERY_T = table(UNRESERVED + SUB_DELIMS + ':@/?%');

/** True iff every code unit of s is ASCII and marked in t. */
export function allIn(s: string, t: readonly boolean[]): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 128 || t[c] !== true) return false;
  }
  return true;
}

// ---------- percent-encoding ----------

const HEX_UPPER = '0123456789ABCDEF';
const PE_BYTE: readonly string[] = Array.from({ length: 256 }, (_, b) =>
  b < 128 && UNRESERVED_T[b] === true
    ? String.fromCharCode(b)
    : '%' + HEX_UPPER.charAt(b >> 4) + HEX_UPPER.charAt(b & 15),
);

// req: LOC-URIF-1 — PE(bytes): unreserved raw, everything else %XX upper-case
export function percentEncodeBytes(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i++) parts.push(PE_BYTE[bytes[i]!]!);
  return parts.join('');
}

// req: LOC-URIF-1 — a string is PE of its UTF-8 encoding
export function percentEncodeString(s: string): string {
  return percentEncodeBytes(utf8Encode(s));
}

// ---------- percent-decoding ----------

function hexVal(c: number): number {
  if (c >= 0x30 && c <= 0x39) return c - 0x30;
  if (c >= 0x41 && c <= 0x46) return c - 0x41 + 10;
  if (c >= 0x61 && c <= 0x66) return c - 0x61 + 10;
  return -1;
}

// req: LOC-URIP-8 — PD(s, plusIsSpace)
export function percentDecode(s: string, plusIsSpace: boolean): Uint8Array {
  const out = new Uint8Array(s.length);
  let n = 0;
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    if (c === 0x25) {
      const hi = i + 1 < len ? hexVal(s.charCodeAt(i + 1)) : -1;
      const lo = i + 2 < len ? hexVal(s.charCodeAt(i + 2)) : -1;
      if (hi < 0 || lo < 0) fail('BAD_PERCENT', 'invalid percent-escape');
      out[n++] = (hi << 4) | lo;
      i += 2;
    } else if (c === 0x2b && plusIsSpace) {
      out[n++] = 0x20;
    } else {
      // Callers have already restricted s to ASCII (LOC-URIP-5, 11, 13).
      out[n++] = c;
    }
  }
  return n === out.length ? out : out.slice(0, n);
}

// ---------- UTF-8 decoding ----------

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

// req: LOC-URIP-9 — UD(bytes): strict RFC 3629, BOM kept
export function utf8DecodeStrict(bytes: Uint8Array): string {
  try {
    return decoder.decode(bytes);
  } catch {
    return fail('BAD_UTF8', 'ill-formed UTF-8');
  }
}
