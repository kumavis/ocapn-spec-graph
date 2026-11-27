import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SyrupError, encode } from '../index.ts';

function encodeU(v: unknown): unknown { return Reflect.apply(encode, undefined, [v]); }

test('SYRUP-ENC-13: an object without a recognised kind throws INVALID_VALUE even if it has a record-like shape', () => {
  const cases: unknown[] = [
    { kind: 'other', label: 1n, fields: [] },
    { label: 1n, fields: [2n] },
    { kind: 'Record', label: 1n, fields: [] },
    Object.assign(new Map(), { label: 1n, fields: [] }),
  ];
  for (const v of cases) {
    assert.throws(() => encodeU(v), (e: unknown) => e instanceof SyrupError && e.code === 'INVALID_VALUE' && e.offset === undefined);
  }
});
