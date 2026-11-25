// Table O; SYRUP-OPT-1 .. 3, SYRUP-LIM-1 .. 5.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStreamDecoder, decode, decodePrefix, encode, record, struct } from '../index.ts';
import type { DecodeOptions, SyrupValue } from '../index.ts';
import {
  applyUnknown,
  ascii,
  assertDecodedEqual,
  concat,
  expectRangeError,
  expectSyrupError,
  expectTypeError,
  hex,
  nestLists,
  toHex,
} from './util.ts';

function dU(b: unknown, ...o: unknown[]): unknown {
  return applyUnknown(decode, [b, ...o]);
}
function dpU(b: unknown, ...o: unknown[]): unknown {
  return applyUnknown(decodePrefix, [b, ...o]);
}
function eU(v: unknown, ...o: unknown[]): unknown {
  return applyUnknown(encode, [v, ...o]);
}
function sU(...o: unknown[]): unknown {
  return applyUnknown(createStreamDecoder, o);
}

const T = (): Uint8Array => hex('74');

// ---------------------------------------------------------------------------
// O — options and argument validation

test('SYRUP-OPT-2: O1 maxDepth -1, 1001, 1.5, NaN throw RangeError', () => {
  for (const md of [-1, 1001, 1.5, NaN]) expectRangeError(() => decode(T(), { maxDepth: md }), String(md));
});
test('SYRUP-OPT-2: O2 maxIntegerDigits 0, maxValueBytes 0, maxValueBytes 2**53 throw RangeError', () => {
  expectRangeError(() => decode(T(), { maxIntegerDigits: 0 }));
  expectRangeError(() => decode(T(), { maxValueBytes: 0 }));
  expectRangeError(() => decode(T(), { maxValueBytes: 2 ** 53 }));
});
test("SYRUP-OPT-2: O3 maxDepth '5' throws RangeError", () => {
  expectRangeError(() => dU(T(), { maxDepth: '5' }));
});
test('SYRUP-OPT-2: O4 createStreamDecoder validates at creation', () => {
  expectRangeError(() => createStreamDecoder({ maxDepth: -1 }));
});
test('SYRUP-OPT-2: O5 encode maxDepth 1001 throws RangeError', () => {
  expectRangeError(() => encode(1n, { maxDepth: 1001 }));
});
test('SYRUP-OPT-2: O6 options are validated before the input', () => {
  expectRangeError(() => decode(new Uint8Array(0), { maxDepth: -1 }));
});
test('SYRUP-OPT-3: O7 decode of a number[] throws TypeError', () => {
  expectTypeError(() => dU([0x74]));
});
test('SYRUP-OPT-3: O8 decode accepts a Buffer', () => {
  assert.equal(decode(Buffer.from('t')), true);
});
test('SYRUP-OPT-2: O9 the maximum of every range is accepted', () => {
  assert.equal(decode(T(), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: Number.MAX_SAFE_INTEGER }), true);
});
test('SYRUP-OPT-1: O10 a property whose value is undefined means the default', () => {
  assert.equal(dU(T(), { maxDepth: undefined }), true);
});
test('SYRUP-OPT-2: O11 null options throw RangeError', () => {
  expectRangeError(() => dU(T(), null));
});
test('SYRUP-OPT-2: O12 unknown properties are ignored', () => {
  assert.equal(dU(T(), { unknownOption: 1 }), true);
});
test('SYRUP-OPT-2: O13 an array is an options object', () => {
  assert.equal(dU(T(), []), true);
});
test("SYRUP-OPT-2: O14 a function, 'x' and 5 as options throw RangeError", () => {
  expectRangeError(() => dU(T(), () => ({})));
  expectRangeError(() => dU(T(), 'x'));
  expectRangeError(() => dU(T(), 5));
});
test('SYRUP-OPT-2: O15 maxDepth -0 means 0', () => {
  expectSyrupError(() => decode(hex('5b5d'), { maxDepth: -0 }), 'LIMIT_DEPTH', 0);
});
test('SYRUP-OPT-2: O16 an inherited invalid option counts', () => {
  expectRangeError(() => dU(T(), Object.create({ maxDepth: -1 })));
});
test('SYRUP-OPT-2: O17 an inherited valid option counts', () => {
  expectSyrupError(() => dU(hex('5b5d'), Object.create({ maxDepth: 0 })), 'LIMIT_DEPTH', 0);
});
test('SYRUP-OPT-2: O18 maxDepth 5n, maxDepth Infinity, maxValueBytes -0 throw RangeError', () => {
  expectRangeError(() => dU(T(), { maxDepth: 5n }));
  expectRangeError(() => dU(T(), { maxDepth: Infinity }));
  expectRangeError(() => dU(T(), { maxValueBytes: -0 }));
});
test('SYRUP-OPT-2: O19 encode ignores DecodeOptions-only names', () => {
  const r = eU(1n, { maxValueBytes: 0, maxIntegerDigits: 0 });
  assert.ok(r instanceof Uint8Array);
  assert.equal(toHex(r), '312b');
});
test('SYRUP-OPT-2: O20 encode validates options before the value', () => {
  expectRangeError(() => eU(undefined, { maxDepth: -1 }));
});
test('SYRUP-OPT-2: O21 encode(1n, null) and createStreamDecoder(5) throw RangeError', () => {
  expectRangeError(() => eU(1n, null));
  expectRangeError(() => sU(5));
});
test('SYRUP-OPT-3: O22 push of a number[] throws TypeError', () => {
  const d = createStreamDecoder();
  expectTypeError(() => applyUnknown((c: Uint8Array) => d.push(c), [[0x74]]));
});
test('SYRUP-OPT-3: O23 decodePrefix of a number[] throws TypeError', () => {
  expectTypeError(() => dpU([0x74]));
});
test("SYRUP-OPT-3, SYRUP-ERR-3: O24 only the view's bytes are decoded", () => {
  assert.equal(decode(hex('747474').subarray(1, 2)), true);
});
test('SYRUP-ERR-3: O25 offsets are relative to the view', () => {
  expectSyrupError(() => decode(hex('00787400').subarray(1, 3)), 'UNEXPECTED_BYTE', 0);
});
test('SYRUP-PREFIX-1, SYRUP-ERR-3: O26 decodePrefix on a view', () => {
  const r = decodePrefix(hex('0074312b').subarray(1));
  assert.ok(r.status === 'ok');
  assert.equal(r.value, true);
  assert.equal(r.consumed, 1);
});
test('SYRUP-OPT-2: O27 options are read per call', () => {
  const o = { maxDepth: 1 };
  const r = decode(hex('5b5d'), o);
  o.maxDepth = 0;
  assertDecodedEqual(r, []);
  expectSyrupError(() => decode(hex('5b5d'), o), 'LIMIT_DEPTH', 0);
});

