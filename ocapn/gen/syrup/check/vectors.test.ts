// Tables V, E, M, P and C of spec/nodes/syrup.md, every row, data-driven from
// vectors.data.ts (extracted from the spec by extract-vectors.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareBytes, decode, decodePrefix, encode, SyrupError } from '../index.ts';
import type { DecodeOptions, SyrupValue } from '../index.ts';
import { assertIncomplete, assertDecodedShape, assertPlainOwned, expectSyrupError, hexOf, Rng, randomChunking } from './helpers.ts';
import { hex } from './notation.ts';
import { checkChunking, planByDecodePrefix } from './oracle.ts';
import { refDecode, refDecodePrefix, refEncode } from './ref.ts';
import { C, E, M, P, ROW_IDS, V } from './vectors.data.ts';
import type { ECase, ERow, MRow, PRow, VRow } from './vectors.data.ts';

const claimed = new Set<string>();
function rows<T extends { readonly id: string }>(table: readonly T[], ids: readonly string[]): T[] {
  const out: T[] = [];
  for (const id of ids) {
    const r = table.find((x) => x.id === id);
    if (r === undefined) throw new Error(`no row ${id}`);
    claimed.add(id);
    out.push(r);
  }
  return out;
}
function rowsWhere<T extends { readonly id: string }>(table: readonly T[], pred: (r: T) => boolean): T[] {
  return rows(table, table.filter(pred).map((r) => r.id));
}
const ids = (prefix: string, from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

// ---------------------------------------------------------------------------
// V: decode(bytes) deep-equals value and encode(value) equals bytes

function checkV(r: VRow): void {
  const bytes = hex(r.hex);
  const before = hexOf(bytes);
  const value = r.value();
  const got = decode(bytes);
  assert.deepStrictEqual(got, value, `${r.id}: decode`);
  assertDecodedShape(got, [bytes]);
  assert.equal(hexOf(bytes), before, `${r.id}: decode mutated its input`);
  const enc = encode(value);
  assert.equal(hexOf(enc), r.hex, `${r.id}: encode`);
  assertPlainOwned(enc, `${r.id}: encode result`);
}

for (const r of rows(V, ['V1', 'V2'])) test(`SYRUP-ENC-1, SYRUP-DEC-3: ${r.id} boolean`, () => checkV(r));
for (const r of rows(V, [...ids('V', 3, 7), 'V52'])) test(`SYRUP-ENC-2, SYRUP-DEC-5: ${r.id} integer`, () => checkV(r));
for (const r of rows(V, ids('V', 8, 18))) test(`SYRUP-ENC-3, SYRUP-DEC-8: ${r.id} float64`, () => checkV(r));
for (const r of rows(V, ids('V', 19, 26))) test(`SYRUP-ENC-5, SYRUP-DEC-7: ${r.id} string`, () => checkV(r));
for (const r of rows(V, [...ids('V', 27, 29), 'V54', 'V55'])) test(`SYRUP-ENC-6, SYRUP-DEC-7: ${r.id} symbol`, () => checkV(r));
for (const r of rows(V, ids('V', 30, 32))) test(`SYRUP-ENC-8, SYRUP-DEC-6: ${r.id} byte array`, () => checkV(r));
for (const r of rows(V, [...ids('V', 33, 35), 'V51', 'V57'])) test(`SYRUP-ENC-9, SYRUP-DEC-12: ${r.id} list`, () => checkV(r));
for (const r of rows(V, [...ids('V', 36, 44), 'V56'])) test(`SYRUP-ENC-11, SYRUP-DEC-14, SYRUP-TYPE-5: ${r.id} struct`, () => checkV(r));
for (const r of rows(V, ids('V', 45, 50))) test(`SYRUP-ENC-10, SYRUP-DEC-13: ${r.id} record`, () => checkV(r));
for (const r of rows(V, ['V53'])) test(`SYRUP-DEC-17, SYRUP-TYPE-5: ${r.id} zoo`, () => checkV(r));

for (const r of V) {
  test(`SYRUP-DEC-17, SYRUP-TYPE-1, SYRUP-PREFIX-1: ${r.id} round trip, decodePrefix with a tail, and a stream`, () => {
    const bytes = hex(r.hex);
    const value = r.value();
    assert.equal(hexOf(encode(decode(bytes))), r.hex);
    for (const tail of ['', '74', '78', '5b', 'ff00']) {
      const b = hex(r.hex + tail);
      const p = decodePrefix(b);
      assert.ok(Object.isFrozen(p), 'result frozen');
      assert.equal(p.status, 'ok');
      if (p.status !== 'ok') return;
      assert.equal(p.consumed, bytes.length);
      assert.deepStrictEqual(p.value, value);
      assertDecodedShape(p.value, [b]);
    }
    const plan = planByDecodePrefix(bytes, undefined);
    assert.equal(plan.values.length, 1);
    const rng = new Rng(0x5eed + bytes.length);
    checkChunking(bytes, undefined, [bytes.length], plan, r.id);
    checkChunking(bytes, undefined, Array.from(bytes, () => 1), plan, r.id);
    for (let i = 0; i < 3; i++) checkChunking(bytes, undefined, randomChunking(rng, bytes.length), plan, r.id);
  });
}

test('SYRUP-DEC-7, SYRUP-TYPE-1: V55 decodes to Symbol.for("@@iterator"), not Symbol.iterator; V57 gives one symbol twice', () => {
  const v55 = decode(hex(V.find((r) => r.id === 'V55')?.hex ?? ''));
  assert.equal(v55, Symbol.for('@@iterator'));
  assert.notEqual(v55, Symbol.iterator);
  const v57 = decode(hex(V.find((r) => r.id === 'V57')?.hex ?? ''));
  assert.ok(Array.isArray(v57));
  assert.equal(v57[0], v57[1]);
  assert.equal(v57[0], Symbol.for('a'));
});

// ---------------------------------------------------------------------------
// E: encode-only

function checkE(r: ERow): void {
  for (const c of r.cases) checkECase(r.id, c);
}
function checkECase(id: string, c: ECase): void {
  const what = `${id} ${c.label}`;
  const value = c.value();
  const run = (): Uint8Array => {
    const out: unknown = Reflect.apply(encode, undefined, c.options === undefined ? [value] : [value, c.options]);
    assert.ok(out instanceof Uint8Array);
    return out;
  };
  if ('code' in c.expect) {
    const err = expectSyrupError(run, c.expect.code, undefined, what);
    assert.equal(err.offset, undefined, `${what}: SYRUP-ERR-4`);
    assert.equal(err.name, 'SyrupError');
    return;
  }
  const out = run();
  assertPlainOwned(out, what);
  if ('hex' in c.expect) assert.equal(hexOf(out), c.expect.hex, what);
  else {
    const head = hex(c.expect.prefixHex);
    assert.equal(out.length, head.length + c.expect.zeros, `${what}: length`);
    assert.equal(hexOf(out.subarray(0, head.length)), c.expect.prefixHex, `${what}: prefix`);
    assert.ok(out.subarray(head.length).every((b) => b === 0), `${what}: payload`);
  }
  if (value instanceof Uint8Array) assert.notEqual(out.buffer, value.buffer, `${what}: shares the input's buffer`);
}

for (const r of rows(E, ['E1', 'E2', 'E7'])) test(`SYRUP-ENC-11: ${r.id} entries in canonical order whatever their given order`, () => checkE(r));
for (const r of rows(E, ['E3', 'E4'])) test(`SYRUP-ENC-4: ${r.id} every NaN encodes canonically`, () => checkE(r));
for (const r of rows(E, ['E5', 'E6'])) test(`SYRUP-ENC-8, SYRUP-ENC-16: ${r.id} exactly the bytes in the view`, () => checkE(r));
for (const r of rows(E, ['E8', 'E9', 'E10'])) test(`SYRUP-ENC-12, SYRUP-ERR-4: ${r.id} duplicate encoded keys`, () => checkE(r));
for (const r of rows(E, ['E11', 'E12', 'E13', 'E14', 'E49', 'E55'])) test(`SYRUP-ENC-7, SYRUP-ERR-4: ${r.id} surrogate pairing`, () => checkE(r));
for (const r of rows(E, ['E15', 'E16', 'E17', 'E40', 'E42', 'E43', 'E44'])) test(`SYRUP-ENC-13, SYRUP-ERR-4: ${r.id} INVALID_VALUE`, () => checkE(r));
for (const r of rows(E, ['E18', 'E19', 'E26', 'E27', 'E28', 'E29', 'E37', 'E38', 'E39', 'E46', 'E47'])) test(`SYRUP-ENC-15, SYRUP-ERR-4: ${r.id} first fault of the walk`, () => checkE(r));
for (const r of rows(E, ['E20', 'E21', 'E22', 'E23', 'E24', 'E48'])) test(`SYRUP-ENC-14, SYRUP-LIM-5: ${r.id} container depth`, () => checkE(r));
for (const r of rows(E, ['E25'])) test(`SYRUP-ENC-9, SYRUP-ENC-3: ${r.id} list of -0, 0n, 0`, () => checkE(r));
for (const r of rows(E, ['E76'])) test(`SYRUP-ENC-6: ${r.id} @@ and empty symbol names`, () => checkE(r));
for (const r of rows(E, ids('E', 63, 75))) test(`SYRUP-ENC-17, SYRUP-ENC-15: ${r.id} output limit`, () => checkE(r));
for (const r of rows(E, ['E77', 'E78'])) test(`SYRUP-ENC-17, SYRUP-LIM-1: ${r.id} default maxOutputBytes`, () => checkE(r));

test('SYRUP-ENC-15: (oracle self-check) the reference encoder agrees with every row of table E', () => {
  for (const r of E) {
    if (r.id === 'E77' || r.id === 'E78') continue;
    for (const c of r.cases) {
      const got = refEncode(c.value(), c.options ?? {});
      if ('code' in c.expect) assert.deepEqual(got, { ok: false, code: c.expect.code }, `${r.id} ${c.label}`);
      else if ('hex' in c.expect) assert.ok(got.ok && hexOf(got.bytes) === c.expect.hex, `${r.id} ${c.label}`);
    }
  }
});

// ---------------------------------------------------------------------------
// M: malformed

function mStreamCheck(r: MRow, bytes: Uint8Array): void {
  const plan = planByDecodePrefix(bytes, r.options);
  const rng = new Rng(0xa11ce + bytes.length);
  checkChunking(bytes, r.options, [bytes.length], plan, r.id);
  if (bytes.length <= 400) checkChunking(bytes, r.options, Array.from(bytes, () => 1), plan, r.id);
  for (let i = 0; i < 3; i++) checkChunking(bytes, r.options, randomChunking(rng, bytes.length), plan, r.id);
}

function checkM(r: MRow): void {
  const bytes = hex(r.hex);
  const before = hexOf(bytes);
  expectSyrupError(() => decode(bytes, r.options), r.code, r.offset, `${r.id} decode`);
  assert.equal(hexOf(bytes), before, 'decode mutated its input');
  // decodePrefix on the same bytes and options (column T)
  if (r.T === null) {
    const p = decodePrefix(bytes, r.options);
    assert.ok(Object.isFrozen(p));
    if (r.code === 'TRUNCATED') assertIncomplete(p, `${r.id} decodePrefix`);
    else {
      assert.equal(r.code, 'TRAILING_BYTES');
      assert.equal(p.status, 'ok', `${r.id} decodePrefix`);
      if (p.status === 'ok') assert.equal(p.consumed, r.offset);
    }
  } else expectSyrupError(() => decodePrefix(bytes, r.options), r.code, r.offset, `${r.id} decodePrefix`);
  mStreamCheck(r, bytes);
}

// Rows M77–M82 are the vectors of SYRUP-DEC-7's fixed string limit; each gets a
// test named by the requirements its row cites (below), not by its code.
const STRING_LIMIT_M = new Set(['M77', 'M78', 'M79', 'M80', 'M81', 'M82']);
const byCode = (code: string) => (r: MRow): boolean => r.code === code && !STRING_LIMIT_M.has(r.id);
for (const r of rowsWhere(M, byCode('UNEXPECTED_BYTE'))) test(`SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-ERR-3: ${r.id} UNEXPECTED_BYTE`, () => checkM(r));
for (const r of rowsWhere(M, byCode('TRAILING_BYTES'))) test(`SYRUP-DEC-16, SYRUP-DEC-9: ${r.id} TRAILING_BYTES`, () => checkM(r));
for (const r of rowsWhere(M, byCode('LEADING_ZERO'))) test(`SYRUP-DEC-4, SYRUP-ERR-2: ${r.id} LEADING_ZERO`, () => checkM(r));
for (const r of rowsWhere(M, byCode('NEGATIVE_ZERO'))) test(`SYRUP-DEC-5: ${r.id} NEGATIVE_ZERO`, () => checkM(r));
for (const r of rowsWhere(M, byCode('TRUNCATED'))) test(`SYRUP-DEC-1, SYRUP-DEC-16, SYRUP-LIM-3: ${r.id} TRUNCATED`, () => checkM(r));
for (const r of rowsWhere(M, byCode('NON_CANONICAL_NAN'))) test(`SYRUP-DEC-8: ${r.id} NON_CANONICAL_NAN`, () => checkM(r));
for (const r of rowsWhere(M, byCode('INVALID_UTF8'))) test(`SYRUP-DEC-7: ${r.id} INVALID_UTF8`, () => checkM(r));
for (const r of rowsWhere(M, (x) => ['UNSORTED_KEYS', 'DUPLICATE_KEY', 'STRUCT_MISSING_VALUE'].includes(x.code))) test(`SYRUP-DEC-14: ${r.id} struct`, () => checkM(r));
for (const r of rowsWhere(M, byCode('RECORD_MISSING_LABEL'))) test(`SYRUP-DEC-13: ${r.id} RECORD_MISSING_LABEL`, () => checkM(r));
for (const r of rowsWhere(M, byCode('UNSUPPORTED_TYPE'))) test(`SYRUP-DEC-10: ${r.id} UNSUPPORTED_TYPE`, () => checkM(r));
for (const r of rowsWhere(M, byCode('LIMIT_DEPTH'))) test(`SYRUP-DEC-11, SYRUP-LIM-1: ${r.id} LIMIT_DEPTH`, () => checkM(r));
for (const r of rowsWhere(M, byCode('LIMIT_DIGITS'))) test(`SYRUP-DEC-4, SYRUP-LIM-4: ${r.id} LIMIT_DIGITS`, () => checkM(r));
for (const r of rowsWhere(M, byCode('LIMIT_SIZE'))) test(`SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-LIM-2: ${r.id} LIMIT_SIZE`, () => checkM(r));
// SYRUP-DEC-7's fixed limit: decode, decodePrefix and the stream decoder (mStreamCheck)
for (const r of rows(M, ['M77', 'M78', 'M79'])) test(`SYRUP-DEC-7, SYRUP-PREFIX-4: ${r.id} LIMIT_SIZE at the run's start for a string or symbol length over 536870888`, () => checkM(r));
for (const r of rows(M, ['M80'])) test(`SYRUP-DEC-7, SYRUP-DEC-1: ${r.id} TRUNCATED: a length of exactly 536870888 is within the string limit`, () => checkM(r));
for (const r of rows(M, ['M81'])) test(`SYRUP-DEC-6, SYRUP-DEC-7: ${r.id} TRUNCATED: byte arrays have no fixed limit`, () => checkM(r));
for (const r of rows(M, ['M82'])) test(`SYRUP-DEC-2, SYRUP-DEC-7: ${r.id} LIMIT_SIZE at s + M: the SYRUP-DEC-2 check comes first`, () => checkM(r));

test('SYRUP-LIM-2, SYRUP-DEC-11: the same bytes with a limit one larger (notes under table M)', () => {
  assert.deepStrictEqual(decode(hex('5b312b322b5d'), { maxValueBytes: 6 }), [1n, 2n]);
  assert.deepStrictEqual(decode(hex('5b5b5d5d'), { maxDepth: 2 }), [[]]);
  expectSyrupError(() => decode(hex('5b313a61'), { maxValueBytes: 5 }), 'TRUNCATED', 4);
  assertIncomplete(decodePrefix(hex('5b313a61'), { maxValueBytes: 5 }));
});

// ---------------------------------------------------------------------------
// P: decodePrefix

function checkP(r: PRow): void {
  const bytes = hex(r.hex);
  const res = r.result;
  if (res.status === 'throws') {
    expectSyrupError(() => decodePrefix(bytes, r.options), res.code, res.offset, r.id);
    return;
  }
  const p = decodePrefix(bytes, r.options);
  assert.ok(Object.isFrozen(p), `${r.id}: result frozen (SYRUP-PREFIX-1)`);
  const again = decodePrefix(bytes, r.options);
  assert.notEqual(again, p, `${r.id}: every result object is new`);
  if (res.status === 'incomplete') {
    assertIncomplete(p, r.id);
    // decode reports the same situation by throwing TRUNCATED
    expectSyrupError(() => decode(bytes, r.options), 'TRUNCATED', bytes.length, r.id);
    return;
  }
  assert.equal(p.status, 'ok', r.id);
  if (p.status !== 'ok') return;
  assert.equal(p.consumed, res.consumed);
  assert.deepStrictEqual(p.value, res.value());
  assertDecodedShape(p.value, [bytes]);
}

// Rows P30–P32 are the vectors of SYRUP-DEC-7's fixed string limit.
const STRING_LIMIT_P = new Set(['P30', 'P31', 'P32']);
for (const r of rowsWhere(P, (x) => x.result.status === 'ok')) test(`SYRUP-PREFIX-1: ${r.id} ok`, () => checkP(r));
for (const r of rowsWhere(P, (x) => x.result.status === 'incomplete' && !STRING_LIMIT_P.has(x.id))) test(`SYRUP-PREFIX-2, SYRUP-PREFIX-1: ${r.id} incomplete`, () => checkP(r));
for (const r of rowsWhere(P, (x) => x.result.status === 'throws' && !STRING_LIMIT_P.has(x.id))) test(`SYRUP-PREFIX-3, SYRUP-ERR-2: ${r.id} throws`, () => checkP(r));
for (const r of rows(P, ['P30'])) test(`SYRUP-DEC-7, SYRUP-PREFIX-4, SYRUP-PREFIX-3: ${r.id} throws LIMIT_SIZE at the run's start`, () => checkP(r));
for (const r of rows(P, ['P31'])) test(`SYRUP-DEC-7, SYRUP-PREFIX-2: ${r.id} incomplete: 536870888 is within the string limit`, () => checkP(r));
for (const r of rows(P, ['P32'])) test(`SYRUP-PREFIX-4, SYRUP-DEC-7, SYRUP-PREFIX-2: ${r.id} incomplete: the string limit is not raised before the terminator is read`, () => checkP(r));

// ---------------------------------------------------------------------------
// Trigger index (columns T of tables M and P), monotonicity

interface Throwing {
  readonly id: string;
  readonly bytes: Uint8Array;
  readonly options: DecodeOptions | undefined;
  readonly code: SyrupError['code'];
  readonly offset: number;
  readonly T: number;
}
const throwing: Throwing[] = [
  ...M.flatMap((r): Throwing[] => (r.T === null ? [] : [{ id: r.id, bytes: hex(r.hex), options: r.options, code: r.code, offset: r.offset, T: r.T }])),
  ...P.flatMap((r): Throwing[] => (r.result.status === 'throws' ? [{ id: r.id, bytes: hex(r.hex), options: r.options, ...r.result }] : [])),
];

for (const r of throwing) {
  const cites = STRING_LIMIT_M.has(r.id) || STRING_LIMIT_P.has(r.id) ? 'SYRUP-PREFIX-4, SYRUP-DEC-15, SYRUP-DEC-7' : 'SYRUP-PREFIX-4, SYRUP-DEC-15';
  test(`${cites}: ${r.id} trigger index ${r.T}: b[0, T+1) throws the same, b[0, T) is incomplete, longer inputs throw the same`, () => {
    expectSyrupError(() => decodePrefix(r.bytes.subarray(0, r.T + 1), r.options), r.code, r.offset, `${r.id} b[0,T+1)`);
    assertIncomplete(decodePrefix(r.bytes.subarray(0, r.T), r.options), `${r.id} b[0,T)`);
    for (const tail of ['', '74', '5d', '7d', '3e', '00ff']) {
      const longer = hex(hexOf(r.bytes.subarray(0, r.T + 1)) + tail);
      expectSyrupError(() => decodePrefix(longer, r.options), r.code, r.offset, `${r.id} + ${tail}`);
      expectSyrupError(() => decode(longer, r.options), r.code, r.offset, `${r.id} decode + ${tail}`);
    }
  });
}

for (const r of rowsWhere(P, (x) => x.result.status !== 'throws')) {
  test(`SYRUP-DEC-15, SYRUP-PREFIX-4: ${r.id} appending bytes keeps an ok result and its consumed`, () => {
    const res = r.result;
    if (res.status !== 'ok') return;
    for (const tail of ['', '74', '78', '00', '5d5d']) {
      const p = decodePrefix(hex(r.hex + tail), r.options);
      assert.equal(p.status, 'ok');
      if (p.status === 'ok') {
        assert.equal(p.consumed, res.consumed);
        assert.deepStrictEqual(p.value, res.value());
      }
    }
  });
}

test('SYRUP-ERR-2: (oracle self-check) the reference decoder agrees with every row of tables M and P, T included', () => {
  for (const r of M) {
    assert.deepEqual(refDecode(hex(r.hex), r.options ?? {}), { ok: false, code: r.code, offset: r.offset }, r.id);
    const p = refDecodePrefix(hex(r.hex), r.options ?? {});
    if (r.T !== null) assert.deepEqual(p, { status: 'error', code: r.code, offset: r.offset, T: r.T }, r.id);
    else assert.notEqual(p.status, 'error', r.id);
  }
  for (const r of P) {
    const p = refDecodePrefix(hex(r.hex), r.options ?? {});
    if (r.result.status === 'throws') assert.deepEqual(p, { status: 'error', code: r.result.code, offset: r.result.offset, T: r.result.T }, r.id);
    else assert.equal(p.status, r.result.status === 'ok' ? 'ok' : 'incomplete', r.id);
  }
  for (const r of V) assert.deepStrictEqual(refDecode(hex(r.hex)), { ok: true, value: r.value() }, r.id);
});

// ---------------------------------------------------------------------------
// C: compareBytes

for (const r of rows(C, ROW_IDS['C'] ?? [])) {
  test(`SYRUP-HELP-1: ${r.id} compareBytes`, () => {
    const a = r.a();
    const b = r.b();
    assert.equal(compareBytes(a, b), r.result);
    assert.equal(compareBytes(b, a), r.result === 0 ? 0 : -r.result, 'antisymmetric');
  });
}

// ---------------------------------------------------------------------------
// Every row of every table is exercised

test('TRACE-1: every row of tables V, E, M, P and C has a test above; S, R, H and O are covered by their own files', () => {
  for (const t of ['V', 'E', 'M', 'P', 'C']) {
    for (const id of ROW_IDS[t] ?? []) assert.ok(claimed.has(id), `row ${id} has no test`);
  }
});
