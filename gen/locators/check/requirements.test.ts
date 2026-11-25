// Targeted checks for individual requirements, beyond the vector tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { decode, encode, isRecord, record, struct, symbol, type SyrupRecord, type SyrupStruct, type SyrupValue } from '../../syrup/index.ts';
import {
  formatUri,
  LOCATOR_LIMITS,
  LocatorError,
  locatorFromSyrup,
  locatorToSyrup,
  parseUri,
  peerFromSyrup,
  peerKey,
  peerLocator,
  peerToSyrup,
  samePeer,
  sturdyRef,
  sturdyRefFromSyrup,
  sturdyRefToSyrup,
  type HintEntry,
  type Locator,
  type LocatorErrorCode,
  type PeerLocator,
  type SturdyRef,
} from '../index.ts';
import {
  assertCode,
  assertHintsShape,
  assertLocatorError,
  assertNoAlias,
  assertPeerShape,
  assertSturdyShape,
  hex,
  toHex,
} from './helpers.ts';
import { pl, refParse, sr } from './ref.ts';

const ALL_CODES: readonly LocatorErrorCode[] = [
  'BAD_TRANSPORT', 'BAD_DESIGNATOR', 'BAD_HINT', 'DUPLICATE_HINT', 'TOO_MANY_HINTS', 'BAD_SWISS',
  'NOT_RECORD', 'WRONG_LABEL', 'WRONG_ARITY', 'BAD_FIELD_TYPE',
  'URI_TOO_LONG', 'BAD_SCHEME', 'FRAGMENT', 'BAD_CHAR', 'MISSING_SEPARATOR', 'BAD_PERCENT', 'BAD_UTF8', 'BAD_PATH', 'BAD_QUERY',
];

function asPeer(x: Locator): PeerLocator {
  assert.equal(x.kind, 'peer');
  if (x.kind !== 'peer') throw new Error('not a peer');
  return x;
}

function asSturdy(x: Locator): SturdyRef {
  assert.equal(x.kind, 'sturdyref');
  if (x.kind !== 'sturdyref') throw new Error('not a sturdyref');
  return x;
}

// ---------- Definitions ----------

test('LOC-DEF-1: key order is UTF-8 byte order, not JS < and not Syrup canonical order', () => {
  assert.ok('\u{1F600}' < '｡', 'precondition: JS < orders them the other way');
  const a = peerLocator('tcp', 'd', [['\u{1F600}', '2'], ['｡', '1']]);
  assert.deepStrictEqual(a.hints, [['｡', '1'], ['\u{1F600}', '2']]);
  const b = peerLocator('tcp', 'd', [['b', '1'], ['aa', '2']]);
  assert.deepStrictEqual(b.hints, [['aa', '2'], ['b', '1']]);
  const c = peerLocator('tcp', 'd', [['ab', '1'], ['a', '2'], ['\u0000', '3'], ['\u007F', '4'], ['\u0080', '5']]);
  assert.deepStrictEqual(c.hints, [['\u0000', '3'], ['a', '2'], ['ab', '1'], ['\u007F', '4'], ['\u0080', '5']]);
});

test('LOC-DEF-1: UTF-8 length counts a surrogate pair as 4 bytes', () => {
  peerLocator('tcp', '\u{1F600}'.repeat(256));
  assertCode(() => peerLocator('tcp', '\u{1F600}'.repeat(256) + 'a'), 'BAD_DESIGNATOR');
  peerLocator('tcp', '熊'.repeat(341) + 'a');
  assertCode(() => peerLocator('tcp', '熊'.repeat(341) + 'ab'), 'BAD_DESIGNATOR');
  peerLocator('tcp', 'd', [['\u{1F600}'.repeat(16), 'v']]);
  assertCode(() => peerLocator('tcp', 'd', [['\u{1F600}'.repeat(16) + 'a', 'v']]), 'BAD_HINT');
  peerLocator('tcp', 'd', [['ö'.repeat(32), 'v']]);
  assertCode(() => peerLocator('tcp', 'd', [['ö'.repeat(32) + 'a', 'v']]), 'BAD_HINT');
  peerLocator('tcp', 'd', [['k', 'ö'.repeat(512)]]);
  assertCode(() => peerLocator('tcp', 'd', [['k', 'ö'.repeat(512) + 'a']]), 'BAD_HINT');
});

test('LOC-DEF-1: well-formedness: lone surrogates anywhere are rejected', () => {
  for (const s of ['\uD800', '\uDFFF', 'a\uD83D', '\uDE00\uD83D', 'x\uDC00y', '\uD83D😀']) {
    assertCode(() => peerLocator('tcp', s), 'BAD_DESIGNATOR', JSON.stringify(s));
    assertCode(() => peerLocator('tcp', 'd', [[s, 'v']]), 'BAD_HINT', 'key ' + JSON.stringify(s));
    assertCode(() => peerLocator('tcp', 'd', [['k', s]]), 'BAD_HINT', 'value ' + JSON.stringify(s));
  }
  assert.equal(peerLocator('tcp', '😀').designator, '\u{1F600}');
});

test('LOC-DEF-2: strings are copied unchanged (no normalisation, no case folding)', () => {
  for (const d of ['é', 'é', 'ﬁ', 'ABC', 'K', ' x ', '\u0000\u0000', '﻿']) {
    const p = peerLocator('tcp', d, [[d, d]]);
    assert.equal(p.designator, d);
    assert.deepStrictEqual(p.hints, [[d, d]]);
    const q = asPeer(parseUri(formatUri(p)));
    assert.equal(q.designator, d);
    assert.deepStrictEqual(q.hints, [[d, d]]);
    const r = peerFromSyrup(peerToSyrup(p));
    assert.equal(r.designator, d);
  }
});

// ---------- Returned values ----------

function syrupSamples(): { v: SyrupValue; loc: Locator }[] {
  const peer = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['b', '1'], ['a', '2']])]);
  const peerF = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
  const peerE = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([])]);
  return [
    { v: peer, loc: pl('tcp', 'd', [['a', '2'], ['b', '1']]) },
    { v: peerF, loc: pl('tcp', 'd') },
    { v: peerE, loc: pl('tcp', 'd', []) },
    { v: record(symbol('ocapn-sturdyref'), [peer, hex('0102')]), loc: sr(pl('tcp', 'd', [['a', '2'], ['b', '1']]), hex('0102')) },
    { v: record(symbol('ocapn-sturdyref'), [peerE, hex('ff')]), loc: sr(pl('tcp', 'd', []), hex('ff')) },
  ];
}

test('LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3: every returning entry point gives frozen normal-form objects', () => {
  assertPeerShape(peerLocator('tcp', 'd'));
  assertPeerShape(peerLocator('tcp', 'd', []));
  assertPeerShape(peerLocator('tcp', 'd', [['z', ''], ['a', 'x']]));
  assertSturdyShape(sturdyRef(peerLocator('tcp', 'd', [['z', ''], ['a', 'x']]), hex('00')));
  assertSturdyShape(sturdyRef({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['z', ''], ['a', 'x']] }, hex('00')));
  assertPeerShape(asPeer(parseUri('ocapn://d.tcp?z=&a=x')));
  assertSturdyShape(asSturdy(parseUri('ocapn://d.tcp/s/ab?z=&a=x')));
  for (const { v, loc } of syrupSamples()) {
    const got = locatorFromSyrup(v);
    assert.deepStrictEqual(got, loc);
    if (got.kind === 'peer') {
      assertPeerShape(got);
      assertPeerShape(peerFromSyrup(v));
    } else {
      assertSturdyShape(got);
      assertSturdyShape(sturdyRefFromSyrup(v));
    }
  }
});

