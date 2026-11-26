// compareBytes and the value helpers (SYRUP-HELP-1 to SYRUP-HELP-5).
import type { SyrupList, SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupValue } from './types.ts';

// req: SYRUP-HELP-1
export function compareBytes(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = a.length < b.length ? a.length : b.length;
  for (let i = 0; i < n; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x !== y) return x < y ? -1 : 1;
  }
  if (a.length === b.length) return 0;
  return a.length < b.length ? -1 : 1;
}

// req: SYRUP-HELP-2
export function symbol(name: string): symbol {
  return Symbol.for(name);
}

// req: SYRUP-HELP-3, SYRUP-TYPE-3
export function struct(entries: readonly SyrupStructEntry[]): SyrupStruct {
  const out: SyrupStructEntry[] = [];
  for (const e of entries) {
    const pair: SyrupStructEntry = Object.freeze([e[0], e[1]] as const);
    out.push(pair);
  }
  const s: SyrupStruct = { kind: 'struct', entries: Object.freeze(out) };
  return Object.freeze(s);
}

// req: SYRUP-HELP-4, SYRUP-TYPE-3
export function record(label: SyrupValue, fields?: readonly SyrupValue[]): SyrupRecord {
  const copy: SyrupValue[] = fields === undefined ? [] : Array.from(fields);
  const r: SyrupRecord = { kind: 'record', label, fields: Object.freeze(copy) };
  return Object.freeze(r);
}

function isArray(value: SyrupValue): value is SyrupList {
  return Array.isArray(value);
}

// req: SYRUP-HELP-5
export function isSymbol(value: SyrupValue, name?: string): value is symbol {
  if (typeof value !== 'symbol') return false;
  return name === undefined || Symbol.keyFor(value) === name;
}

// req: SYRUP-HELP-5
export function isList(value: SyrupValue): value is SyrupList {
  return isArray(value);
}

// req: SYRUP-HELP-5
export function isStruct(value: SyrupValue): value is SyrupStruct {
  if (typeof value !== 'object' || isArray(value) || value instanceof Uint8Array) return false;
  return value.kind === 'struct';
}

// req: SYRUP-HELP-5
export function isRecord(value: SyrupValue): value is SyrupRecord {
  if (typeof value !== 'object' || isArray(value) || value instanceof Uint8Array) return false;
  return value.kind === 'record';
}