// ---------------------------------------------------------------------------
// More SYRUP-OPT-1 .. 3

test('SYRUP-OPT-1: omitted options, {} and all-undefined properties all mean the defaults', () => {
  const b129 = hex('5b'.repeat(129) + '5d'.repeat(129));
  const b128 = hex('5b'.repeat(128) + '5d'.repeat(128));
  const variants: unknown[][] = [[], [undefined], [{}], [{ maxDepth: undefined, maxIntegerDigits: undefined, maxValueBytes: undefined }]];
  for (const v of variants) {
    expectSyrupError(() => dU(b129, ...v), 'LIMIT_DEPTH', 128);
    assert.ok(Array.isArray(dU(b128, ...v)));
    expectSyrupError(() => dU(ascii(`${'1'.repeat(1025)}+`), ...v), 'LIMIT_DIGITS', 1024);
    expectSyrupError(() => dU(ascii('16777217:'), ...v), 'LIMIT_SIZE', 16777216);
    expectSyrupError(() => dpU(b129, ...v), 'LIMIT_DEPTH', 128);
    const sd = sU(...v);
    assert.ok(typeof sd === 'object' && sd !== null);
    expectSyrupError(() => eU(nestLists(129), ...v), 'LIMIT_DEPTH', undefined);
    const ok = eU(nestLists(128), ...v);
    assert.ok(ok instanceof Uint8Array);
  }
});

