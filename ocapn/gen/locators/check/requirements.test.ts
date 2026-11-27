// Targeted tests, one or more per requirement, beyond the vector tables.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import type { SyrupValue } from '../../syrup/index.ts';
import { decode, encode, isRecord, isStruct, record, struct, symbol } from '../../syrup/index.ts';
import * as Impl from '../index.ts';
import type { HintEntry, LocatorErrorCode, PeerLocator, SturdyRef } from '../index.ts';
import type { Api } from './api.ts';
import { ref } from './ref.ts';
import { assertBytesOwned, assertLocatorShape, assertPeerShape, assertRefShape } from './shape.ts';
import { hex, throwsCode, toHex } from './util.ts';

const L: Api = Impl;
const { peerLocator, sturdyRef, peerToSyrup, sturdyRefToSyrup, locatorToSyrup, peerFromSyrup, sturdyRefFromSyrup, formatUri, parseUri, samePeer, peerKey } = L;
const lit = (transport: string, designator: string, hints: PeerLocator['hints'] = false): PeerLocator => ({ kind: 'peer', transport, designator, hints });
const P = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
const parsesTo = (uri: string, want: unknown): void => assert.deepStrictEqual(parseUri(uri), want, uri);
const nh = (h: PeerLocator['hints']): number => (h === false ? -1 : h.length);
const code = (uri: string, c: LocatorErrorCode): void => throwsCode(L, () => parseUri(uri), c, uri);

// ---------- Definitions ----------

test('LOC-DEF-1: lengths are UTF-8 bytes; key order is UTF-8 byte order, not JS string order', () => {
  peerLocator('\u{1F600}'.repeat(16), 'd'); // 64 bytes, 32 code units
  throwsCode(L, () => peerLocator('\u{1F600}'.repeat(16) + 'a', 'd'), 'BAD_TRANSPORT');
  peerLocator('t', '\u{1F600}'.repeat(256));
  throwsCode(L, () => peerLocator('t', '\u{1F600}'.repeat(256) + 'a'), 'BAD_DESIGNATOR');
  peerLocator('t', 'd', [['\u718A'.repeat(21) + 'a', '\u718A'.repeat(341) + 'a']]);
  throwsCode(L, () => peerLocator('t', 'd', [['\u718A'.repeat(21) + 'ab', 'v']]), 'BAD_HINT');
  throwsCode(L, () => peerLocator('t', 'd', [['k', '\u718A'.repeat(341) + 'ab']]), 'BAD_HINT');
  const h = peerLocator('t', 'd', [['\u{1F600}', '2'], ['\uFF61', '1'], ['\uFFFF', '3'], ['\u{10000}', '4'], ['', '0'], ['~', '5']]).hints;
  assert.deepStrictEqual(h, [['', '0'], ['~', '5'], ['\uFF61', '1'], ['\uFFFF', '3'], ['\u{10000}', '4'], ['\u{1F600}', '2']]);
  // a proper prefix sorts first
  assert.deepStrictEqual(peerLocator('t', 'd', [['ab', '1'], ['a', '2']]).hints, [['a', '2'], ['ab', '1']]);
});

test('LOC-DEF-2: the normal form copies strings unchanged (no normalisation, folding or trimming)', () => {
  const s = ' e\u0301 \u212A I\u0130 \uFEFF ';
  const p = peerLocator('T\u212A ', s, [[s, s]]);
  assert.deepStrictEqual(p, { kind: 'peer', transport: 'T\u212A ', designator: s, hints: [[s, s]] });
  assert.deepStrictEqual(parseUri(formatUri(p)), p);
  assert.deepStrictEqual(peerFromSyrup(peerToSyrup(p)), p);
  assert.deepStrictEqual(sturdyRef(p, hex('0102')), { kind: 'sturdyref', peer: p, swissNum: hex('0102') });
});

// ---------- Returned values ----------

test('LOC-TYPE-1: every returned PeerLocator is a new frozen object, never === an argument', () => {
  const a = peerLocator('tcp', 'd');
  const b = peerLocator('tcp', 'd');
  assert.notEqual(a, b);
  assertPeerShape(a, 'peerLocator');
  const r = sturdyRef(a, hex('00'));
  assert.notEqual(r.peer, a);
  assertPeerShape(r.peer, 'sturdyRef.peer');
  assert.notEqual(parseUri('ocapn://d.tcp'), parseUri('ocapn://d.tcp'));
  const v = peerToSyrup(a);
  assert.notEqual(peerFromSyrup(v), peerFromSyrup(v));
  const s = sturdyRefToSyrup(r);
  const r1 = sturdyRefFromSyrup(s);
  const r2 = sturdyRefFromSyrup(s);
  assert.notEqual(r1.peer, r2.peer);
  assertPeerShape(r1.peer, 'sturdyRefFromSyrup.peer');
});

test('LOC-TYPE-2: returned SturdyRefs are new frozen objects whose swissNum is a plain, owned, unfrozen, unshared Uint8Array', () => {
  const backing = hex('aabbccddeeff');
  const arg = backing.subarray(1, 4);
  const r = sturdyRef(peerLocator('tcp', 'd'), arg);
  assertRefShape(r, 'sturdyRef');
  assert.equal(toHex(r.swissNum), 'bbccdd');
  backing.fill(0);
  assert.equal(toHex(r.swissNum), 'bbccdd', 'mutating the argument does not change the result');
  r.swissNum[0] = 1;
  assert.equal(toHex(r.swissNum), '01ccdd', 'the result is mutable');
  assert.equal(toHex(backing), '000000000000', 'mutating the result does not change the argument');
  const again = sturdyRef(r.peer, r.swissNum);
  assert.notEqual(again, r);
  assert.notEqual(again.swissNum, r.swissNum);
  assert.notEqual(again.swissNum.buffer, r.swissNum.buffer);
  // decoded inputs: the result shares no memory with the Syrup value
  const v = record(symbol('ocapn-sturdyref'), [P, hex('0102')]);
  const d = sturdyRefFromSyrup(v);
  assertRefShape(d, 'sturdyRefFromSyrup');
  const f1 = v.fields[1];
  assert.ok(f1 instanceof Uint8Array);
  assert.notEqual(d.swissNum.buffer, f1.buffer);
  f1[0] = 9;
  assert.equal(toHex(d.swissNum), '0102');
  // parsed
  const pr = parseUri('ocapn://d.tcp/s/');
  assert.ok(pr.kind === 'sturdyref');
  assertRefShape(pr, 'parseUri');
  // an empty swiss number is still not frozen
  assert.ok(!Object.isFrozen(sturdyRef(peerLocator('t', 'd'), new Uint8Array(0)).swissNum));
});

test('LOC-TYPE-3: returned hints are false or frozen arrays of frozen [key, value] pairs, in key order, never === an argument part', () => {
  const entries: HintEntry[] = [['b', '1'], ['a', '2']];
  const p = peerLocator('tcp', 'd', entries);
  assertPeerShape(p, 'peerLocator');
  assert.notEqual(p.hints, entries);
  const frozenNormal = peerLocator('tcp', 'd', [['a', '1']]);
  const p2 = peerLocator('tcp', 'd', frozenNormal.hints);
  assert.notEqual(p2.hints, frozenNormal.hints);
  if (p2.hints === false || frozenNormal.hints === false) assert.fail('hints');
  assert.notEqual(p2.hints[0], frozenNormal.hints[0]);
  const q = sturdyRef(frozenNormal, new Uint8Array(0));
  assert.notEqual(q.peer.hints, frozenNormal.hints);
  assert.equal(peerLocator('t', 'd').hints, false);
  assert.ok(Object.isFrozen(peerLocator('t', 'd', []).hints));
  assertPeerShape(peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['z', '1'], ['y', '2']])])), 'fromSyrup');
  assertLocatorShape(parseUri('ocapn://d.t?z=1&y=2'), 'parseUri');
});

