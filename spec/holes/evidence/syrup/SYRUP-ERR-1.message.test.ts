import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SyrupError } from '../index.ts';

test('SYRUP-ERR-1: message is exactly the constructor argument (not only for one-character messages)', () => {
  for (const m of ['', 'm', 'input ends inside a value', 'x'.repeat(1000)]) {
    const e = new SyrupError('TRUNCATED', m, 3);
    assert.equal(e.message, m);
    assert.equal(e.code, 'TRUNCATED');
    assert.equal(e.offset, 3);
  }
});
