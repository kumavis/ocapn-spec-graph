// Property and fuzz tests with the reference model (ref.ts) as oracle. Fixed seeds throughout.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import type { SyrupStructEntry, SyrupValue } from '../../syrup/index.ts';
import { decode, encode, isRecord, isStruct, record, struct, symbol } from '../../syrup/index.ts';
import * as Impl from '../index.ts';
import type { HintEntry, Locator, PeerLocator } from '../index.ts';
import type { Api } from './api.ts';
import { maybeBadLocator, maybeBadPeer, randLocator, randPeer } from './generators.ts';
import { ref, refEncode } from './ref.ts';
import { assertLocatorShape, maybeShape } from './shape.ts';
import { Rng, outcome, sameOutcome, show, toHex } from './util.ts';
import { M, N, U } from './vectors.ts';

const impl: Api = Impl;

/** The normal form, computed by the reference. */
function normal(x: Locator): Locator {
  if (x.kind === 'peer') return ref.peerLocator(x.transport, x.designator, x.hints);
  return ref.sturdyRef(x.peer, x.swissNum);
}
const describe = (x: Locator): string => JSON.stringify(x, (_k, v: unknown) => (v instanceof Uint8Array ? toHex(v) : v));

const ALPHABET = /^[A-Za-z0-9\-._~:/?=&%]*$/;

test('LOC-RT-3, LOC-RT-4, LOC-URIF-4, LOC-URIF-2, LOC-URIF-3: random valid locators round-trip through the URI form', () => {
  const rng = new Rng(0x10c0001);
  for (let i = 0; i < 1500; i++) {
    const x = randLocator(rng);
    const what = `#${i} ${describe(x).slice(0, 300)}`;
    const u = impl.formatUri(x);
    assert.equal(u, ref.formatUri(x), `${what}: formatUri equals the reference`);
    // LOC-URIF-4
    assert.ok(ALPHABET.test(u), `${what}: alphabet ${show(u)}`);
    assert.ok(u.startsWith('ocapn://'), what);
    assert.ok(!/%(?![0-9A-F]{2})/.test(u), `${what}: every % is followed by two upper-case hex digits`);
    assert.ok(!u.includes('+') && !u.includes('#'), what);
    const hints = x.kind === 'peer' ? x.hints : x.peer.hints;
    assert.equal(u.endsWith('?'), Array.isArray(hints) && hints.length === 0, `${what}: ends in ? iff hints are []`);
    if (x.kind === 'sturdyref') {
      const path = u.slice(8).split('?')[0]!;
      const seg = path.slice(path.indexOf('/'));
      assert.equal(seg === '/s/', x.swissNum.byteLength === 0, `${what}: path is /s/ alone iff the swiss number is empty`);
    } else {
      assert.ok(!u.slice(8).split('?')[0]!.includes('/'), `${what}: a peer URI has no path`);
    }
    assert.ok(u.length <= 109154, what);
    // LOC-RT-3
    const back = impl.parseUri(u);
    assertLocatorShape(back, what);
    assert.deepStrictEqual(back, normal(x), `${what}: parseUri(formatUri(x)) is the normal form`);
    // LOC-RT-4
    assert.equal(impl.formatUri(back), u, `${what}: formatUri(parseUri(c)) === c`);
  }
});

test('LOC-RT-1, LOC-RT-2, LOC-SYR-3, LOC-SYR-1, LOC-SYR-2: random valid locators round-trip through Syrup, bytes match the hand-written encoder', () => {
  const rng = new Rng(0x10c0002);
  for (let i = 0; i < 1500; i++) {
    const x = randLocator(rng);
    const what = `#${i} ${describe(x).slice(0, 300)}`;
    const rec = impl.locatorToSyrup(x);
    const bytes = encode(rec);
    assert.equal(toHex(bytes), toHex(refEncode(x)), `${what}: encoding (LOC-SYR-3)`);
    assert.deepStrictEqual(rec, ref.locatorToSyrup(x), `${what}: record built as LOC-SYR-1/2 say`);
    const direct = x.kind === 'peer' ? impl.peerToSyrup(x) : impl.sturdyRefToSyrup(x);
    assert.deepStrictEqual(direct, rec, `${what}: locatorToSyrup dispatches on kind`);
    // LOC-RT-1 (directly and through the bytes)
    for (const v of [rec, decode(bytes)]) {
      const back = x.kind === 'peer' ? impl.peerFromSyrup(v) : impl.sturdyRefFromSyrup(v);
      assertLocatorShape(back, what);
      assert.deepStrictEqual(back, normal(x), `${what}: fromSyrup(toSyrup(x)) is the normal form`);
      // LOC-RT-2
      const again = back.kind === 'peer' ? impl.peerToSyrup(back) : impl.sturdyRefToSyrup(back);
      assert.equal(toHex(encode(again)), toHex(bytes), `${what}: re-encoding is byte-identical`);
    }
  }
});