// ---------- Field validation ----------

test('LOC-VAL-1: transports: well-formed, no ".", at most 64 UTF-8 bytes; every other code point allowed, case kept', () => {
  for (const t of ['', 'TCP', 'tcp ', ' ', '/', '%', '+', '\u0000', 'a/b?c#d', '\u00e9', '\u{1F600}', '@:[]', 't'.repeat(64), '\u00e9'.repeat(32), '%2E']) {
    assert.equal(peerLocator(t, 'd').transport, t);
  }
  for (const t of ['.', 'a.', '.a', 'a.b', '\uD800', '\uDFFF', 'a\uDC00', 't'.repeat(65), '\u00e9'.repeat(32) + 'a', '\uFF61'.repeat(22)]) {
    throwsCode(L, () => peerLocator(t, 'd'), 'BAD_TRANSPORT', JSON.stringify(t));
  }
});

test('LOC-VAL-2: designators: well-formed, at most 1024 UTF-8 bytes; every code point allowed in any position', () => {
  for (const d of ['', '.', '/', '%', ' ', '\u0000', '\uFEFF', '\uFEFFx', 'x\uFEFF', 'D', 'a.b.c', '\u{10FFFF}', 'a'.repeat(1024), '\u00f6'.repeat(512)]) {
    assert.equal(peerLocator('t', d).designator, d);
  }
  for (const d of ['\uD800', 'a\uDBFF', '\uDC00a', 'a'.repeat(1025), '\u{1F600}'.repeat(256) + 'a']) {
    throwsCode(L, () => peerLocator('t', d), 'BAD_DESIGNATOR', JSON.stringify(d).slice(0, 40));
  }
});

test('LOC-VAL-3: hint keys: well-formed, at most 64 UTF-8 bytes; the empty key is valid', () => {
  for (const k of ['', '.', '=', '&', '+', ' ', '\u0000', 'k'.repeat(64), '\u00e9'.repeat(32)]) {
    assert.deepStrictEqual(peerLocator('t', 'd', [[k, 'v']]).hints, [[k, 'v']]);
  }
  for (const k of ['\uD800', '\uDC00', 'k'.repeat(65), '\u00e9'.repeat(32) + 'a']) {
    throwsCode(L, () => peerLocator('t', 'd', [[k, 'v']]), 'BAD_HINT');
  }
});

test('LOC-VAL-4: hint values: well-formed, at most 1024 UTF-8 bytes; the empty value is valid', () => {
  for (const v of ['', '\uFEFF', 'v'.repeat(1024), '\u00e9'.repeat(512)]) {
    assert.deepStrictEqual(peerLocator('t', 'd', [['k', v]]).hints, [['k', v]]);
  }
  for (const v of ['\uD800', 'x\uDFFF', 'v'.repeat(1025), '\u00e9'.repeat(512) + 'a']) {
    throwsCode(L, () => peerLocator('t', 'd', [['k', v]]), 'BAD_HINT');
  }
});

test('LOC-VAL-5: hints: count before entries; entries in given order; key, then value, then duplicate', () => {
  const many = (n: number): HintEntry[] => Array.from({ length: n }, (_, i): HintEntry => ['k' + i, 'v']);
  throwsCode(L, () => peerLocator('t', 'd', [['\uD800', ''], ['a', '1'], ['a', '2'], ...many(30)]), 'TOO_MANY_HINTS');
  throwsCode(L, () => peerLocator('t', 'd', [['a', '1'], ['a', '2'], ['\uD800', '']]), 'DUPLICATE_HINT');
  throwsCode(L, () => peerLocator('t', 'd', [['\uD800', ''], ['a', '1'], ['a', '2']]), 'BAD_HINT');
  // the value is checked before the duplicate check of the same entry
  throwsCode(L, () => peerLocator('t', 'd', [['a', '1'], ['a', 'v'.repeat(1025)]]), 'BAD_HINT');
  throwsCode(L, () => peerLocator('t', 'd', [['a', '1'], ['a', '\uDC00']]), 'BAD_HINT');
  // duplicates are by ===, so differently normalised keys are distinct
  assert.equal(nh(peerLocator('t', 'd', [['\u00e9', '1'], ['e\u0301', '2']]).hints), 2);
  throwsCode(L, () => peerLocator('t', 'd', [['', '1'], ['', '2']]), 'DUPLICATE_HINT');
  assert.deepStrictEqual(peerLocator('t', 'd', []).hints, []);
  assert.equal(peerLocator('t', 'd', false).hints, false);
  assert.equal(nh(peerLocator('t', 'd', many(32)).hints), 32);
  throwsCode(L, () => formatUri(lit('t', 'd', many(33))), 'TOO_MANY_HINTS');
});

test('LOC-VAL-6: swiss numbers: at most 1024 bytes, any byte values, empty allowed', () => {
  const all = new Uint8Array(256).map((_, i) => i);
  assert.equal(toHex(sturdyRef(peerLocator('t', 'd'), all).swissNum), toHex(all));
  sturdyRef(peerLocator('t', 'd'), new Uint8Array(1024).fill(255));
  throwsCode(L, () => sturdyRef(peerLocator('t', 'd'), new Uint8Array(1025)), 'BAD_SWISS');
  const big = new Uint8Array(4000);
  sturdyRef(peerLocator('t', 'd'), big.subarray(100, 1124));
  throwsCode(L, () => sturdyRef(peerLocator('t', 'd'), big.subarray(100, 1125)), 'BAD_SWISS');
  throwsCode(L, () => formatUri({ kind: 'sturdyref', peer: lit('t', 'd'), swissNum: Buffer.alloc(1025) }), 'BAD_SWISS');
});

test('LOC-VAL-7: check order transport, designator, hints; then swiss for a sturdyref', () => {
  const bad = { t: 'a.b', d: '\uD800', h: [['k'.repeat(65), '']] satisfies HintEntry[] };
  throwsCode(L, () => formatUri(lit(bad.t, bad.d, bad.h)), 'BAD_TRANSPORT');
  throwsCode(L, () => formatUri(lit('t', bad.d, bad.h)), 'BAD_DESIGNATOR');
  throwsCode(L, () => formatUri(lit('t', 'd', bad.h)), 'BAD_HINT');
  const sw = new Uint8Array(1025);
  throwsCode(L, () => formatUri({ kind: 'sturdyref', peer: lit('t', 'd', bad.h), swissNum: sw }), 'BAD_HINT');
  throwsCode(L, () => sturdyRefToSyrup({ kind: 'sturdyref', peer: lit('t', bad.d), swissNum: sw }), 'BAD_DESIGNATOR');
  throwsCode(L, () => sturdyRef(lit('t', 'd', [['a', '1'], ['a', '1']]), sw), 'DUPLICATE_HINT');
  throwsCode(L, () => locatorToSyrup({ kind: 'sturdyref', peer: lit('t', 'd'), swissNum: sw }), 'BAD_SWISS');
});

