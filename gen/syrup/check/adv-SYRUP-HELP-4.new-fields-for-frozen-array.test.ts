// SYRUP-HELP-4: record(label, fields) gives a new frozen array copy of fields, also when fields is
// already frozen (e.g. the fields of a decoded record, or of another record()).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { record } from '../index.ts';

test('SYRUP-HELP-4: record() copies a frozen fields array', () => {
  const f = Object.freeze([1n, 2n]);
  const r = record('l', f);
  assert.notEqual(r.fields, f);
  assert.deepEqual([...r.fields], [1n, 2n]);
  const r2 = record('m', r.fields);
  assert.notEqual(r2.fields, r.fields);
});
