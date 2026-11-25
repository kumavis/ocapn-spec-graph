import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SyrupError, decode } from '../index.ts';

function nest(n: number): Uint8Array {
  return new Uint8Array([...new Array(n).fill(0x5b), ...new Array(n).fill(0x5d)]);
}
function decodeU(b: Uint8Array, o: unknown): unknown { return Reflect.apply(decode, undefined, [b, o]); }

test('SYRUP-OPT-1, SYRUP-OPT-2: an array or boxed primitive options object without the properties means every default', () => {
  for (const o of [[], new Number(5), new String('x'), {}]) {
    assert.ok(Array.isArray(decodeU(nest(128), o)), 'maxDepth defaults to 128');
    assert.throws(() => decodeU(nest(129), o), (e: unknown) => e instanceof SyrupError && e.code === 'LIMIT_DEPTH' && e.offset === 128);
    assert.equal(decodeU(new Uint8Array([...new Array(1024).fill(0x31), 0x2b]), o), BigInt('1'.repeat(1024)));
  }
});
