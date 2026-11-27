import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, decodePrefix } from '../index.ts';

test('SYRUP-STREAM-1, SYRUP-STREAM-5: a chunk that completes a long value and leaves a long partial value is decoded like decodePrefix (no other error)', () => {
  for (const [big, partial] of [[1000, 100], [5000, 300], [70, 65], [20000, 2000]] as const) {
    const v1 = Buffer.from(`${big}:` + 'a'.repeat(big));
    const v2 = Buffer.from(`${partial + 10}"` + 'b'.repeat(partial));
    const chunk = Buffer.concat([v1, v2]);
    const d = createStreamDecoder();
    const out = d.push(chunk);
    assert.equal(out.length, 1, `${big}/${partial}`);
    const ref = decodePrefix(chunk);
    assert.equal(ref.status, 'ok');
    assert.equal(d.pending, chunk.length - v1.length);
    const rest = d.push(Buffer.from('c'.repeat(10) + 't'));
    assert.equal(rest.length, 2);
    assert.equal(rest[0], 'b'.repeat(partial) + 'c'.repeat(10));
    assert.equal(rest[1], true);
    assert.equal(d.pending, 0);
  }
});
