import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SyrupError, encode, symbol } from '../index.ts';

const u = (...cs: number[]): string => String.fromCharCode(...cs);

test('SYRUP-ENC-7: well-formedness at the edges of the surrogate ranges (strings and symbol names)', () => {
  const ok = [u(0xd7ff), u(0xe000), u(0xd800, 0xdc00), u(0xdbff, 0xdfff), u(0x61, 0xd7ff, 0x62, 0xe000, 0x63), u(0xffff)];
  const bad = [u(0xdc00, 0xdc00), u(0xdfff), u(0xdbff), u(0xd800, 0xdbff), u(0xd800, 0xe000), u(0xd800, 0xd7ff), u(0xdbff, 0xdbff, 0xdc00), u(0x78, 0xdc00, 0xdc00, 0x79)];
  for (const s of ok) {
    const want = new TextEncoder().encode(s);
    const got = encode(s);
    assert.deepStrictEqual([...got.subarray(got.length - want.length)], [...want], `string ${escape(s)}`);
    assert.ok(encode(symbol(s)) instanceof Uint8Array, `symbol ${escape(s)}`);
  }
  for (const s of bad) {
    for (const v of [s, symbol(s)]) {
      assert.throws(() => encode(v), (e: unknown) => e instanceof SyrupError && e.code === 'LONE_SURROGATE' && e.offset === undefined, escape(s));
    }
  }
});
