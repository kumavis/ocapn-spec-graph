// Property tests over random valid (and invalid) locators, fixed seeds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode } from '../../syrup/index.ts';
import {
  formatUri,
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
  type Hints,
  type Locator,
  type PeerLocator,
  type SturdyRef,
} from '../index.ts';
import {
  assertLocatorShape,
  assertNoAlias,
  assertPeerShape,
  assertSturdyShape,
  implRun,
  randomLocator,
  randomPeer,
  randomString,
  randomSwiss,
  Rng,
  toHex,
} from './helpers.ts';
import {
  isSubDelimCode,
  isUnreservedCode,
  normLocator,
  refEncode,
  refFormat,
  refParse,
  refPeerKey,
  run,
  utf8,
  type Outcome,
  validateLocator,
} from './ref.ts';

const COUNT = 400;

function locators(seed: number, n = COUNT): Locator[] {
  const r = new Rng(seed);
  return Array.from({ length: n }, () => randomLocator(r));
}

/** Normal form with [] hints replaced by false (what the URI form keeps, LOC-RT-3). */
function uriNorm(x: Locator): Locator {
  const n = normLocator(x);
  const fix = (p: PeerLocator): PeerLocator =>
    p.hints !== false && p.hints.length === 0 ? { kind: 'peer', transport: p.transport, designator: p.designator, hints: false } : p;
  if (n.kind === 'peer') return fix(n);
  const s: SturdyRef = { kind: 'sturdyref', peer: fix(n.peer), swissNum: n.swissNum };
  return s;
}

function show(x: Locator): string {
  return refFormat(x).slice(0, 200);
}

test('LOC-CTOR-1, LOC-CTOR-3, LOC-DEF-2: constructors return the normal form of random valid arguments', () => {
  for (const x of locators(1)) {
    const p = x.kind === 'peer' ? x : x.peer;
    const built = peerLocator(p.transport, p.designator, p.hints);
    assert.deepStrictEqual(built, normLocator(p), show(x));
    assertPeerShape(built);
    assertNoAlias(built, p, 'peerLocator');
    if (x.kind === 'sturdyref') {
      const s = sturdyRef(x.peer, x.swissNum);
      assert.deepStrictEqual(s, normLocator(x), show(x));
      assertSturdyShape(s);
      assertNoAlias(s, x, 'sturdyRef');
    }
  }
});

test('LOC-RT-3, LOC-URIP-15, LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3: parseUri(formatUri(x)) is the normal form, [] hints → false', () => {
  for (const x of locators(2)) {
    const u = formatUri(x);
    const back = parseUri(u);
    assert.deepStrictEqual(back, uriNorm(x), u.slice(0, 200));
    assertLocatorShape(back);
  }
});

test('LOC-RT-1, LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3: fromSyrup(toSyrup(x)) is the normal form, [] and false kept', () => {
  for (const x of locators(3)) {
    const want = normLocator(x);
    const viaAny = locatorFromSyrup(locatorToSyrup(x));
    assert.deepStrictEqual(viaAny, want, show(x));
    assertLocatorShape(viaAny);
    assertNoAlias(viaAny, x, 'locatorFromSyrup');
    if (x.kind === 'peer') {
      const p = peerFromSyrup(peerToSyrup(x));
      assert.deepStrictEqual(p, want);
      assertPeerShape(p);
    } else {
      const s = sturdyRefFromSyrup(sturdyRefToSyrup(x));
      assert.deepStrictEqual(s, want);
      assertSturdyShape(s);
    }
  }
});

test('LOC-SYR-3, LOC-SYR-1, LOC-SYR-2: encode(locatorToSyrup(x)) equals an independent Syrup encoding', () => {
  for (const x of locators(4)) {
    const want = toHex(refEncode(normLocator(x)));
    assert.equal(toHex(encode(locatorToSyrup(x))), want, show(x));
    if (x.kind === 'peer') assert.equal(toHex(encode(peerToSyrup(x))), want);
    else assert.equal(toHex(encode(sturdyRefToSyrup(x))), want);
  }
});

