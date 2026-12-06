// LOC-DEF-1, LOC-VAL-1..4: UTF-8 length counts U+0800..U+FFFF as 3 bytes (the vectors only use
// 2-byte and ASCII characters at the limits), and a low surrogate never starts a pair.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocatorError, parseUri, peerLocator } from '../index.ts';
import type { LocatorErrorCode } from '../index.ts';

const code = (f: () => unknown): LocatorErrorCode | 'ok' => {
  try { f(); return 'ok'; } catch (e) { assert.ok(e instanceof LocatorError); return e.code; }
};

test('LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4: 3-byte characters at the byte limits', () => {
  for (const ch of ['ࠀ', '࿿', 'က', '￿']) {
    // 64 = 21*3 + 1 ; 1024 = 341*3 + 1
    assert.equal(code(() => peerLocator(ch.repeat(21) + 'a', 'd')), 'ok');
    assert.equal(code(() => peerLocator(ch.repeat(21) + 'ab', 'd')), 'BAD_TRANSPORT', `transport ${ch.codePointAt(0)!.toString(16)}`);
    assert.equal(code(() => peerLocator('t', ch.repeat(341) + 'a')), 'ok');
    assert.equal(code(() => peerLocator('t', ch.repeat(341) + 'ab')), 'BAD_DESIGNATOR', `designator ${ch.codePointAt(0)!.toString(16)}`);
    assert.equal(code(() => peerLocator('t', 'd', [[ch.repeat(21) + 'ab', '']])), 'BAD_HINT');
    assert.equal(code(() => peerLocator('t', 'd', [['k', ch.repeat(341) + 'ab']])), 'BAD_HINT');
  }
});

test('LOC-DEF-1, LOC-VAL-2: a low surrogate followed by a low surrogate is not well-formed', () => {
  for (const s of ['\udc00\udc00', '\udc00\udfff', 'a\udc00\udc01b']) {
    assert.equal(code(() => peerLocator('t', s)), 'BAD_DESIGNATOR', JSON.stringify(s));
    assert.equal(code(() => peerLocator(s, 'd')), 'BAD_TRANSPORT');
  }
  assert.equal(code(() => peerLocator('t', '𐀀')), 'ok');
});

// Holes locators-0017 and locators-0018 (mutation run of 2026-12-06): U+07FF, the last 2-byte
// code point, at every byte limit; and a high surrogate followed by U+E000, the first code unit
// above the low surrogates, which is not a surrogate pair.
test('LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-URIP-7, LOC-URIP-10: U+07FF is 2 UTF-8 bytes at every byte limit', () => {
  const c = '\u07FF'; // new TextEncoder().encode('\u07FF').length === 2
  // exactly at the limit: valid
  assert.equal(code(() => peerLocator(c.repeat(32), 'd')), 'ok'); // 64 bytes
  assert.equal(code(() => peerLocator('t', c.repeat(512))), 'ok'); // 1024 bytes
  assert.equal(code(() => peerLocator('t', 'd', [[c.repeat(32), c.repeat(512)]])), 'ok');
  // one byte over: invalid
  assert.equal(code(() => peerLocator(c.repeat(32) + 'a', 'd')), 'BAD_TRANSPORT');
  assert.equal(code(() => peerLocator('t', c.repeat(512) + 'a')), 'BAD_DESIGNATOR');
  assert.equal(code(() => peerLocator('t', 'd', [[c.repeat(32) + 'a', '']])), 'BAD_HINT');
  assert.equal(code(() => peerLocator('t', 'd', [['k', c.repeat(512) + 'a']])), 'BAD_HINT');
  // the same through parseUri (LOC-URIP-7, LOC-URIP-10): %DF%BF is U+07FF
  assert.equal(code(() => parseUri('ocapn://' + '%DF%BF'.repeat(512) + '.' + '%DF%BF'.repeat(32))), 'ok');
});

// String.prototype.isWellFormed (ES2024) is not in the project's es2023 lib: call the built-in by name.
const isWellFormed = (s: string): boolean => {
  const f: unknown = Reflect.get(String.prototype, 'isWellFormed');
  assert.equal(typeof f, 'function');
  if (typeof f !== 'function') return true;
  const r: unknown = Reflect.apply(f, s, []);
  assert.equal(typeof r, 'boolean');
  return r === true;
};

test('LOC-DEF-1, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4: a high surrogate followed by U+E000 is not well-formed', () => {
  for (const s of ['\uD800\uE000', 'a\uDBFF\uE000b']) {
    assert.equal(isWellFormed(s), false);
    assert.equal(code(() => peerLocator(s, 'd')), 'BAD_TRANSPORT', JSON.stringify(s));
    assert.equal(code(() => peerLocator('t', s)), 'BAD_DESIGNATOR', JSON.stringify(s));
    assert.equal(code(() => peerLocator('t', 'd', [[s, 'v']])), 'BAD_HINT');
    assert.equal(code(() => peerLocator('t', 'd', [['k', s]])), 'BAD_HINT');
  }
});