test('LOC-TYPE-3: returned hints are frozen, dense, in key order, with no equal keys', () => {
  const h = peerLocator('tcp', 'd', [['c', '3'], ['b', '2'], ['a', '1']]).hints;
  assertHintsShape(h, 'hints');
  assert.equal(Array.isArray(h), true);
  assert.equal(Object.getPrototypeOf(h), Array.prototype);
  assert.deepStrictEqual(h, [['a', '1'], ['b', '2'], ['c', '3']]);
  assert.throws(() => {
    Reflect.apply(Array.prototype.push, h, [['d', '4']]);
  }, TypeError);
});

test('LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3, LOC-CTOR-3: results never alias arguments', () => {
  const hints: HintEntry[] = [['b', '1'], ['a', '2']];
  const p = peerLocator('tcp', 'd', hints);
  assert.notEqual(p.hints, hints);
  if (p.hints !== false) for (const e of p.hints) assert.ok(!hints.includes(e));
  const sorted: HintEntry[] = [['a', '2'], ['b', '1']];
  const p2 = peerLocator('tcp', 'd', sorted);
  assert.notEqual(p2.hints, sorted);
  if (p2.hints !== false) for (let i = 0; i < 2; i++) assert.notEqual(p2.hints[i], sorted[i]);
  const empty: HintEntry[] = [];
  assert.notEqual(peerLocator('tcp', 'd', empty).hints, empty);

  // sturdyRef: the peer is a new object even when the argument is a frozen result of this unit.
  const swiss = hex('0a0b0c');
  const r = sturdyRef(p, swiss);
  assert.notEqual(r.peer, p);
  assertNoAlias(r, p, 'sturdyRef vs peer');
  assert.notEqual(r.swissNum, swiss);
  assert.notEqual(r.swissNum.buffer, swiss.buffer);
  const r2 = sturdyRef(r.peer, r.swissNum);
  assertNoAlias(r2, r, 'sturdyRef of a sturdyref’s parts');
  swiss[0] = 0xff;
  assert.equal(r.swissNum[0], 0x0a, 'mutating the argument does not change the result');
  r.swissNum[1] = 0xee;
  assert.equal(r2.swissNum[1], 0x0b, 'mutating one result does not change another');
  assert.equal(formatUri(r), 'ocapn://d.tcp/s/%0A%EE%0C?a=2&b=1', 'a mutated swissNum stays valid');

  // fromSyrup: entries are new arrays, swiss bytes a copy.
  const st: SyrupStruct = struct([['a', '1']]);
  const v = record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('tcp'), 'd', st]), hex('0102')]);
  const got = sturdyRefFromSyrup(v);
  assert.notEqual(got.peer.hints, st.entries);
  if (got.peer.hints !== false) assert.notEqual(got.peer.hints[0], st.entries[0]);
  const vs = v.fields[1];
  assert.ok(vs instanceof Uint8Array);
  assert.notEqual(got.swissNum.buffer, vs.buffer);
  got.swissNum[0] = 9;
  assert.equal(vs[0], 1);
  const got2 = locatorFromSyrup(v);
  assert.ok(got2.kind === 'sturdyref' && got2.swissNum.buffer !== vs.buffer);

  // parseUri results are independent of each other.
  const u1 = asSturdy(parseUri('ocapn://d.tcp/s/ab'));
  const u2 = asSturdy(parseUri('ocapn://d.tcp/s/ab'));
  assert.notEqual(u1.swissNum.buffer, u2.swissNum.buffer);
});

test('LOC-SYR-2, LOC-TYPE-2: byte arrays inside returned Syrup values are fresh copies', () => {
  const r = sturdyRef(peerLocator('tcp', 'd'), hex('0102'));
  for (const rec of [sturdyRefToSyrup(r), locatorToSyrup(r)]) {
    const s = rec.fields[1];
    assert.ok(s instanceof Uint8Array);
    assert.equal(Object.getPrototypeOf(s), Uint8Array.prototype);
    assert.notEqual(s.buffer, r.swissNum.buffer);
    assert.deepStrictEqual(s, hex('0102'));
  }
  // A literal whose swissNum is a Buffer view into a larger pool.
  const big = Buffer.from('xxABCDyy', 'latin1');
  const view = big.subarray(2, 6);
  const lit: SturdyRef = { kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'd', hints: false }, swissNum: view };
  const rec = sturdyRefToSyrup(lit);
  const s = rec.fields[1];
  assert.ok(s instanceof Uint8Array);
  assert.equal(Object.getPrototypeOf(s), Uint8Array.prototype);
  assert.deepStrictEqual(s, Uint8Array.from([0x41, 0x42, 0x43, 0x44]));
  assert.equal(toHex(encode(rec)), toHex(encode(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]), hex('41424344')]))));
  assert.equal(formatUri(lit), 'ocapn://d.tcp/s/ABCD');
});

test('LOC-CTOR-3: Buffer and other Uint8Array subclasses are accepted and copied to a plain Uint8Array', () => {
  class Sub extends Uint8Array {}
  const buf = Buffer.from([1, 2, 3]);
  for (const arg of [buf, buf.subarray(1), new Sub([7, 8])]) {
    const r = sturdyRef(peerLocator('tcp', 'd'), arg);
    assertSturdyShape(r);
    assert.deepStrictEqual(r.swissNum, Uint8Array.from(arg));
    assert.notEqual(r.swissNum.buffer, arg.buffer);
  }
});

test('LOC-VAL-8, LOC-TYPE-1: no function mutates or freezes its arguments', () => {
  const mk = (): { p: PeerLocator; r: SturdyRef } => {
    const hints: HintEntry[] = [['z', '1'], ['a', '2']];
    const p: PeerLocator = { kind: 'peer', transport: 'tcp', designator: 'd', hints };
    const r: SturdyRef = { kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'e', hints: [['y', ''], ['b', 'q']] }, swissNum: hex('0102') };
    return { p, r };
  };
  const { p, r } = mk();
  const snapP = mk().p;
  const snapR = mk().r;
  peerLocator(p.transport, p.designator, p.hints);
  sturdyRef(p, r.swissNum);
  peerToSyrup(p);
  sturdyRefToSyrup(r);
  locatorToSyrup(p);
  locatorToSyrup(r);
  formatUri(p);
  formatUri(r);
  samePeer(p, r.peer);
  peerKey(p);
  assert.deepStrictEqual(p, snapP);
  assert.deepStrictEqual(r, snapR);
  for (const o of [p, p.hints, r, r.peer, r.peer.hints]) assert.equal(Object.isFrozen(o), false, 'argument not frozen');
  if (p.hints !== false) for (const e of p.hints) assert.equal(Object.isFrozen(e), false);

  const entries: [SyrupValue, SyrupValue][] = [['z', '1'], ['a', '2']];
  const st: SyrupStruct = { kind: 'struct', entries };
  const peerRec: SyrupRecord = { kind: 'record', label: symbol('ocapn-peer'), fields: [symbol('tcp'), 'd', st] };
  const swiss = hex('0102');
  const sRec: SyrupRecord = { kind: 'record', label: symbol('ocapn-sturdyref'), fields: [peerRec, swiss] };
  peerFromSyrup(peerRec);
  sturdyRefFromSyrup(sRec);
  locatorFromSyrup(sRec);
  assert.deepStrictEqual(entries, [['z', '1'], ['a', '2']]);
  assert.deepStrictEqual(swiss, hex('0102'));
  assert.equal(Object.isFrozen(entries), false);
  assert.equal(Object.isFrozen(peerRec), false);
  parseUri('ocapn://d.tcp?b=1&a=2');
});

