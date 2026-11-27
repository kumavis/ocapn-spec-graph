// SYRUP-HELP-3: struct(entries) returns new frozen pairs [e[0], e[1]], one per entry, even when the
// given entry is already a frozen 2-element array (e.g. a pair taken from a decoded struct).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, isStruct, struct } from '../index.ts';
import { hex } from './adv-common.ts';

test('SYRUP-HELP-3: struct() makes new pairs even from frozen entries', () => {
  const p = Object.freeze(['a', 1n] as const);
  const s = struct([p]);
  assert.notEqual(s.entries[0], p);
  assert.ok(Object.isFrozen(s.entries[0]));
  assert.equal(s.entries[0]![0], 'a');
  const d = decode(hex('7b31226131302b7d')); // {1"a10+}
  assert.ok(isStruct(d), 'decoded value is a struct');
  const s2 = struct(d.entries);
  assert.notEqual(s2.entries, d.entries);
  assert.notEqual(s2.entries[0], d.entries[0]);
});
