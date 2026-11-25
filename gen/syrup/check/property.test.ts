// Property-style tests with a deterministic PRNG (fixed seeds).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SyrupError, createStreamDecoder, decode, decodePrefix, encode, struct } from '../index.ts';
import type { DecodeOptions, SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';
import { V } from './vectors.ts';
import {
  Prng,
  applyUnknown,
  ascii,
  assertDecodedEqual,
  assertDecodedShape,
  catchError,
  concat,
  expectSyrupError,
  hex,
  normalise,
  randomString,
  randomValue,
  refCompare,
  refEncode,
  runSyrup,
  streamOracle,
  toHex,
} from './util.ts';

const DECODE_CODES = new Set<SyrupErrorCode>([
  'UNEXPECTED_BYTE',
  'UNSUPPORTED_TYPE',
  'TRUNCATED',
  'TRAILING_BYTES',
  'LEADING_ZERO',
  'NEGATIVE_ZERO',
  'NON_CANONICAL_NAN',
  'INVALID_UTF8',
  'UNSORTED_KEYS',
  'STRUCT_MISSING_VALUE',
  'RECORD_MISSING_LABEL',
  'LIMIT_DIGITS',
  'LIMIT_SIZE',
  'DUPLICATE_KEY',
  'LIMIT_DEPTH',
]);

/** Container depth (SYRUP-ENC-14) of a valid value. */
function depthOf(v: SyrupValue): number {
  if (typeof v !== 'object' || v instanceof Uint8Array) return 0;
  if (Array.isArray(v)) return 1 + Math.max(0, ...v.map(depthOf));
  const kind: unknown = Reflect.get(v, 'kind');
  if (kind === 'struct') {
    const entries: unknown = Reflect.get(v, 'entries');
    let m = 0;
    if (Array.isArray(entries)) {
      for (const e of entries) {
        if (Array.isArray(e)) for (const x of e) m = Math.max(m, depthOf(x));
      }
    }
    return 1 + m;
  }
  if (kind === 'record') {
    const label: SyrupValue = Reflect.get(v, 'label');
    const fields: unknown = Reflect.get(v, 'fields');
    let m = depthOf(label);
    if (Array.isArray(fields)) for (const f of fields) m = Math.max(m, depthOf(f));
    return 1 + m;
  }
  return 0;
}

/** Offset of the first container byte at which more than D containers would be open (canonical input). */
function firstDepthViolation(b: Uint8Array, D: number): number {
  let open = 0;
  let i = 0;
  while (i < b.length) {
    const c = b[i] ?? 0;
    if (c === 0x5b || c === 0x7b || c === 0x3c) {
      if (open === D) return i;
      open++;
      i++;
    } else if (c === 0x5d || c === 0x7d || c === 0x3e) {
      open--;
      i++;
    } else if (c >= 0x30 && c <= 0x39) {
      let t = i;
      let L = 0;
      while ((b[t] ?? 0) >= 0x30 && (b[t] ?? 0) <= 0x39) {
        L = L * 10 + ((b[t] ?? 0) - 0x30);
        t++;
      }
      const term = b[t];
      i = term === 0x2b || term === 0x2d ? t + 1 : t + 1 + L;
    } else if (c === 0x44) i += 9;
    else i++;
  }
  return -1;
}

function isWellFormedRef(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        i++;
        continue;
      }
      return false;
    }
    if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------

test('SYRUP-DEC-17, SYRUP-ENC-11: random values: encode = reference encoder; decode(encode(v)) equals v; encode(decode(b)) = b', () => {
  const rng = new Prng(0x5eed);
  for (let i = 0; i < 1500; i++) {
    const v = randomValue(rng, 4);
    const ref = refEncode(v);
    const b = encode(v);
    assert.equal(toHex(b), toHex(ref), `value #${i}`);
    const d = decode(b);
    assertDecodedEqual(d, v, `value #${i}`);
    assertDecodedShape(d, [b.buffer], `value #${i}`);
    assert.equal(toHex(encode(d)), toHex(b), `re-encode #${i}`);
    // the order of struct entries never affects the output (Determinism)
    if (typeof v === 'object' && !(v instanceof Uint8Array) && !Array.isArray(v) && Reflect.get(v, 'kind') === 'struct') {
      const entries: unknown = Reflect.get(v, 'entries');
      if (Array.isArray(entries)) {
        const shuffled: SyrupStructEntry[] = rng.shuffle(entries.slice());
        assert.equal(toHex(encode({ kind: 'struct', entries: shuffled })), toHex(b));
        assert.equal(toHex(encode(struct(shuffled.slice().reverse()))), toHex(b));
      }
    }
  }
});

