// Byte-array helpers: comparison byte for byte, and a Map key for a byte array.

/** True when `a` and `b` hold the same bytes. O(length). */
export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const CHUNK = 4096;

/**
 * A string equal for two byte arrays exactly when their bytes are equal (one UTF-16 code unit
 * per byte), usable as a Map key. O(length).
 */
export function bytesKey(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += CHUNK) {
    s += String.fromCharCode(...b.subarray(i, Math.min(b.length, i + CHUNK)));
  }
  return s;
}