test('LOC-ID-3, LOC-ID-1, LOC-ID-2: peerKey equal exactly when samePeer', () => {
  const rng = new Rng(0x10c0003);
  const ts = ['tcp', 'TCP', 'c', 'b%2Ec', 'a', '', 'a/b', 'b', 'x%', 'é', 'é'];
  const ds = ['d', 'a.b', 'a', '', 'D', 'a.b.c', 'x.', '.', 'a%2Eb', 'b.c', 'é', 'é', 'a b', 'a%20b'];
  const peers: PeerLocator[] = [];
  for (let i = 0; i < 160; i++) {
    const base = rng.bool(0.8)
      ? { kind: 'peer' as const, transport: rng.pick(ts), designator: rng.pick(ds), hints: randPeer(rng).hints }
      : randPeer(rng);
    peers.push(base);
  }
  for (const a of peers) {
    const ka = impl.peerKey(a);
    assert.equal(ka, ref.peerKey(a));
    assert.equal(ka, impl.formatUri(impl.peerLocator(a.transport, a.designator)), 'LOC-ID-2');
    for (const b of peers) {
      const same = impl.samePeer(a, b);
      assert.equal(same, a.transport === b.transport && a.designator === b.designator, 'LOC-ID-1');
      assert.equal(impl.peerKey(b) === ka, same, `LOC-ID-3 ${describe(a)} ${describe(b)}`);
    }
  }
});

test('LOC-CTOR-2: permuting hint entries never changes any result', () => {
  const rng = new Rng(0x10c0004);
  for (let i = 0; i < 400; i++) {
    const p = randPeer(rng);
    if (p.hints === false || p.hints.length < 2) continue;
    const q: PeerLocator = { ...p, hints: rng.shuffle(p.hints) };
    const sw = new Uint8Array([1, 2, 3]);
    assert.deepStrictEqual(impl.peerLocator(q.transport, q.designator, q.hints), impl.peerLocator(p.transport, p.designator, p.hints));
    assert.deepStrictEqual(impl.sturdyRef(q, sw), impl.sturdyRef(p, sw));
    assert.deepStrictEqual(impl.peerToSyrup(q), impl.peerToSyrup(p));
    assert.deepStrictEqual(impl.sturdyRefToSyrup({ kind: 'sturdyref', peer: q, swissNum: sw }), impl.sturdyRefToSyrup({ kind: 'sturdyref', peer: p, swissNum: sw }));
    assert.equal(impl.formatUri(q), impl.formatUri(p));
    assert.equal(impl.formatUri({ kind: 'sturdyref', peer: q, swissNum: sw }), impl.formatUri({ kind: 'sturdyref', peer: p, swissNum: sw }));
    assert.equal(impl.peerKey(q), impl.peerKey(p));
    assert.equal(impl.samePeer(q, p), true);
  }
});

test('LOC-VAL-8, LOC-VAL-7, LOC-VAL-5, LOC-ERR-3: possibly-invalid typed locators give the reference outcome at every entry point', () => {
  const rng = new Rng(0x10c0005);
  for (let i = 0; i < 1500; i++) {
    const x = maybeBadLocator(rng);
    const y = maybeBadPeer(rng);
    const what = `#${i} ${describe(x).slice(0, 300)}`;
    const peerOf = x.kind === 'peer' ? x : x.peer;
    const calls: [string, (L: Api) => unknown][] = [
      ['formatUri', (L) => L.formatUri(x)],
      ['locatorToSyrup', (L) => L.locatorToSyrup(x)],
      ['peerToSyrup', (L) => L.peerToSyrup(peerOf)],
      ['peerKey', (L) => L.peerKey(peerOf)],
      ['samePeer', (L) => L.samePeer(peerOf, y)],
      ['samePeer2', (L) => L.samePeer(y, peerOf)],
      ['peerLocator', (L) => L.peerLocator(peerOf.transport, peerOf.designator, peerOf.hints)],
    ];
    if (x.kind === 'sturdyref') {
      calls.push(['sturdyRef', (L) => L.sturdyRef(x.peer, x.swissNum)]);
      calls.push(['sturdyRefToSyrup', (L) => L.sturdyRefToSyrup(x)]);
    }
    for (const [name, f] of calls) {
      const got = outcome(impl, () => f(impl));
      if (got.ok) maybeShape(got.value, `${what} ${name}`);
      sameOutcome(got, outcome(ref, () => f(ref)), `${what} ${name}`);
    }
  }
});

