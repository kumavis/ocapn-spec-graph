// Property-style round trips with a fixed-seed PRNG (SYRUP-DEC-17 and friends).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode, decodePrefix, createStreamDecoder } from '../index.ts';
import type { SyrupValue } from '../index.ts';
import { Prng, randValue, normalize, refEncode, toHex, assertDecodedShape, expectSyrupError, isArr } from './helpers.ts';

function depthOf(v: SyrupValue): number {
  if (typeof v !== 'object' || v instanceof Uint8Array) return 0;
  if (isArr(v)) return 1 + Math.max(0, ...v.map(depthOf));
  if (v.kind === 'symbol') return 0;
  if (v.kind === 'record') return 1 + Math.max(depthOf(v.label), ...v.fields.map(depthOf));
  return 1 + Math.max(0, ...v.entries.flatMap(([k, x]) => [depthOf(k), depthOf(x)]));
}

test('SYRUP-DEC-17, SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3, SYRUP-TYPE-4: decode(encode(v)) equals v after normalisation', () => {
  const r = new Prng(401);
  for (let i = 0; i < 2000; i++) {
    const v = randValue(r, 4, { exoticBytes: true });
    const b = encode(v);
    const back = decode(b);
    assert.deepStrictEqual(back, normalize(v), `value #${i} ${toHex(b)}`);
    assertDecodedShape(back, b);
    assert.equal(toHex(encode(back)), toHex(b));
  }
});

test('SYRUP-DEC-17, SYRUP-ENC-11: encode is canonical — equal to the reference encoder for random values', () => {
  const r = new Prng(402);
  for (let i = 0; i < 1000; i++) {
    const v = randValue(r, 5);
    assert.equal(toHex(encode(v)), toHex(refEncode(v)));
  }
});

test('SYRUP-LIM-2, SYRUP-DEC-11, SYRUP-DEC-17: round trip holds exactly at tight limits and fails just below', () => {
  const r = new Prng(403);
  for (let i = 0; i < 400; i++) {
    const v = randValue(r, 4);
    const b = encode(v);
    const D = depthOf(v);
    const M = b.length;
    assert.deepStrictEqual(decode(b, { maxDepth: D, maxValueBytes: M }), normalize(v));
    assert.equal(toHex(encode(v, { maxDepth: D })), toHex(b));
    if (D > 0) {
      const e = expectCode(() => decode(b, { maxDepth: D - 1 }));
      assert.equal(e, 'LIMIT_DEPTH');
      expectCode(() => encode(v, { maxDepth: D - 1 }));
    }
    if (M > 1) expectSyrupError(() => decode(b, { maxValueBytes: M - 1 }), 'LIMIT_SIZE', M - 1);
  }
});

function expectCode(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    if (e instanceof Error && 'code' in e && typeof e.code === 'string') return e.code;
    throw e;
  }
  assert.fail('expected a throw');
}

test('SYRUP-STREAM-1, SYRUP-PREFIX-1: the three decoders agree on concatenated random values', () => {
  const r = new Prng(404);
  for (let i = 0; i < 100; i++) {
    const vals: SyrupValue[] = [];
    for (let j = r.int(8); j >= 0; j--) vals.push(randValue(r, 3));
    const parts = vals.map((v) => encode(v));
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) {
      all.set(p, o);
      o += p.length;
    }
    // decodePrefix walk
    const viaPrefix: SyrupValue[] = [];
    let at = 0;
    while (at < all.length) {
      const res = decodePrefix(all.subarray(at));
      if (res.status !== 'ok') assert.fail('incomplete');
      viaPrefix.push(res.value);
      at += res.consumed;
    }
    const viaStream = createStreamDecoder().push(all);
    const want = vals.map(normalize);
    assert.deepStrictEqual(viaPrefix, want);
    assert.deepStrictEqual(viaStream, want);
    assert.deepStrictEqual(parts.map((p) => decode(p)), want);
  }
});