test('SYRUP-DEC-17: the normative equality is re-encoding: decode(encode(v)) re-encodes to encode(v), also for deep values', () => {
  const rng = new Prng(17);
  for (let i = 0; i < 200; i++) {
    let v: SyrupValue = randomValue(rng, 2);
    const extra = 50 + rng.int(800);
    for (let k = 0; k < extra; k++) v = rng.bool() ? [v] : { kind: 'record', label: v, fields: [] };
    const o = { maxDepth: 1000 };
    const b = encode(v, o);
    assert.equal(toHex(encode(decode(b, o), o)), toHex(b));
  }
});

test('SYRUP-ENC-7: random strings: LONE_SURROGATE iff not well-formed (strings, symbol names, keys)', () => {
  const rng = new Prng(7);
  for (let i = 0; i < 2000; i++) {
    let s = randomString(rng, 6);
    if (rng.bool(0.6)) {
      const pos = rng.int(s.length + 1);
      const unit = String.fromCharCode(rng.bool() ? 0xd800 + rng.int(0x400) : 0xdc00 + rng.int(0x400));
      s = s.slice(0, pos) + unit + s.slice(pos);
    }
    const wf = isWellFormedRef(s);
    for (const v of [s, { kind: 'symbol' as const, name: s }, struct([[s, 1n]]), [1n, s]]) {
      if (wf) assert.equal(toHex(encode(v)), toHex(refEncode(v)));
      else expectSyrupError(() => encode(v), 'LONE_SURROGATE', undefined, JSON.stringify(s));
    }
  }
});

test('SYRUP-ENC-12: random structs with a repeated key (by encoded bytes) throw DUPLICATE_KEY', () => {
  const rng = new Prng(12);
  for (let i = 0; i < 400; i++) {
    const v = randomValue(rng, 3);
    const entries: SyrupStructEntry[] = [];
    const n = 1 + rng.int(4);
    const seen = new Set<string>();
    for (let k = 0; k < n; k++) {
      const key = randomValue(rng, 1);
      const h = toHex(refEncode(key));
      if (seen.has(h)) continue;
      seen.add(h);
      entries.push([key, v]);
    }
    const dupOf = rng.pick(entries);
    // a key equal by encoding: a fresh decoded copy (so not the same object)
    const copy = decode(refEncode(dupOf[0]));
    entries.splice(rng.int(entries.length + 1), 0, [copy, 1n]);
    expectSyrupError(() => encode(struct(entries)), 'DUPLICATE_KEY', undefined, `struct #${i}`);
  }
});

test('SYRUP-ENC-14, SYRUP-DEC-11: random values decode at maxDepth = depth and fail at depth - 1 at the first too-deep container', () => {
  const rng = new Prng(1411);
  let checked = 0;
  for (let i = 0; i < 600; i++) {
    const v = randomValue(rng, 5);
    const D = depthOf(v);
    const b = encode(v);
    assert.equal(toHex(encode(v, { maxDepth: D })), toHex(b));
    assert.equal(toHex(encode(decode(b, { maxDepth: D }))), toHex(b));
    if (D === 0) continue;
    checked++;
    expectSyrupError(() => encode(v, { maxDepth: D - 1 }), 'LIMIT_DEPTH', undefined);
    expectSyrupError(() => decode(b, { maxDepth: D - 1 }), 'LIMIT_DEPTH', firstDepthViolation(b, D - 1), toHex(b));
  }
  assert.ok(checked > 100);
});