test('LOC-VAL-8: every typed entry point validates its locator arguments by the same rules', () => {
  const cases: [PeerLocator, LocatorErrorCode][] = [
    [lit('a.b', 'd'), 'BAD_TRANSPORT'],
    [lit('t', '\uDC00'), 'BAD_DESIGNATOR'],
    [lit('t', 'd', [['k', '\uD800']]), 'BAD_HINT'],
    [lit('t', 'd', [['k', '1'], ['k', '2']]), 'DUPLICATE_HINT'],
    [lit('t', 'd', Array.from({ length: 33 }, (_, i): HintEntry => ['k' + i, ''])), 'TOO_MANY_HINTS'],
  ];
  const good = lit('t', 'd');
  for (const [p, c] of cases) {
    const r: SturdyRef = { kind: 'sturdyref', peer: p, swissNum: new Uint8Array(1) };
    throwsCode(L, () => sturdyRef(p, new Uint8Array(1)), c, 'sturdyRef');
    throwsCode(L, () => peerToSyrup(p), c, 'peerToSyrup');
    throwsCode(L, () => sturdyRefToSyrup(r), c, 'sturdyRefToSyrup');
    throwsCode(L, () => locatorToSyrup(p), c, 'locatorToSyrup peer');
    throwsCode(L, () => locatorToSyrup(r), c, 'locatorToSyrup ref');
    throwsCode(L, () => formatUri(p), c, 'formatUri peer');
    throwsCode(L, () => formatUri(r), c, 'formatUri ref');
    throwsCode(L, () => samePeer(p, good), c, 'samePeer a');
    throwsCode(L, () => samePeer(good, p), c, 'samePeer b');
    throwsCode(L, () => peerKey(p), c, 'peerKey');
  }
  // samePeer validates a fully (including hints) before b
  throwsCode(L, () => samePeer(lit('t', 'd', [['a', ''], ['a', '']]), lit('a.b', 'd')), 'DUPLICATE_HINT');
  throwsCode(L, () => samePeer(lit('t', 'd'), lit('a.b', '\uD800')), 'BAD_TRANSPORT');
  // accepts unfrozen objects with hints in any order and computes from the normal form
  const unfrozen: PeerLocator = { kind: 'peer', transport: 'tcp', designator: 'd', hints: [['b', '1'], ['a', '2']] };
  assert.equal(formatUri(unfrozen), 'ocapn://d.tcp?a=2&b=1');
  assert.deepStrictEqual(peerToSyrup(unfrozen), record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['a', '2'], ['b', '1']])]));
  assert.deepStrictEqual(sturdyRef(unfrozen, new Uint8Array(0)).peer.hints, [['a', '2'], ['b', '1']]);
  // kind decides peer vs sturdyref
  assert.equal(formatUri({ kind: 'sturdyref', peer: unfrozen, swissNum: hex('00') }), 'ocapn://d.tcp/s/AA?a=2&b=1');
  assert.ok(isRecord(locatorToSyrup({ kind: 'sturdyref', peer: unfrozen, swissNum: hex('00') })));
});

test('LOC-VAL-8, LOC-CTOR-1: no function mutates its arguments, and frozen arguments are accepted', () => {
  const deepFreeze = (p: PeerLocator): PeerLocator => {
    if (p.hints !== false) {
      for (const e of p.hints) Object.freeze(e);
      Object.freeze(p.hints);
    }
    return Object.freeze(p);
  };
  const mk = (): PeerLocator => ({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['z', '1'], ['a', '2'], ['m', '3']] });
  const snapshot = JSON.stringify(mk());
  const calls: ((p: PeerLocator) => unknown)[] = [
    (p) => peerLocator(p.transport, p.designator, p.hints), (p) => sturdyRef(p, hex('01')), peerToSyrup, (p) => locatorToSyrup(p),
    (p) => sturdyRefToSyrup({ kind: 'sturdyref', peer: p, swissNum: hex('01') }), (p) => formatUri(p),
    (p) => formatUri({ kind: 'sturdyref', peer: p, swissNum: hex('01') }), (p) => samePeer(p, p), peerKey,
  ];
  for (const f of calls) {
    const p = mk();
    f(p);
    assert.equal(JSON.stringify(p), snapshot, 'argument unchanged');
    f(deepFreeze(mk()));
  }
  const sw = hex('0102');
  sturdyRef(peerLocator('t', 'd'), sw);
  sturdyRefToSyrup({ kind: 'sturdyref', peer: peerLocator('t', 'd'), swissNum: sw });
  assert.equal(toHex(sw), '0102');
  const v = record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['z', '1'], ['a', '2']])]);
  const before = encode(v);
  peerFromSyrup(v);
  assert.equal(toHex(encode(v)), toHex(before));
  const sv = v.fields[2];
  assert.ok(sv !== undefined && isStruct(sv));
  assert.deepStrictEqual(sv.entries, [['z', '1'], ['a', '2']], 'struct entry order unchanged');
});

// ---------- Construction ----------

test('LOC-CTOR-1: peerLocator treats omitted or undefined hints as false and returns the normal form', () => {
  assert.deepStrictEqual(peerLocator('t', 'd'), { kind: 'peer', transport: 't', designator: 'd', hints: false });
  assert.deepStrictEqual(peerLocator('t', 'd', undefined), { kind: 'peer', transport: 't', designator: 'd', hints: false });
  assert.deepStrictEqual(peerLocator('t', 'd', []), { kind: 'peer', transport: 't', designator: 'd', hints: [] });
  assert.deepStrictEqual(peerLocator('t', 'd', [['b', '1'], ['a', '2']]), { kind: 'peer', transport: 't', designator: 'd', hints: [['a', '2'], ['b', '1']] });
});

test('LOC-CTOR-2: the documented permutation example, and every function on permuted hints', () => {
  assert.deepStrictEqual(peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]), peerLocator('tcp', 'd', [['a', '2'], ['b', '1']]));
  const a = lit('tcp', 'd', [['b', '1'], ['a', '2'], ['\u{1F600}', 'x'], ['\uFF61', 'y']]);
  const b = lit('tcp', 'd', [['\uFF61', 'y'], ['a', '2'], ['\u{1F600}', 'x'], ['b', '1']]);
  assert.equal(formatUri(a), formatUri(b));
  assert.equal(toHex(encode(peerToSyrup(a))), toHex(encode(peerToSyrup(b))));
  assert.deepStrictEqual(peerToSyrup(a), peerToSyrup(b));
  assert.equal(peerKey(a), peerKey(b));
  assert.deepStrictEqual(sturdyRef(a, hex('01')), sturdyRef(b, hex('01')));
  assert.deepStrictEqual(peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['b', '1'], ['a', '2']])])),
    peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['a', '2'], ['b', '1']])])));
  assert.deepStrictEqual(parseUri('ocapn://d.t?b=1&a=2'), parseUri('ocapn://d.t?a=2&b=1'));
});

test('LOC-CTOR-3: sturdyRef copies exactly the view; accepts a Buffer and returns a plain copy; validates peer then swiss', () => {
  const buf = Buffer.from([1, 2, 3, 4, 5]); // pooled: non-zero byteOffset in a shared ArrayBuffer
  const r = sturdyRef(peerLocator('t', 'd'), buf.subarray(1, 4));
  assert.equal(toHex(r.swissNum), '020304');
  assertBytesOwned(r.swissNum, 'from Buffer');
  assert.ok(!Buffer.isBuffer(r.swissNum));
  const p = peerLocator('t', 'd');
  assert.notEqual(sturdyRef(p, new Uint8Array(0)).peer, p);
  throwsCode(L, () => sturdyRef(lit('t', 'd', [['k'.repeat(65), '']]), new Uint8Array(1025)), 'BAD_HINT');
  const toS = sturdyRefToSyrup({ kind: 'sturdyref', peer: p, swissNum: buf.subarray(2, 5) }).fields[1];
  assert.ok(toS instanceof Uint8Array);
  assertBytesOwned(toS, 'sturdyRefToSyrup from Buffer');
  assert.equal(toHex(toS), '030405');
  const fromBuf = sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, buf.subarray(0, 2)]));
  assertBytesOwned(fromBuf.swissNum, 'sturdyRefFromSyrup from Buffer');
  assert.equal(toHex(fromBuf.swissNum), '0102');
});

// ---------- Syrup form ----------

