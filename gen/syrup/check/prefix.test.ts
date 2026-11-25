// decodePrefix: SYRUP-PREFIX-1..4 and monotonicity SYRUP-DEC-15.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePrefix, SyrupError } from '../index.ts';
import type { DecodePrefixResult, SyrupErrorCode, SyrupValue } from '../index.ts';
import { ascii, concat, Prng, expectSyrupError, refEncode, randValue, normalize, toHex, minTime } from './helpers.ts';

type Outcome = { readonly r: DecodePrefixResult } | { readonly code: string; readonly offset: number | undefined };

function outcome(b: Uint8Array): Outcome {
  try {
    return { r: decodePrefix(b) };
  } catch (e) {
    if (!(e instanceof SyrupError)) throw e;
    return { code: e.code, offset: e.offset };
  }
}

const ALPHABET = ascii('0123456789+-:"\'[]{}<>tfD#F x\n');
function fuzzBytes(r: Prng, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = r.int(5) === 0 ? r.int(256) : (ALPHABET[r.int(ALPHABET.length)] ?? 0);
  return out;
}

test('SYRUP-PREFIX-1: ok with consumed = end of value, ignoring whatever follows', () => {
  const r = new Prng(101);
  for (let i = 0; i < 400; i++) {
    const v = randValue(r, 3);
    const b = refEncode(v);
    const tail = r.bytes(r.int(10));
    const got = decodePrefix(concat(b, tail));
    assert.deepStrictEqual(got, { status: 'ok', value: normalize(v), consumed: b.length });
  }
  assert.deepStrictEqual(decodePrefix(ascii('1"x\u0000\u0000')), { status: 'ok', value: 'x', consumed: 3 });
  assert.deepStrictEqual(decodePrefix(ascii('[]]]]')), { status: 'ok', value: [], consumed: 2 });
  assert.deepStrictEqual(decodePrefix(ascii('0+01')), { status: 'ok', value: 0n, consumed: 2 });
});

test('SYRUP-PREFIX-2: every proper prefix of a valid encoding is incomplete; empty is incomplete', () => {
  assert.deepStrictEqual(decodePrefix(new Uint8Array(0)), { status: 'incomplete' });
  const r = new Prng(102);
  for (let i = 0; i < 200; i++) {
    const b = refEncode(randValue(r, 3));
    for (let n = 0; n < b.length; n++) assert.deepStrictEqual(decodePrefix(b.subarray(0, n)), { status: 'incomplete' }, toHex(b.subarray(0, n)));
  }
  for (const s of ['1', '12', '1"', '3"ab', '3:', 'D', '[', '[t', '{', '{1"a', '{1"a1+', '<', '<t', '<t1+']) {
    assert.deepStrictEqual(decodePrefix(ascii(s)), { status: 'incomplete' }, s);
  }
});

test('SYRUP-PREFIX-3: never throws TRUNCATED or TRAILING_BYTES', () => {
  const r = new Prng(103);
  for (let i = 0; i < 5000; i++) {
    const o = outcome(fuzzBytes(r, r.int(12)));
    if ('code' in o) {
      assert.notEqual(o.code, 'TRUNCATED');
      assert.notEqual(o.code, 'TRAILING_BYTES');
    }
  }
  assert.deepStrictEqual(decodePrefix(ascii('3:a')), { status: 'incomplete' });
  assert.equal(decodePrefix(ascii('tt')).status, 'ok');
});

test('SYRUP-DEC-15: decodePrefix is monotone under extension', () => {
  const r = new Prng(104);
  let oks = 0;
  let errs = 0;
  for (let i = 0; i < 4000; i++) {
    const b = i % 2 === 0 ? fuzzBytes(r, 1 + r.int(14)) : (() => {
      const e = refEncode(randValue(r, 3));
      const m = Uint8Array.from(e);
      if (m.length > 0) m[r.int(m.length)] = ALPHABET[r.int(ALPHABET.length)] ?? 0;
      return m.subarray(0, 1 + r.int(m.length));
    })();
    const o = outcome(b);
    if ('r' in o && o.r.status === 'incomplete') continue;
    for (let k = 0; k < 3; k++) {
      const ext = concat(b, fuzzBytes(r, 1 + r.int(8)));
      assert.deepStrictEqual(outcome(ext), o, `${toHex(b)} extended`);
    }
    if ('r' in o) oks++;
    else errs++;
  }
  assert.ok(oks > 50 && errs > 50, `coverage oks=${oks} errs=${errs}`);
});

test('SYRUP-DEC-15: a fault is reported identically for every input containing it', () => {
  const cases: readonly [string, SyrupErrorCode, number][] = [
    ['{1"b1+1"a', 'UNSORTED_KEYS', 6],
    ['[01', 'LEADING_ZERO', 1],
    ['<>', 'RECORD_MISSING_LABEL', 1],
    ['[0-', 'NEGATIVE_ZERO', 1],
    ['{1"a}', 'STRUCT_MISSING_VALUE', 4],
  ];
  for (const [s, code, off] of cases) {
    for (const tail of ['', ']', '}', '1+}', 'xxxxx', '0+1"a1+}']) {
      expectSyrupError(() => decodePrefix(ascii(s + tail)), code, off, s + tail);
    }
  }
});

test('SYRUP-PREFIX-4: bytes after consumed (or after an error offset) never influence the outcome', () => {
  const r = new Prng(105);
  for (let i = 0; i < 300; i++) {
    const v: SyrupValue = randValue(r, 3);
    const b = refEncode(v);
    for (let k = 0; k < 3; k++) {
      const res = decodePrefix(concat(b, r.bytes(1 + r.int(20))));
      assert.equal(res.status, 'ok');
      if (res.status === 'ok') assert.equal(res.consumed, b.length);
    }
  }
  expectSyrupError(() => decodePrefix(concat(ascii('[x'), r.bytes(100))), 'UNEXPECTED_BYTE', 1);
});

test('SYRUP-PREFIX-4: running time does not depend on bytes.length - consumed', () => {
  const big = new Uint8Array(32 * 1024 * 1024);
  big.fill(0x20);
  big.set(ascii('[1+2+3"abc{}]'), 0);
  const small = big.slice(0, 20);
  const err = Uint8Array.from(big);
  err[0] = 0x78;
  const reps = 200;
  const run = (b: Uint8Array) => (): void => {
    for (let i = 0; i < reps; i++) {
      try {
        decodePrefix(b);
      } catch {
        // error case measured too
      }
    }
  };
  run(small)();
  run(big)();
  const tSmall = minTime(run(small), 3);
  const tBig = minTime(run(big), 3);
  const tErr = minTime(run(err), 3);
  // 200 calls on a 32 MiB buffer: any O(bytes.length) work (a copy, a scan) costs >= ~1 ms per call.
  assert.ok(tBig < Math.max(50, tSmall * 20), `ok case: ${tBig.toFixed(2)} ms for ${reps} calls on 32 MiB vs ${tSmall.toFixed(2)} ms on 20 B`);
  assert.ok(tErr < Math.max(50, tSmall * 20), `error case: ${tErr.toFixed(2)} ms for ${reps} calls on 32 MiB`);
  assert.deepStrictEqual(decodePrefix(big), { status: 'ok', value: [1n, 2n, 'abc', { kind: 'struct', entries: [] }], consumed: 13 });
});
