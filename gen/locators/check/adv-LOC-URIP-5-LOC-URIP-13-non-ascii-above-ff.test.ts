// LOC-URIP-5 and LOC-URIP-13 step 1: every non-ASCII code unit is BAD_CHAR, including ones above
// U+00FF whose low 7 bits spell an allowed ASCII character (U+0161 -> 'a').
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocatorError, parseUri } from '../index.ts';

const BAD = (u: string): void => assert.throws(() => parseUri(u), (e: unknown) => e instanceof LocatorError && e.code === 'BAD_CHAR', JSON.stringify(u));

test('LOC-URIP-5, LOC-URIP-13: code units above U+00FF are BAD_CHAR in the authority and the query', () => {
  for (const c of [0x100, 0x161, 0x12e, 0x3041, 0xc1c1, 0xff21, 0xd83d, 0xffff]) {
    const ch = String.fromCharCode(c);
    BAD(`ocapn://${ch}bc.onion`);
    BAD(`ocapn://abc.on${ch}on`);
    BAD(`ocapn://abc.onion?k=${ch}`);
    BAD(`ocapn://abc.onion?${ch}=v`);
  }
});
