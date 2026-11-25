// Self-checks of the reference model (ref.ts) against the spec's own vectors,
// so that a disagreement in the fuzz/property tests is not an oracle bug.
// These tests exercise only the reference, never the unit under test.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../../syrup/index.ts';
import { hex, toHex } from './helpers.ts';
import { refEncode, refFormat, refLocatorFromSyrup, refParse, refPeerFromSyrup, refSturdyRefFromSyrup, run } from './ref.ts';
import { F, L, L17, L17_LENGTH, M, N, U } from './vectors.ts';

test('LOC-URIP-15, LOC-URIF-2, LOC-URIF-3, LOC-SYR-3: oracle self-check: reference reproduces table U', () => {
  for (const row of U) {
    const p = refParse(row.uri);
    assert.ok(p.ok, row.id);
    assert.deepStrictEqual(p.value, row.loc, row.id);
    assert.equal(refFormat(row.loc), row.uri, row.id);
    assert.equal(toHex(refEncode(row.loc)), row.syrup, row.id);
    assert.deepStrictEqual(refLocatorFromSyrup(decode(hex(row.syrup))), row.loc, row.id);
  }
});

test('LOC-RT-4: oracle self-check: reference reproduces table N', () => {
  for (const row of N) {
    const p = refParse(row.input);
    assert.ok(p.ok, row.id);
    assert.deepStrictEqual(p.value, row.loc, row.id);
    assert.equal(refFormat(p.value), row.canonical, row.id);
  }
});

test('LOC-URIP-14: oracle self-check: reference reproduces tables M and L', () => {
  for (const row of M) {
    const p = refParse(row.input);
    assert.ok(!p.ok, row.id);
    assert.equal(p.code, row.code, row.id);
  }
  for (const row of L) {
    const p = refParse(row.input);
    if (row.expect === 'ok') assert.ok(p.ok, row.id);
    else {
      assert.ok(!p.ok, row.id);
      assert.equal(p.code, row.expect, row.id);
    }
  }
  const u = refFormat(L17);
  assert.equal(u.length, L17_LENGTH);
  const back = refParse(u);
  assert.ok(back.ok);
  assert.deepStrictEqual(back.value, L17);
});

test('LOC-SYR-4, LOC-SYR-6, LOC-SYR-7: oracle self-check: reference reproduces table F', () => {
  for (const row of F) {
    const fn = row.fn === 'peer' ? refPeerFromSyrup : row.fn === 'sturdyRef' ? refSturdyRefFromSyrup : refLocatorFromSyrup;
    const o = run(() => fn(row.arg));
    assert.ok(!o.ok, row.id);
    assert.equal(o.code, row.code, row.id);
  }
});
