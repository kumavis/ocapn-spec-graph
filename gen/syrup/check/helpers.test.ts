// Table H and the helper and error requirements (SYRUP-HELP-1 to SYRUP-HELP-5, SYRUP-ERR-1).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareBytes, createStreamDecoder, decode, encode, isList, isRecord, isStruct, isSymbol, record, struct, symbol, SyrupError } from '../index.ts';
import type { SyrupErrorCode, SyrupStructEntry, SyrupValue } from '../index.ts';
import { describe, expectSyrupError, Rng, randomValue, thrownBy } from './helpers.ts';
import { ascii, hex } from './notation.ts';
import { refCompare } from './ref.ts';
import { H, ROW_IDS } from './vectors.data.ts';

const hRow = (id: string) => {
  const r = H.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
};

// ---------------------------------------------------------------------------
// Table H, rows that are lists of expressions

for (const r of H.filter((x) => x.checks !== 'special' && ['H1', 'H2', 'H14'].includes(x.id))) {
  test(`SYRUP-HELP-5: ${r.id} isSymbol and friends`, () => {
    if (r.checks === 'special') return;
    for (const c of r.checks) assert.equal(c.run(), c.expect, `${r.id}: ${c.expr}`);
  });
}
for (const r of H.filter((x) => x.checks !== 'special' && ['H3', 'H4'].includes(x.id))) {
  test(`SYRUP-HELP-5, SYRUP-HELP-3, SYRUP-HELP-4: ${r.id} isList, isStruct, isRecord`, () => {
    if (r.checks === 'special') return;
    for (const c of r.checks) assert.equal(c.run(), c.expect, `${r.id}: ${c.expr}`);
  });
}
for (const r of H.filter((x) => x.checks !== 'special' && ['H10', 'H13'].includes(x.id))) {
  test(`SYRUP-HELP-2: ${r.id} symbol(name) is Symbol.for(name), unvalidated`, () => {
    if (r.checks === 'special') return;
    for (const c of r.checks) assert.equal(c.run(), c.expect, `${r.id}: ${c.expr}`);
  });
}
for (const r of H.filter((x) => x.checks !== 'special' && ['H12'].includes(x.id))) {
  test(`SYRUP-ERR-1: ${r.id} offset is undefined when omitted`, () => {
    if (r.checks === 'special') return;
    for (const c of r.checks) assert.equal(c.run(), c.expect, `${r.id}: ${c.expr}`);
  });
}
for (const r of H.filter((x) => x.checks !== 'special' && ['H20'].includes(x.id))) {
  test(`SYRUP-HELP-3: ${r.id} struct neither rejects duplicates nor sorts`, () => {
    if (r.checks === 'special') return;
    for (const c of r.checks) assert.equal(c.run(), c.expect, `${r.id}: ${c.expr}`);
  });
}

// ---------------------------------------------------------------------------
// Table H, statement rows

test('SYRUP-HELP-3, SYRUP-TYPE-3: H7 struct copies each pair into a new frozen pair', () => {
  void hRow('H7');
  const p = ['a', 1n] as const;
  const s = struct([p]);
  const e0 = s.entries[0];
  assert.ok(e0 !== undefined);
  assert.notEqual(e0, p);
  assert.ok(Object.isFrozen(e0));
  assert.equal(e0[0], 'a');
  assert.equal(e0[1], 1n);
});

test('SYRUP-HELP-4, SYRUP-TYPE-3: H8 record(1n).fields is a frozen empty array', () => {
  void hRow('H8');
  const f = record(1n).fields;
  assert.ok(Array.isArray(f));
  assert.equal(f.length, 0);
  assert.ok(Object.isFrozen(f));
});

test('SYRUP-HELP-4: H9 record copies fields; mutating the caller array has no effect', () => {
  void hRow('H9');
  const f: SyrupValue[] = [1n];
  const r = record(0n, f);
  f.push(2n);
  assert.deepStrictEqual(r.fields, [1n]);
  assert.notEqual(r.fields, f);
});

