// Small helpers: byte keys, byte comparison, the values of the Contract prose.
import { record, symbol } from '../syrup/index.ts';
import type { Value } from '../session/index.ts';

const HEX: readonly string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));

/** A string key for a byte array, equal for equal bytes; O(length). */
export function bytesKey(bytes: Uint8Array): string {
  const parts: string[] = new Array<string>(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) parts[i] = HEX[bytes[i]!]!;
  return parts.join('');
}

/** Byte-for-byte equality. */
export function bytesEqual(a: Uint8Array | undefined, b: Uint8Array | undefined): boolean {
  if (a === undefined || b === undefined) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

/** err(s): record(symbol('desc:error'), [s]). */
export function err(s: string): Value {
  return record(symbol('desc:error'), [s]);
}

/** VOID: record(symbol('void'), []). */
export const VOID: Value = record(symbol('void'), []);