test('SYRUP-OPT-2: invalid option values throw RangeError from every entry point', () => {
  const bad: [string, unknown][] = [
    ['maxDepth', -1],
    ['maxDepth', 1001],
    ['maxDepth', 0.5],
    ['maxDepth', null],
    ['maxDepth', '1'],
    ['maxDepth', true],
    ['maxDepth', new Number(1)],
    ['maxDepth', 1n],
    ['maxDepth', -Infinity],
    ['maxIntegerDigits', 0],
    ['maxIntegerDigits', -0],
    ['maxIntegerDigits', 100001],
    ['maxIntegerDigits', NaN],
    ['maxIntegerDigits', 2.5],
    ['maxIntegerDigits', '10'],
    ['maxValueBytes', 0],
    ['maxValueBytes', -1],
    ['maxValueBytes', Number.MAX_SAFE_INTEGER + 1],
    ['maxValueBytes', 1.5],
    ['maxValueBytes', Infinity],
    ['maxValueBytes', null],
    ['maxValueBytes', {}],
  ];
  for (const [k, v] of bad) {
    const o = { [k]: v };
    const label = `${k}: ${String(v)}`;
    expectRangeError(() => dU(T(), o), `decode ${label}`);
    expectRangeError(() => dpU(T(), o), `decodePrefix ${label}`);
    expectRangeError(() => sU(o), `createStreamDecoder ${label}`);
    // validated before the bytes argument is looked at
    expectRangeError(() => dU('not bytes', o), `decode (bad bytes) ${label}`);
    expectRangeError(() => dpU(undefined, o), `decodePrefix (bad bytes) ${label}`);
    if (k === 'maxDepth') {
      expectRangeError(() => eU(1n, o), `encode ${label}`);
      expectRangeError(() => eU(Symbol('bad value'), o), `encode (bad value) ${label}`);
    } else {
      // encode reads only maxDepth
      const r = eU(1n, o);
      assert.ok(r instanceof Uint8Array, `encode ignores ${label}`);
    }
  }
  // invalid options arguments themselves
  for (const o of [null, 0, 5, 'x', true, 1n, Symbol('o'), () => ({})]) {
    expectRangeError(() => dU(T(), o), `decode options ${String(o)}`);
    expectRangeError(() => dpU(T(), o), `decodePrefix options ${String(o)}`);
    expectRangeError(() => sU(o), `createStreamDecoder options ${String(o)}`);
    expectRangeError(() => eU(1n, o), `encode options ${String(o)}`);
  }
});

test('SYRUP-OPT-2: range bounds are inclusive; -0 means 0 for maxDepth; arrays and boxed primitives are options objects', () => {
  const okOpts: DecodeOptions[] = [
    { maxDepth: 0 },
    { maxDepth: 1000 },
    { maxIntegerDigits: 1 },
    { maxIntegerDigits: 100000 },
    { maxValueBytes: 1 },
    { maxValueBytes: Number.MAX_SAFE_INTEGER },
    { maxDepth: 1e3 },
  ];
  for (const o of okOpts) {
    assert.equal(decode(T(), o), true);
    const r = decodePrefix(T(), o);
    assert.equal(r.status, 'ok');
    assert.deepStrictEqual([...createStreamDecoder(o).push(T())], [true]);
  }
  assert.equal(toHex(encode(1n, { maxDepth: -0 })), '312b');
  expectSyrupError(() => encode([], { maxDepth: -0 }), 'LIMIT_DEPTH', undefined);
  for (const o of [[], new Number(5), new String('x'), new Boolean(false), Object.create(null)]) {
    assert.equal(dU(T(), o), true);
    const r = eU(1n, o);
    assert.ok(r instanceof Uint8Array);
    assert.ok(typeof sU(o) === 'object');
  }
  // an array carrying options
  const arr = Object.assign([], { maxDepth: 0 });
  expectSyrupError(() => dU(hex('5b5d'), arr), 'LIMIT_DEPTH', 0);
  // inherited options for encode and createStreamDecoder
  expectSyrupError(() => eU([[]], Object.create({ maxDepth: 1 })), 'LIMIT_DEPTH', undefined);
  const sd = createStreamDecoder(Object.create({ maxValueBytes: 1 }));
  expectSyrupError(() => sd.push(hex('5b')), 'LIMIT_SIZE', 1);
});