test('LOC-RT-2: decode → fromSyrup → toSyrup → encode is byte-identical for random valid encodings', () => {
  for (const x of locators(5)) {
    const b = refEncode(normLocator(x));
    const h = toHex(b);
    assert.equal(toHex(encode(locatorToSyrup(locatorFromSyrup(decode(b))))), h);
    if (x.kind === 'peer') assert.equal(toHex(encode(peerToSyrup(peerFromSyrup(decode(b))))), h);
    else assert.equal(toHex(encode(sturdyRefToSyrup(sturdyRefFromSyrup(decode(b))))), h);
  }
});

test('LOC-URIF-2, LOC-URIF-3, LOC-URIF-1: formatUri equals the reference formatter', () => {
  for (const x of locators(6)) assert.equal(formatUri(x), refFormat(x));
});

test('LOC-URIF-4: formatUri output alphabet, upper-case hex, no +, #, empty query or trailing /, within maxUriLength', () => {
  for (const x of locators(7)) {
    const u = formatUri(x);
    assert.ok(u.startsWith('ocapn://'));
    assert.match(u, /^[A-Za-z0-9\-._~:/?=&%]*$/);
    assert.ok(!/%(?![0-9A-F]{2})/.test(u), 'every % is followed by two upper-case hex digits');
    assert.ok(!u.includes('+') && !u.includes('#'));
    assert.ok(!u.endsWith('?') && !u.endsWith('/'));
    assert.ok(!u.includes('?&') && !u.includes('&&') && !u.endsWith('&'));
    assert.ok(u.length <= 131072);
  }
});

// ---------- Non-canonical spellings (LOC-RT-4) ----------

function randCaseHex(r: Rng, b: number): string {
  const h = b.toString(16).padStart(2, '0');
  let s = '%';
  for (const c of h) s += r.chance(0.5) ? c.toUpperCase() : c.toLowerCase();
  return s;
}

function spell(r: Rng, bytes: Uint8Array, raw: (b: number) => boolean, plusSpace: boolean): string {
  let s = '';
  for (const b of bytes) {
    if (plusSpace && b === 0x20 && r.chance(0.5)) s += '+';
    else if (raw(b) && r.chance(0.6)) s += String.fromCharCode(b);
    else s += randCaseHex(r, b);
  }
  return s;
}

const inAuthority = (b: number): boolean => isUnreservedCode(b) || isSubDelimCode(b);
const inSegment = (b: number): boolean => inAuthority(b) || b === 0x3a || b === 0x40;
const inQueryKey = (b: number): boolean =>
  (inSegment(b) || b === 0x2f || b === 0x3f) && b !== 0x26 && b !== 0x3d && b !== 0x2b;
const inQueryValue = (b: number): boolean => inQueryKey(b) || b === 0x3d;

function nonCanonical(r: Rng, x: Locator): string {
  let scheme = '';
  for (const c of 'ocapn') scheme += r.chance(0.3) ? c.toUpperCase() : c;
  const p = x.kind === 'peer' ? x : x.peer;
  let u = scheme + '://' + spell(r, utf8(p.designator), inAuthority, false) + '.' + p.transport;
  if (x.kind === 'sturdyref') u += '/s/' + spell(r, x.swissNum, inSegment, false);
  const hints: Hints = p.hints;
  if (hints === false || hints.length === 0) {
    if (r.chance(0.3)) u += '?';
  } else {
    const pairs = r.shuffle(hints).map((e) => spell(r, utf8(e[0]), inQueryKey, true) + '=' + spell(r, utf8(e[1]), inQueryValue, true));
    u += '?' + pairs.join('&');
  }
  return u;
}

test('LOC-RT-4, LOC-URIP-8, LOC-URIP-13, LOC-URIP-15: random non-canonical spellings parse to the locator; canonical form is a fixed point', () => {
  const r = new Rng(8);
  for (const x of locators(9)) {
    const u = nonCanonical(r, x);
    const got = parseUri(u);
    assert.deepStrictEqual(got, uriNorm(x), u.slice(0, 200));
    const ref = refParse(u);
    assert.ok(ref.ok, 'reference accepts ' + u.slice(0, 200));
    assert.deepStrictEqual(got, ref.value);
    const c = formatUri(got);
    assert.equal(c, refFormat(uriNorm(x)));
    assert.deepStrictEqual(parseUri(c), got);
    assert.equal(formatUri(parseUri(c)), c);
  }
});