test('SYRUP-ERR-1: H11 SyrupError fields', () => {
  void hRow('H11');
  const e = new SyrupError('TRUNCATED', 'm', 3);
  assert.equal(e.name, 'SyrupError');
  assert.equal(e.code, 'TRUNCATED');
  assert.equal(e.message, 'm');
  assert.equal(e.offset, 3);
  assert.ok(e instanceof Error);
  assert.ok(e instanceof SyrupError);
});

test('SYRUP-ERR-1: H15 a message of any length is kept exactly', () => {
  void hRow('H15');
  for (const m of ['', 'm', 'input ends inside a value', 'x'.repeat(1000)]) {
    const e = new SyrupError('TRUNCATED', m, 3);
    assert.equal(e.message, m);
    assert.equal(e.code, 'TRUNCATED');
    assert.equal(e.offset, 3);
  }
});

test('SYRUP-HELP-4, SYRUP-HELP-3: H21 record keeps label and fields by identity, freezes neither', () => {
  void hRow('H21');
  const l = struct([]);
  const x = hex('01');
  const r = record(l, [x]);
  assert.equal(r.label, l);
  assert.equal(r.fields[0], x);
  assert.ok(Object.isFrozen(l));
  assert.ok(!Object.isFrozen(x));
});

test('SYRUP-HELP-3: H22 struct keeps keys and values by identity and does not freeze them', () => {
  void hRow('H22');
  const k = hex('01');
  const v: SyrupValue[] = [1n];
  const s = struct([[k, v]]);
  assert.equal(s.entries[0]?.[0], k);
  assert.equal(s.entries[0]?.[1], v);
  assert.ok(!Object.isFrozen(v));
});

test('SYRUP-HELP-3, SYRUP-ENC-15: H23 struct accepts a lone-surrogate key and an unregistered symbol; encode reports the key first', () => {
  void hRow('H23');
  const s = struct([['\uD800', Symbol('x')]]);
  expectSyrupError(() => encode(s), 'LONE_SURROGATE', undefined);
});

test('SYRUP-STREAM-1: H25 two decoders with the same onValue are distinct and independent', () => {
  void hRow('H25');
  const calls: SyrupValue[] = [];
  const f = (v: SyrupValue): void => {
    calls.push(v);
  };
  const d1 = createStreamDecoder(f);
  const d2 = createStreamDecoder(f);
  d1.push(ascii('['));
  d2.push(ascii('t'));
  assert.notEqual(d1, d2);
  assert.equal(d1.pending, 1);
  assert.equal(d2.pending, 0);
  assert.deepStrictEqual(calls, [true]);
});

test('TRACE-1: every row of table H has a test', () => {
  const covered = ['H1', 'H2', 'H14', 'H3', 'H4', 'H10', 'H13', 'H12', 'H20', 'H7', 'H8', 'H9', 'H11', 'H15', 'H21', 'H22', 'H23', 'H25'];
  for (const id of ROW_IDS['H'] ?? []) assert.ok(covered.includes(id), id);
});

// ---------------------------------------------------------------------------
// SYRUP-HELP-1

test('SYRUP-HELP-1: compareBytes agrees with unsigned lexicographic order on random views', () => {
  const rng = new Rng(11);
  for (let k = 0; k < 3000; k++) {
    const base = rng.bytes(rng.int(8));
    const a = rng.bool(0.3) ? base.slice() : rng.bytes(rng.int(8));
    if (rng.bool(0.3) && a.length > 0) a[rng.int(a.length)] = rng.pick([0, 0x7f, 0x80, 0xff]);
    const b = rng.bool(0.5) ? base : base.subarray(0, rng.int(base.length + 1));
    // embed in larger buffers so that only the view counts
    const wrap = (x: Uint8Array): Uint8Array => {
      const big = new Uint8Array(x.length + 4).fill(rng.int(256));
      big.set(x, 2);
      return rng.bool() ? big.subarray(2, 2 + x.length) : Buffer.from(x);
    };
    const wa = wrap(a);
    const wb = wrap(b);
    const want = refCompare(a, b);
    assert.equal(compareBytes(wa, wb), want);
    assert.equal(compareBytes(wb, wa), want === 0 ? 0 : -want);
    assert.equal(compareBytes(wa, wa), 0);
  }
});

