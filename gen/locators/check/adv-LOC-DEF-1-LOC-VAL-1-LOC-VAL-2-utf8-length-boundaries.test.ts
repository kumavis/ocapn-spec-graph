// LOC-DEF-1, LOC-VAL-1..4: UTF-8 length counts U+0800..U+FFFF as 3 bytes (the vectors only use
// 2-byte and ASCII characters at the limits), and a low surrogate never starts a pair.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocatorError, peerLocator } from '../index.ts';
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