test('LOC-SYR-1: peerToSyrup builds the record with the syrup helpers: registered symbols, struct entries in key order', () => {
  const v = peerToSyrup(lit('t\u00e9', 'd', [['b', '1'], ['aa', '2'], ['\u{1F600}', '3'], ['\uFF61', '4']]));
  assert.ok(isRecord(v));
  assert.equal(v.label, Symbol.for('ocapn-peer'));
  assert.equal(v.fields.length, 3);
  assert.equal(v.fields[0], Symbol.for('t\u00e9'));
  assert.equal(v.fields[1], 'd');
  const h = v.fields[2];
  assert.ok(h !== undefined && isStruct(h));
  assert.deepStrictEqual(h.entries, [['aa', '2'], ['b', '1'], ['\uFF61', '4'], ['\u{1F600}', '3']]);
  assert.equal(peerToSyrup(lit('t', 'd')).fields[2], false);
  const e = peerToSyrup(lit('t', 'd', [])).fields[2];
  assert.ok(e !== undefined && isStruct(e) && e.entries.length === 0);
  assert.equal(toHex(encode(peerToSyrup(lit('t', 'd', [])))).slice(-6), '7b7d3e');
  assert.equal(toHex(encode(peerToSyrup(lit('t', 'd')))).slice(-4), '663e');
  assert.equal(peerToSyrup(lit('', '')).fields[0], Symbol.for(''));
});

test('LOC-SYR-2: sturdyRefToSyrup nests peerToSyrup and a fresh plain byte array; locatorToSyrup dispatches on kind', () => {
  const backing = hex('00112233');
  const r: SturdyRef = { kind: 'sturdyref', peer: lit('t', 'd', [['b', ''], ['a', '']]), swissNum: backing.subarray(1, 3) };
  const v = sturdyRefToSyrup(r);
  assert.equal(v.label, Symbol.for('ocapn-sturdyref'));
  assert.equal(v.fields.length, 2);
  assert.deepStrictEqual(v.fields[0], peerToSyrup(r.peer));
  const s = v.fields[1];
  assert.ok(s instanceof Uint8Array);
  assertBytesOwned(s, 'S');
  assert.notEqual(s.buffer, backing.buffer);
  backing.fill(7);
  assert.equal(toHex(s), '1122');
  assert.notEqual(sturdyRefToSyrup(r).fields[1], sturdyRefToSyrup(r).fields[1]);
  assert.deepStrictEqual(locatorToSyrup(r), sturdyRefToSyrup(r));
  assert.deepStrictEqual(locatorToSyrup(r.peer), peerToSyrup(r.peer));
});

test('LOC-SYR-3: exact bytes of a peer and a sturdyref, including canonical struct order and multibyte lengths', () => {
  const p = lit('t\u00e9', '\u00e9', [['bb', '1'], ['c', '\u00e9'], ['a', '']]);
  // <10'ocapn-peer 3't\u00e9 2"\u00e9 {1"a0" 1"c2"\u00e9 2"bb1"1}>
  const want = "<10'ocapn-peer3'té2\"é{1\"a0\"1\"c2\"é2\"bb1\"1}>";
  assert.equal(toHex(encode(peerToSyrup(p))), Buffer.from(want, 'utf8').toString('hex'));
  const r = { kind: 'sturdyref' as const, peer: lit('', ''), swissNum: hex('3e3c') };
  assert.equal(toHex(encode(sturdyRefToSyrup(r))), Buffer.from("<15'ocapn-sturdyref<10'ocapn-peer0'0\"f>2:", 'latin1').toString('hex') + '3e3c3e');
});

test('LOC-SYR-4: peerFromSyrup check order and outcomes beyond the vectors', () => {
  const pr = (fields: SyrupValue[], label: SyrupValue = symbol('ocapn-peer')): SyrupValue => record(label, fields);
  const c = (v: SyrupValue, want: LocatorErrorCode): void => throwsCode(L, () => peerFromSyrup(v), want);
  c(5n, 'NOT_RECORD');
  c(struct([]), 'NOT_RECORD');
  c(symbol('ocapn-peer'), 'NOT_RECORD');
  c(pr([1n], symbol('nope')), 'WRONG_LABEL');
  c(pr([symbol('tcp'), 'd', false], symbol('ocapn-peer ')), 'WRONG_LABEL');
  c(pr([symbol('tcp'), 'd', false], symbol('OCAPN-PEER')), 'WRONG_LABEL');
  c(pr(['tcp']), 'WRONG_ARITY');
  c(pr([1n, 2n, 3n]), 'BAD_FIELD_TYPE');
  c(pr([symbol('a.b'), 5n, 5n]), 'BAD_TRANSPORT');
  c(pr([symbol('tcp'), 5n, 5n]), 'BAD_FIELD_TYPE');
  c(pr([symbol('tcp'), '\uD800', 5n]), 'BAD_DESIGNATOR');
  c(pr([symbol('tcp'), 'a'.repeat(1025), false]), 'BAD_DESIGNATOR');
  c(pr([symbol('tcp'), 'd', 5n]), 'BAD_FIELD_TYPE');
  c(pr([symbol('tcp'), 'd', 0n]), 'BAD_FIELD_TYPE');
  c(pr([symbol('tcp'), 'd', '']), 'BAD_FIELD_TYPE');
  c(pr([symbol('tcp'), 'd', new Uint8Array(0)]), 'BAD_FIELD_TYPE');
  c(pr([symbol('tcp'), 'd', symbol('false')]), 'BAD_FIELD_TYPE');
  // struct: count first, then entries in `entries` order: key, value, duplicate
  c(pr([symbol('tcp'), 'd', struct(Array.from({ length: 33 }, () => ['a', 'b'] as const))]), 'TOO_MANY_HINTS');
  c(pr([symbol('tcp'), 'd', struct([['a', '1'], ['a', 5n]])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['a', '1'], ['a', '2'], [5n, '1']])]), 'DUPLICATE_HINT');
  c(pr([symbol('tcp'), 'd', struct([[5n, '1'], ['a', '1'], ['a', '2']])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['k'.repeat(65), '1']])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['k', 'v'.repeat(1025)]])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['\uDC00', 'v']])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['k', '\uDC00']])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([[hex('6b'), 'v']])]), 'BAD_HINT');
  c(pr([symbol('tcp'), 'd', struct([['k', symbol('v')]])]), 'BAD_HINT');
  // successes
  assert.deepStrictEqual(peerFromSyrup(pr([symbol(''), '', struct([])])), { kind: 'peer', transport: '', designator: '', hints: [] });
  assert.equal(nh(peerFromSyrup(pr([symbol('t'), 'd', struct(Array.from({ length: 32 }, (_, i) => ['k' + String(i).padStart(2, '0'), ''] as const))])).hints), 32);
  assert.deepStrictEqual(peerFromSyrup(pr([symbol('t'), 'd', struct([['', '']])])).hints, [['', '']]);
});

test('LOC-SYR-5: arity is exact and strings are not accepted in place of bytes or records', () => {
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false, struct([])])), 'WRONG_ARITY');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, hex('00'), hex('00')])), 'WRONG_ARITY');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, 'AA'])), 'BAD_FIELD_TYPE');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), ['ocapn://d.tcp/s/AA', hex('00')])), 'NOT_RECORD');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [])), 'WRONG_ARITY');
});

