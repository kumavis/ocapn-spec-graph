// UTF-8 helpers: well-formedness, byte length, encoding, key order.

import { compareBytes } from '../syrup/index.ts';

const encoder = new TextEncoder();

/**
 * True iff `s` is well-formed (no lone surrogate) and its UTF-8 length is at
 * most `maxBytes`. Stops as soon as the limit is exceeded, so the cost is
 * O(min(s.length, maxBytes)) for an over-long string.
 */
// req: LOC-DEF-1
export function isValidText(s: string, maxBytes: number): boolean {
  let bytes = 0;
  const n = s.length;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) bytes += 1;
    else if (c < 0x800) bytes += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < n ? s.charCodeAt(i + 1) : 0;
      if (d < 0xdc00 || d > 0xdfff) return false;
      bytes += 4;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
    else bytes += 3;
    if (bytes > maxBytes) return false;
  }
  return true;
}

/** UTF-8 encoding of a well-formed string. */
export function utf8(s: string): Uint8Array {
  return encoder.encode(s);
}

/** Copies `entries` into new frozen pairs, frozen array, in key order. */
// req: LOC-DEF-1, LOC-DEF-2, LOC-TYPE-3, LOC-CTOR-2
export function sortedHints(
  entries: readonly (readonly [string, string])[],
): readonly (readonly [string, string])[] {
  const items = entries.map((e) => ({ key: e[0], value: e[1], bytes: utf8(e[0]) }));
  // Keys are distinct (checked by the caller), so the order is total.
  items.sort((x, y) => compareBytes(x.bytes, y.bytes));
  return Object.freeze(items.map((it) => Object.freeze([it.key, it.value] as const)));
}