test('SYRUP-OPT-2: mutating an options object after the call that read it has no effect', () => {
  const o: { maxDepth?: number; maxValueBytes?: number } = { maxDepth: 2, maxValueBytes: 100 };
  const d = createStreamDecoder(o);
  o.maxDepth = 0;
  o.maxValueBytes = 1;
  assert.equal(d.push(ascii('[[]]')).length, 1);
  expectSyrupError(() => d.push(ascii('[[[')), 'LIMIT_DEPTH', 6);
  const o2 = { maxDepth: 1 };
  assert.equal(toHex(encode([], o2)), '5b5d');
  o2.maxDepth = 0;
  expectSyrupError(() => encode([], o2), 'LIMIT_DEPTH', undefined, 'encode reads options per call');
});

test('SYRUP-OPT-3: non-Uint8Array bytes throw TypeError (after options validation); subclasses are accepted', () => {
  const bad: unknown[] = [undefined, null, 't', 116, [0x74], new ArrayBuffer(1), new DataView(new ArrayBuffer(1)), new Int8Array([0x74]), new Uint8ClampedArray([0x74]), new Uint16Array([0x74]), { length: 1, 0: 0x74 }];
  for (const b of bad) {
    expectTypeError(() => dU(b), `decode ${String(b)}`);
    expectTypeError(() => dpU(b), `decodePrefix ${String(b)}`);
    expectTypeError(() => dU(b, { maxDepth: 3 }), `decode with options ${String(b)}`);
  }
  expectTypeError(() => applyUnknown(decode, []));
  expectTypeError(() => applyUnknown(decodePrefix, []));
  class Sub extends Uint8Array {}
  assert.equal(decode(new Sub([0x74])), true);
  const r = decodePrefix(Buffer.from('tt'));
  assert.ok(r.status === 'ok' && r.consumed === 1);
});

// ---------------------------------------------------------------------------
// Limits

test('SYRUP-LIM-1: default limits are 128 / 1024 / 16777216, and encode maxDepth 128', () => {
  // depth (V51, M49)
  assert.ok(Array.isArray(decode(hex('5b'.repeat(128) + '5d'.repeat(128)))));
  expectSyrupError(() => decode(hex('5b'.repeat(129) + '5d'.repeat(129))), 'LIMIT_DEPTH', 128);
  // digits (V52, M52)
  assert.equal(decode(ascii(`${'1'.repeat(1024)}+`)), BigInt('1'.repeat(1024)));
  expectSyrupError(() => decode(ascii(`${'1'.repeat(1025)}+`)), 'LIMIT_DIGITS', 1024);
  // size: a value of exactly 16777216 bytes decodes, one more byte does not
  const L = 16777216 - 9; // '16777207:' is 9 bytes
  const exact = concat(ascii(`${L}:`), new Uint8Array(L));
  assert.equal(exact.length, 16777216);
  const v = decode(exact);
  assert.ok(v instanceof Uint8Array && v.length === L);
  expectSyrupError(() => decode(concat(ascii(`${L + 1}:`), new Uint8Array(L + 1))), 'LIMIT_SIZE', 16777216);
  expectSyrupError(() => decode(ascii('16777217:')), 'LIMIT_SIZE', 16777216);
  // encode default depth
  assert.equal(encode(nestLists(128)).length, 256);
  expectSyrupError(() => encode(nestLists(129)), 'LIMIT_DEPTH', undefined);
});

test('SYRUP-LIM-2: a value of exactly M bytes decodes; the byte at relative index M or a payload past it throws at s + M', () => {
  const vals: SyrupValue[] = [true, 12345n, -1n, 1.5, 'hello', hex('0102'), [1n, [2n]], struct([['a', [1n]]]), record(1n, ['x'])];
  for (const v of vals) {
    const b = encode(v);
    const n = b.length;
    assert.equal(toHex(encode(decode(b, { maxValueBytes: n }))), toHex(b), `exactly ${n}`);
    if (n > 1) expectSyrupError(() => decode(b, { maxValueBytes: n - 1 }), 'LIMIT_SIZE', n - 1, `${toHex(b)} at M = ${n - 1}`);
    // in a stream, after another value: s + M is absolute
    const d = createStreamDecoder({ maxValueBytes: Math.max(1, n - 1) });
    assert.equal(d.push(ascii('t')).length, 1);
    if (n > 1) expectSyrupError(() => d.push(b), 'LIMIT_SIZE', 1 + n - 1);
    const d2 = createStreamDecoder({ maxValueBytes: n });
    assert.equal(d2.push(concat(ascii('t'), b, b)).length, 3);
  }
});

