// Access to the vector rows (a helper module, not a check).

import assert from 'node:assert/strict';
import { VECTORS } from './vectors.ts';
import type { VectorRow } from './vectors.ts';

export function rowsOf(table: string): readonly VectorRow[] {
  const rows = VECTORS.filter((r) => r.table === table);
  assert.ok(rows.length > 0, `vector table ${table} has rows`);
  return rows;
}

export function row(id: string): VectorRow {
  const r = VECTORS.find((v) => v.id === id);
  assert.ok(r !== undefined, `vector row ${id} exists`);
  return r;
}

export function cell(r: VectorRow, column: string): string {
  const c = r.cells[column];
  assert.ok(c !== undefined, `row ${r.id} has column ${column}`);
  return c;
}

/** Rows of `table` whose IDs column is exactly `ids`. */
export function rowsCiting(table: string, ids: string): readonly VectorRow[] {
  return rowsOf(table).filter((r) => r.ids.join(', ') === ids);
}

/** The expected rejection read from an outcome cell: a RangeError or a TcpError code, and a LocatorError cause code. */
export function expectedRejection(outcome: string): { cls: 'RangeError' | 'TcpError'; code?: string; causeCode?: string; causeIsError: boolean } {
  const causeIsError = outcome.includes('`cause instanceof Error`');
  const causeMatch = /`LocatorError`(?: with code)? \(?`([A-Z_]+)`\)?/.exec(outcome);
  const base = causeMatch === null ? { causeIsError } : { causeIsError, causeCode: causeMatch[1]! };
  if (/rejects `RangeError`/.test(outcome)) return { cls: 'RangeError', ...base };
  const m = /rejects (?:`TcpError` )?`([A-Z_]+)`/.exec(outcome);
  assert.ok(m !== null, `outcome names a rejection: ${outcome}`);
  return { cls: 'TcpError', code: m[1]!, ...base };
}

/** The bytes of a hex cell (backticks stripped). */
export function hexCell(r: VectorRow, column: string): Uint8Array {
  const h = cell(r, column).replace(/`/g, '').trim();
  assert.match(h, /^([0-9a-f]{2})+$/);
  return new Uint8Array(Buffer.from(h, 'hex'));
}