test('LOC-SYR-6: sturdyRefFromSyrup check order; inner peer errors propagate unchanged', () => {
  const sr = (fields: SyrupValue[], label: SyrupValue = symbol('ocapn-sturdyref')): SyrupValue => record(label, fields);
  const c = (v: SyrupValue, want: LocatorErrorCode): void => throwsCode(L, () => sturdyRefFromSyrup(v), want);
  c([P, hex('00')], 'NOT_RECORD');
  c(sr([P, hex('00')], 'ocapn-sturdyref'), 'WRONG_LABEL');
  c(sr([P, hex('00')], Symbol('ocapn-sturdyref')), 'WRONG_LABEL');
  c(sr([P, hex('00')], symbol('ocapn-peer')), 'WRONG_LABEL');
  c(sr([5n, 5n, 5n], symbol('ocapn-peer')), 'WRONG_LABEL');
  c(sr([5n, 5n, 5n]), 'WRONG_ARITY');
  c(sr([5n, 5n]), 'NOT_RECORD');
  c(sr([record(symbol('ocapn-peer'), [symbol('t'), 'd']), 5n]), 'WRONG_ARITY');
  c(sr([record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['a', ''], ['a', '']])]), 5n]), 'DUPLICATE_HINT');
  c(sr([record(symbol('ocapn-peer'), [symbol('t'), 'd', true]), new Uint8Array(1025)]), 'BAD_FIELD_TYPE');
  c(sr([P, 5n]), 'BAD_FIELD_TYPE');
  c(sr([P, [0n]]), 'BAD_FIELD_TYPE');
  c(sr([P, false]), 'BAD_FIELD_TYPE');
  c(sr([P, new Uint8Array(1025)]), 'BAD_SWISS');
  const ok = sturdyRefFromSyrup(sr([record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['b', '1'], ['a', '2']])]), new Uint8Array(1024)]));
  assertRefShape(ok, 'ok');
  assert.deepStrictEqual(ok, { kind: 'sturdyref', peer: { kind: 'peer', transport: 't', designator: 'd', hints: [['a', '2'], ['b', '1']] }, swissNum: new Uint8Array(1024) });
  assert.deepStrictEqual(sturdyRefFromSyrup(sr([P, new Uint8Array(0)])).swissNum, new Uint8Array(0));
});

test('LOC-SYR-7: there is no locatorFromSyrup export', () => {
  assert.ok(!Object.keys(Impl).includes('locatorFromSyrup'));
});

// ---------- URI formatting ----------

test('LOC-URIF-1: percent-encoding keeps exactly the unreserved bytes and writes upper-case hex', () => {
  assert.equal(formatUri(peerLocator('t', "AZaz09-._~!*'()")), "ocapn://AZaz09-._~%21%2A%27%28%29.t");
  assert.equal(formatUri(peerLocator('t', '\u00ff\u0000\u007f ')), 'ocapn://%C3%BF%00%7F%20.t');
  assert.equal(formatUri(peerLocator('\u{1F600}', 'd', [['\uFEFF', '\u{1F600}']])), 'ocapn://d.%F0%9F%98%80?%EF%BB%BF=%F0%9F%98%80');
});

test('LOC-URIF-2: peer URI = scheme, PE(designator), ".", PE(transport), Q(hints)', () => {
  assert.equal(formatUri(peerLocator('a%b', 'x.y')), 'ocapn://x.y.a%25b');
  assert.equal(formatUri(peerLocator('t', 'd', [])), 'ocapn://d.t?');
  assert.equal(formatUri(peerLocator('t', 'd', [['z', ''], ['a', 'b c'], ['=', '&']])), 'ocapn://d.t?%3D=%26&a=b%20c&z=');
  assert.equal(formatUri(peerLocator('t', 'd', [['+', '+']])), 'ocapn://d.t?%2B=%2B');
});

test('LOC-URIF-3: sturdyref URI puts /s/B64U(swiss) after the authority and before the query', () => {
  assert.equal(formatUri(sturdyRef(peerLocator('t', 'd', [['b', '2'], ['a', '1']]), hex('fbff'))), 'ocapn://d.t/s/-_8?a=1&b=2');
  assert.equal(formatUri(sturdyRef(peerLocator('t', 'd', []), hex('ffffff'))), 'ocapn://d.t/s/____?');
  assert.equal(formatUri(sturdyRef(peerLocator('', ''), new Uint8Array(0))), 'ocapn://./s/');
});

test('LOC-URIF-4: alphabet and length bound of formatUri, at the limits', () => {
  const MAXH = Array.from({ length: 32 }, (_, i): HintEntry => [String.fromCharCode(i + 1) + '\u0000'.repeat(63), '\u0000'.repeat(1024)]);
  const u = formatUri(sturdyRef(peerLocator('\u0000'.repeat(64), '\u0000'.repeat(1024), MAXH), new Uint8Array(1024)));
  assert.equal(u.length, 109154);
  assert.ok(/^[A-Za-z0-9\-._~:/?=&%]*$/.test(u));
  const v = formatUri(sturdyRef(peerLocator('\u{10FFFF}'.repeat(16), '\u{10FFFF}'.repeat(256), MAXH.map(([k, x]): HintEntry => [k.slice(0, 1) + '\u{10FFFF}'.repeat(15) + '\u0000'.repeat(3), x])), new Uint8Array(1024).fill(255)));
  assert.ok(v.length <= 109154);
  assert.ok(/^[A-Za-z0-9\-._~:/?=&%]*$/.test(v));
  assert.ok(!/%(?![0-9A-F]{2})/.test(v) && !/%(?![0-9A-F]{2})/.test(u), 'every hex digit upper-case');
  assert.ok(!formatUri(peerLocator('t', 'd', [['k', 'a+b']])).includes('+'));
  assert.ok(!formatUri(peerLocator('t', 'd#', [['#', '#']])).includes('#'));
});