// ---------- URI mutation fuzz ----------

const POOL = [...'%./?#&=+ AaSs0FfGgE2-_~:@[]!\\*\'()$,;"<>`^{}|', 'é', '\uD800', '\uDC00', '﻿', '\u{1F600}', '\t', '\n', '\u0000'];
const HEXS = '0123456789abcdefABCDEFgZ';

function mutateUri(rng: Rng, s: string): string {
  let u = s;
  const n = 1 + rng.int(3);
  for (let j = 0; j < n; j++) {
    const i = rng.int(u.length + 1);
    switch (rng.int(9)) {
      case 0: u = u.slice(0, i) + rng.pick(POOL) + u.slice(i); break;
      case 1: u = u.slice(0, i) + u.slice(i + 1); break;
      case 2: u = u.slice(0, i) + rng.pick(POOL) + u.slice(i + 1); break;
      case 3: {
        const c = u[i] ?? '';
        u = u.slice(0, i) + (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()) + u.slice(i + 1);
        break;
      }
      case 4: u = u.slice(0, i) + '%' + rng.pick([...HEXS]) + rng.pick([...HEXS]) + u.slice(i); break;
      case 5: {
        const k = rng.int(u.length + 1);
        const a = Math.min(i, k);
        const b = Math.max(i, k);
        u = u.slice(0, b) + u.slice(a, b) + u.slice(b);
        break;
      }
      case 6: u = u.slice(0, i); break;
      case 7: u = u.slice(0, i) + rng.pick(['/s/', '?', '&', '=', '.', '%2E', '%FF', '%C3', '+', 'AA', '/s/AP8', '?k=v', '&k=v']) + u.slice(i); break;
      default: u = u.slice(0, i) + rng.pick(['%ED%A0%80', '%C0%AF', '%F4%90%80%80', '%EF%BB%BF', '%E2%82', '%F0%9F%98%80']) + u.slice(i); break;
    }
  }
  return u;
}

test('LOC-URIP-14, LOC-URIP-15, LOC-ERR-3, LOC-RT-4: mutated URIs give the reference outcome (same code or same value)', () => {
  const rng = new Rng(0x10c0006);
  const seeds: string[] = [...U.map((v) => v.uri), ...N.map((v) => v.input), ...M.map((v) => v.input)];
  for (let i = 0; i < 300; i++) seeds.push(ref.formatUri(randLocator(rng)));
  let accepted = 0;
  for (let i = 0; i < 12000; i++) {
    const u = mutateUri(rng, rng.pick(seeds));
    const want = outcome(ref, () => ref.parseUri(u));
    const got = outcome(impl, () => impl.parseUri(u));
    sameOutcome(got, want, `parseUri(${show(u)})`);
    if (got.ok) {
      accepted++;
      maybeShape(got.value, show(u));
      const x = impl.parseUri(u);
      const c = impl.formatUri(x);
      assert.deepStrictEqual(impl.parseUri(c), x, `LOC-RT-4 ${show(u)}`);
      assert.equal(impl.formatUri(impl.parseUri(c)), c, `LOC-RT-4 ${show(u)}`);
    }
  }
  assert.ok(accepted > 500, `enough mutants are accepted (${accepted})`);
});

// ---------- Syrup value mutation fuzz ----------

const P = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);
function scalar(rng: Rng): SyrupValue {
  return rng.pick<SyrupValue>([
    true, false, 0n, 1n, 1.5, Number.NaN, '', 'tcp', 'd', '\uD800', 'x'.repeat(1025), 'é'.repeat(513), symbol('tcp'),
    Symbol('tcp'), symbol(''), symbol('a.b'), symbol('\uDC00'), symbol('t'.repeat(65)), symbol('ocapn-peer'), 'ocapn-peer',
    Symbol('ocapn-peer'), new Uint8Array(1), new Uint8Array(0), new Uint8Array(1025), Buffer.from([1, 2]), [], [P], struct([]),
    struct([['k', 'v']]), record(symbol('ocapn-peer')), P, record(symbol('ocapn-sturdyref'), [P, new Uint8Array(1)]),
    record('ocapn-peer', [symbol('tcp'), 'd', false]),
  ]);
}

