// Table P and SYRUP-PREFIX-1 .. 4, SYRUP-DEC-15 (monotonicity).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyrupError, decode, decodePrefix, encode } from '../index.ts';
import type { DecodeOptions, DecodePrefixResult, SyrupErrorCode } from '../index.ts';
import { M, P, V } from './vectors.ts';
import type { PVector } from './vectors.ts';
import {
  Prng,
  ascii,
  assertDecodedEqual,
  assertDecodedShape,
  catchError,
  concat,
  expectSyrupError,
  hex,
  toHex,
  triggerIndex,
} from './util.ts';

function assertResultShape(r: DecodePrefixResult, label: string): void {
  assert.ok(Object.isFrozen(r), `${label}: result frozen`);
  assert.equal(Object.getPrototypeOf(r), Object.prototype, `${label}: result prototype`);
  assert.deepStrictEqual(Object.keys(r), r.status === 'ok' ? ['status', 'value', 'consumed'] : ['status'], `${label}: result keys`);
}

/** Expected decodePrefix outcome, as a comparable string. */
function outcome(fn: () => DecodePrefixResult): string {
  try {
    const r = fn();
    if (r.status === 'incomplete') return 'incomplete';
    return `ok ${r.consumed} ${toHex(encode(r.value))}`;
  } catch (e) {
    if (e instanceof SyrupError) return `throws ${e.code} @${String(e.offset)}`;
    throw e;
  }
}

function runP(p: PVector): void {
  const b = hex(p.hex);
  const ex = p.expect;
  if (ex.status === 'throws') {
    expectSyrupError(() => decodePrefix(b, p.options), ex.code, ex.offset, p.id);
    return;
  }
  const r = decodePrefix(b, p.options);
  assertResultShape(r, p.id);
  assert.equal(r.status, ex.status, p.id);
  if (r.status === 'ok' && ex.status === 'ok') {
    assert.equal(r.consumed, ex.consumed, `${p.id}: consumed`);
    assertDecodedEqual(r.value, ex.value, `${p.id}: value`);
    assertDecodedShape(r.value, [b.buffer], p.id);
  }
}

for (const p of P) {
  test(`SYRUP-PREFIX-1, SYRUP-PREFIX-2: ${p.id} decodePrefix result`, () => runP(p));
}

for (const p of P.filter((x) => x.expect.status === 'incomplete')) {
  test(`SYRUP-PREFIX-2: ${p.id} input valid so far but unfinished returns incomplete, never throws`, () => runP(p));
}

// ---------------------------------------------------------------------------
// SYRUP-PREFIX-4 trigger index, for every throwing vector in tables M and P

interface Throwing {
  id: string;
  b: Uint8Array;
  options: DecodeOptions | undefined;
  code: SyrupErrorCode;
  offset: number;
  T: number;
}

const throwing: Throwing[] = [];
for (const m of M) {
  if (m.code === 'TRUNCATED' || m.code === 'TRAILING_BYTES') continue;
  const b = hex(m.hex);
  throwing.push({ id: m.id, b, options: m.options, code: m.code, offset: m.offset, T: triggerIndex(b, m.code, m.offset, m.sizeTrigger) });
}
for (const p of P) {
  const ex = p.expect;
  if (ex.status !== 'throws') continue;
  const b = hex(p.hex);
  throwing.push({ id: p.id, b, options: p.options, code: ex.code, offset: ex.offset, T: triggerIndex(b, ex.code, ex.offset, ex.sizeTrigger) });
}

for (const t of throwing) {
  test(`SYRUP-PREFIX-4, SYRUP-DEC-15: ${t.id} the error is raised by the byte at its trigger index`, () => {
    expectSyrupError(() => decodePrefix(t.b, t.options), t.code, t.offset, `${t.id} full`);
    assert.ok(t.T < t.b.length, `${t.id}: trigger index within the input`);
    expectSyrupError(() => decodePrefix(t.b.subarray(0, t.T + 1), t.options), t.code, t.offset, `${t.id} up to T`);
    // one byte less is not yet an error: the input is exhausted before the trigger byte
    const r = decodePrefix(t.b.subarray(0, t.T), t.options);
    assert.equal(r.status, 'incomplete', `${t.id}: prefix of length T is incomplete`);
  });
}