// ---------- Field validation ----------

test('LOC-VAL-1: transport character set, exhaustively over U+0000..U+02FF and some others', () => {
  const extra = [0x2024, 0x2010, 0xff41, 0x212a, 0x0131, 0xd800, 0xdc00, 0xfeff];
  for (let c = 0; c < 0x300 + extra.length; c++) {
    const cu = c < 0x300 ? c : extra[c - 0x300]!;
    const ch = String.fromCharCode(cu);
    const ok = (cu >= 0x61 && cu <= 0x7a) || (cu >= 0x30 && cu <= 0x39) || cu === 0x5f || cu === 0x2d;
    for (const t of [ch, 'a' + ch, ch + 'a']) {
      if (ok) assert.equal(peerLocator(t, 'd').transport, t);
      else assertCode(() => peerLocator(t, 'd'), 'BAD_TRANSPORT', `transport U+${cu.toString(16)}`);
    }
    if (!ok) assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('a' + ch), 'd', false])), 'BAD_TRANSPORT');
  }
  for (const t of ['tcp-testing-only', 'onion', 'libp2p', 'prelay', '_', '-', '0', 'a_b-c9']) assert.equal(peerLocator(t, 'd').transport, t);
  assertCode(() => peerLocator('\u{1F600}', 'd'), 'BAD_TRANSPORT');
  assertCode(() => peerLocator('a'.repeat(33) + '\u{1F600}'.repeat(16), 'd'), 'BAD_TRANSPORT');
});

test('LOC-VAL-2: designator allows every code point in any position', () => {
  for (const ch of ['.', '/', '%', ' ', '\u0000', '﻿', '#', '?', '&', '=', '+', '\\', '\u{10FFFF}', '￿', '￾', 'A']) {
    for (const d of [ch, ch + 'x', 'x' + ch, 'x' + ch + 'x', ch + ch]) {
      const p = peerLocator('tcp', d);
      assert.equal(p.designator, d);
      assert.deepStrictEqual(parseUri(formatUri(p)), pl('tcp', d));
    }
  }
});

test('LOC-VAL-3, LOC-VAL-4: hint key non-empty, value may be empty, both well-formed and bounded', () => {
  assert.deepStrictEqual(peerLocator('tcp', 'd', [['k', '']]).hints, [['k', '']]);
  assertCode(() => peerLocator('tcp', 'd', [['', '']]), 'BAD_HINT');
  assertCode(() => peerLocator('tcp', 'd', [['k', 'v'], ['', 'v']]), 'BAD_HINT');
  assert.equal(peerLocator('tcp', 'd', [['k'.repeat(64), '']]).hints !== false, true);
  assertCode(() => peerLocator('tcp', 'd', [['k'.repeat(65), '']]), 'BAD_HINT');
  for (const ch of ['.', '/', '%', ' ', '\u0000', '﻿', '=', '&', '+', '#', '?']) {
    const p = peerLocator('tcp', 'd', [[ch, ch]]);
    assert.deepStrictEqual(p.hints, [[ch, ch]]);
  }
});

test('LOC-VAL-5: count first, then per entry key, value, duplicate, in given order', () => {
  const bad33: HintEntry[] = Array.from({ length: 33 }, (): HintEntry => ['', '\uD800']);
  assertCode(() => peerLocator('tcp', 'd', bad33), 'TOO_MANY_HINTS');
  assertCode(() => peerLocator('tcp', 'd', [['a', '1'], ['a', '\uD800']]), 'BAD_HINT', 'value checked before duplicate');
  assertCode(() => peerLocator('tcp', 'd', [['a', '1'], ['a', 'v'.repeat(1025)]]), 'BAD_HINT', 'value length before duplicate');
  assertCode(() => peerLocator('tcp', 'd', [['a', '1'], ['a', '1'], ['', '']]), 'DUPLICATE_HINT', 'earlier entry decides');
  assertCode(() => peerLocator('tcp', 'd', [['b', '1'], ['a', '1'], ['b', '2']]), 'DUPLICATE_HINT');
  assert.equal(peerLocator('tcp', 'd', [['é', '1'], ['é', '2']]).hints !== false, true, 'duplicates are by ===');
  assert.deepStrictEqual(peerLocator('tcp', 'd', []).hints, []);
  assert.equal(peerLocator('tcp', 'd', false).hints, false);
});

test('LOC-VAL-6: any bytes, 1..1024', () => {
  for (const b of [hex('00'), hex('ff'), Uint8Array.from({ length: 256 }, (_, i) => i), new Uint8Array(1024).fill(0xff)]) {
    assertSturdyShape(sturdyRef(peerLocator('tcp', 'd'), b));
  }
  assertCode(() => sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(4096).subarray(0, 1025)), 'BAD_SWISS');
  assertCode(() => sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(4096).subarray(5, 5)), 'BAD_SWISS');
  assertSturdyShape(sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(4096).subarray(3, 1027)));
});

test('LOC-VAL-7: transport, then designator, then hints; peer before swiss', () => {
  assertCode(() => peerLocator('', '', Array.from({ length: 40 }, (): HintEntry => ['', ''])), 'BAD_TRANSPORT');
  assertCode(() => peerLocator('tcp', '', Array.from({ length: 40 }, (): HintEntry => ['', ''])), 'BAD_DESIGNATOR');
  assertCode(() => peerLocator('tcp', 'd', Array.from({ length: 40 }, (): HintEntry => ['', ''])), 'TOO_MANY_HINTS');
  assertCode(() => sturdyRef({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['', '']] }, new Uint8Array(0)), 'BAD_HINT');
  assertCode(() => sturdyRef({ kind: 'peer', transport: 'tcp', designator: '\uDC00', hints: false }, new Uint8Array(0)), 'BAD_DESIGNATOR');
});

test('LOC-VAL-8: every locator-taking function validates with the same rules and order', () => {
  const badPeers: { p: PeerLocator; code: LocatorErrorCode }[] = [
    { p: { kind: 'peer', transport: 'Tcp', designator: '', hints: [['', '']] }, code: 'BAD_TRANSPORT' },
    { p: { kind: 'peer', transport: 'tcp', designator: '', hints: [['', '']] }, code: 'BAD_DESIGNATOR' },
    { p: { kind: 'peer', transport: 'tcp', designator: 'd', hints: [['k', '\uD800']] }, code: 'BAD_HINT' },
    { p: { kind: 'peer', transport: 'tcp', designator: 'd', hints: [['k', '1'], ['k', '2']] }, code: 'DUPLICATE_HINT' },
    { p: { kind: 'peer', transport: 'tcp', designator: 'd', hints: Array.from({ length: 33 }, (_, i): HintEntry => ['k' + i, '']) }, code: 'TOO_MANY_HINTS' },
  ];
  const good = peerLocator('tcp', 'd');
  for (const { p, code } of badPeers) {
    const r: SturdyRef = { kind: 'sturdyref', peer: p, swissNum: new Uint8Array(0) };
    assertCode(() => sturdyRef(p, new Uint8Array(0)), code, 'sturdyRef');
    assertCode(() => peerToSyrup(p), code, 'peerToSyrup');
    assertCode(() => sturdyRefToSyrup(r), code, 'sturdyRefToSyrup');
    assertCode(() => locatorToSyrup(p), code, 'locatorToSyrup peer');
    assertCode(() => locatorToSyrup(r), code, 'locatorToSyrup sturdyref');
    assertCode(() => formatUri(p), code, 'formatUri peer');
    assertCode(() => formatUri(r), code, 'formatUri sturdyref');
    assertCode(() => samePeer(p, good), code, 'samePeer a');
    assertCode(() => samePeer(good, p), code, 'samePeer b');
    assertCode(() => peerKey(p), code, 'peerKey');
  }
  const badSwiss: SturdyRef = { kind: 'sturdyref', peer: good, swissNum: new Uint8Array(1025) };
  assertCode(() => sturdyRefToSyrup(badSwiss), 'BAD_SWISS');
  assertCode(() => locatorToSyrup(badSwiss), 'BAD_SWISS');
  assertCode(() => formatUri(badSwiss), 'BAD_SWISS');
  // samePeer validates a fully before b.
  assertCode(() => samePeer(badPeers[2]!.p, badPeers[0]!.p), 'BAD_HINT');
  assertCode(() => samePeer(badPeers[4]!.p, badPeers[1]!.p), 'TOO_MANY_HINTS');
});