test('LOC-URIF-5: B64U for 0, 1, 2 and 3 byte groups, alphabet order and zero unused bits', () => {
  const f = (h: string): string => formatUri(sturdyRef(peerLocator('t', 'd'), hex(h))).slice('ocapn://d.t/s/'.length);
  assert.equal(f(''), '');
  assert.equal(f('00'), 'AA');
  assert.equal(f('ff'), '_w');
  assert.equal(f('0000'), 'AAA');
  assert.equal(f('ffff'), '__8');
  assert.equal(f('000000'), 'AAAA');
  assert.equal(f('00108310518720928b30d38f41149351559761969b71d79f8218a39259a7a29aabb2dbafc31cb3d35db7e39ebbf3dfbf'),
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_');
  assert.equal(f('666f6f626172'), 'Zm9vYmFy');
  assert.equal(f('666f6f6261'), 'Zm9vYmE');
  assert.equal(f('666f6f62'), 'Zm9vYg');
});

// ---------- URI parsing ----------

test('LOC-URIP-1: URI_TOO_LONG is decided on length alone, before any character is examined', () => {
  code('x'.repeat(131073), 'URI_TOO_LONG');
  code('ocapn://' + '#'.repeat(131065), 'URI_TOO_LONG');
  code('\uD800'.repeat(200000), 'URI_TOO_LONG');
  code('x'.repeat(131072), 'BAD_SCHEME');
  code('ocapn://' + '#'.repeat(131064), 'FRAGMENT');
});

test('LOC-URIP-2: the scheme is ocapn:// with only A-Z folded', () => {
  for (const s of ['ocapn://', 'OCAPN://', 'oCaPn://', 'OcApN://', 'ocapN://']) parsesTo(s + 'd.t', peerLocator('t', 'd'));
  for (const u of ['ocapn:/', 'ocapn:\\\\d.t', 'ocapn//:d.t', 'ocapn: //d.t', '\tocapn://d.t', '\uFEFFocapn://d.t', 'ocapn\u212A://d.t',
    'oc\u0430pn://d.t', 'ocapn\uFF1A//d.t', 'ocapm://d.t', 'xocapn://d.t', 'ocapn+s://d.t', 'ocap://d.t', '']) {
    code(u, 'BAD_SCHEME');
  }
});

test('LOC-URIP-3: any # in the rest is FRAGMENT, wherever it is', () => {
  for (const u of ['ocapn://#', 'ocapn://d.t#', 'ocapn://d#.t', 'ocapn://d.t/s/#AA', 'ocapn://d.t?#', 'ocapn://d.t?k=v&#=1', 'ocapn://\u00e9#', 'ocapn://%#']) {
    code(u, 'FRAGMENT');
  }
  parsesTo('ocapn://d%23.t?k=%23', peerLocator('t', 'd#', [['k', '#']]));
});

test('LOC-URIP-4: the first ? splits off the query; the first / starts the path', () => {
  parsesTo('ocapn://d.t?k=a?b', peerLocator('t', 'd', [['k', 'a?b']]));
  parsesTo('ocapn://d.t??=?', peerLocator('t', 'd', [['?', '?']]));
  parsesTo('ocapn://d.t?k=/s/AA', peerLocator('t', 'd', [['k', '/s/AA']]));
  parsesTo('ocapn://d.t/s/AA?k=/', sturdyRef(peerLocator('t', 'd', [['k', '/']]), hex('00')));
  parsesTo('ocapn://d.t?k=v/s/AA', peerLocator('t', 'd', [['k', 'v/s/AA']]));
  parsesTo('ocapn://d.t/s/?', sturdyRef(peerLocator('t', 'd', []), new Uint8Array(0)));
});

test('LOC-URIP-5: authority characters are U, SD or %; everything else is BAD_CHAR', () => {
  const allowed = /^[A-Za-z0-9\-._~!$&'()*+,;=%]$/;
  for (let c = 0; c < 0x80; c++) {
    const ch = String.fromCharCode(c);
    if (ch === '#' || ch === '?' || ch === '/' || ch === '%') continue;
    const u = `ocapn://a${ch}b.t`;
    if (allowed.test(ch)) assert.equal(parseUri(u).kind, 'peer', u);
    else code(u, 'BAD_CHAR');
  }
  for (const ch of ['\u0080', '\u00e9', '\uFEFF', '\uD800', '\uDC00', '\u{1F600}', '\uFF0E', '\u3002']) code(`ocapn://a${ch}b.t`, 'BAD_CHAR');
  code('ocapn://a.t\u00e9', 'BAD_CHAR');
  code('ocapn://a.t ', 'BAD_CHAR');
  code('ocapn://a.t\n', 'BAD_CHAR');
});

test('LOC-URIP-6: the authority splits at its last raw "."; no "." is MISSING_SEPARATOR', () => {
  parsesTo('ocapn://a.b.c', peerLocator('c', 'a.b'));
  parsesTo('ocapn://...', peerLocator('', '..'));
  parsesTo('ocapn://..', peerLocator('', '.'));
  parsesTo('ocapn://a%2Eb.c', peerLocator('c', 'a.b'));
  code('ocapn://a%2Eb', 'MISSING_SEPARATOR');
  code('ocapn://a%2Eb/s/AA', 'MISSING_SEPARATOR');
  code('ocapn://ab?x.y=1', 'MISSING_SEPARATOR');
  code('ocapn://ab/x.y', 'MISSING_SEPARATOR');
});

test('LOC-URIP-7: the transport is UD(PD(Traw, false)) validated by LOC-VAL-1', () => {
  parsesTo('ocapn://d.a+b', peerLocator('a+b', 'd'));
  parsesTo('ocapn://d.%41', peerLocator('A', 'd'));
  parsesTo('ocapn://d.%2f', peerLocator('/', 'd'));
  parsesTo('ocapn://d.%00', peerLocator('\u0000', 'd'));
  code('ocapn://d.%2e', 'BAD_TRANSPORT');
  code('ocapn://d.%E2%82', 'BAD_UTF8');
  code('ocapn://d.%E2%8', 'BAD_PERCENT');
  code('ocapn://d.' + '%C3%A9'.repeat(32) + '%41', 'BAD_TRANSPORT');
});

test('LOC-URIP-8: PD: two hex digits of either case; a bad or truncated escape is BAD_PERCENT; + is a space only in the query', () => {
  parsesTo('ocapn://%4a%4A.t', peerLocator('t', 'JJ'));
  parsesTo('ocapn://a+b.t', peerLocator('t', 'a+b'));
  parsesTo('ocapn://d.t?a+b=c+d', peerLocator('t', 'd', [['a b', 'c d']]));
  parsesTo('ocapn://d.t?a%2Bb=c%2bd', peerLocator('t', 'd', [['a+b', 'c+d']]));
  parsesTo('ocapn://%25%32%35.t', peerLocator('t', '%25'));
  for (const u of ['ocapn://%.t', 'ocapn://%4.t', 'ocapn://%g0.t', 'ocapn://%0g.t', 'ocapn://%%41.t', 'ocapn://d.t%', 'ocapn://d.t%4',
    'ocapn://d.t?k=%', 'ocapn://d.t?k=%4', 'ocapn://d.t?%=v', 'ocapn://d.t?k=%+1']) {
    code(u, 'BAD_PERCENT');
  }
});

test('LOC-URIP-9: UD is strict RFC 3629 UTF-8 and keeps a leading BOM', () => {
  parsesTo('ocapn://%EF%BB%BF.t', peerLocator('t', '\uFEFF'));
  parsesTo('ocapn://%EF%BB%BF%EF%BB%BF.t', peerLocator('t', '\uFEFF\uFEFF'));
  parsesTo('ocapn://d.t?%EF%BB%BF=%EF%BB%BF', peerLocator('t', 'd', [['\uFEFF', '\uFEFF']]));
  parsesTo('ocapn://%F4%8F%BF%BF%ED%9F%BF%EE%80%80.t', peerLocator('t', '\u{10FFFF}\uD7FF\uE000'));
  for (const bad of ['%80', '%BF', '%C0%80', '%C1%BF', '%E0%80%80', '%E0%9F%BF', '%F0%80%80%80', '%F0%8F%BF%BF', '%ED%BF%BF', '%ED%A0%80%ED%B0%80',
    '%F4%90%80%80', '%F5%80%80%80', '%F8%88%80%80%80', '%FE', '%C2', '%E2%82', '%F0%9F%98', '%C2%41', '%E2%41%AC']) {
    code(`ocapn://${bad}.t`, 'BAD_UTF8');
    code(`ocapn://d.t?k=${bad}`, 'BAD_UTF8');
  }
});

test('LOC-URIP-10: the designator is UD(PD(Draw, false)); + is itself; %2E is data', () => {
  parsesTo('ocapn://a+b%2Ec.t', peerLocator('t', 'a+b.c'));
  parsesTo('ocapn://%2E.t', peerLocator('t', '.'));
  code('ocapn://' + 'a'.repeat(1025) + '.t', 'BAD_DESIGNATOR');
  code('ocapn://%FF.%2E', 'BAD_TRANSPORT');
  code('ocapn://%FF%G0.t', 'BAD_PERCENT');
});

test('LOC-URIP-11: the path is empty or /s/<segment> with no further /; the segment is not percent-decoded', () => {
  for (const u of ['ocapn://d.t/', 'ocapn://d.t/s', 'ocapn://d.t/S/AA', 'ocapn://d.t/s//', 'ocapn://d.t/s/AA/', 'ocapn://d.t/x/s/AA',
    'ocapn://d.t//s/AA', 'ocapn://d.t/s%2FAA', 'ocapn://d.t/%73/AA', 'ocapn://d.t/s/\u00e9/', 'ocapn://d.t/s/%/']) {
    code(u, 'BAD_PATH');
  }
  code('ocapn://d.t/s/%41%41', 'BAD_SWISS');
  code('ocapn://d.t/s/' + 'A'.repeat(1368), 'BAD_SWISS');
  parsesTo('ocapn://d.t/s/', sturdyRef(peerLocator('t', 'd'), new Uint8Array(0)));
  parsesTo('ocapn://d.t/s/' + '_'.repeat(1364) + '_w', sturdyRef(peerLocator('t', 'd'), new Uint8Array(1024).fill(255)));
});

test('LOC-URIP-12: no query gives false hints; an empty query gives []', () => {
  parsesTo('ocapn://d.t', peerLocator('t', 'd', false));
  parsesTo('ocapn://d.t?', peerLocator('t', 'd', []));
  parsesTo('ocapn://d.t/s/AA', sturdyRef(peerLocator('t', 'd', false), hex('00')));
  parsesTo('ocapn://d.t/s/AA?', sturdyRef(peerLocator('t', 'd', []), hex('00')));
  code('ocapn://d.t??', 'BAD_QUERY');
});

test('LOC-URIP-13: query characters, pair count, first "=", decode key then value, then check key, value, duplicate', () => {
  const allowed = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/?%]$/;
  for (let c = 0; c < 0x80; c++) {
    const ch = String.fromCharCode(c);
    if (ch === '#' || ch === '%' || ch === '&' || ch === '=') continue;
    const u = `ocapn://d.t?k=a${ch}b`;
    if (allowed.test(ch)) assert.equal(parseUri(u).kind, 'peer', u);
    else code(u, 'BAD_CHAR');
  }
  for (const ch of ['\u00e9', '\uD800', '\uFEFF']) code(`ocapn://d.t?k=${ch}`, 'BAD_CHAR');
  // BAD_CHAR covers the whole query before any pair is processed
  code('ocapn://d.t?x&k=a b', 'BAD_CHAR');
  code('ocapn://d.t?' + '&'.repeat(33) + ' ', 'BAD_CHAR');
  // count before any pair
  code('ocapn://d.t?' + Array.from({ length: 33 }, () => 'a').join('&'), 'TOO_MANY_HINTS');
  parsesTo('ocapn://d.t?' + Array.from({ length: 32 }, (_, i) => 'k' + i + '=').join('&'), peerLocator('t', 'd', Array.from({ length: 32 }, (_, i): HintEntry => ['k' + i, ''])));
  // first =
  parsesTo('ocapn://d.t?==', peerLocator('t', 'd', [['', '=']]));
  parsesTo('ocapn://d.t?a==b=', peerLocator('t', 'd', [['a', '=b=']]));
  // decode key, then decode value, then check key
  code('ocapn://d.t?%FF=%G0', 'BAD_UTF8');
  code('ocapn://d.t?%G0=%FF', 'BAD_PERCENT');
  code('ocapn://d.t?%FF%G0=v', 'BAD_PERCENT');
  code('ocapn://d.t?' + 'k'.repeat(65) + '=%FF', 'BAD_UTF8');
  code('ocapn://d.t?' + 'k'.repeat(65) + '=%G', 'BAD_PERCENT');
  code('ocapn://d.t?' + 'k'.repeat(65) + '=' + 'v'.repeat(1025), 'BAD_HINT');
  code('ocapn://d.t?a=1&a=' + 'v'.repeat(1025), 'BAD_HINT');
  code('ocapn://d.t?a=1&a=%FF', 'BAD_UTF8');
  code('ocapn://d.t?a=1&a=2&b', 'DUPLICATE_HINT');
  code('ocapn://d.t?b&a=1&a=2', 'BAD_QUERY');
  code('ocapn://d.t?k+=1&k%20=2', 'DUPLICATE_HINT');
  parsesTo('ocapn://d.t?%C3%A9=1&e%CC%81=2', peerLocator('t', 'd', [['\u00e9', '1'], ['e\u0301', '2']]));
  // decoded pairs come out in key order
  parsesTo('ocapn://d.t?%F0%9F%98%80=2&%EF%BD%A1=1&=0', peerLocator('t', 'd', [['', '0'], ['\uFF61', '1'], ['\u{1F600}', '2']]));
});

test('LOC-URIP-14: the authority is fully checked before the path, and the path before the query', () => {
  code('ocapn://a b#', 'FRAGMENT');
  code('ocapn://ab c/s/A?x y', 'BAD_CHAR');
  code('ocapn://abc/s/A?x', 'MISSING_SEPARATOR');
  code('ocapn://a.%FF/x', 'BAD_UTF8');
  code('ocapn://%FF.a.b/x', 'BAD_UTF8');
  code('ocapn://%FF.a', 'BAD_UTF8');
  code('ocapn://' + 'a'.repeat(1025) + '.t/x?y', 'BAD_DESIGNATOR');
  code('ocapn://d.t/x?a b', 'BAD_PATH');
  code('ocapn://d.t/s/A/?a b', 'BAD_PATH');
  code('ocapn://d.t/s/A?a b', 'BAD_SWISS');
  code('ocapn://d.t/s/' + 'A'.repeat(1367) + '?a b', 'BAD_SWISS');
  code('ocapn://d.t/s/AA?a b', 'BAD_CHAR');
});

test('LOC-URIP-15: the result kind follows the path; no trimming and no IRIs', () => {
  assert.equal(parseUri('ocapn://d.t').kind, 'peer');
  assert.equal(parseUri('ocapn://d.t/s/').kind, 'sturdyref');
  assertLocatorShape(parseUri('ocapn://d.t/s/AA?b=1&a=2'), 'parse');
  code('ocapn://d.t ', 'BAD_CHAR');
  code(' ocapn://d.t', 'BAD_SCHEME');
  code('ocapn://d.t/s/AA ', 'BAD_SWISS');
  code('ocapn://d.t?k=v ', 'BAD_CHAR');
  code('ocapn://d.t?k=\u00e9', 'BAD_CHAR');
  code('ocapn://d.t/s/AA/', 'BAD_PATH');
});

test('LOC-URIP-16: B64D rejects characters outside the alphabet, length 1 mod 4, and non-zero unused bits', () => {
  for (const g of ['A', 'AAAAA', 'AB', 'AP9', 'A=', 'AA==', 'AA=', 'A+', 'A/', '%41%41', 'A A', 'A.', '\u00e9A', 'A~', '_x', '__9']) {
    code(`ocapn://d.t/s/${g}`, g.includes('/') ? 'BAD_PATH' : 'BAD_SWISS');
  }
  parsesTo('ocapn://d.t/s/AQ', sturdyRef(peerLocator('t', 'd'), hex('01')));
  parsesTo('ocapn://d.t/s/__8', sturdyRef(peerLocator('t', 'd'), hex('ffff')));
  parsesTo('ocapn://d.t/s/_w', sturdyRef(peerLocator('t', 'd'), hex('ff')));
  parsesTo('ocapn://d.t/s/____', sturdyRef(peerLocator('t', 'd'), hex('ffffff')));
});

// ---------- Identity ----------

test('LOC-ID-1: samePeer compares transport and designator exactly, ignoring hints', () => {
  assert.equal(samePeer(lit('t', 'd', false), lit('t', 'd', [])), true);
  assert.equal(samePeer(lit('t', 'd', [['a', '1']]), lit('t', 'd', [['b', '2']])), true);
  assert.equal(samePeer(lit('t', 'a.b'), lit('a', 'b.t')), false);
  assert.equal(samePeer(lit('b%2Ec', 'a'), lit('c', 'a.b')), false);
  assert.equal(samePeer(lit('', ''), lit('', '')), true);
  assert.equal(samePeer(lit('t', '\u212A'), lit('t', 'K')), false);
  assert.equal(samePeer(lit('t', 'd '), lit('t', 'd')), false);
});

test('LOC-ID-2: peerKey is the hint-free URI of transport and designator', () => {
  for (const [t, d] of [['tcp', 'd'], ['', ''], ['a/b', 'x.y'], ['\u00e9', '\u{1F600}'], ['b%2Ec', 'a'], ['c', 'a.b']] as const) {
    const k = peerKey(lit(t, d, [['host', 'x']]));
    assert.equal(k, formatUri(peerLocator(t, d)));
    assert.equal(k, ref.peerKey(lit(t, d)));
  }
  assert.equal(peerKey(lit('t', 'd', [])), 'ocapn://d.t');
  throwsCode(L, () => peerKey(lit('t', 'd', [['k', '\uD800']])), 'BAD_HINT');
});

test('LOC-ID-3: peerKey equality coincides with samePeer on confusable pairs', () => {
  const ps = [lit('b%2Ec', 'a'), lit('c', 'a.b'), lit('c', 'a%2Eb'), lit('b%2Ec', 'a'), lit('t', 'a b'), lit('t', 'a%20b'),
    lit('t', 'a+b'), lit('T', 'd'), lit('t', 'd'), lit('t', 'D'), lit('', '.'), lit('', '')];
  for (const a of ps) for (const b of ps) assert.equal(peerKey(a) === peerKey(b), samePeer(a, b), `${a.transport}/${a.designator} vs ${b.transport}/${b.designator}`);
});

// ---------- Round trips ----------

test('LOC-RT-1: Syrup round trip preserves [] and false hints, empty strings and empty swiss', () => {
  for (const p of [lit('', ''), lit('t', 'd', []), lit('t', 'd', false), lit('', '', [['', '']])]) {
    assert.deepStrictEqual(peerFromSyrup(peerToSyrup(p)), peerLocator(p.transport, p.designator, p.hints));
    const r: SturdyRef = { kind: 'sturdyref', peer: p, swissNum: new Uint8Array(0) };
    assert.deepStrictEqual(sturdyRefFromSyrup(sturdyRefToSyrup(r)), sturdyRef(p, new Uint8Array(0)));
  }
});

test('LOC-RT-2: decode-accept-encode is byte-identical for the vector encodings and for struct-ordered hints', () => {
  const b = encode(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([['b', '1'], ['aa', '2'], ['\u{1F600}', ''], ['\uFF61', '']])]));
  assert.equal(toHex(encode(peerToSyrup(peerFromSyrup(decode(b))))), toHex(b));
  const s = encode(record(symbol('ocapn-sturdyref'), [decode(b), hex('00ff')]));
  assert.equal(toHex(encode(sturdyRefToSyrup(sturdyRefFromSyrup(decode(s))))), toHex(s));
});

