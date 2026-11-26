// Self-check of the oracle: the reference model must satisfy every vector, too.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { refEncode, ref } from './ref.ts';
import { toHex } from './util.ts';
import { U } from './vectors.ts';
import { vectorTests } from './vectorsuite.ts';

vectorTests(ref, ' [reference model]');

for (const v of U) {
  test(`LOC-SYR-3: ${v.id} hand-written reference encoder matches the vector [reference model]`, () => {
    assert.equal(toHex(refEncode(v.locator(ref))), v.syrup);
  });
}
