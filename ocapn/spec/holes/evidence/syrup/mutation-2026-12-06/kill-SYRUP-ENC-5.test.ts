// Kills cmp-c9dbfb6e and num-85868423 (encode.ts:89): U+0080 counted as a 1-byte UTF-8 sequence.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unit, hex } from './common.ts';

const { encode, decode, symbol } = unit;

test('SYRUP-ENC-5, SYRUP-ENC-6: U+0080 (the first 2-byte code point) encodes with its 2-byte UTF-8 length', () => {
  // The UTF-8 form of U+0080 is c2 80, so the encoding is `2"` c2 80.
  assert.deepEqual(encode('\u0080'), hex('3222c280'));
  assert.deepEqual(encode(symbol('\u0080')), hex('3227c280'));
  assert.deepEqual(encode('a\u0080b'), hex('342261c28062'));
  assert.equal(decode(encode('\u0080')), '\u0080');
});
