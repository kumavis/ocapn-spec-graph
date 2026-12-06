// Loads the unit under test from $SYRUP_UNIT (a directory holding index.ts),
// so the same assertions run against a mutated tree and the original unit.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.env.SYRUP_UNIT;
if (dir === undefined) throw new Error('set SYRUP_UNIT to the unit directory');
export const unit = await import(pathToFileURL(path.join(dir, 'index.ts')).href);
export const ascii = (s: string): Uint8Array => new TextEncoder().encode(s);
export const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));
