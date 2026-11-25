import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder } from '../index.ts';

test('SYRUP-STREAM-4: push keeps no reference to a large chunk that starts a value (no zero-copy adoption)', () => {
  for (const n of [64, 100, 1000, 70000]) {
    const d = createStreamDecoder();
    const head = Buffer.from(`${n + 10}:`);
    const c1 = new Uint8Array(head.length + n).fill(0x61);
    c1.set(head, 0);
    assert.equal(d.push(c1).length, 0);
    c1.fill(0x7a); // mutate after push returned
    const r = d.push(new Uint8Array(10).fill(0x62));
    assert.equal(r.length, 1, `n=${n}`);
    const v = r[0];
    assert.ok(v instanceof Uint8Array);
    assert.equal(v.length, n + 10);
    assert.ok(v.subarray(0, n).every((x) => x === 0x61), `n=${n}: payload bytes from the first chunk are unchanged`);
    assert.ok(v.subarray(n).every((x) => x === 0x62));
  }
});
