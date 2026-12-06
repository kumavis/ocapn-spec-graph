// SYRUP-ENC-5, SYRUP-ENC-6: a string or symbol name is encoded with the byte length of its UTF-8
// form. U+0080 is the first code point whose UTF-8 form (c2 80) is two bytes, so its encoding
// is `2"` c2 80 (`2'` c2 80 for a symbol), never a one-byte count.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, encode, symbol } from '../index.ts';
import { hex } from './adv-common.ts';

test('SYRUP-ENC-5, SYRUP-ENC-6: U+0080 (the first 2-byte code point) encodes with its 2-byte UTF-8 length', () => {
  assert.deepEqual(encode('\u0080'), hex('3222c280'));
  assert.deepEqual(encode(symbol('\u0080')), hex('3227c280'));
  assert.deepEqual(encode('a\u0080b'), hex('342261c28062'));
  assert.equal(decode(encode('\u0080')), '\u0080');
});