test('LOC-RT-3: URI round trip preserves [] and false hints, empty strings and the empty swiss number', () => {
  for (const p of [lit('', ''), lit('t', 'd', []), lit('', '', [['', '']]), lit('', '', [])]) {
    assert.deepStrictEqual(parseUri(formatUri(p)), peerLocator(p.transport, p.designator, p.hints));
    const r: SturdyRef = { kind: 'sturdyref', peer: p, swissNum: new Uint8Array(0) };
    assert.deepStrictEqual(parseUri(formatUri(r)), sturdyRef(p, new Uint8Array(0)));
  }
});

test('LOC-RT-4: canonical forms are fixed points', () => {
  for (const u of ['OCAPN://%61.%74?B=%7e&a=+', 'ocapn://a%2eb.t/s/AA?', 'ocapn://x!$&\'()*+,;=.t?k=:@/?', 'ocapn://..']) {
    const c = formatUri(parseUri(u));
    assert.deepStrictEqual(parseUri(c), parseUri(u));
    assert.equal(formatUri(parseUri(c)), c);
  }
});

// ---------- Errors and limits ----------

test('LOC-ERR-1: thrown errors are LocatorErrors with name LocatorError and the named code', () => {
  let e: unknown;
  try {
    parseUri('http://x');
  } catch (x) {
    e = x;
  }
  assert.ok(e instanceof Impl.LocatorError);
  assert.ok(e instanceof Error);
  assert.equal(e.name, 'LocatorError');
  assert.equal(e.code, 'BAD_SCHEME');
});