test('LOC-VAL-8: extra properties are ignored, kind decides peer vs sturdyref, any object of the right type is accepted', () => {
  const extraPeer = { kind: 'peer' as const, transport: 'tcp', designator: 'd', hints: [['b', '1'], ['a', '2']] as const, extra: 'x', swissNum: hex('01'), peer: 5 };
  const expectedUri = 'ocapn://d.tcp?a=2&b=1';
  assert.equal(formatUri(extraPeer), expectedUri);
  assert.equal(peerKey(extraPeer), 'ocapn://d.tcp');
  assert.deepStrictEqual(peerToSyrup(extraPeer), peerToSyrup(peerLocator('tcp', 'd', [['a', '2'], ['b', '1']])));
  assert.deepStrictEqual(locatorToSyrup(extraPeer), peerToSyrup(peerLocator('tcp', 'd', [['a', '2'], ['b', '1']])));
  const s = sturdyRef(extraPeer, hex('01'));
  assert.deepStrictEqual(s, sr(pl('tcp', 'd', [['a', '2'], ['b', '1']]), hex('01')));
  assert.deepStrictEqual(Object.keys(s.peer), ['kind', 'transport', 'designator', 'hints']);
  const extraRef = { kind: 'sturdyref' as const, peer: extraPeer, swissNum: hex('01'), extra: true, designator: 5 };
  assert.equal(formatUri(extraRef), 'ocapn://d.tcp/s/%01?a=2&b=1');
  assert.deepStrictEqual(sturdyRefToSyrup(extraRef), sturdyRefToSyrup(s));

  class MyPeer implements PeerLocator {
    readonly kind = 'peer';
    readonly transport = 'onion';
    readonly designator = 'abc';
    readonly hints = false;
    method(): number {
      return 1;
    }
  }
  const mine = new MyPeer();
  assert.equal(formatUri(mine), 'ocapn://abc.onion');
  assert.equal(samePeer(mine, peerLocator('onion', 'abc')), true);
  const fromMine = sturdyRef(mine, hex('01'));
  assert.equal(Object.getPrototypeOf(fromMine.peer), Object.prototype);
  assertSturdyShape(fromMine);
  const frozen = Object.freeze({ kind: 'peer' as const, transport: 'tcp', designator: 'd', hints: Object.freeze([Object.freeze(['b', '1'] as const), Object.freeze(['a', '2'] as const)]) });
  assert.equal(formatUri(frozen), expectedUri);
});

// ---------- Construction ----------

test('LOC-CTOR-1: peerLocator returns the normal form', () => {
  const p = peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]);
  assert.deepStrictEqual(p, { kind: 'peer', transport: 'tcp', designator: 'd', hints: [['a', '2'], ['b', '1']] });
  assertPeerShape(p);
  assert.deepStrictEqual(peerLocator('tcp', 'd'), { kind: 'peer', transport: 'tcp', designator: 'd', hints: false });
});

test('LOC-CTOR-2: the spec example and every function are insensitive to hint order', () => {
  assert.deepStrictEqual(peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]), peerLocator('tcp', 'd', [['a', '2'], ['b', '1']]));
  const orders: HintEntry[][] = [
    [['c', '3'], ['a', '1'], ['b', '2']],
    [['a', '1'], ['b', '2'], ['c', '3']],
    [['b', '2'], ['c', '3'], ['a', '1']],
  ];
  const lits = orders.map((h): PeerLocator => ({ kind: 'peer', transport: 'tcp', designator: 'd', hints: h }));
  const refs = lits.map((p): SturdyRef => ({ kind: 'sturdyref', peer: p, swissNum: hex('41') }));
  for (let i = 1; i < lits.length; i++) {
    const a = lits[0]!;
    const b = lits[i]!;
    assert.deepStrictEqual(peerLocator('tcp', 'd', a.hints), peerLocator('tcp', 'd', b.hints));
    assert.deepStrictEqual(sturdyRef(a, hex('41')), sturdyRef(b, hex('41')));
    assert.deepStrictEqual(peerToSyrup(a), peerToSyrup(b));
    assert.deepStrictEqual(sturdyRefToSyrup(refs[0]!), sturdyRefToSyrup(refs[i]!));
    assert.deepStrictEqual(locatorToSyrup(refs[0]!), locatorToSyrup(refs[i]!));
    assert.equal(toHex(encode(peerToSyrup(a))), toHex(encode(peerToSyrup(b))));
    assert.equal(formatUri(a), formatUri(b));
    assert.equal(formatUri(refs[0]!), formatUri(refs[i]!));
    assert.equal(peerKey(a), peerKey(b));
    assert.equal(samePeer(a, b), true);
  }
});

// ---------- Syrup form ----------

test('LOC-SYR-1: peerToSyrup builds the record with the syrup helpers (frozen, exact shape)', () => {
  const rec = peerToSyrup(peerLocator('tcp', 'd', [['k', 'v']]));
  assert.ok(isRecord(rec));
  assert.ok(Object.isFrozen(rec));
  assert.ok(Object.isFrozen(rec.fields));
  assert.deepStrictEqual(rec, record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['k', 'v']])]));
  assert.equal(toHex(encode(peerToSyrup(peerLocator('tcp', 'd')))).slice(-4), '663e', 'false hints encode as f');
  assert.equal(toHex(encode(peerToSyrup(peerLocator('tcp', 'd', [])))).slice(-6), '7b7d3e', '[] hints encode as {}');
  assert.deepStrictEqual(peerToSyrup(peerLocator('tcp', 'd', [])), record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([])]));
});

test('LOC-SYR-2: locatorToSyrup dispatches on kind', () => {
  const p = peerLocator('tcp', 'd', [['k', 'v']]);
  const r = sturdyRef(p, hex('0102'));
  assert.deepStrictEqual(locatorToSyrup(p), peerToSyrup(p));
  assert.deepStrictEqual(locatorToSyrup(r), sturdyRefToSyrup(r));
  assert.deepStrictEqual(sturdyRefToSyrup(r), record(symbol('ocapn-sturdyref'), [peerToSyrup(p), hex('0102')]));
});

