// SYRUP-HELP-5: a struct or record is "an object that is not an array or a Uint8Array, whose
// kind is 'struct' or 'record'". An own `kind` on an array leaves it a list (SYRUP-ENC-13
// encodes it as one), and an own `kind` on a Uint8Array leaves it a byte array.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encode, isList, isRecord, isStruct } from '../index.ts';
import { hex } from './adv-common.ts';

test('SYRUP-HELP-5, SYRUP-ENC-13: isStruct and isRecord are false for a list or a Uint8Array, whatever its own properties', () => {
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