test('SYRUP-LIM-3: a huge declared length is never allocated ahead of arrival', () => {
  const big = ascii('999999999999999:');
  const o = { maxValueBytes: Number.MAX_SAFE_INTEGER };
  const r = decodePrefix(big, o);
  assert.equal(r.status, 'incomplete');
  expectSyrupError(() => decode(big, o), 'TRUNCATED', 16);
  const d = createStreamDecoder(o);
  assert.equal(d.push(big).length, 0);
  assert.equal(d.pending, 16);
  for (let i = 0; i < 100; i++) assert.equal(d.push(ascii('abcdefgh')).length, 0);
  assert.equal(d.pending, 816);
  // strings and symbols too: validated only once available
  for (const t of ['"', "'"]) {
    const s = ascii(`999999999999999${t}`);
    assert.equal(decodePrefix(concat(s, hex('ff')), o).status, 'incomplete');
    expectSyrupError(() => decode(concat(s, hex('ff')), o), 'TRUNCATED', 17);
  }
  // many concurrent "huge" declarations in one process: none allocates
  for (let i = 0; i < 200; i++) {
    const dd = createStreamDecoder(o);
    dd.push(ascii(`${9007199254740974 - i}:`));
  }
  // beyond the limit: LIMIT_SIZE before any payload is buffered
  const d3 = createStreamDecoder({ maxValueBytes: 1000 });
  expectSyrupError(() => d3.push(ascii('1000:')), 'LIMIT_SIZE', 1000);
  assert.equal(d3.pending, 0);
});

test('SYRUP-LIM-3: memory held for incomplete values follows the bytes received, not the declared lengths', () => {
  const o = { maxValueBytes: Number.MAX_SAFE_INTEGER };
  const before = process.memoryUsage().arrayBuffers;
  const keep: unknown[] = [];
  // 24 decoders each declaring a 128 MiB payload (3 GiB if allocated ahead), 1 KiB of which has arrived
  for (let i = 0; i < 24; i++) {
    const d = createStreamDecoder(o);
    d.push(ascii('134217728:'));
    d.push(new Uint8Array(1024));
    assert.equal(d.pending, 10 + 1024);
    keep.push(d);
    const d2 = createStreamDecoder(o);
    d2.push(ascii('134217728"'));
    keep.push(d2);
    assert.equal(decodePrefix(concat(ascii('134217728:'), new Uint8Array(16)), o).status, 'incomplete');
  }
  const grown = process.memoryUsage().arrayBuffers - before;
  assert.ok(grown < 256 * 1024 * 1024, `ArrayBuffer memory grew by ${(grown / 1048576).toFixed(1)} MiB`);
  assert.equal(keep.length, 48);
});

