// Kills cond-178af223, guard-79832366 (isStruct, helpers.ts:56) and cond-a6398f4e,
// guard-697ca548 (isRecord, helpers.ts:62): a list or Uint8Array carrying a `kind` property.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unit, hex } from './common.ts';

const { isStruct, isRecord, isList, encode } = unit;

test('SYRUP-HELP-5: isStruct and isRecord are false for a list or a Uint8Array, whatever its own properties', () => {
  // SYRUP-HELP-5: a struct or record is "an object that is not an array or a Uint8Array,
  // whose kind is 'struct' or 'record'". An own `kind` on an array leaves it a list
  // (SYRUP-ENC-13 encodes it as one).
  const ls = Object.assign([1n], { kind: 'struct' });
  const lr = Object.assign([1n], { kind: 'record' });
  const bs = Object.assign(hex('00'), { kind: 'struct' });
  const br = Object.assign(hex('00'), { kind: 'record' });
  assert.equal(isList(ls), true);
  assert.deepEqual(encode(ls), hex('5b312b5d'));
  assert.equal(isStruct(ls), false);
  assert.equal(isStruct(bs), false);
  assert.equal(isRecord(lr), false);
  assert.equal(isRecord(br), false);
});
