// compareBytes and the value-building / value-testing helpers.

import type { SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupSymbol, SyrupValue, SyrupList } from './types.ts';

// req: SYRUP-HELP-1
export function compareBytes(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  return compareRanges(a, 0, a.byteLength, b, 0, b.byteLength);
}

/** Compares a[as, ae) with b[bs, be): unsigned lexicographic, a proper prefix first. */
// req: SYRUP-HELP-1
export function compareRanges(
  a: Uint8Array, as: number, ae: number,
  b: Uint8Array, bs: number, be: number,
): -1 | 0 | 1 {
  const la = ae - as;
  const lb = be - bs;
  const n = la < lb ? la : lb;
  for (let i = 0; i < n; i++) {
    const x = a[as + i]!;
    const y = b[bs + i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (la === lb) return 0;
  return la < lb ? -1 : 1;
}

// req: SYRUP-HELP-2, SYRUP-TYPE-2, SYRUP-TYPE-3
export function symbol(name: string): SyrupSymbol {
  return Object.freeze({ kind: 'symbol', name });
}

// req: SYRUP-HELP-3, SYRUP-TYPE-2, SYRUP-TYPE-3
export function struct(entries: readonly SyrupStructEntry[]): SyrupStruct {
  const out: SyrupStructEntry[] = [];
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i]!;
    const pair: SyrupStructEntry = [e[0], e[1]];
    out.push(Object.freeze(pair));
  }
  return Object.freeze({ kind: 'struct', entries: Object.freeze(out) });
}

// req: SYRUP-HELP-4, SYRUP-TYPE-2, SYRUP-TYPE-3
export function record(label: SyrupValue, fields?: readonly SyrupValue[]): SyrupRecord {
  const out: SyrupValue[] = [];
  if (fields !== undefined) {
    for (let i = 0; i < fields.length; i++) out.push(fields[i]!);
  }
  return Object.freeze({ kind: 'record', label, fields: Object.freeze(out) });
}

// req: SYRUP-HELP-5
function isTagged(value: SyrupValue): value is SyrupSymbol | SyrupStruct | SyrupRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array);
}

// req: SYRUP-HELP-5
export function isSymbol(value: SyrupValue, name?: string): value is SyrupSymbol {
  if (!isTagged(value) || value.kind !== 'symbol') return false;
  return name === undefined || value.name === name;
}

// req: SYRUP-HELP-5
export function isList(value: SyrupValue): value is SyrupList {
  return Array.isArray(value);
}

// req: SYRUP-HELP-5
export function isStruct(value: SyrupValue): value is SyrupStruct {
  return isTagged(value) && value.kind === 'struct';
}

// req: SYRUP-HELP-5
export function isRecord(value: SyrupValue): value is SyrupRecord {
  return isTagged(value) && value.kind === 'record';
}
