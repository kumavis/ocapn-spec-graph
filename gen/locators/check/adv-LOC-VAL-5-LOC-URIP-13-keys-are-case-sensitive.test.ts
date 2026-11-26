// LOC-VAL-5 and LOC-URIP-13: a duplicate is a key === an earlier key; keys differing only in case
// are distinct.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseUri, peerLocator, formatUri, peerFromSyrup } from '../index.ts';
import { record, struct, symbol } from '../../syrup/index.ts';

test('LOC-VAL-5, LOC-URIP-13, LOC-SYR-4: hint keys "A" and "a" are not duplicates', () => {
  const p = peerLocator('t', 'd', [['a', '1'], ['A', '2']]);
  assert.deepStrictEqual(p.hints, [['A', '2'], ['a', '1']]);
  assert.equal(formatUri(p), 'ocapn://d.t?A=2&a=1');
  assert.deepStrictEqual(parseUri('ocapn://d.t?a=1&A=2'), p);
  assert.deepStrictEqual(peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['a', '1'], ['A', '2']])])), p);
});