function mutateSyrup(rng: Rng, v: SyrupValue, depth: number): SyrupValue {
  if (depth > 3 || rng.bool(0.12)) return scalar(rng);
  if (isRecord(v)) {
    const fields = [...v.fields];
    switch (rng.int(5)) {
      case 0: return record(rng.bool() ? scalar(rng) : mutateSyrup(rng, v.label, depth + 1), fields);
      case 1: fields.splice(rng.int(fields.length + 1), 0, scalar(rng)); return record(v.label, fields);
      case 2: if (fields.length > 0) fields.splice(rng.int(fields.length), 1); return record(v.label, fields);
      default: {
        if (fields.length === 0) return record(v.label, [scalar(rng)]);
        const i = rng.int(fields.length);
        fields[i] = mutateSyrup(rng, fields[i]!, depth + 1);
        return record(v.label, fields);
      }
    }
  }
  if (isStruct(v)) {
    const es: SyrupStructEntry[] = [...v.entries];
    switch (rng.int(6)) {
      case 0: es.splice(rng.int(es.length + 1), 0, [rng.bool() ? scalar(rng) : 'k' + rng.int(5), rng.bool() ? scalar(rng) : 'v']); break;
      case 1: if (es.length > 0) es.splice(rng.int(es.length), 1); break;
      case 2: if (es.length > 0) es.splice(rng.int(es.length + 1), 0, [es[rng.int(es.length)]![0], 'dup']); break;
      case 3: for (let i = es.length; i < 33 + rng.int(2); i++) es.push([rng.bool(0.1) ? scalar(rng) : 'z' + i, 'v']); break;
      case 4: if (es.length > 0) { const i = rng.int(es.length); es[i] = [es[i]![0], scalar(rng)]; } break;
      default: if (es.length > 0) { const i = rng.int(es.length); es[i] = [scalar(rng), es[i]![1]]; } break;
    }
    return struct(rng.shuffle(es));
  }
  if (typeof v === 'string') return rng.pick([v + '\uD800', v + 'x'.repeat(1025), v + '.', symbol(v), v.toUpperCase()]);
  if (typeof v === 'symbol') {
    const name = Symbol.keyFor(v) ?? 'tcp';
    return rng.pick<SyrupValue>([Symbol(name), symbol(name + '.x'), symbol(name + '\uD800'), symbol(name + 't'.repeat(64)), name]);
  }
  if (v instanceof Uint8Array) return rng.pick<SyrupValue>([new Uint8Array(1025), Buffer.from(v), [...v].map((b) => BigInt(b)), 'swiss']);
  return scalar(rng);
}

test('LOC-SYR-4, LOC-SYR-6, LOC-SYR-5, LOC-ERR-3: mutated Syrup values give the reference outcome in both fromSyrup functions', () => {
  const rng = new Rng(0x10c0007);
  let okCount = 0;
  for (let i = 0; i < 6000; i++) {
    const base = ref.locatorToSyrup(randLocator(rng));
    const v = rng.bool(0.1) ? base : mutateSyrup(rng, base, 0);
    for (const name of ['peerFromSyrup', 'sturdyRefFromSyrup'] as const) {
      const got = outcome(impl, () => impl[name](v));
      if (got.ok) {
        okCount++;
        maybeShape(got.value, `#${i} ${name}`);
      }
      sameOutcome(got, outcome(ref, () => ref[name](v)), `#${i} ${name}`);
    }
  }
  assert.ok(okCount > 300, `enough mutants are accepted (${okCount})`);
});