test('SYRUP-HELP-1: compareBytes returns exactly -1, 0 or 1 and does not mutate', () => {
  const a = hex('00ff10');
  const b = hex('00ff20');
  assert.equal(Object.is(compareBytes(a, b), -1), true);
  assert.equal(Object.is(compareBytes(b, a), 1), true);
  assert.equal(Object.is(compareBytes(a, a.slice()), 0), true);
  assert.equal(compareBytes(hex('ff'), hex('01ffffff')), 1);
  assert.equal(compareBytes(hex(''), hex('00')), -1);
  assert.equal(Buffer.from(a).toString('hex'), '00ff10');
});

// ---------------------------------------------------------------------------
// SYRUP-HELP-2

test('SYRUP-HELP-2: symbol(name) is Symbol.for(name) for every string, including ill-formed ones', () => {
  const rng = new Rng(5);
  const names = ['', '@@iterator', 'iterator', '\uD800', '\uDC00x', '\u0000', 'a'.repeat(500)];
  for (let i = 0; i < 200; i++) {
    let s = '';
    const n = rng.int(6);
    for (let j = 0; j < n; j++) s += String.fromCharCode(rng.pick([0x61, 0xd800, 0xdbff, 0xdc00, 0xdfff, 0xe000, rng.int(0x10000)]));
    names.push(s);
  }
  for (const n of names) {
    const s = symbol(n);
    assert.equal(s, Symbol.for(n));
    assert.equal(Symbol.keyFor(s), n);
  }
  assert.notEqual(symbol('@@iterator'), Symbol.iterator);
});

// ---------------------------------------------------------------------------
// SYRUP-HELP-3, SYRUP-HELP-4

test('SYRUP-HELP-3: struct returns a new frozen struct with a new frozen entries array of new frozen pairs, in order', () => {
  const k1 = hex('01');
  const v1: SyrupValue[] = [];
  const given: SyrupStructEntry[] = [['b', 1n], [k1, v1], ['b', 2n], [1n, symbol('x')]];
  const s1 = struct(given);
  const s2 = struct(given);
  assert.notEqual(s1, s2);
  assert.notEqual(s1.entries, s2.entries);
  assert.notEqual(s1.entries, given);
  for (const s of [s1, s2]) {
    assert.equal(s.kind, 'struct');
    assert.deepEqual(Object.keys(s).sort(), ['entries', 'kind']);
    assert.ok(Object.isFrozen(s) && Object.isFrozen(s.entries));
    assert.equal(s.entries.length, given.length);
    for (let i = 0; i < given.length; i++) {
      const e = s.entries[i];
      const g = given[i];
      assert.ok(e !== undefined && g !== undefined);
      assert.ok(Array.isArray(e) && e.length === 2 && Object.isFrozen(e));
      assert.notEqual(e, g);
      assert.equal(e[0], g[0]);
      assert.equal(e[1], g[1]);
    }
  }
  assert.notEqual(s1.entries[0], s2.entries[0]);
  given.push(['z', 0n]);
  assert.equal(s1.entries.length, 4, 'mutating the given array afterwards has no effect');
  assert.ok(!Object.isFrozen(given) && !Object.isFrozen(given[0]) && !Object.isFrozen(v1) && !Object.isFrozen(k1));
  const empty = struct([]);
  assert.ok(Object.isFrozen(empty.entries) && empty.entries.length === 0);
});

