// Byte comparison: the canonical order of encodings.

// req: SYRUP-HELP-1
export function compareBytes(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = a.length < b.length ? a.length : b.length;
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

/** Compares src[a0, a1) with src[b0, b1) without allocating. */
export function compareRanges(src: Uint8Array, a0: number, a1: number, b0: number, b1: number): -1 | 0 | 1 {
  const la = a1 - a0;
  const lb = b1 - b0;
  const n = la < lb ? la : lb;
  for (let i = 0; i < n; i++) {
    const x = src[a0 + i] ?? 0;
    const y = src[b0 + i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (la === lb) return 0;
  return la < lb ? -1 : 1;
}