test('LOC-SYR-4: check order inside peerFromSyrup', () => {
  const rec = (fields: SyrupValue[]): SyrupRecord => record(symbol('ocapn-peer'), fields);
  assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [])), 'WRONG_ARITY');
  assertCode(() => peerFromSyrup(record('ocapn-peer', [])), 'WRONG_LABEL', 'label before arity');
  assertCode(() => peerFromSyrup(record(5n, [symbol('tcp'), 'd', false])), 'WRONG_LABEL');
  assertCode(() => peerFromSyrup(record(symbol('OCAPN-PEER'), [symbol('tcp'), 'd', false])), 'WRONG_LABEL');
  assertCode(() => peerFromSyrup(rec([symbol('TCP'), 5n, 5n])), 'BAD_TRANSPORT');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 5n, 5n])), 'BAD_FIELD_TYPE');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), '', 5n])), 'BAD_DESIGNATOR');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', 5n])), 'BAD_FIELD_TYPE');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', 1.5])), 'BAD_FIELD_TYPE');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', hex('')])), 'BAD_FIELD_TYPE');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', symbol('f')])), 'BAD_FIELD_TYPE');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['a', '1'], ['a', 1n]])])), 'BAD_HINT', 'value before duplicate');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['a', '1'], [1n, '2'], ['a', '2']])])), 'BAD_HINT', 'entries order');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['k', hex('00')]])])), 'BAD_HINT');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['k', symbol('v')]])])), 'BAD_HINT');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['k', '\uDC00']])])), 'BAD_HINT');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['k'.repeat(65), '']])])), 'BAD_HINT');
  assertCode(() => peerFromSyrup(rec([symbol('tcp'), 'd', struct([['k', 'v'.repeat(1025)]])])), 'BAD_HINT');
  assertCode(
    () => peerFromSyrup(rec([symbol('tcp'), 'd', struct(Array.from({ length: 33 }, (_, i): [SyrupValue, SyrupValue] => ['k' + i, 'v']))])),
    'TOO_MANY_HINTS',
  );
  const ok32 = peerFromSyrup(rec([symbol('tcp'), 'd', struct(Array.from({ length: 32 }, (_, i): [SyrupValue, SyrupValue] => ['k' + i, 'v']))]));
  assertPeerShape(ok32);
  assert.deepStrictEqual(peerFromSyrup(rec([symbol('tcp'), 'd', struct([])])).hints, []);
  assert.equal(peerFromSyrup(rec([symbol('tcp'), 'd', false])).hints, false);
});

test('LOC-SYR-5: no field ignored, no extra field tolerated', () => {
  assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false, struct([])])), 'WRONG_ARITY');
  assertCode(() => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]), hex('00'), hex('00')])), 'WRONG_ARITY');
  assertCode(() => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]), 'my-object'])), 'BAD_FIELD_TYPE');
  assertCode(() => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), ['ocapn://d.tcp', hex('00')])), 'NOT_RECORD');
});

test('LOC-SYR-6: inner peer errors propagate unchanged; swiss checked after peer', () => {
  const peers: SyrupValue[] = [
    'x', 5n, false, [], struct([]), record(symbol('x')), record('ocapn-peer', []), record(symbol('ocapn-peer'), []),
    record(symbol('ocapn-peer'), ['tcp', 'd', false]), record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]),
    record(symbol('ocapn-peer'), [symbol('tcp'), '', false]), record(symbol('ocapn-peer'), [symbol('tcp'), 'd', true]),
    record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['', '']])]),
  ];
  for (const pv of peers) {
    let inner: LocatorErrorCode | undefined;
    try {
      peerFromSyrup(pv);
    } catch (e) {
      assert.ok(e instanceof LocatorError);
      inner = e.code;
    }
    assert.notEqual(inner, undefined);
    for (const swiss of [hex(''), 'bad', hex('00')]) {
      const v = record(symbol('ocapn-sturdyref'), [pv, swiss]);
      assertCode(() => sturdyRefFromSyrup(v), inner!, 'sturdyRefFromSyrup');
      assertCode(() => locatorFromSyrup(v), inner!, 'locatorFromSyrup');
    }
  }
  const P0 = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
  for (const s of [false, 5n, 'x', symbol('x'), [], struct([]), record(symbol('x')), 1.0]) {
    assertCode(() => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P0, s])), 'BAD_FIELD_TYPE');
  }
  assertSturdyShape(sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P0, new Uint8Array(1024)])));
  assertCode(() => sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P0, Buffer.alloc(1025)])), 'BAD_SWISS');
  const viaBuffer = sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P0, Buffer.from([1, 2])]));
  assertSturdyShape(viaBuffer);
});

test('LOC-SYR-7: locatorFromSyrup dispatches on the label symbol', () => {
  const P0 = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
  assert.deepStrictEqual(locatorFromSyrup(P0), pl('tcp', 'd'));
  assert.deepStrictEqual(locatorFromSyrup(record(symbol('ocapn-sturdyref'), [P0, hex('01')])), sr(pl('tcp', 'd'), hex('01')));
  assertCode(() => locatorFromSyrup(record('ocapn-peer', [symbol('tcp'), 'd', false])), 'WRONG_LABEL');
  assertCode(() => locatorFromSyrup(record('ocapn-sturdyref', [P0, hex('01')])), 'WRONG_LABEL');
  assertCode(() => locatorFromSyrup(record(symbol('ocapn-peer '), [symbol('tcp'), 'd', false])), 'WRONG_LABEL');
  for (const v of [false, true, 5n, 1.5, 'x', hex('00'), symbol('ocapn-peer'), [P0], struct([[symbol('ocapn-peer'), P0]])]) {
    assertCode(() => locatorFromSyrup(v), 'NOT_RECORD');
  }
  assertCode(() => locatorFromSyrup(record(symbol('ocapn-sturdyref'), [P0])), 'WRONG_ARITY');
});

// ---------- URI formatting ----------