test('SYRUP-HELP-4: record returns a new frozen record each call; omitted fields give a new empty frozen array', () => {
  const label = [1n];
  const r1 = record(label);
  const r2 = record(label);
  assert.notEqual(r1, r2);
  assert.notEqual(r1.fields, r2.fields);
  for (const r of [r1, r2]) {
    assert.equal(r.kind, 'record');
    assert.equal(r.label, label);
    assert.deepEqual(Object.keys(r).sort(), ['fields', 'kind', 'label']);
    assert.ok(Object.isFrozen(r) && Object.isFrozen(r.fields) && r.fields.length === 0);
  }
  assert.ok(!Object.isFrozen(label));
  const f: SyrupValue[] = ['a', hex('00'), [2n]];
  const r3 = record('l', f);
  assert.ok(Object.isFrozen(r3) && Object.isFrozen(r3.fields));
  assert.notEqual(r3.fields, f);
  assert.equal(r3.fields.length, 3);
  for (let i = 0; i < 3; i++) assert.equal(r3.fields[i], f[i]);
  f[0] = 'changed';
  assert.equal(r3.fields[0], 'a');
  assert.ok(!Object.isFrozen(f[2]));
});

// ---------------------------------------------------------------------------
// SYRUP-HELP-5

test('SYRUP-HELP-5: the predicates match their definitions on random values and on duck-typed objects', () => {
  const rng = new Rng(3);
  const values: SyrupValue[] = [
    { kind: 'struct', entries: [] },
    { kind: 'record', label: 1n, fields: [] },
    struct([['\uD800', Symbol('x')]]),
    record(Symbol('op')),
    [Symbol('u'), struct([['a', 1n], ['a', 1n]])],
    Buffer.from('ab'),
    Symbol.iterator,
    Symbol('a'),
  ];
  for (let i = 0; i < 300; i++) values.push(randomValue(rng, { maxDepth: 2, maxWidth: 3 }));
  for (const v of values) {
    const isObj = typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array);
    const kind: unknown = isObj ? Reflect.get(v, 'kind') : undefined;
    assert.equal(isList(v), Array.isArray(v));
    assert.equal(isSymbol(v), typeof v === 'symbol');
    assert.equal(isStruct(v), isObj && kind === 'struct');
    assert.equal(isRecord(v), isObj && kind === 'record');
    for (const name of ['a', '', 'iterator', '@@iterator']) {
      assert.equal(isSymbol(v, name), typeof v === 'symbol' && Symbol.keyFor(v) === name);
    }
    if (typeof v === 'symbol') {
      const n = Symbol.keyFor(v);
      if (n !== undefined) assert.equal(isSymbol(v, n), true);
    }
  }
});

// ---------------------------------------------------------------------------
// SYRUP-ERR-1

test('SYRUP-ERR-1: constructor arguments are kept exactly, for every code', () => {
  const codes: SyrupErrorCode[] = [
    'UNEXPECTED_BYTE', 'UNSUPPORTED_TYPE', 'TRUNCATED', 'TRAILING_BYTES', 'LEADING_ZERO', 'NEGATIVE_ZERO', 'NON_CANONICAL_NAN',
    'INVALID_UTF8', 'UNSORTED_KEYS', 'STRUCT_MISSING_VALUE', 'RECORD_MISSING_LABEL', 'LIMIT_DIGITS', 'INVALID_VALUE',
    'LONE_SURROGATE', 'DUPLICATE_KEY', 'LIMIT_DEPTH', 'LIMIT_SIZE',
  ];
  for (const c of codes) {
    for (const [m, o] of [['', 0], ['two words', 7], ['ü\n\u0000', 2 ** 52], ['x'.repeat(5000), undefined]] as const) {
      const e = o === undefined ? new SyrupError(c, m) : new SyrupError(c, m, o);
      assert.ok(e instanceof Error && e instanceof SyrupError);
      assert.equal(e.name, 'SyrupError');
      assert.equal(e.code, c);
      assert.equal(e.message, m);
      assert.equal(e.offset, o);
    }
  }
});

test('SYRUP-ERR-1, SYRUP-ERR-3: errors thrown by the unit are SyrupErrors named SyrupError, offsets non-negative integers', () => {
  const cases: Array<() => unknown> = [() => decode(hex('78')), () => decode(hex('5b')), () => encode(Symbol('u'))];
  for (const f of cases) {
    const e = thrownBy(f);
    assert.ok(e instanceof SyrupError && e instanceof Error, describe(e));
    assert.equal(e.name, 'SyrupError');
    if (e.offset !== undefined) assert.ok(Number.isSafeInteger(e.offset) && e.offset >= 0);
  }
});
