import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SyrupError, decodePrefix } from '../index.ts';

test('SYRUP-OPT-2: decodePrefix reads options by ordinary property access (inherited properties count)', () => {
  const bytes = new Uint8Array([0x5b, 0x5d]); // []
  assert.throws(() => decodePrefix(bytes, Object.create({ maxDepth: 0 })), (e: unknown) => e instanceof SyrupError && e.code === 'LIMIT_DEPTH' && e.offset === 0);
  assert.throws(() => decodePrefix(bytes, Object.create({ maxDepth: -1 })), RangeError);
  assert.throws(() => decodePrefix(new Uint8Array([0x74]), Object.create({ maxValueBytes: 0 })), RangeError);
});