test('SYRUP-LIM-2: random values decode with maxValueBytes = length and throw LIMIT_SIZE at length - 1 with one less', () => {
  const rng = new Prng(22);
  for (let i = 0; i < 800; i++) {
    const v = randomValue(rng, 3);
    const b = encode(v);
    const n = b.length;
    assert.equal(toHex(encode(decode(b, { maxValueBytes: n }))), toHex(b));
    if (n > 1) expectSyrupError(() => decode(b, { maxValueBytes: n - 1 }), 'LIMIT_SIZE', n - 1, toHex(b));
  }
});

test('SYRUP-DEC-14: structs written in a random wire order: UNSORTED_KEYS / DUPLICATE_KEY at the first offending key', () => {
  const rng = new Prng(1414);
  for (let i = 0; i < 800; i++) {
    const n = 2 + rng.int(5);
    const keys: Uint8Array[] = [];
    for (let k = 0; k < n; k++) {
      if (k > 0 && rng.bool(0.15)) keys.push(rng.pick(keys));
      else keys.push(refEncode(randomValue(rng, 1)));
    }
    const vals = keys.map(() => refEncode(randomValue(rng, 1)));
    const parts: Uint8Array[] = [ascii('{')];
    let expected: { code: SyrupErrorCode; offset: number } | null = null;
    let pos = 1;
    for (let j = 0; j < keys.length; j++) {
      const k = keys[j] ?? new Uint8Array();
      if (expected === null && j > 0) {
        const c = refCompare(k, keys[j - 1] ?? new Uint8Array());
        if (c < 0) expected = { code: 'UNSORTED_KEYS', offset: pos };
        else if (c === 0) expected = { code: 'DUPLICATE_KEY', offset: pos };
      }
      parts.push(k, vals[j] ?? new Uint8Array());
      pos += k.length + (vals[j]?.length ?? 0);
    }
    parts.push(ascii('}'));
    const b = concat(...parts);
    const ex = expected;
    if (ex === null) {
      const d = decode(b);
      assert.equal(toHex(encode(d)), toHex(b));
    } else {
      expectSyrupError(() => decode(b), ex.code, ex.offset, toHex(b));
    }
  }
});

// ---------------------------------------------------------------------------
// Float bit patterns

test('SYRUP-DEC-8, SYRUP-ENC-3, SYRUP-ENC-4: random 8-byte patterns: every non-canonical NaN rejected, everything else round-trips bit-exactly', () => {
  const rng = new Prng(0xf10a7);
  let nans = 0;
  let others = 0;
  for (let i = 0; i < 30000; i++) {
    const p = rng.bytes(8);
    const mode = rng.int(4);
    if (mode >= 1) {
      // force the exponent to all ones (NaN or Infinity)
      p[0] = ((p[0] ?? 0) & 0x80) | 0x7f;
      p[1] = (p[1] ?? 0) | 0xf0;
    }
    if (mode === 2) {
      // a single mantissa bit (or none)
      p[1] = (p[1] ?? 0) & 0xf0;
      for (let k = 2; k < 8; k++) p[k] = 0;
      const bit = rng.int(53);
      if (bit < 52) {
        const byte = 7 - Math.floor(bit / 8);
        p[byte] = (p[byte] ?? 0) | (1 << (bit % 8));
      }
    }
    if (mode === 3 && rng.bool(0.3)) p.set(hex(rng.bool() ? '7ff8000000000000' : 'fff8000000000000'));
    const exp = (((p[0] ?? 0) & 0x7f) << 4) | ((p[1] ?? 0) >> 4);
    let mantZero = ((p[1] ?? 0) & 0x0f) === 0;
    for (let k = 2; k < 8; k++) if (p[k] !== 0) mantZero = false;
    const isNaNPattern = exp === 0x7ff && !mantZero;
    const canonical = toHex(p) === '7ff8000000000000';
    const input = concat(ascii('D'), p);
    if (isNaNPattern && !canonical) {
      nans++;
      expectSyrupError(() => decode(input), 'NON_CANONICAL_NAN', 0, toHex(p));
      if (i % 10 === 0) {
        expectSyrupError(() => decode(concat(ascii('[t'), input, ascii(']'))), 'NON_CANONICAL_NAN', 2, toHex(p));
        expectSyrupError(() => decodePrefix(input), 'NON_CANONICAL_NAN', 0, toHex(p));
        expectSyrupError(() => createStreamDecoder().push(input), 'NON_CANONICAL_NAN', 0, toHex(p));
      }
    } else {
      others++;
      const v = decode(input);
      assert.equal(typeof v, 'number');
      const want = new DataView(p.buffer).getFloat64(0);
      if (canonical) assert.ok(Number.isNaN(v));
      else assert.ok(Object.is(v, want), toHex(p));
      assert.equal(toHex(encode(v)), toHex(input), `round trip ${toHex(p)}`);
      // the encoder side: the number read from these bits encodes to exactly these bits
      assert.equal(toHex(encode(want)), toHex(input));
    }
  }
  assert.ok(nans > 5000 && others > 5000, `coverage: ${nans} NaN patterns, ${others} others`);
});