test('SYRUP-PREFIX-4: P25 trigger 8, P26 trigger 2, P27 trigger 8 (as the node states)', () => {
  const want: Record<string, number> = { P25: 8, P26: 2, P27: 8 };
  for (const t of throwing) {
    const w = want[t.id];
    if (w !== undefined) assert.equal(t.T, w, t.id);
  }
  expectSyrupError(() => decodePrefix(hex('447ff8000000000001')), 'NON_CANONICAL_NAN', 0);
  expectSyrupError(() => decodePrefix(hex('3122c3')), 'INVALID_UTF8', 0);
});

test('SYRUP-PREFIX-4: reads no byte at index >= consumed (bytes after the value do not matter)', () => {
  const rng = new Prng(41);
  for (const v of V) {
    const b = hex(v.hex);
    for (let i = 0; i < 4; i++) {
      const junk = rng.bytes(1 + rng.int(6));
      const r = decodePrefix(concat(b, junk));
      assert.equal(r.status, 'ok', v.id);
      if (r.status === 'ok') {
        assert.equal(r.consumed, b.length, v.id);
        assert.equal(toHex(encode(r.value)), v.hex, v.id);
      }
    }
    const exact = decodePrefix(b);
    assert.equal(exact.status, 'ok');
  }
});

test('SYRUP-PREFIX-4: running time does not depend on bytes.length - consumed or bytes.length - T', () => {
  const big = new Uint8Array(16 * 1024 * 1024).fill(0x74); // 't' * 16 MiB
  const bad = new Uint8Array(16 * 1024 * 1024).fill(0x78); // 'x' * 16 MiB
  const prefixErr = big.slice();
  prefixErr[0] = 0x5b;
  prefixErr[1] = 0x78; // "[x..."
  // warm up
  decodePrefix(big);
  const t0 = performance.now();
  for (let i = 0; i < 300; i++) {
    const r = decodePrefix(big);
    assert.ok(r.status === 'ok' && r.consumed === 1);
    expectSyrupError(() => decodePrefix(bad), 'UNEXPECTED_BYTE', 0);
    expectSyrupError(() => decodePrefix(prefixErr), 'UNEXPECTED_BYTE', 1);
  }
  const elapsed = performance.now() - t0;
  // 900 calls on 16 MiB buffers; anything proportional to bytes.length (even a 1 GB/s scan or copy)
  // would take > 10 s. Constant-time calls take milliseconds.
  assert.ok(elapsed < 1500, `900 decodePrefix calls on 16 MiB inputs took ${elapsed.toFixed(0)} ms`);
});

// ---------------------------------------------------------------------------
// SYRUP-PREFIX-2 / SYRUP-PREFIX-3 / SYRUP-DEC-15 across tables V and M

for (const v of V) {
  test(`SYRUP-PREFIX-2, SYRUP-DEC-15: ${v.id} every proper prefix of a valid encoding is incomplete (and decode says TRUNCATED)`, () => {
    const b = hex(v.hex);
    const step = b.length > 300 ? 7 : 1;
    for (let k = 0; k < b.length; k += step) {
      const sub = b.subarray(0, k);
      const r = decodePrefix(sub);
      assert.equal(r.status, 'incomplete', `${v.id} prefix ${k}`);
      assertResultShape(r, `${v.id} prefix ${k}`);
      expectSyrupError(() => decode(sub), 'TRUNCATED', k, `${v.id} decode prefix ${k}`);
    }
  });
}

