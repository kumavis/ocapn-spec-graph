// LOC-URIP-1: the length limit is on uri.length (UTF-16 code units), not on UTF-8 bytes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocatorError, parseUri } from '../index.ts';

test('LOC-URIP-1, LOC-URIP-14: a non-ASCII uri of at most maxUriLength code units is not URI_TOO_LONG', () => {
  const u = 'ocapn://a.tcp?k=' + 'é'.repeat(131072 - 16);
  assert.equal(u.length, 131072);
  assert.throws(() => parseUri(u), (e: unknown) => e instanceof LocatorError && e.code === 'BAD_CHAR');
  const v = 'ocapn://' + '\u{1F600}'.repeat(50000) + '.tcp';
  assert.throws(() => parseUri(v), (e: unknown) => e instanceof LocatorError && e.code === 'BAD_CHAR');
});