test('SYRUP-ENC-4: every NaN number value, whatever its bits as read by the platform, encodes canonically', () => {
  const rng = new Prng(44);
  for (let i = 0; i < 5000; i++) {
    const p = rng.bytes(8);
    p[0] = ((p[0] ?? 0) & 0x80) | 0x7f;
    p[1] = (p[1] ?? 0) | 0xf8;
    const x = new DataView(p.buffer).getFloat64(0);
    assert.ok(Number.isNaN(x));
    assert.equal(toHex(encode(x)), '447ff8000000000000');
    assert.equal(toHex(encode([x])), '5b447ff80000000000005d');
  }
  const f32 = new Float32Array([NaN]);
  assert.equal(toHex(encode(f32[0] ?? 0)), '447ff8000000000000');
});

// ---------------------------------------------------------------------------
// Mutation fuzz

const SYNTAX = ascii('0123456789+-:"\'[]{}<>tfDF# \n$x');

function mutate(rng: Prng, b: Uint8Array): Uint8Array {
  const arr = Array.from(b);
  const nm = 1 + rng.int(3);
  for (let m = 0; m < nm; m++) {
    const op = rng.int(7);
    const pos = rng.int(arr.length + 1);
    if (op === 0 && arr.length > 0) arr[Math.min(pos, arr.length - 1)] = rng.int(256);
    else if (op === 1 && arr.length > 0) arr[Math.min(pos, arr.length - 1)] = SYNTAX[rng.int(SYNTAX.length)] ?? 0;
    else if (op === 2) arr.splice(pos, 0, SYNTAX[rng.int(SYNTAX.length)] ?? 0);
    else if (op === 3 && arr.length > 0) arr.splice(Math.min(pos, arr.length - 1), 1);
    else if (op === 4) arr.length = pos;
    else if (op === 5 && arr.length > 1) {
      const j = rng.int(arr.length);
      const k = rng.int(arr.length);
      const t = arr[j] ?? 0;
      arr[j] = arr[k] ?? 0;
      arr[k] = t;
    } else {
      const j = rng.int(arr.length + 1);
      const k = Math.min(arr.length, j + rng.int(6));
      arr.splice(pos, 0, ...arr.slice(j, k));
    }
  }
  return Uint8Array.from(arr);
}

function randomOptions(rng: Prng): DecodeOptions | undefined {
  switch (rng.int(6)) {
    case 0:
      return { maxDepth: rng.int(4) };
    case 1:
      return { maxValueBytes: 1 + rng.int(30) };
    case 2:
      return { maxIntegerDigits: 1 + rng.int(3) };
    case 3:
      return { maxDepth: 1 + rng.int(3), maxValueBytes: 1 + rng.int(40), maxIntegerDigits: 1 + rng.int(4) };
    default:
      return undefined;
  }
}

type Outcome = { kind: 'ok'; value: SyrupValue; consumed: number } | { kind: 'incomplete' } | { kind: 'error'; error: SyrupError };