test('LOC-URIF-1: percent-encoding of every byte value (unreserved raw, others %XX upper-case)', () => {
  const all = Uint8Array.from({ length: 256 }, (_, i) => i);
  let expected = '';
  for (let b = 0; b < 256; b++) {
    const ch = String.fromCharCode(b);
    expected += /^[A-Za-z0-9\-._~]$/.test(ch) ? ch : '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  assert.equal(formatUri(sturdyRef(peerLocator('tcp', 'd'), all)), 'ocapn://d.tcp/s/' + expected);
  let ascii = '';
  for (let c = 0; c < 128; c++) ascii += String.fromCharCode(c);
  assert.equal(formatUri(peerLocator('tcp', ascii)), 'ocapn://' + expected.slice(0, expected.indexOf('%80')) + '.tcp');
  assert.equal(formatUri(peerLocator('tcp', 'd', [['k', ascii]])), 'ocapn://d.tcp?k=' + expected.slice(0, expected.indexOf('%80')));
  assert.equal(formatUri(peerLocator('tcp', '\u{10FFFF}\u0080߿ࠀ')), 'ocapn://%F4%8F%BF%BF%C2%80%DF%BF%E0%A0%80.tcp');
  assert.equal(formatUri(peerLocator('tcp', 'd', [['a b', 'c+d']])), 'ocapn://d.tcp?a%20b=c%2Bd');
});

test('LOC-URIF-2: query entries in key order joined with &', () => {
  assert.equal(formatUri(peerLocator('tcp', 'd', [['b', ''], ['a', '']])), 'ocapn://d.tcp?a=&b=');
  assert.equal(formatUri(peerLocator('tcp', 'd', [['\u{1F600}', '2'], ['｡', '1']])), 'ocapn://d.tcp?%EF%BD%A1=1&%F0%9F%98%80=2');
  assert.equal(formatUri(peerLocator('tcp', 'd', [['b', '1'], ['aa', '2']])), 'ocapn://d.tcp?aa=2&b=1');
});

test('LOC-URIF-3: sturdyref swiss before query', () => {
  assert.equal(formatUri(sturdyRef(peerLocator('tcp', 'x.y', [['b', '1'], ['a', '2']]), hex('2b20'))), 'ocapn://x.y.tcp/s/%2B%20?a=2&b=1');
  assert.equal(formatUri(sturdyRef(peerLocator('tcp', 'd', []), hex('41'))), 'ocapn://d.tcp/s/A');
});

// ---------- URI parsing ----------

test('LOC-URIP-1: URI_TOO_LONG is decided before any character is examined', () => {
  assertCode(() => parseUri('x'.repeat(131073)), 'URI_TOO_LONG');
  assertCode(() => parseUri('#'.repeat(131073)), 'URI_TOO_LONG');
  assertCode(() => parseUri('\uD800'.repeat(131073)), 'URI_TOO_LONG');
  assertCode(() => parseUri('ocapn://' + 'a'.repeat(131065) + '.tcp'), 'URI_TOO_LONG');
  assertCode(() => parseUri('x'.repeat(131072)), 'BAD_SCHEME');
});

test('LOC-URIP-2: scheme is ASCII case-insensitive and exact', () => {
  for (const s of ['ocapn://', 'OCAPN://', 'oCaPn://', 'Ocapn://']) assert.deepStrictEqual(parseUri(s + 'abc.onion'), pl('onion', 'abc'));
  for (const s of ['', 'o', 'ocapn:/', 'ocapn:', 'ocapn', '\tocapn://a.b', 'ｏcapn://abc.onion', 'ocapn:\\\\abc.onion', 'ocapn//abc.onion', 'ocap://abc.onion', 'ocapnn://abc.onion', 'ocapN:/∕abc.onion', 'ocapn\u0000//abc.onion', 'xocapn://abc.onion']) {
    assertCode(() => parseUri(s), 'BAD_SCHEME', JSON.stringify(s));
  }
  // Exactly 8 characters "ocapn://" with nothing after: the scheme passes.
  assertCode(() => parseUri('OCAPN://'), 'MISSING_SEPARATOR');
});

test('LOC-URIP-3: # anywhere after the scheme is FRAGMENT', () => {
  for (const u of ['ocapn://#', 'ocapn://a#.tcp', 'ocapn://a.tcp/s/#x', 'ocapn://a.tcp?#', 'ocapn://a.tcp?a=b&c=#', 'ocapn://[#]', 'ocapn://a b#']) {
    assertCode(() => parseUri(u), 'FRAGMENT', u);
  }
  assert.deepStrictEqual(parseUri('ocapn://a%23.tcp'), pl('tcp', 'a#'));
});

test('LOC-URIP-4: query splits at the first ?, path at the first /', () => {
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?a=b?c'), pl('tcp', 'd', [['a', 'b?c']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?a=/s/x'), pl('tcp', 'd', [['a', '/s/x']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp??=x'), pl('tcp', 'd', [['?', 'x']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp/s/x?a=?'), sr(pl('tcp', 'd', [['a', '?']]), hex('78')));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?/=1/'), pl('tcp', 'd', [['/', '1/']]));
});

test('LOC-URIP-5: authority character set', () => {
  for (const ch of [':', '@', '[', ']', ' ', '\\', '"', '<', '>', '^', '`', '{', '|', '}', '\u007F', '\u0000', '\t', '\n', 'é', '\uD800', '\u{1F600}', '．']) {
    assertCode(() => parseUri('ocapn://a' + ch + 'b.tcp'), 'BAD_CHAR', JSON.stringify(ch));
    assertCode(() => parseUri('ocapn://ab.tcp' + ch), 'BAD_CHAR', 'after transport ' + JSON.stringify(ch));
  }
  for (const ch of "!$&'()*+,;=-_~".split('')) {
    assert.deepStrictEqual(parseUri('ocapn://a' + ch + 'b.tcp'), pl('tcp', 'a' + ch + 'b'), ch);
  }
});

test('LOC-URIP-6: split at the last raw .', () => {
  assert.deepStrictEqual(parseUri('ocapn://a.b.c.tcp'), pl('tcp', 'a.b.c'));
  assert.deepStrictEqual(parseUri('ocapn://a%2Etcp.onion'), pl('onion', 'a.tcp'));
  assertCode(() => parseUri('ocapn://a%2Etcp'), 'MISSING_SEPARATOR');
  assertCode(() => parseUri('ocapn://abc/s/x.y'), 'MISSING_SEPARATOR', 'a . in the path is not the separator');
  assertCode(() => parseUri('ocapn://abc?a=b.c'), 'MISSING_SEPARATOR', 'a . in the query is not the separator');
});

test('LOC-URIP-7: transport is verbatim', () => {
  for (const t of ['T', 'tcP', 't%63p', 'tcp!', "tcp'", 'tcp=', 'tcp&', 'tcp(', 'tcp*', 'tcp,', 'tcp;', 'tcp$']) {
    assertCode(() => parseUri('ocapn://d.' + t), 'BAD_TRANSPORT', t);
  }
  assert.deepStrictEqual(parseUri('ocapn://d.a_b-9'), pl('a_b-9', 'd'));
});

test('LOC-URIP-8: percent-decoding', () => {
  assert.deepStrictEqual(parseUri('ocapn://%4a%4A%6b.tcp'), pl('tcp', 'JJk'));
  for (const u of ['ocapn://%.tcp', 'ocapn://%4.tcp', 'ocapn://%g0.tcp', 'ocapn://%0g.tcp', 'ocapn://a%%41.tcp', 'ocapn://%+1.tcp', 'ocapn://%-1.tcp']) {
    assertCode(() => parseUri(u), 'BAD_PERCENT', u);
  }
  assertCode(() => parseUri('ocapn://d.tcp?k=%'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp?k=%4'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp?%=v'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp/s/%'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp/s/%x1'), 'BAD_PERCENT');
  assert.deepStrictEqual(parseUri('ocapn://d.tcp/s/%2525'), sr(pl('tcp', 'd'), hex('253235')));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?k=%2B+%2b'), pl('tcp', 'd', [['k', '+ +']]));
});

test('LOC-URIP-9: UTF-8 decoding is strict and keeps a leading BOM', () => {
  assert.deepStrictEqual(parseUri('ocapn://%EF%BB%BF.tcp'), pl('tcp', '﻿'));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?%EF%BB%BFk=%EF%BB%BF'), pl('tcp', 'd', [['﻿k', '﻿']]));
  for (const bad of ['%80', '%BF', '%C0%80', '%C1%BF', '%E0%80%80', '%E0%9F%BF', '%F0%80%80%80', '%F0%8F%BF%BF', '%ED%BF%BF', '%F4%90%80%80', '%F5%80%80%80', '%F8%88%80%80%80', '%FE', '%E2%82', '%F0%9F%98', 'a%C3', '%C3a']) {
    assertCode(() => parseUri('ocapn://' + bad + '.tcp'), 'BAD_UTF8', bad);
    assertCode(() => parseUri('ocapn://d.tcp?k=' + bad), 'BAD_UTF8', 'value ' + bad);
    assertCode(() => parseUri('ocapn://d.tcp?' + bad + '=v'), 'BAD_UTF8', 'key ' + bad);
  }
  assert.deepStrictEqual(parseUri('ocapn://%F4%8F%BF%BF%EF%BF%BF%EE%80%80.tcp'), pl('tcp', '\u{10FFFF}￿'));
});