test('LOC-CTOR-2: permuting hint entries changes no result of any function', () => {
  const r = new Rng(10);
  let checked = 0;
  for (const x of locators(11)) {
    const p = x.kind === 'peer' ? x : x.peer;
    if (p.hints === false || p.hints.length < 2) continue;
    checked++;
    const perm: HintEntry[] = r.shuffle(p.hints);
    const p2: PeerLocator = { kind: 'peer', transport: p.transport, designator: p.designator, hints: perm };
    assert.deepStrictEqual(peerLocator(p.transport, p.designator, perm), peerLocator(p.transport, p.designator, p.hints));
    assert.deepStrictEqual(peerToSyrup(p2), peerToSyrup(p));
    assert.equal(toHex(encode(peerToSyrup(p2))), toHex(encode(peerToSyrup(p))));
    assert.equal(formatUri(p2), formatUri(p));
    assert.equal(peerKey(p2), peerKey(p));
    assert.equal(samePeer(p2, p), true);
    const sw = x.kind === 'sturdyref' ? x.swissNum : randomSwiss(r);
    const s1: SturdyRef = { kind: 'sturdyref', peer: p, swissNum: sw };
    const s2: SturdyRef = { kind: 'sturdyref', peer: p2, swissNum: sw };
    assert.deepStrictEqual(sturdyRef(p2, sw), sturdyRef(p, sw));
    assert.deepStrictEqual(sturdyRefToSyrup(s2), sturdyRefToSyrup(s1));
    assert.deepStrictEqual(locatorToSyrup(s2), locatorToSyrup(s1));
    assert.equal(formatUri(s2), formatUri(s1));
  }
  assert.ok(checked > 50);
});

test('LOC-ID-1, LOC-ID-2, LOC-ID-3: peerKey equality iff samePeer, on random and near-identical pairs', () => {
  const r = new Rng(12);
  const peers: PeerLocator[] = [];
  for (let i = 0; i < 150; i++) {
    const p = randomPeer(r);
    peers.push(p);
    const k = r.int(5);
    if (k === 0) peers.push({ kind: 'peer', transport: p.transport, designator: p.designator, hints: r.chance(0.5) ? false : [] });
    if (k === 1) peers.push({ kind: 'peer', transport: p.transport, designator: p.designator.toUpperCase() || 'X', hints: false });
    if (k === 2) peers.push({ kind: 'peer', transport: p.transport === 'tcp' ? 'onion' : 'tcp', designator: p.designator, hints: p.hints });
    if (k === 3) peers.push({ kind: 'peer', transport: p.transport, designator: p.designator + '.', hints: false });
    if (k === 4) peers.push({ kind: 'peer', transport: 'x', designator: p.designator + '.' + p.transport, hints: false });
  }
  for (let i = peers.length - 1; i >= 0; i--) if (!run(() => validateLocator(peers[i]!)).ok) peers.splice(i, 1);
  for (const p of peers) {
    assert.equal(peerKey(p), refPeerKey(p));
    assert.equal(peerKey(p), formatUri(peerLocator(p.transport, p.designator)));
  }
  for (const a of peers) {
    for (const b of peers) {
      const same = a.transport === b.transport && a.designator === b.designator;
      assert.equal(samePeer(a, b), same);
      assert.equal(peerKey(a) === peerKey(b), same);
    }
  }
});

// ---------- Random invalid typed locators (LOC-VAL-7, LOC-VAL-8) ----------

const BAD_T = ['', 'A', 'Tcp', 'a.b', 't'.repeat(65), 'tcp ', 'té', '\uD800', 'a%b', 'tc+p'];
const BAD_D = ['', '\uD800', 'a\uDFFF', 'a'.repeat(1025), 'ö'.repeat(513), '\u{1F600}'.repeat(257)];

