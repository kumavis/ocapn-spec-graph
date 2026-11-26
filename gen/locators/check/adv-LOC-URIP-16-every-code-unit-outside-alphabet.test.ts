// LOC-URIP-16: B64D rejects every character outside the base64url alphabet, including DEL (0x7F)
// U+0080, and the other code units that the shipped vectors never place in a segment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseUri, LocatorError } from '../index.ts';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

test('LOC-URIP-16, LOC-URIP-11: every code unit outside the alphabet (ASCII, U+0080-U+01FF, and higher ones) in a swiss segment is BAD_SWISS', () => {
  const units = [...Array.from({ length: 0x200 }, (_, i) => i), 0x3041, 0xc1c1, 0xd800, 0xdc41, 0xff21, 0xffff];
  for (const c of units) {
    const ch = String.fromCharCode(c);
    if (ALPHA.includes(ch) || ch === '/' || ch === '#' || ch === '?') continue;
    for (const g of [ch + 'A', 'A' + ch, 'AA' + ch + 'A', ch + ch]) {
      assert.throws(() => parseUri('ocapn://a.tcp/s/' + g), (e: unknown) => e instanceof LocatorError && e.code === 'BAD_SWISS', `segment ${JSON.stringify(g)}`);
    }
  }
});
