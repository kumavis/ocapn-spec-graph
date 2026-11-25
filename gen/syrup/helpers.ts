// Value constructors and type guards. None of them validates (Decision D14).

import type { SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupSymbol, SyrupValue, SyrupList } from './types.ts';

// req: SYRUP-HELP-2, SYRUP-TYPE-3
export function symbol(name: string): SyrupSymbol {
  const s: SyrupSymbol = { kind: 'symbol', name };
  return Object.freeze(s);
}

// req: SYRUP-HELP-3, SYRUP-TYPE-3
export function struct(entries: readonly SyrupStructEntry[]): SyrupStruct {
  // map keeps holes as holes, so encode still reports them (SYRUP-ENC-13).
  const copy = entries.map((e) => Object.freeze([e[0], e[1]] as const));
  const s: SyrupStruct = { kind: 'struct', entries: Object.freeze(copy) };
  return Object.freeze(s);
}

// req: SYRUP-HELP-4, SYRUP-TYPE-3
export function record(label: SyrupValue, fields?: readonly SyrupValue[]): SyrupRecord {
  const copy = fields === undefined ? [] : fields.slice();
  const r: SyrupRecord = { kind: 'record', label, fields: Object.freeze(copy) };
  return Object.freeze(r);
}

// req: SYRUP-HELP-5
function kindOf(value: unknown): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  if (Array.isArray(value) || value instanceof Uint8Array) return undefined;
  return 'kind' in value ? value.kind : undefined;
}

// req: SYRUP-HELP-5
export function isSymbol(value: SyrupValue, name?: string): value is SyrupSymbol {
  if (kindOf(value) !== 'symbol') return false;
  if (name === undefined) return true;
  const v: unknown = value;
  return typeof v === 'object' && v !== null && 'name' in v && v.name === name;
}

// req: SYRUP-HELP-5
export function isList(value: SyrupValue): value is SyrupList {
  return Array.isArray(value);
}

// req: SYRUP-HELP-5
export function isStruct(value: SyrupValue): value is SyrupStruct {
  return kindOf(value) === 'struct';
}

// req: SYRUP-HELP-5
export function isRecord(value: SyrupValue): value is SyrupRecord {
  return kindOf(value) === 'record';
}