test('LOC-RT-2, LOC-SYR-4, LOC-SYR-6, LOC-ERR-3: byte-mutated encodings that decode give the reference outcome and re-encode identically', () => {
  const rng = new Rng(0x10c0008);
  let decoded = 0;
  let accepted = 0;
  for (let i = 0; i < 8000; i++) {
    const x = randLocator(rng);
    const b = [...refEncode(x)];
    const n = 1 + rng.int(2);
    for (let j = 0; j < n; j++) {
      const k = rng.int(b.length);
      const r = rng.int(4);
      if (r === 0) b[k] = rng.int(256);
      else if (r === 1) b.splice(k, 1);
      else if (r === 2) b.splice(k, 0, rng.pick([0x30, 0x31, 0x66, 0x74, 0x7b, 0x7d, 0x3c, 0x3e, 0x22, 0x27, 0x3a, 0x2e, 0xff, 0xc3]));
      else b[k] = rng.pick([0x30, 0x31, 0x32, 0x39, 0x22, 0x27, 0x3a]);
    }
    const bytes = Uint8Array.from(b);
    let v: SyrupValue;
    try {
      v = decode(bytes);
    } catch {
      continue;
    }
    decoded++;
    for (const name of ['peerFromSyrup', 'sturdyRefFromSyrup'] as const) {
      const got = outcome(impl, () => impl[name](v));
      sameOutcome(got, outcome(ref, () => ref[name](v)), `${name}(decode(${toHex(bytes).slice(0, 200)}))`);
      if (got.ok) {
        accepted++;
        const r = impl[name](v);
        const again = r.kind === 'peer' ? impl.peerToSyrup(r) : impl.sturdyRefToSyrup(r);
        assert.equal(toHex(encode(again)), toHex(bytes), 'LOC-RT-2');
      }
    }
  }
  assert.ok(decoded > 500 && accepted > 100, `coverage: decoded ${decoded}, accepted ${accepted}`);
});