function prefixOutcome(b: Uint8Array, o: DecodeOptions | undefined, label: string): Outcome {
  const r = runSyrup(() => decodePrefix(b, o), label);
  if (!r.ok) return { kind: 'error', error: r.error };
  if (r.value.status === 'incomplete') return { kind: 'incomplete' };
  return { kind: 'ok', value: r.value.value, consumed: r.value.consumed };
}

/** decode, decodePrefix and a stream decoder must tell one consistent story about b. */
function checkConsistent(b: Uint8Array, o: DecodeOptions | undefined, rng: Prng, label: string): void {
  const M = o?.maxValueBytes ?? 16777216;
  const pre = prefixOutcome(b, o, `${label} decodePrefix`);
  const dec = runSyrup(() => decode(b, o), `${label} decode`);
  if (pre.kind === 'error') {
    const e = pre.error;
    assert.ok(DECODE_CODES.has(e.code), `${label}: decode-side code ${e.code}`);
    assert.ok(e.code !== 'TRUNCATED' && e.code !== 'TRAILING_BYTES', `${label}: decodePrefix threw ${e.code} (SYRUP-PREFIX-3)`);
    assert.ok(Number.isInteger(e.offset) && (e.offset ?? -1) >= 0, `${label}: offset non-negative integer`);
    if (e.code === 'LIMIT_SIZE') assert.equal(e.offset, M, `${label}: LIMIT_SIZE offset is s + M`);
    else assert.ok((e.offset ?? 0) < b.length, `${label}: offset ${String(e.offset)} inside the input`);
    assert.ok(!dec.ok, `${label}: decode must throw like decodePrefix`);
    if (!dec.ok) assert.equal(`${dec.error.code}@${String(dec.error.offset)}`, `${e.code}@${String(e.offset)}`, `${label}: decode agrees`);
  } else if (pre.kind === 'incomplete') {
    assert.ok(!dec.ok, `${label}: decode of incomplete input throws`);
    if (!dec.ok) assert.equal(`${dec.error.code}@${String(dec.error.offset)}`, `TRUNCATED@${b.length}`, `${label}`);
  } else {
    assert.ok(pre.consumed >= 1 && pre.consumed <= b.length);
    assert.ok(pre.consumed <= M);
    const vb = encode(pre.value, { maxDepth: 1000 });
    assert.equal(toHex(vb), toHex(b.subarray(0, pre.consumed)), `${label}: re-encoding is byte-identical (SYRUP-DEC-17)`);
    if (pre.consumed === b.length) {
      assert.ok(dec.ok, `${label}: decode accepts`);
      if (dec.ok) assert.equal(toHex(encode(dec.value, { maxDepth: 1000 })), toHex(b));
    } else {
      assert.ok(!dec.ok);
      if (!dec.ok) assert.equal(`${dec.error.code}@${String(dec.error.offset)}`, `TRAILING_BYTES@${pre.consumed}`, label);
    }
  }
  // stream: the chain of decodePrefix results, one chunk vs. random chunks
  const chain: Uint8Array[] = [];
  let s = 0;
  let endState: { kind: 'pending'; pending: number } | { kind: 'error'; code: SyrupErrorCode; offset: number };
  for (;;) {
    const r = prefixOutcome(b.subarray(s), o, `${label} chain`);
    if (r.kind === 'ok') {
      chain.push(b.subarray(s, s + r.consumed));
      s += r.consumed;
      continue;
    }
    if (r.kind === 'incomplete') endState = { kind: 'pending', pending: b.length - s };
    else endState = { kind: 'error', code: r.error.code, offset: s + (r.error.offset ?? 0) };
    break;
  }
  for (const chunking of ['whole', 'random']) {
    const d = createStreamDecoder(o);
    const got: Uint8Array[] = [];
    let err: SyrupError | null = null;
    let a = 0;
    while (a < b.length || (a === 0 && b.length === 0)) {
      const e = chunking === 'whole' ? b.length : Math.min(b.length, a + rng.int(5));
      const r = runSyrup(() => d.push(b.slice(a, e)), `${label} stream`);
      if (!r.ok) {
        err = r.error;
        break;
      }
      for (const v of r.value) got.push(encode(v, { maxDepth: 1000 }));
      a = e;
      if (b.length === 0) break;
    }
    if (endState.kind === 'pending') {
      assert.equal(err, null, `${label} (${chunking}): stream must not fail`);
      assert.equal(got.length, chain.length, `${label} (${chunking}): values`);
      assert.equal(d.pending, endState.pending, `${label} (${chunking}): pending`);
    } else {
      assert.ok(err !== null, `${label} (${chunking}): stream must fail`);
      if (err !== null) assert.equal(`${err.code}@${String(err.offset)}`, `${endState.code}@${endState.offset}`, `${label} (${chunking})`);
      assert.ok(got.length <= chain.length);
      if (chunking === 'whole') assert.equal(got.length, 0, `${label}: failing push returns no values`);
    }
    got.forEach((g, i) => assert.equal(toHex(g), toHex(chain[i] ?? new Uint8Array()), `${label} (${chunking}): value ${i}`));
  }
}