function mutateHints(r: Rng, h: Hints): Hints {
  const base: HintEntry[] = h === false ? [] : [...h];
  const k = r.int(7);
  if (k === 0) return Array.from({ length: r.range(33, 40) }, (_, i): HintEntry => [r.chance(0.2) ? '' : 'k' + i, 'v']);
  if (k === 1) base.splice(r.int(base.length + 1), 0, ['', 'v']);
  if (k === 2) base.splice(r.int(base.length + 1), 0, ['k', r.pick(['\uD800', 'v'.repeat(1025), 'ö'.repeat(513)])]);
  if (k === 3) base.splice(r.int(base.length + 1), 0, [r.pick(['\uDC00', 'k'.repeat(65), 'ö'.repeat(33)]), 'v']);
  if (k >= 4) {
    const key = base.length > 0 && r.chance(0.7) ? r.pick(base)[0] : 'dup';
    base.splice(r.int(base.length + 1), 0, [key, r.chance(0.3) ? '\uD800' : 'x']);
    base.splice(r.int(base.length + 1), 0, [key, 'y']);
  }
  return base;
}

function invalidLocator(r: Rng): Locator {
  const x = randomLocator(r);
  const p0 = x.kind === 'peer' ? x : x.peer;
  let transport = p0.transport;
  let designator = p0.designator;
  let hints = p0.hints;
  let swiss = x.kind === 'sturdyref' ? x.swissNum : randomSwiss(r);
  const faults = r.range(1, 3);
  for (let i = 0; i < faults; i++) {
    const k = r.int(4);
    if (k === 0) transport = r.pick(BAD_T);
    if (k === 1) designator = r.pick(BAD_D);
    if (k === 2) hints = mutateHints(r, hints);
    if (k === 3) swiss = r.chance(0.5) ? new Uint8Array(0) : new Uint8Array(1025 + r.int(10));
  }
  const peer: PeerLocator = { kind: 'peer', transport, designator, hints };
  if (x.kind === 'peer' && r.chance(0.7)) return peer;
  const s: SturdyRef = { kind: 'sturdyref', peer, swissNum: swiss };
  return s;
}

test('LOC-VAL-8, LOC-VAL-7, LOC-VAL-5, LOC-ERR-3: random invalid locators get the reference code from every function', () => {
  const r = new Rng(13);
  const good = peerLocator('tcp', 'd');
  const problems: string[] = [];
  let invalid = 0;
  for (let i = 0; i < 1500; i++) {
    const x = invalidLocator(r);
    const p = x.kind === 'peer' ? x : x.peer;
    const refAll = run(() => validateLocator(x));
    const refPeer = run(() => validateLocator(p));
    if (!refAll.ok) invalid++;
    const cmp = (label: string, fn: () => unknown, want: typeof refAll): void => {
      let got: Outcome<unknown>;
      try {
        got = implRun(fn);
      } catch (e) {
        problems.push(`${label}: threw a non-LocatorError ${String(e)}`);
        return;
      }
      if (got.ok !== want.ok || (!got.ok && !want.ok && got.code !== want.code)) {
        problems.push(`${label}: got ${got.ok ? 'ok' : got.code}, want ${want.ok ? 'ok' : want.code}`);
      }
    };
    cmp('peerLocator', () => peerLocator(p.transport, p.designator, p.hints), refPeer);
    cmp('peerToSyrup', () => peerToSyrup(p), refPeer);
    cmp('peerKey', () => peerKey(p), refPeer);
    cmp('samePeer(a)', () => samePeer(p, good), refPeer);
    cmp('samePeer(b)', () => samePeer(good, p), refPeer);
    cmp('formatUri', () => formatUri(x), refAll);
    cmp('locatorToSyrup', () => locatorToSyrup(x), refAll);
    if (x.kind === 'sturdyref') {
      cmp('sturdyRef', () => sturdyRef(x.peer, x.swissNum), refAll);
      cmp('sturdyRefToSyrup', () => sturdyRefToSyrup(x), refAll);
    }
    if (problems.length > 20) break;
  }
  assert.ok(invalid > 1000);
  assert.deepStrictEqual(problems, []);
});

test('LOC-VAL-2, LOC-VAL-3, LOC-VAL-4: random strings at the byte limits', () => {
  const r = new Rng(14);
  for (let i = 0; i < 200; i++) {
    const d = randomString(r, 1, 1024);
    const k = randomString(r, 1, 64);
    const v = randomString(r, 0, 1024);
    const p = peerLocator('tcp', d, [[k, v]]);
    assert.deepStrictEqual(parseUri(formatUri(p)), p);
  }
});
