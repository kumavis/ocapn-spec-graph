// FR vector table: the incremental frame decoder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFrameDecoder, MessageError } from '../index.ts';
import { FR_ROWS } from './vectors.ts';
import { hex } from './hex.ts';
import { assertTypedShape, callUnknown, checkCause } from './util.ts';

test('MSG-FRAME-5: the FR table has 25 rows', () => {
  assert.equal(FR_ROWS.length, 25);
});

for (const row of FR_ROWS) {
  test(`MSG-FRAME-2, MSG-FRAME-3, MSG-FRAME-4, MSG-FRAME-5, MSG-FRAME-6: ${row.id} ${row.note}`, () => {
    const d = row.options === undefined ? createFrameDecoder() : createFrameDecoder(row.options);
    assert.equal(d.pending, 0);
    let first: unknown;
    row.chunks.forEach((chunk, i) => {
      const expect = row.results[i]!;
      const arg: unknown = chunk.kind === 'bytes' ? hex(chunk.hex) : chunk.value;
      let got: unknown;
      let threw = false;
      let err: unknown;
      try {
        got = callUnknown(d.push.bind(d), arg);
      } catch (e) {
        threw = true;
        err = e;
      }
      const ctx = `${row.id} push #${i}`;
      switch (expect.kind) {
        case 'ops':
          assert.ok(!threw, `${ctx} threw ${String(err)}`);
          assert.ok(Array.isArray(got), ctx);
          assert.ok(Object.isFrozen(got), `${ctx}: result is frozen`);
          assert.deepStrictEqual(got, expect.ops, ctx);
          if (Array.isArray(got)) for (const op of got) assertTypedShape(op);
          break;
        case 'throws':
          assert.ok(threw, `${ctx} should throw ${expect.code}`);
          assert.ok(err instanceof MessageError, `${ctx}: ${String(err)}`);
          assert.equal(err.code, expect.code, ctx);
          checkCause(err, expect.cause);
          if (first === undefined) first = err;
          break;
        case 'same':
          assert.ok(threw, ctx);
          assert.ok(first !== undefined, ctx);
          assert.equal(err, first, `${ctx}: the identical error object`);
          break;
        case 'TypeError':
          assert.ok(threw, ctx);
          assert.ok(err instanceof TypeError && !(err instanceof MessageError), ctx);
          break;
      }
      assert.equal(d.pending, row.pending[i], `${ctx}: pending`);
    });
  });
}
