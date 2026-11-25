// Table E (encode-only) and SYRUP-ENC-7, -12 .. -16, SYRUP-ERR-4.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, record, struct, symbol } from '../index.ts';
import type { SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';
import { E } from './vectors.ts';
import type { EVector } from './vectors.ts';
import { applyUnknown, expectSyrupError, hex, nestLists, toHex, utf8 } from './util.ts';

function pick(...ids: string[]): EVector[] {
  const out = E.filter((e) => ids.includes(e.id));
  assert.equal(out.length, ids.length, `unknown E ids in ${ids.join(',')}`);
  return out;
}

const covered = new Set<string>();

function encodeU(v: unknown, options?: unknown): unknown {
  return applyUnknown(encode, options === undefined ? [v] : [v, options]);
}

function runE(e: EVector): void {
  covered.add(e.id);
  const values = e.values();
  assert.ok(values.length > 0);
  values.forEach((x, i) => {
    const label = `${e.id}[${i}]`;
    if ('bytes' in e.expect) {
      const r = encodeU(x, e.options);
      assert.ok(r instanceof Uint8Array, label);
      assert.equal(toHex(r), e.expect.bytes, label);
      assert.equal(Object.getPrototypeOf(r), Uint8Array.prototype, `${label}: plain Uint8Array`);
      assert.equal(r.byteOffset, 0);
      assert.equal(r.byteLength, r.buffer.byteLength);
    } else {
      // SYRUP-ERR-4: encode errors have offset undefined
      expectSyrupError(() => encodeU(x, e.options), e.expect.code, undefined, label);
    }
  });
}

for (const e of pick('E1', 'E2', 'E7')) {
  test(`SYRUP-ENC-11: ${e.id} struct entries are sorted by encoded key whatever the given order`, () => runE(e));
}
for (const e of pick('E3', 'E4')) {
  test(`SYRUP-ENC-4: ${e.id} every NaN encodes as the canonical NaN`, () => runE(e));
}
for (const e of pick('E5', 'E6')) {
  test(`SYRUP-ENC-8, SYRUP-ENC-16: ${e.id} a view or Buffer encodes exactly its bytes; the output is a plain Uint8Array`, () => runE(e));
}
for (const e of pick('E8', 'E9', 'E10')) {
  test(`SYRUP-ENC-12, SYRUP-ERR-4: ${e.id} byte-identical encoded keys throw DUPLICATE_KEY`, () => runE(e));
}
for (const e of pick('E11', 'E12', 'E13', 'E14')) {
  test(`SYRUP-ENC-7, SYRUP-ERR-4: ${e.id} lone surrogate throws LONE_SURROGATE`, () => runE(e));
}
for (const e of pick('E15', 'E16', 'E17', 'E30', 'E31', 'E32', 'E33', 'E34', 'E35', 'E36')) {
  test(`SYRUP-ENC-13: ${e.id} runtime type branches and validity conditions`, () => runE(e));
}
for (const e of pick('E20', 'E21', 'E22', 'E23', 'E24')) {
  test(`SYRUP-ENC-14: ${e.id} container depth limit`, () => runE(e));
}
for (const e of pick('E18', 'E19', 'E26', 'E27', 'E28', 'E29', 'E37', 'E38', 'E39')) {
  test(`SYRUP-ENC-15, SYRUP-ERR-4: ${e.id} the first fault of a depth-first left-to-right walk is reported`, () => runE(e));
}
for (const e of pick('E25')) {
  test(`SYRUP-ENC-3, SYRUP-ENC-2: ${e.id} -0, 0n and 0 are distinct encodings`, () => runE(e));
}

test('SYRUP-ENC-13: every row of table E was run', () => {
  // Runs after the vector tests above (node:test runs top-level tests in order).
  for (const e of E) assert.ok(covered.has(e.id), `${e.id} not run`);
});

// ---------------------------------------------------------------------------

test('SYRUP-ENC-7, SYRUP-ERR-4: lone surrogates anywhere throw LONE_SURROGATE; well-formed pairs do not', () => {
  const bad: unknown[] = [
    '\uDFFF',
    'x\uD800',
    '\uDC00\uD800',
    ['ok', '\uD800'],
    record(symbol('\uDBFF')),
    { kind: 'symbol', name: 'a\uDC00' },
    struct([[1n, '\uD800']]),
  ];
  for (const v of bad) expectSyrupError(() => encodeU(v), 'LONE_SURROGATE', undefined, String(v));
  assert.equal(toHex(encode('😀')), '3422f09f9880');
});

test('SYRUP-ENC-12: duplicate keys are found by encoded bytes; 0 and -0 differ; values do not matter', () => {
  expectSyrupError(() => encode(struct([[hex('61'), 1n], [Buffer.from('a'), 2n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode(struct([[symbol('a'), 1n], [{ kind: 'symbol', name: 'a' }, 1n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(() => encode(struct([[[1n], 1n], [[1n], 2n]])), 'DUPLICATE_KEY', undefined);
  expectSyrupError(
    () => encode(struct([[struct([['a', 1n], ['b', 2n]]), 1n], [struct([['b', 2n], ['a', 1n]]), 2n]])),
    'DUPLICATE_KEY',
    undefined,
    'structs equal up to entry order are the same key',
  );
  expectSyrupError(() => encode(struct([['x', 1n], ['y', 1n], ['x', 1n]])), 'DUPLICATE_KEY', undefined, 'non-adjacent');
  assert.equal(toHex(encode(struct([[0, 1n], [-0, 1n]]))), '7b440000000000000000312b448000000000000000312b7d');
  assert.equal(toHex(encode(struct([['a', 1n], [symbol('a'), 1n]]))), '7b312261312b312761312b7d', 'string and symbol differ');
  // nested struct with duplicate keys inside a value
  expectSyrupError(() => encode([1n, [struct([[1n, 1n], [1n, 1n]])]]), 'DUPLICATE_KEY', undefined);
});

test('SYRUP-ENC-13: other branch details (boxed primitives, DataView, functions, inherited kind, entries shapes)', () => {
  const invalid: unknown[] = [
    new String('a'),
    new Boolean(true),
    Object(1n),
    new DataView(new ArrayBuffer(1)),
    new Float64Array(1),
    new Uint16Array(1),
    new ArrayBuffer(1),
    function named() {},
    Object.assign(() => 1, { kind: 'struct', entries: [] }),
    Object.assign(() => 1, { kind: 'record', label: 1n, fields: [] }),
    { kind: 'symbol' },
    { kind: 'symbol', name: new String('a') },
    { kind: 'struct', entries: {} },
    { kind: 'struct', entries: [['a', 1n, 2n]] },
    { kind: 'struct', entries: [['a']] },
    { kind: 'struct', entries: [{ 0: 'a', 1: 1n, length: 2 }] },
    { kind: 'struct', entries: 'ab' },
    { kind: 'record', label: 1n, fields: {} },
    { kind: 'record', label: 1n, fields: new Uint8Array(0) },
    { kind: 'record', fields: [1n] }, // label undefined, walked as a value
    { kind: 'record', label: null, fields: [] },
    { kind: 'Symbol', name: 'a' },
    Object.create(null),
    [1n, null],
    [Symbol('s')],
    { kind: 'struct', entries: [[1n, undefined]] },
  ];
  invalid.forEach((v, i) => expectSyrupError(() => encodeU(v), 'INVALID_VALUE', undefined, `invalid[${i}]`));
  // Valid by duck typing (D16)
  const kindStruct = Object.assign(new Map(), { kind: 'struct', entries: [['a', 1n]] });
  const r = encodeU(kindStruct);
  assert.ok(r instanceof Uint8Array);
  assert.equal(toHex(r), toHex(utf8('{1"a1+}')));
  const inheritedEntries = Object.create({ kind: 'struct', entries: [] });
  const r2 = encodeU(inheritedEntries);
  assert.ok(r2 instanceof Uint8Array);
  assert.equal(toHex(r2), '7b7d');
  // entry pairs read by ordinary property access: an array whose index 1 is inherited
  const pair: unknown[] = ['a'];
  pair.length = 2;
  Object.setPrototypeOf(pair, Object.assign(Object.create(Array.prototype), { 1: 5n }));
  const r3 = encodeU({ kind: 'struct', entries: [pair] });
  assert.ok(r3 instanceof Uint8Array);
  assert.equal(toHex(r3), toHex(utf8('{1"a5+}')));
  // list elements are read as v[i]: an inherited index counts
  const list: unknown[] = [1n];
  list.length = 2;
  Object.setPrototypeOf(list, Object.assign(Object.create(Array.prototype), { 1: 2n }));
  const r6 = encodeU(list);
  assert.ok(r6 instanceof Uint8Array);
  assert.equal(toHex(r6), toHex(utf8('[1+2+]')));
  // a record with extra properties and a struct literal with extra properties are fine
  const r4 = encodeU({ kind: 'record', label: 1n, fields: [], extra: 'x' });
  assert.ok(r4 instanceof Uint8Array);
  assert.equal(toHex(r4), '3c312b3e');
  // a Uint8Array subclass instance with kind: struct is still bytes
  const r5 = encodeU(Object.assign(Buffer.from('z'), { kind: 'struct', entries: [] }));
  assert.ok(r5 instanceof Uint8Array);
  assert.equal(toHex(r5), '313a7a');
});

test('SYRUP-ENC-14: depth counts lists, structs and records along keys, values, labels and fields', () => {
  const cases: [SyrupValue, number][] = [
    [struct([[[], 1n]]), 2],
    [struct([[1n, []]]), 2],
    [record([]), 2],
    [record(1n, [[]]), 2],
    [[record(symbol('a'))], 2],
    [struct([]), 1],
    [record(1n), 1],
    [[[], [], []], 2],
    [nestLists(128), 128],
  ];
  for (const [v, depth] of cases) {
    const label = toHex(encode(v));
    expectSyrupError(() => encode(v, { maxDepth: depth - 1 }), 'LIMIT_DEPTH', undefined, `${label} at maxDepth ${depth - 1}`);
    assert.ok(encode(v, { maxDepth: depth }) instanceof Uint8Array, `${label} at maxDepth ${depth}`);
  }
  // scalars at maxDepth 0
  for (const v of [true, 1n, 1.5, 'x', symbol('x'), hex('00')]) assert.ok(encode(v, { maxDepth: 0 }).length > 0);
  // default maxDepth 128 (SYRUP-LIM-1)
  expectSyrupError(() => encode(nestLists(129)), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-ENC-14: cyclic values throw LIMIT_DEPTH, never loop or overflow', () => {
  const entries: SyrupStructEntry[] = [];
  const s: SyrupValue = { kind: 'struct', entries };
  entries.push(['k', s]);
  expectSyrupError(() => encode(s), 'LIMIT_DEPTH', undefined, 'struct value cycle');
  const entries2: SyrupStructEntry[] = [];
  const s2: SyrupValue = { kind: 'struct', entries: entries2 };
  entries2.push([s2, 1n]);
  expectSyrupError(() => encode(s2), 'LIMIT_DEPTH', undefined, 'struct key cycle');
  const fields: SyrupValue[] = [];
  const r: SyrupValue = { kind: 'record', label: 1n, fields };
  fields.push(r);
  expectSyrupError(() => encode(r, { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined, 'record field cycle');
  const lab: { kind: 'record'; label: SyrupValue; fields: SyrupValue[] } = { kind: 'record', label: 1n, fields: [] };
  lab.label = lab;
  expectSyrupError(() => encode(lab), 'LIMIT_DEPTH', undefined, 'record label cycle');
  // a cycle much deeper than the stack would allow without a limit
  const a: SyrupValue[] = [];
  a.push(a);
  expectSyrupError(() => encode(a, { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-ENC-14: deep non-cyclic values far beyond maxDepth throw LIMIT_DEPTH, not a stack overflow', () => {
  expectSyrupError(() => encode(nestLists(200000)), 'LIMIT_DEPTH', undefined);
  expectSyrupError(() => encode(nestLists(200000), { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-ENC-15: walk order: shape before depth before well-formedness; key before value; label before fields', () => {
  const cases: [unknown, unknown, SyrupErrorCode][] = [
    // key before value
    [{ kind: 'struct', entries: [['\uD800', undefined]] }, undefined, 'LONE_SURROGATE'],
    [{ kind: 'struct', entries: [[1n, undefined], ['\uD800', 1n]] }, undefined, 'INVALID_VALUE'],
    // label before fields
    [{ kind: 'record', label: undefined, fields: ['\uD800'] }, undefined, 'INVALID_VALUE'],
    [{ kind: 'record', label: '\uD800', fields: [undefined] }, undefined, 'LONE_SURROGATE'],
    // depth check before children of that container
    [[['\uD800']], { maxDepth: 1 }, 'LIMIT_DEPTH'],
    [[[undefined]], { maxDepth: 1 }, 'LIMIT_DEPTH'],
    // the outer list's elements are walked in index order: the first element fails first
    [['\uD800', undefined], undefined, 'LONE_SURROGATE'],
    [[[[]], '\uD800'], { maxDepth: 2 }, 'LIMIT_DEPTH'],
    // struct shape (whole entries array) before depth
    [[{ kind: 'struct', entries: [['a', 1n], [1n]] }], { maxDepth: 1 }, 'INVALID_VALUE'],
    // ... but the enclosing list's own depth check comes before its children are walked
    [[{ kind: 'struct', entries: [['a', 1n], [1n]] }], { maxDepth: 0 }, 'LIMIT_DEPTH'],
    // duplicate check only after all children are walked
    [{ kind: 'struct', entries: [['a', 1n], ['a', 2n], ['b', undefined]] }, undefined, 'INVALID_VALUE'],
    [{ kind: 'struct', entries: [['a', 1n], ['a', 2n], ['b', '\uD800']] }, undefined, 'LONE_SURROGATE'],
    [{ kind: 'struct', entries: [['a', 1n], ['a', 2n], ['b', [[]]]] }, { maxDepth: 2 }, 'LIMIT_DEPTH'],
    // an inner struct's duplicate is found before a later sibling's fault
    [[struct([[1n, 1n], [1n, 1n]]), '\uD800'], undefined, 'DUPLICATE_KEY'],
    // ... but after an earlier sibling's fault
    [['\uD800', struct([[1n, 1n], [1n, 1n]])], undefined, 'LONE_SURROGATE'],
    // inner struct duplicate found when the inner walk ends, before the outer duplicate check
    [struct([['a', struct([[1n, 1n], [1n, 2n]])], ['a', 1n]]), undefined, 'DUPLICATE_KEY'],
    // symbol well-formedness after branch validity
    [{ kind: 'symbol', name: 5 }, undefined, 'INVALID_VALUE'],
  ];
  cases.forEach(([v, o, code], i) => {
    expectSyrupError(() => encodeU(v, o), code, undefined, `case ${i}`);
  });
});

test('SYRUP-ENC-16: encode returns a new plain Uint8Array that owns its buffer and aliases no input', () => {
  const input = Buffer.from('hello');
  const a = encode(input);
  const b = encode(input);
  assert.ok(a !== b);
  assert.ok(a.buffer !== b.buffer);
  for (const x of [a, b]) {
    assert.equal(Object.getPrototypeOf(x), Uint8Array.prototype);
    assert.equal(x.byteOffset, 0);
    assert.equal(x.byteLength, x.buffer.byteLength);
    assert.ok(x.buffer !== input.buffer);
  }
  input[0] = 0x4a;
  assert.equal(toHex(a), toHex(utf8('5:hello')));
  a[0] = 0;
  assert.equal(toHex(b), toHex(utf8('5:hello')));
  // a value whose whole encoding is a single byte array still gets a fresh buffer
  const raw = hex('');
  const c = encode(raw);
  assert.ok(c.buffer !== raw.buffer);
});

test('SYRUP-ENC-11: encode does not mutate its argument (struct entries keep their order; nothing is frozen)', () => {
  const pairs: [SyrupValue, SyrupValue][] = [
    ['b', 1n],
    ['a', 2n],
  ];
  const entries = pairs.map((p) => p);
  const s = { kind: 'struct' as const, entries };
  const list: SyrupValue[] = [s, hex('0102')];
  const out = encode(list);
  assert.equal(toHex(out), toHex(utf8('[{1"a2+1"b1+}2:')) + '0102' + '5d');
  assert.equal(entries[0], pairs[0]);
  assert.equal(entries[1], pairs[1]);
  assert.deepStrictEqual(entries, [['b', 1n], ['a', 2n]]);
  assert.ok(!Object.isFrozen(entries));
  assert.ok(!Object.isFrozen(s));
  assert.ok(!Object.isFrozen(list));
  assert.ok(!Object.isFrozen(pairs[0]));
});

test('SYRUP-ERR-4: every encode error has offset undefined', () => {
  const faults: [unknown, unknown][] = [
    [undefined, undefined],
    ['\uD800', undefined],
    [struct([['a', 1n], ['a', 1n]]), undefined],
    [[[]], { maxDepth: 1 }],
  ];
  for (const [v, o] of faults) {
    let caught: unknown;
    try {
      encodeU(v, o);
    } catch (e) {
      caught = e;
    }
    assert.ok(caught instanceof Error);
    assert.equal(Reflect.get(caught, 'offset'), undefined);
    assert.equal(Reflect.get(caught, 'name'), 'SyrupError');
  }
});
