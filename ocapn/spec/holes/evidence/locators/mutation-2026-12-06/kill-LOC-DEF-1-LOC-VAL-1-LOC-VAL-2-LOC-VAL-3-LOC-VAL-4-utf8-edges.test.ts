// LOC-DEF-1, LOC-VAL-1..4: UTF-8 length and well-formedness at two edges the
// vectors do not reach: U+07FF (the last 2-byte code point) at the byte limits,
// and a high surrogate followed by U+E000 (the first code unit above the low
// surrogates), which is not a surrogate pair.
//
// Loads the unit from the absolute path in LOCATORS_UNIT (an index.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';

const unitPath = process.env.LOCATORS_UNIT;
if (!unitPath) {
  throw new Error('LOCATORS_UNIT is not set: give the absolute path of the locators index.ts to test');
}
const L = await import(unitPath);

const code = (f: () => unknown): string => {
  try {
    f();
    return 'ok';
  } catch (e) {
    assert.ok(e instanceof L.LocatorError, `threw a non-LocatorError: ${String(e)}`);
    return (e as { code: string }).code;
  }
};

test('LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4: U+07FF is 2 UTF-8 bytes at every byte limit', () => {
  const c = '߿'; // new TextEncoder().encode('߿').length === 2
  // exactly at the limit: valid
  assert.equal(code(() => L.peerLocator(c.repeat(32), 'd')), 'ok'); // 64 bytes
  assert.equal(code(() => L.peerLocator('t', c.repeat(512))), 'ok'); // 1024 bytes
  assert.equal(code(() => L.peerLocator('t', 'd', [[c.repeat(32), c.repeat(512)]])), 'ok');
  // one byte over: invalid
  assert.equal(code(() => L.peerLocator(c.repeat(32) + 'a', 'd')), 'BAD_TRANSPORT');
  assert.equal(code(() => L.peerLocator('t', c.repeat(512) + 'a')), 'BAD_DESIGNATOR');
  assert.equal(code(() => L.peerLocator('t', 'd', [[c.repeat(32) + 'a', '']])), 'BAD_HINT');
  assert.equal(code(() => L.peerLocator('t', 'd', [['k', c.repeat(512) + 'a']])), 'BAD_HINT');
  // the same through parseUri (LOC-URIP-7, LOC-URIP-10): %DF%BF is U+07FF
  assert.equal(code(() => L.parseUri('ocapn://' + '%DF%BF'.repeat(512) + '.' + '%DF%BF'.repeat(32))), 'ok');
});

test('LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4: a high surrogate followed by U+E000 is not well-formed', () => {
  for (const s of ['\uD800', 'a\uDBFFb']) {
    assert.equal(s.isWellFormed(), false);
    assert.equal(code(() => L.peerLocator(s, 'd')), 'BAD_TRANSPORT', JSON.stringify(s));
    assert.equal(code(() => L.peerLocator('t', s)), 'BAD_DESIGNATOR', JSON.stringify(s));
    assert.equal(code(() => L.peerLocator('t', 'd', [[s, 'v']])), 'BAD_HINT');
    assert.equal(code(() => L.peerLocator('t', 'd', [['k', s]])), 'BAD_HINT');
  }
});