test('LOC-ERR-2: new LocatorError(code, message) keeps code and message and is named LocatorError', () => {
  const codes: LocatorErrorCode[] = ['BAD_TRANSPORT', 'BAD_DESIGNATOR', 'BAD_HINT', 'DUPLICATE_HINT', 'TOO_MANY_HINTS', 'BAD_SWISS', 'NOT_RECORD',
    'WRONG_LABEL', 'WRONG_ARITY', 'BAD_FIELD_TYPE', 'URI_TOO_LONG', 'BAD_SCHEME', 'FRAGMENT', 'BAD_CHAR', 'MISSING_SEPARATOR', 'BAD_PERCENT',
    'BAD_UTF8', 'BAD_PATH', 'BAD_QUERY'];
  for (const c of codes) {
    const e = new Impl.LocatorError(c, `m-${c}`);
    assert.equal(e.code, c);
    assert.equal(e.message, `m-${c}`);
    assert.equal(e.name, 'LocatorError');
    assert.ok(e instanceof Error && e instanceof Impl.LocatorError);
  }
  assert.equal(new Impl.LocatorError('BAD_PATH', '').message, '');
});

test('LOC-ERR-3: nothing but LocatorError escapes, for hostile inputs', () => {
  const only = (f: () => unknown): void => {
    try {
      f();
    } catch (e) {
      assert.ok(e instanceof Impl.LocatorError, `threw ${String(e)}`);
    }
  };
  for (const u of ['%', 'ocapn://%', 'ocapn://.%', 'ocapn://.?%', 'ocapn://\uD800.t', 'ocapn://d.t?\uDC00', 'ocapn://d.t/s/\uD800', 'ocapn://%ED%A0%80.t',
    'ocapn://%F0%90%80.t', 'ocapn://d.t?k=%E0%A0', 'ocapn://d.t/s/====', 'ocapn://d.t?' + '%'.repeat(100), 'ocapn://' + '%C0'.repeat(1000) + '.t']) {
    only(() => parseUri(u));
  }
  const vals: SyrupValue[] = [Number.NaN, -0, 2n ** 200n, Symbol('x'), symbol('\uD800'), record(Symbol('ocapn-peer')), record(symbol('ocapn-peer'), [Symbol(), '\uD800', struct([[Symbol(), Symbol()]])]),
    record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([[record(1n), [1n]], ['a', 'b']])]), record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('t'), 'd', false]), Buffer.alloc(3)])];
  for (const v of vals) {
    only(() => peerFromSyrup(v));
    only(() => sturdyRefFromSyrup(v));
  }
  only(() => formatUri(lit('\uD800', '\uD800', [['\uD800', '\uD800']])));
  only(() => peerKey(lit('t', 'd', Array.from({ length: 10000 }, (_, i): HintEntry => ['k' + i, '']))));
});

test('LOC-LIM-1: LOCATOR_LIMITS is frozen and has exactly the fixed values', () => {
  assert.ok(Object.isFrozen(Impl.LOCATOR_LIMITS));
  assert.deepStrictEqual({ ...Impl.LOCATOR_LIMITS }, { maxTransportBytes: 64, maxDesignatorBytes: 1024, maxHints: 32, maxHintKeyBytes: 64, maxHintValueBytes: 1024, maxSwissBytes: 1024, maxUriLength: 131072 });
  assert.deepStrictEqual(Impl.LOCATOR_LIMITS, { maxTransportBytes: 64, maxDesignatorBytes: 1024, maxHints: 32, maxHintKeyBytes: 64, maxHintValueBytes: 1024, maxSwissBytes: 1024, maxUriLength: 131072 });
});

test('LOC-LIM-3: deep nesting in any field position is rejected without deep recursion', () => {
  const deepList = Array.from({ length: 100000 }).reduce<SyrupValue>((v) => [v], 1n);
  const deepRec = Array.from({ length: 100000 }).reduce<SyrupValue>((v) => record(v), 1n);
  const deepStruct = Array.from({ length: 100000 }).reduce<SyrupValue>((v) => struct([['k', v]]), 1n);
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [deepList, 'd', false])), 'BAD_FIELD_TYPE');
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), deepRec, false])), 'BAD_FIELD_TYPE');
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', deepList])), 'BAD_FIELD_TYPE');
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', deepStruct])), 'BAD_HINT');
  throwsCode(L, () => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'), 'd', struct([[deepStruct, 'v']])])), 'BAD_HINT');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, deepList])), 'BAD_FIELD_TYPE');
  throwsCode(L, () => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [deepList, hex('00')])), 'NOT_RECORD');
  throwsCode(L, () => sturdyRefFromSyrup(deepRec), 'WRONG_LABEL');
  throwsCode(L, () => peerFromSyrup(record(deepStruct, [])), 'WRONG_LABEL');
});