test('LOC-URIP-10: designator: raw + is itself, %2E is data', () => {
  assert.deepStrictEqual(parseUri('ocapn://a+b.tcp'), pl('tcp', 'a+b'));
  assert.deepStrictEqual(parseUri('ocapn://+.tcp'), pl('tcp', '+'));
  assert.deepStrictEqual(parseUri('ocapn://%2E.tcp'), pl('tcp', '.'));
  assertCode(() => parseUri('ocapn://%00%2.tcp'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://' + '%C3%B6'.repeat(512) + 'a.tcp'), 'BAD_DESIGNATOR');
  assert.deepStrictEqual(parseUri('ocapn://' + '%C3%B6'.repeat(512) + '.tcp'), pl('tcp', 'ö'.repeat(512)));
});

test('LOC-URIP-11: path is empty or /s/<segment>; swiss bytes are not UTF-8 decoded', () => {
  assert.deepStrictEqual(parseUri('ocapn://d.tcp/s/+'), sr(pl('tcp', 'd'), hex('2b')));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp/s/%FF%C3'), sr(pl('tcp', 'd'), hex('ffc3')));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp/s/:@'), sr(pl('tcp', 'd'), hex('3a40')));
  for (const p of ['/s', '/S/x', '/s//', '/s/x/', '/s/x/y', '/x', '//', '/ s/x', '/s%2Fx', '/%73/x', '/sx']) {
    assertCode(() => parseUri('ocapn://d.tcp' + p), 'BAD_PATH', p);
  }
  for (const ch of ['[', ']', ' ', '"', '\\', '^', '`', '{', '|', '}', '<', '>', 'é', '\uD800']) {
    assertCode(() => parseUri('ocapn://d.tcp/s/a' + ch), 'BAD_CHAR', JSON.stringify(ch));
  }
  assertCode(() => parseUri('ocapn://d.tcp/s/a b/c'), 'BAD_PATH', '/ in G is checked before characters');
  assertCode(() => parseUri('ocapn://d.tcp/s/' + '%41'.repeat(1025)), 'BAD_SWISS');
  assertSturdyShape(asSturdy(parseUri('ocapn://d.tcp/s/' + '%41'.repeat(1024))));
});

test('LOC-URIP-12: no query or an empty query gives false hints', () => {
  assert.equal(asPeer(parseUri('ocapn://d.tcp')).hints, false);
  assert.equal(asPeer(parseUri('ocapn://d.tcp?')).hints, false);
  assert.equal(asSturdy(parseUri('ocapn://d.tcp/s/x')).peer.hints, false);
  assert.equal(asSturdy(parseUri('ocapn://d.tcp/s/x?')).peer.hints, false);
});

test('LOC-URIP-13: query pairs, + as space, first =, key order, never []', () => {
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?a=1&b=2&c=3'), pl('tcp', 'd', [['a', '1'], ['b', '2'], ['c', '3']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?k==='), pl('tcp', 'd', [['k', '==']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?+=+'), pl('tcp', 'd', [[' ', ' ']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?k=:@/?'), pl('tcp', 'd', [['k', ':@/?']]));
  assert.deepStrictEqual(parseUri('ocapn://d.tcp?%F0%9F%98%80=2&%EF%BD%A1=1'), pl('tcp', 'd', [['｡', '1'], ['\u{1F600}', '2']]));
  for (const ch of ['[', ']', ' ', '"', '\\', '^', '`', '{', '|', '}', '<', '>', 'é', '\uD800', '\u0000']) {
    assertCode(() => parseUri('ocapn://d.tcp?k=a' + ch), 'BAD_CHAR', JSON.stringify(ch));
  }
  assertCode(() => parseUri('ocapn://d.tcp?' + Array.from({ length: 33 }, () => '[').join('&')), 'BAD_CHAR', 'characters before count');
  assertCode(() => parseUri('ocapn://d.tcp?' + Array.from({ length: 33 }, () => '%').join('&')), 'TOO_MANY_HINTS', 'count before decoding');
  assertCode(() => parseUri('ocapn://d.tcp?k=%FF&'), 'BAD_UTF8', 'pairs processed left to right');
  assertCode(() => parseUri('ocapn://d.tcp?k=v&k=%'), 'BAD_PERCENT', 'decode before duplicate check');
  assertCode(() => parseUri('ocapn://d.tcp?k=v&k=' + 'v'.repeat(1025)), 'BAD_HINT', 'value check before duplicate check');
  assertCode(() => parseUri('ocapn://d.tcp?%FF=%'), 'BAD_UTF8', 'key decoded (PD then UD) before value');
  assertCode(() => parseUri('ocapn://d.tcp?=%FF'), 'BAD_UTF8', 'value decoded before the key is checked');
  assertCode(() => parseUri('ocapn://d.tcp?%ED%A0%80=v'), 'BAD_UTF8');
  assert.equal(asPeer(parseUri('ocapn://d.tcp?k=')).hints !== false, true);
});

