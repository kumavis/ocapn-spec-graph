// Test-side notation of the node's Vectors section (spec/nodes/syrup.md,
// "Notation for the value column"). These builders are written from the
// contract text (SYRUP-HELP-2 to SYRUP-HELP-4), not taken from the unit, so
// expected values do not depend on the implementation under test.
import type { SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupValue } from '../index.ts';

/** A plain Uint8Array from hex digits. */
export function hex(digits: string): Uint8Array {
  if (digits.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(digits)) throw new Error(`bad hex: ${digits.slice(0, 40)}`);
  const out = new Uint8Array(digits.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(digits.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** A plain Uint8Array holding the ASCII bytes of its argument. */
export function ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 0x7f) throw new Error('ascii(): non-ASCII character');
    out[i] = c;
  }
  return out;
}

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

export function concat(...parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.byteLength;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.byteLength;
  }
  return out;
}

export function float64FromHex(h: string): number {
  return new DataView(hex(h).buffer).getFloat64(0);
}

/** The number read from bytes 7ff8000000000001 (a NaN with a payload). */
export const NaNp: number = float64FromHex('7ff8000000000001');

export function symbol(name: string): symbol {
  return Symbol.for(name);
}

export function struct(entries: readonly SyrupStructEntry[]): SyrupStruct {
  const copy: SyrupStructEntry[] = entries.map((e) => Object.freeze([e[0], e[1]] as const));
  return Object.freeze({ kind: 'struct', entries: Object.freeze(copy) });
}

export function record(label: SyrupValue, fields: readonly SyrupValue[] = []): SyrupRecord {
  return Object.freeze({ kind: 'record', label, fields: Object.freeze([...fields]) });
}

/** `n` nested empty lists. */
export function nestLists(n: number): SyrupValue {
  let v: SyrupValue = [];
  for (let i = 1; i < n; i++) v = [v];
  return v;
}

/** The struct `s` with its entries in reverse order (E2). */
export function reversedStruct(s: SyrupValue): SyrupValue {
  const entries: unknown = typeof s === 'object' && Reflect.get(s, 'kind') === 'struct' ? Reflect.get(s, 'entries') : undefined;
  if (!Array.isArray(entries)) throw new Error('reversedStruct: not a struct');
  const out: SyrupStructEntry[] = [];
  for (const e of entries) out.unshift(e);
  return struct(out);
}

/** Calls `fn` with arguments that do not type-check ("through `unknown`" in the node's vectors). */
export function callUnknown(fn: Function, ...args: readonly unknown[]): unknown {
  return Reflect.apply(fn, undefined, args);
}

/** Type guards written from the Values contract (not the unit's helpers). */
export function isListV(v: SyrupValue): v is readonly SyrupValue[] {
  return Array.isArray(v);
}
export function isStructV(v: SyrupValue): v is SyrupStruct {
  return typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) && Reflect.get(v, 'kind') === 'struct';
}
export function isRecordV(v: SyrupValue): v is SyrupRecord {
  return typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) && Reflect.get(v, 'kind') === 'record';
}