test('SYRUP-LIM-4: maxIntegerDigits bounds length prefixes as well as integers', () => {
  expectSyrupError(() => decode(ascii('100:'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decode(ascii('100"'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decode(ascii("100'"), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  expectSyrupError(() => decode(ascii('100-'), { maxIntegerDigits: 2 }), 'LIMIT_DIGITS', 2);
  assert.equal(decode(ascii('99-'), { maxIntegerDigits: 2 }), -99n);
  const r = decode(concat(ascii('10:'), new Uint8Array(10)), { maxIntegerDigits: 2 });
  assert.ok(r instanceof Uint8Array && r.length === 10);
  // maximum K
  assert.equal(decode(ascii(`${'7'.repeat(100000)}+`), { maxIntegerDigits: 100000 }), BigInt('7'.repeat(100000)));
  expectSyrupError(() => decode(ascii(`${'7'.repeat(100001)}+`), { maxIntegerDigits: 100000 }), 'LIMIT_DIGITS', 100000);
  // stream: per value
  const d = createStreamDecoder({ maxIntegerDigits: 2 });
  assert.equal(d.push(ascii('12+34+')).length, 2);
  expectSyrupError(() => d.push(ascii('567+')), 'LIMIT_DIGITS', 8);
});

function nested(open: string, inner: string, close: string, n: number): Uint8Array {
  return ascii(open.repeat(n) + inner + close.repeat(n));
}

test('SYRUP-LIM-5: values nested maxDepth deep (up to 1000) decode and encode; one more throws LIMIT_DEPTH; no stack overflow', () => {
  for (const D of [1, 2, 128, 500, 1000]) {
    const forms: [string, string, string][] = [
      ['[', '', ']'],
      ['<', "1'a", '>'], // nested in the label position
      ['{0+', '', '}'], // nested in struct values; innermost {0+} is not a struct... see below
    ];
    for (const [o, inner, c] of forms) {
      let ok: Uint8Array;
      let over: Uint8Array;
      if (o === '{0+') {
        // D structs: {0+{0+...{}...}}
        ok = ascii('{0+'.repeat(D - 1) + '{}' + '}'.repeat(D - 1));
        over = ascii('{0+'.repeat(D) + '{}' + '}'.repeat(D));
      } else {
        ok = nested(o, inner, c, D);
        over = nested(o, inner, c, D + 1);
      }
      const v = decode(ok, { maxDepth: D });
      assert.equal(toHex(encode(v, { maxDepth: D })), toHex(ok), `${o} depth ${D}`);
      expectSyrupError(() => decode(over, { maxDepth: D }), 'LIMIT_DEPTH', o === '{0+' ? 3 * D : D, `${o} depth ${D + 1}`);
      expectSyrupError(() => decodePrefix(over, { maxDepth: D }), 'LIMIT_DEPTH', o === '{0+' ? 3 * D : D);
      const sd = createStreamDecoder({ maxDepth: D });
      assert.equal(sd.push(ok).length, 1);
    }
  }
});

test('SYRUP-LIM-5: encode at maxDepth 1000 for lists, records (label and field) and structs (key and value)', () => {
  const builders: ((x: SyrupValue) => SyrupValue)[] = [
    (x) => [x],
    (x) => record(x),
    (x) => record(0n, [x]),
    (x) => struct([[x, 0n]]),
    (x) => struct([[0n, x]]),
  ];
  for (const build of builders) {
    let v: SyrupValue = [];
    for (let i = 1; i < 1000; i++) v = build(v);
    const b = encode(v, { maxDepth: 1000 });
    expectSyrupError(() => encode(build(v), { maxDepth: 1000 }), 'LIMIT_DEPTH', undefined);
    // and decode it back at maxDepth 1000
    const d = decode(b, { maxDepth: 1000 });
    assert.equal(toHex(encode(d, { maxDepth: 1000 })), toHex(b));
    expectSyrupError(() => decode(b, { maxDepth: 999 }), 'LIMIT_DEPTH', firstOpenAtDepth(b, 1000));
  }
});

/** Offset of the container byte that opens the depth-th simultaneously open container. */
function firstOpenAtDepth(b: Uint8Array, depth: number): number {
  let open = 0;
  let i = 0;
  while (i < b.length) {
    const c = b[i];
    if (c === 0x5b || c === 0x7b || c === 0x3c) {
      open++;
      if (open === depth) return i;
      i++;
    } else if (c === 0x5d || c === 0x7d || c === 0x3e) {
      open--;
      i++;
    } else if (c === 0x30) {
      i += 2; // 0+
    } else {
      throw new Error('unexpected byte in nested test input');
    }
  }
  return -1;
}

test('SYRUP-LIM-5: far deeper input than maxDepth 1000 throws LIMIT_DEPTH (no RangeError)', () => {
  const deep = new Uint8Array(1_000_000).fill(0x5b);
  expectSyrupError(() => decode(deep, { maxDepth: 1000 }), 'LIMIT_DEPTH', 1000);
  expectSyrupError(() => decode(deep), 'LIMIT_DEPTH', 128);
  expectSyrupError(() => decodePrefix(deep, { maxDepth: 1000 }), 'LIMIT_DEPTH', 1000);
  const d = createStreamDecoder({ maxDepth: 1000 });
  expectSyrupError(() => d.push(deep), 'LIMIT_DEPTH', 1000);
  // 1000 deep, one byte per push
  const d2 = createStreamDecoder({ maxDepth: 1000 });
  const ok = nested('[', '', ']', 1000);
  let n = 0;
  for (let i = 0; i < ok.length; i++) n += d2.push(ok.subarray(i, i + 1)).length;
  assert.equal(n, 1);
});