test('SYRUP-ERR-2, SYRUP-DEC-17, SYRUP-PREFIX-3, SYRUP-DEC-16, SYRUP-STREAM-1: mutation fuzz: only SyrupError is thrown and all three decoders agree', () => {
  const rng = new Prng(0xbadc0de);
  const seeds: Uint8Array[] = V.filter((v) => v.hex.length < 600).map((v) => hex(v.hex));
  for (let i = 0; i < 150; i++) seeds.push(encode(randomValue(rng, 3)));
  for (let i = 0; i < 6000; i++) {
    const base = rng.pick(seeds);
    const b = rng.bool(0.1) ? concat(base, rng.pick(seeds)) : mutate(rng, base);
    checkConsistent(b, randomOptions(rng), rng, `#${i} ${toHex(b).slice(0, 120)}`);
  }
});

test('SYRUP-ERR-2, SYRUP-DEC-15: random byte strings over the syntax alphabet: only SyrupError, decoders agree', () => {
  const rng = new Prng(31337);
  for (let i = 0; i < 4000; i++) {
    const n = rng.int(14);
    const b = new Uint8Array(n);
    for (let k = 0; k < n; k++) b[k] = rng.bool(0.9) ? (SYNTAX[rng.int(SYNTAX.length)] ?? 0) : rng.int(256);
    checkConsistent(b, randomOptions(rng), rng, `#${i} ${toHex(b)}`);
  }
});

test('SYRUP-STREAM-3, SYRUP-STREAM-2: mutated streams vs the growing-prefix decodePrefix oracle', () => {
  const rng = new Prng(99);
  for (let iter = 0; iter < 150; iter++) {
    const parts: Uint8Array[] = [];
    const n = 1 + rng.int(4);
    for (let i = 0; i < n; i++) parts.push(encode(randomValue(rng, 2)));
    let S = concat(...parts);
    if (rng.bool(0.7)) S = mutate(rng, S);
    if (S.length > 160) S = S.subarray(0, 160);
    const o = randomOptions(rng);
    const or = streamOracle(S, o);
    // byte by byte and random chunks
    for (const mode of ['bytes', 'random']) {
      const d = createStreamDecoder(o);
      let a = 0;
      let returned = 0;
      let failed: unknown = null;
      while (a < S.length) {
        const e = mode === 'bytes' ? a + 1 : Math.min(S.length, a + 1 + rng.int(7));
        const before = d.pending;
        const f = or.failure;
        if (f !== null && f.at >= a && f.at < e) {
          failed = expectSyrupError(() => d.push(S.slice(a, e)), f.code, f.offset, `iter ${iter} ${mode}`);
          assert.equal(d.pending, before);
          break;
        }
        const r = d.push(S.slice(a, e));
        const want = or.ends.filter((x) => x > a && x <= e).length;
        assert.equal(r.length, want, `iter ${iter} ${mode}: values from [${a},${e})`);
        for (const v of r) {
          assert.equal(toHex(refEncode(v)), toHex(or.values[returned] ?? new Uint8Array()));
          returned++;
        }
        const last = or.ends.filter((x) => x <= e).pop() ?? 0;
        assert.equal(d.pending, e - last, `iter ${iter} ${mode}: pending`);
        a = e;
      }
      if (failed !== null) {
        const again = catchError(() => applyUnknown((c: Uint8Array) => d.push(c), [undefined]));
        assert.ok(again === failed);
      } else assert.equal(or.failure, null, `iter ${iter} ${mode}: the oracle predicts no failure`);
    }
  }
});