for (const m of M) {
  test(`SYRUP-PREFIX-3, SYRUP-DEC-16: ${m.id} decodePrefix agrees with decode (TRUNCATED -> incomplete, TRAILING_BYTES -> ok)`, () => {
    const b = hex(m.hex);
    const got = outcome(() => decodePrefix(b, m.options));
    if (m.code === 'TRUNCATED') assert.equal(got, 'incomplete');
    else if (m.code === 'TRAILING_BYTES') {
      const r = decodePrefix(b, m.options);
      assert.equal(r.status, 'ok');
      if (r.status === 'ok') assert.equal(r.consumed, m.offset);
    } else assert.equal(got, `throws ${m.code} @${m.offset}`);
  });
}

test('SYRUP-PREFIX-3: decodePrefix never throws TRUNCATED or TRAILING_BYTES (all prefixes of all table inputs)', () => {
  const inputs: [Uint8Array, DecodeOptions | undefined][] = [
    ...M.map((m): [Uint8Array, DecodeOptions | undefined] => [hex(m.hex), m.options]),
    ...P.map((p): [Uint8Array, DecodeOptions | undefined] => [hex(p.hex), p.options]),
  ];
  for (const [b, o] of inputs) {
    for (let k = 0; k <= Math.min(b.length, 300); k++) {
      const got = outcome(() => decodePrefix(b.subarray(0, k), o));
      assert.ok(!got.startsWith('throws TRUNCATED') && !got.startsWith('throws TRAILING_BYTES'), got);
    }
  }
});

test('SYRUP-DEC-15: if decodePrefix(b) is ok or throws, every extension b′ gives the same outcome', () => {
  const rng = new Prng(1515);
  const inputs: [Uint8Array, DecodeOptions | undefined][] = [
    ...M.map((m): [Uint8Array, DecodeOptions | undefined] => [hex(m.hex), m.options]),
    ...P.map((p): [Uint8Array, DecodeOptions | undefined] => [hex(p.hex), p.options]),
    ...V.map((v): [Uint8Array, DecodeOptions | undefined] => [hex(v.hex), undefined]),
  ];
  const tails = [ascii(']'), ascii('}'), ascii('>'), ascii('t'), ascii('+'), ascii('0'), ascii(':'), hex('ff'), hex('00')];
  for (const [b, o] of inputs) {
    for (let k = 0; k <= b.length; k += b.length > 200 ? 13 : 1) {
      const pre = b.subarray(0, k);
      const base = outcome(() => decodePrefix(pre, o));
      if (base === 'incomplete') continue;
      for (let j = 0; j < 3; j++) {
        const ext = concat(pre, rng.pick(tails), rng.bytes(rng.int(5)));
        assert.equal(outcome(() => decodePrefix(ext, o)), base, `prefix ${toHex(pre)} extended by ${toHex(ext.subarray(k))}`);
      }
    }
  }
});

test('SYRUP-PREFIX-1: every result is a new frozen plain object, ok and incomplete alike', () => {
  const a = decodePrefix(hex(''));
  const b = decodePrefix(hex(''));
  const c = decodePrefix(hex('5b'));
  assert.ok(a !== b && a !== c, 'incomplete results are new objects');
  for (const r of [a, b, c]) assertResultShape(r, 'incomplete');
  const o1 = decodePrefix(hex('74'));
  const o2 = decodePrefix(hex('74'));
  assert.ok(o1 !== o2);
  for (const r of [o1, o2]) assertResultShape(r, 'ok');
  assert.equal(Reflect.get(o1, 'status'), 'ok');
  assert.equal(Reflect.get(o1, 'value'), true);
  assert.equal(Reflect.get(o1, 'consumed'), 1);
  // decodePrefix does not mutate its input
  const inp = hex('5b312b5d74');
  decodePrefix(inp);
  assert.equal(toHex(inp), '5b312b5d74');
});

test('SYRUP-PREFIX-1: decodePrefix runs with s = 0 relative to the view (O26-style)', () => {
  const r = decodePrefix(hex('ff7b7d7b7d').subarray(1));
  assert.ok(r.status === 'ok');
  assert.equal(r.consumed, 2);
  const e = catchError(() => decodePrefix(hex('ff5b78').subarray(1)));
  assert.ok(e instanceof SyrupError);
  assert.equal(e.offset, 1);
});