test('LOC-URIP-14: authority before path before query', () => {
  assertCode(() => parseUri('ocapn://a b.tcp/x?%'), 'BAD_CHAR');
  assertCode(() => parseUri('ocapn://ab/x?%'), 'MISSING_SEPARATOR');
  assertCode(() => parseUri('ocapn://%.Tcp/x?%'), 'BAD_TRANSPORT');
  assertCode(() => parseUri('ocapn://%.tcp/x?%'), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp/x?%'), 'BAD_PATH');
  assertCode(() => parseUri('ocapn://d.tcp/s/%?['), 'BAD_PERCENT');
  assertCode(() => parseUri('ocapn://d.tcp/s/x?['), 'BAD_CHAR');
  assertCode(() => parseUri('HTTP://x'), 'BAD_SCHEME');
  assertCode(() => parseUri('ocapn://x' + '#'), 'FRAGMENT');
});

test('LOC-URIP-15: no trimming, no IRIs, no other paths', () => {
  for (const u of ['ocapn://abc.onion ', 'ocapn://abc.onion\n', 'ocapn://abc.onion\r\n', 'ocapn://abc.onion\t']) {
    assertCode(() => parseUri(u), 'BAD_CHAR', JSON.stringify(u));
  }
  assertCode(() => parseUri(' ocapn://abc.onion'), 'BAD_SCHEME');
  assertCode(() => parseUri('ocapn://abc.onion/'), 'BAD_PATH');
  assertCode(() => parseUri('ocapn://abc.onion/s/x/'), 'BAD_PATH');
  assertCode(() => parseUri('ocapn://熊.onion'), 'BAD_CHAR');
  assert.equal(parseUri('ocapn://abc.onion').kind, 'peer');
  assert.equal(parseUri('ocapn://abc.onion/s/x').kind, 'sturdyref');
});

// ---------- Identity ----------

test('LOC-ID-1: samePeer compares transport and designator exactly', () => {
  assert.equal(samePeer(peerLocator('tcp', 'd', [['a', '1']]), { kind: 'peer', transport: 'tcp', designator: 'd', hints: [['b', '2'], ['a', '3']] }), true);
  assert.equal(samePeer(peerLocator('tcp', 'ab'), peerLocator('tcp', 'a​b')), false);
  assert.equal(samePeer(peerLocator('tcp', 'ﬁ'), peerLocator('tcp', 'fi')), false);
  assert.equal(samePeer(peerLocator('tcp-x', 'd'), peerLocator('tcp_x', 'd')), false);
  assert.equal(samePeer(peerLocator('tcp', 'a.b'), peerLocator('b', 'a')), false);
});

test('LOC-ID-2: peerKey is the hint-free canonical URI', () => {
  for (const p of [peerLocator('tcp', 'd', [['k', 'v']]), peerLocator('onion', 'a.b/c?d#e'), peerLocator('x', '\u0000\u{1F600}', [])]) {
    assert.equal(peerKey(p), formatUri(peerLocator(p.transport, p.designator)));
  }
  assert.equal(peerKey({ kind: 'peer', transport: 'tcp', designator: 'A b', hints: [['z', ''], ['a', '']] }), 'ocapn://A%20b.tcp');
});

test('LOC-ID-3: peerKey equality matches samePeer on tricky pairs', () => {
  const ps = [
    peerLocator('tcp', 'a.b'), peerLocator('b', 'a'), peerLocator('tcp', 'a'),
    peerLocator('a', 'b'), peerLocator('tcp', 'A'), peerLocator('tcp', '%41'), peerLocator('tcp', 'a.'),
    peerLocator('tcp', 'a', [['k', 'v']]), peerLocator('tcp', 'a', []), peerLocator('tcpx', 'a'), peerLocator('tcp', 'a.tcp'),
  ];
  for (const a of ps) for (const b of ps) assert.equal(peerKey(a) === peerKey(b), samePeer(a, b));
});

// ---------- Round trips (examples; the random versions are in property.test.ts) ----------

test('LOC-RT-1: [] and false are each preserved through Syrup', () => {
  for (const h of [false, []] as const) {
    const p = peerLocator('tcp', 'd', h);
    assert.deepStrictEqual(peerFromSyrup(peerToSyrup(p)), p);
    const r = sturdyRef(p, hex('01'));
    assert.deepStrictEqual(sturdyRefFromSyrup(sturdyRefToSyrup(r)), r);
    assert.deepStrictEqual(locatorFromSyrup(locatorToSyrup(r)), r);
  }
});

test('LOC-RT-2: a decoded {} stays {} on re-encode', () => {
  const b = hex('3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e33226162637b7d3e393a6d792d6f626a6563743e');
  assert.equal(toHex(encode(sturdyRefToSyrup(sturdyRefFromSyrup(decode(b))))), toHex(b));
});

test('LOC-RT-3: the URI form loses only [] hints', () => {
  const r = sturdyRef(peerLocator('tcp', 'd', []), hex('01'));
  assert.deepStrictEqual(parseUri(formatUri(r)), sr(pl('tcp', 'd'), hex('01')));
});

test('LOC-RT-4: canonical form is a fixed point', () => {
  for (const u of ['OCAPN://%61.tcp?b=+&a=%2b', 'ocapn://x.y/s/++?', 'ocapn://%7e.tcp?%7e=%7e']) {
    const c = formatUri(parseUri(u));
    assert.deepStrictEqual(parseUri(c), parseUri(u));
    assert.equal(formatUri(parseUri(c)), c);
  }
});

// ---------- Errors and limits ----------

test('LOC-ERR-1: failures from every entry point are LocatorError with name LocatorError', () => {
  const bad: PeerLocator = { kind: 'peer', transport: '', designator: 'd', hints: false };
  const calls: [string, () => unknown, LocatorErrorCode][] = [
    ['peerLocator', () => peerLocator('', 'd'), 'BAD_TRANSPORT'],
    ['sturdyRef', () => sturdyRef(bad, hex('00')), 'BAD_TRANSPORT'],
    ['peerToSyrup', () => peerToSyrup(bad), 'BAD_TRANSPORT'],
    ['sturdyRefToSyrup', () => sturdyRefToSyrup({ kind: 'sturdyref', peer: bad, swissNum: hex('00') }), 'BAD_TRANSPORT'],
    ['locatorToSyrup', () => locatorToSyrup(bad), 'BAD_TRANSPORT'],
    ['peerFromSyrup', () => peerFromSyrup(5n), 'NOT_RECORD'],
    ['sturdyRefFromSyrup', () => sturdyRefFromSyrup(5n), 'NOT_RECORD'],
    ['locatorFromSyrup', () => locatorFromSyrup(5n), 'NOT_RECORD'],
    ['formatUri', () => formatUri(bad), 'BAD_TRANSPORT'],
    ['parseUri', () => parseUri('x'), 'BAD_SCHEME'],
    ['samePeer', () => samePeer(bad, bad), 'BAD_TRANSPORT'],
    ['peerKey', () => peerKey(bad), 'BAD_TRANSPORT'],
  ];
  for (const [name, fn, code] of calls) {
    try {
      fn();
      assert.fail(`${name} returned`);
    } catch (e) {
      assertLocatorError(e, code, name);
    }
  }
});

test('LOC-ERR-2: the LocatorError constructor, for every code', () => {
  for (const code of ALL_CODES) {
    const e = new LocatorError(code, 'm ' + code);
    assert.equal(e.code, code);
    assert.equal(e.message, 'm ' + code);
    assert.equal(e.name, 'LocatorError');
    assert.ok(e instanceof LocatorError);
    assert.ok(e instanceof Error);
  }
});

test('LOC-ERR-3: deep or odd typed inputs throw only LocatorError (no stack overflow)', () => {
  let v: SyrupValue = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
  for (let i = 0; i < 100000; i++) v = record(symbol('ocapn-sturdyref'), [v, hex('00')]);
  assertCode(() => sturdyRefFromSyrup(v), 'WRONG_LABEL');
  assertCode(() => locatorFromSyrup(v), 'WRONG_LABEL');
  assertCode(() => peerFromSyrup(v), 'WRONG_LABEL');
  let l: SyrupValue = [];
  for (let i = 0; i < 100000; i++) l = [l];
  assertCode(() => locatorFromSyrup(l), 'NOT_RECORD');
  assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', l])), 'BAD_FIELD_TYPE');
  const st1: SyrupStruct = { kind: 'struct', entries: [[l, l]] };
  const st2: SyrupStruct = { kind: 'struct', entries: [['k', l]] };
  assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', st1])), 'BAD_HINT');
  assertCode(() => peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', st2])), 'BAD_HINT');
  assertCode(() => parseUri('ocapn://' + '%'.repeat(100000) + '.tcp'), 'BAD_PERCENT');
});

test('LOC-LIM-1: LOCATOR_LIMITS is frozen, exact and ordered', () => {
  assert.ok(Object.isFrozen(LOCATOR_LIMITS));
  assert.deepStrictEqual(LOCATOR_LIMITS, {
    maxTransportLength: 64,
    maxDesignatorBytes: 1024,
    maxHints: 32,
    maxHintKeyBytes: 64,
    maxHintValueBytes: 1024,
    maxSwissBytes: 1024,
    maxUriLength: 131072,
  });
  assert.deepStrictEqual(Object.keys(LOCATOR_LIMITS), [
    'maxTransportLength', 'maxDesignatorBytes', 'maxHints', 'maxHintKeyBytes', 'maxHintValueBytes', 'maxSwissBytes', 'maxUriLength',
  ]);
});

test('LOC-URIP-15, LOC-RT-3: reference parser agrees on a few hand-picked inputs (oracle sanity)', () => {
  for (const u of ['ocapn://d.tcp?k=a+b', 'ocapn://d.tcp/s/%00', 'ocapn://a.b.c']) {
    const r = refParse(u);
    assert.ok(r.ok);
    assert.deepStrictEqual(parseUri(u), r.value);
  }
});