test('SYRUP-DEC-17: normalise() agrees with decode for random values (deepStrictEqual verdict equals re-encoding verdict)', () => {
  const rng = new Prng(1717);
  for (let i = 0; i < 300; i++) {
    const v = randomValue(rng, 3);
    const d = decode(encode(v));
    assert.deepStrictEqual(d, normalise(v));
  }
});

// ---------------------------------------------------------------------------
// encode on arbitrary runtime values

function junk(rng: Prng, depth: number): unknown {
  const r = rng.int(depth <= 0 ? 12 : 18);
  switch (r) {
    case 0:
      return undefined;
    case 1:
      return null;
    case 2:
      return Symbol('j');
    case 3:
      return () => 1;
    case 4:
      return new Map();
    case 5:
      return { kind: rng.pick(['symbol', 'struct', 'record', 'other', undefined]) };
    case 6:
      return { kind: 'symbol', name: rng.pick<unknown>(['a', 1, '\uD800', null, undefined]) };
    case 7:
      return new Int8Array(2);
    case 8:
      return rng.bool() ? '\uDC00x' : 'ok';
    case 9:
      return rng.int(3) - 1;
    case 10:
      return BigInt(rng.int(100) - 50);
    case 11:
      return rng.bool() ? new Uint8Array(rng.int(3)) : true;
    case 12: {
      const xs: unknown[] = [];
      const n = rng.int(4);
      for (let i = 0; i < n; i++) xs.push(junk(rng, depth - 1));
      if (rng.bool(0.1)) xs.length += 1; // a hole at the end
      return xs;
    }
    case 13:
    case 14: {
      const entries: unknown[] = [];
      const n = rng.int(4);
      for (let i = 0; i < n; i++) {
        const shape = rng.int(10);
        if (shape === 0) entries.push([junk(rng, depth - 1)]);
        else if (shape === 1) entries.push(junk(rng, depth - 1));
        else entries.push([junk(rng, depth - 1), junk(rng, depth - 1)]);
      }
      return { kind: 'struct', entries: rng.bool(0.1) ? {} : entries };
    }
    default: {
      const fields: unknown[] = [];
      const n = rng.int(3);
      for (let i = 0; i < n; i++) fields.push(junk(rng, depth - 1));
      return { kind: 'record', label: junk(rng, depth - 1), fields: rng.bool(0.1) ? 'no' : fields };
    }
  }
}

test('SYRUP-ENC-13, SYRUP-ENC-15, SYRUP-ERR-4: encode on arbitrary runtime values returns bytes or throws only SyrupError', () => {
  const rng = new Prng(0x0bad);
  const encodeCodes = new Set<SyrupErrorCode>(['INVALID_VALUE', 'LONE_SURROGATE', 'DUPLICATE_KEY', 'LIMIT_DEPTH']);
  let ok = 0;
  for (let i = 0; i < 5000; i++) {
    const v = junk(rng, 4);
    const o = rng.bool(0.3) ? { maxDepth: rng.int(4) } : undefined;
    const r = runSyrup(() => applyUnknown(encode, o === undefined ? [v] : [v, o]), `junk #${i}`);
    if (r.ok) {
      ok++;
      assert.ok(r.value instanceof Uint8Array);
      // whatever was accepted decodes and re-encodes identically
      assert.equal(toHex(encode(decode(r.value, { maxDepth: 1000 }), { maxDepth: 1000 })), toHex(r.value));
    } else {
      assert.ok(encodeCodes.has(r.error.code), `encode-side code, got ${r.error.code}`);
      assert.equal(r.error.offset, undefined);
    }
  }
  assert.ok(ok > 200, `some junk values are valid (${ok})`);
});