test('LOC-URIP-9, LOC-URIP-10, LOC-URIP-7, LOC-URIP-13: UD agrees with a fatal, BOM-keeping TextDecoder on random byte strings', () => {
  const rng = new Rng(0x10c0009);
  const td = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  for (let i = 0; i < 6000; i++) {
    const len = rng.int(7);
    const bytes: number[] = [];
    for (let j = 0; j < len; j++) bytes.push(rng.bool(0.7) ? 0x80 + rng.int(128) : rng.int(128));
    const pe = bytes.map((b) => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('');
    let want: string | null;
    try {
      want = td.decode(Uint8Array.from(bytes));
    } catch {
      want = null;
    }
    const where = rng.int(3);
    const uri = where === 0 ? `ocapn://${pe}.tcp` : where === 1 ? `ocapn://d.x${pe}` : `ocapn://d.tcp?k=${pe}`;
    const got = outcome(impl, () => impl.parseUri(uri));
    if (want === null) {
      assert.deepStrictEqual(got.ok ? 'returned' : got.code, 'BAD_UTF8', uri);
      continue;
    }
    if (where === 1 && want.includes('.')) {
      assert.deepStrictEqual(got.ok ? 'returned' : got.code, 'BAD_TRANSPORT', uri);
      continue;
    }
    assert.ok(got.ok, `${uri}: accepted`);
    const x = impl.parseUri(uri);
    if (x.kind !== 'peer') assert.fail('peer expected');
    if (where === 0) assert.equal(x.designator, want);
    else if (where === 1) assert.equal(x.transport, 'x' + want);
    else assert.deepStrictEqual(x.hints, [['k', want]]);
  }
});

test('LOC-URIP-16, LOC-URIF-5, LOC-URIP-11: every swiss segment of up to 3 characters is accepted iff it is canonical unpadded base64url', () => {
  const B = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const extra = ['=', '+', '%', '.', '~', '!', ' ', 'é'];
  const chars = [...B, ...extra];
  const check = (g: string): void => {
    const uri = `ocapn://d.tcp/s/${g}`;
    const got = outcome(impl, () => impl.parseUri(uri));
    const allIn = [...g].every((c) => B.includes(c));
    const canon = allIn && g.length % 4 !== 1 && Buffer.from(g, 'base64url').toString('base64url') === g;
    if (!canon) {
      if (got.ok || got.code !== 'BAD_SWISS') assert.fail(`${uri}: expected BAD_SWISS, got ${got.ok ? 'success' : got.code}`);
      return;
    }
    if (!got.ok) assert.fail(`${uri}: expected success, got ${got.code}`);
    const x = impl.parseUri(uri);
    if (x.kind !== 'sturdyref') assert.fail('sturdyref expected');
    assert.equal(toHex(x.swissNum), Buffer.from(g, 'base64url').toString('hex'), uri);
    assert.equal(impl.formatUri(x), uri);
  };
  check('');
  for (const a of chars) {
    check(a);
    for (const b of chars) {
      check(a + b);
    }
  }
  for (const a of B) for (const b of B) for (const c of B) check(a + b + c);
  const rng = new Rng(0x10c000a);
  for (let i = 0; i < 4000; i++) {
    let g = '';
    const n = 4 + rng.int(9);
    for (let j = 0; j < n; j++) g += rng.bool(0.97) ? rng.pick([...B]) : rng.pick(extra);
    check(g);
  }
});

test('LOC-URIF-5, LOC-URIF-1: formatted swiss segments equal an RFC 4648 base64url encoder, and PE uses upper-case hex', () => {
  const rng = new Rng(0x10c000b);
  for (let n = 0; n <= 64; n++) {
    for (let k = 0; k < 8; k++) {
      const sw = new Uint8Array(n);
      for (let i = 0; i < n; i++) sw[i] = rng.int(256);
      const u = impl.formatUri({ kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'd', hints: false }, swissNum: sw });
      assert.equal(u, 'ocapn://d.tcp/s/' + Buffer.from(sw).toString('base64url'));
    }
  }
  // PE of every code unit class in one designator, key and value, against a direct transcription.
  const pe = (x: string): string => {
    let out = '';
    for (const b of new TextEncoder().encode(x)) {
      const ch = String.fromCharCode(b);
      out += /[A-Za-z0-9\-._~]/.test(ch) ? ch : '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
    return out;
  };
  let d = '';
  for (let c = 0; c < 0x80; c++) d += String.fromCharCode(c);
  d += '\u0080\u07ff\u0800\uffff\u{10000}\u{10FFFF}';
  assert.equal(impl.formatUri(impl.peerLocator('t', d)), `ocapn://${pe(d)}.t`);
  const key = d.slice(0, 60);
  assert.equal(impl.formatUri(impl.peerLocator('t', 'd', [[key, d]])), `ocapn://d.t?${pe(key)}=${pe(d)}`);
  const tr = d.replace('.', '').slice(64, 127);
  assert.equal(impl.formatUri(impl.peerLocator(tr, 'd')), `ocapn://d.${pe(tr)}`);
});

test('LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3: results of every returning function on random inputs are new and frozen, with owned bytes', () => {
  const rng = new Rng(0x10c000c);
  for (let i = 0; i < 300; i++) {
    const x = randLocator(rng);
    const p = x.kind === 'peer' ? x : x.peer;
    const outs: Locator[] = [impl.peerLocator(p.transport, p.designator, p.hints), impl.parseUri(impl.formatUri(x)), impl.peerFromSyrup(impl.peerToSyrup(p))];
    if (x.kind === 'sturdyref') {
      outs.push(impl.sturdyRef(x.peer, x.swissNum), impl.sturdyRefFromSyrup(impl.sturdyRefToSyrup(x)));
      const s = impl.sturdyRefToSyrup(x).fields[1];
      assert.ok(s instanceof Uint8Array);
      assert.equal(Object.getPrototypeOf(s), Uint8Array.prototype, 'LOC-SYR-2 plain');
      assert.equal(s.byteOffset, 0);
      assert.equal(s.byteLength, s.buffer.byteLength);
      assert.notEqual(s.buffer, x.swissNum.buffer, 'LOC-SYR-2 no shared memory');
    }
    for (const o of outs) {
      assertLocatorShape(o, `#${i}`);
      const op = o.kind === 'peer' ? o : o.peer;
      assert.notEqual(op, p, 'new peer object');
      if (op.hints !== false && p.hints !== false) {
        assert.notEqual(op.hints, p.hints, 'new hints array');
        for (const e of op.hints) for (const a of p.hints) assert.notEqual(e, a, 'new entries');
      }
      if (o.kind === 'sturdyref' && x.kind === 'sturdyref') assert.notEqual(o.swissNum.buffer, x.swissNum.buffer, 'fresh swissNum');
    }
  }
});

test('LOC-DEF-1, LOC-TYPE-3: hints come out in UTF-8 byte order of keys, not JS string order', () => {
  const rng = new Rng(0x10c000d);
  for (let i = 0; i < 400; i++) {
    const p = randPeer(rng);
    if (p.hints === false) continue;
    const got = impl.peerLocator(p.transport, p.designator, p.hints).hints;
    if (got === false) assert.fail('hints');
    const want = [...p.hints].sort((a, b) => Buffer.compare(Buffer.from(a[0], 'utf8'), Buffer.from(b[0], 'utf8')));
    assert.deepStrictEqual(got, want.map((e): HintEntry => [e[0], e[1]]));
  }
});
