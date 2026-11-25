// Tables U, N, M, F and L of spec/nodes/locators.md, one test per row and clause.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode } from '../../syrup/index.ts';
import {
  formatUri,
  locatorFromSyrup,
  locatorToSyrup,
  parseUri,
  peerFromSyrup,
  peerLocator,
  peerToSyrup,
  sturdyRef,
  sturdyRefFromSyrup,
  sturdyRefToSyrup,
  type Locator,
} from '../index.ts';
import { assertCode, assertLocatorShape, assertSturdyShape, hex, toHex } from './helpers.ts';
import { refFormat, refParse } from './ref.ts';
import { F, fIds, L, L17, L17_HINTS, L17_LENGTH, M, mIds, N, U, type FRow } from './vectors.ts';

function implBuild(loc: Locator): Locator {
  if (loc.kind === 'peer') return peerLocator(loc.transport, loc.designator, loc.hints);
  return sturdyRef(peerLocator(loc.peer.transport, loc.peer.designator, loc.peer.hints), loc.swissNum);
}

// ---------- U: valid triples ----------

for (const row of U) {
  const sturdy = row.loc.kind === 'sturdyref';
  const a = (): void => {
    const got = parseUri(row.uri);
    assert.deepStrictEqual(got, row.loc);
    assertLocatorShape(got);
  };
  const b = (): void => {
    assert.equal(formatUri(row.loc), row.uri);
    assert.equal(formatUri(implBuild(row.loc)), row.uri);
  };
  const c = (): void => {
    assert.equal(toHex(encode(locatorToSyrup(row.loc))), row.syrup);
    assert.equal(toHex(encode(locatorToSyrup(implBuild(row.loc)))), row.syrup);
    const direct = row.loc.kind === 'peer' ? peerToSyrup(row.loc) : sturdyRefToSyrup(row.loc);
    assert.equal(toHex(encode(direct)), row.syrup);
  };
  const d = (): void => {
    const v = decode(hex(row.syrup));
    const got = locatorFromSyrup(v);
    assert.deepStrictEqual(got, row.loc);
    assertLocatorShape(got);
    const direct = sturdy ? sturdyRefFromSyrup(v) : peerFromSyrup(v);
    assert.deepStrictEqual(direct, row.loc);
  };
  const e = (): void => {
    const built = implBuild(row.loc);
    assert.deepStrictEqual(built, row.loc);
    assertLocatorShape(built);
  };
  if (sturdy) {
    test(`LOC-URIP-15, LOC-URIP-11: ${row.id} (a) parseUri deep-equals the locator`, a);
    test(`LOC-URIF-3, LOC-URIF-1: ${row.id} (b) formatUri(locator) === uri`, b);
    test(`LOC-SYR-3, LOC-SYR-2: ${row.id} (c) toHex(encode(locatorToSyrup(locator)))`, c);
    test(`LOC-SYR-7, LOC-SYR-6: ${row.id} (d) locatorFromSyrup(decode(hex(syrup)))`, d);
    test(`LOC-CTOR-3: ${row.id} the constructor expression gives the locator`, e);
  } else {
    test(`LOC-URIP-15, LOC-URIP-10: ${row.id} (a) parseUri deep-equals the locator`, a);
    test(`LOC-URIF-2, LOC-URIF-1: ${row.id} (b) formatUri(locator) === uri`, b);
    test(`LOC-SYR-3, LOC-SYR-1: ${row.id} (c) toHex(encode(locatorToSyrup(locator)))`, c);
    test(`LOC-SYR-7, LOC-SYR-4: ${row.id} (d) locatorFromSyrup(decode(hex(syrup)))`, d);
    test(`LOC-CTOR-1: ${row.id} the constructor expression gives the locator`, e);
  }
  test(`LOC-RT-2: ${row.id} decode → locatorFromSyrup → locatorToSyrup → encode is byte-identical`, () => {
    const bytes = hex(row.syrup);
    assert.equal(toHex(encode(locatorToSyrup(locatorFromSyrup(decode(bytes))))), row.syrup);
    if (sturdy) assert.equal(toHex(encode(sturdyRefToSyrup(sturdyRefFromSyrup(decode(bytes))))), row.syrup);
    else assert.equal(toHex(encode(peerToSyrup(peerFromSyrup(decode(bytes))))), row.syrup);
  });
}

// ---------- N: accepted non-canonical URIs ----------

for (const row of N) {
  test(`LOC-URIP-15: ${row.id} parseUri(${JSON.stringify(row.input)}) deep-equals the locator`, () => {
    const got = parseUri(row.input);
    assert.deepStrictEqual(got, row.loc);
    assertLocatorShape(got);
  });
  test(`LOC-RT-4, LOC-URIF-1: ${row.id} formatUri(parseUri(input)) is the canonical form`, () => {
    const c = formatUri(parseUri(row.input));
    assert.equal(c, row.canonical);
    assert.deepStrictEqual(parseUri(c), parseUri(row.input));
    assert.equal(formatUri(parseUri(c)), c);
  });
}

// ---------- M: malformed URIs ----------

for (const row of M) {
  test(`LOC-ERR-1: ${row.id}${row.pin === true ? ' ·' : ''} [${mIds(row)}] parseUri(${JSON.stringify(row.input)}) throws ${row.code}`, () => {
    assertCode(() => parseUri(row.input), row.code, row.id);
  });
}

// ---------- F: malformed Syrup values ----------

function callFrom(row: FRow): unknown {
  if (row.fn === 'peer') return peerFromSyrup(row.arg);
  if (row.fn === 'sturdyRef') return sturdyRefFromSyrup(row.arg);
  return locatorFromSyrup(row.arg);
}

for (const row of F) {
  test(`LOC-ERR-1: ${row.id} [${fIds(row)}] ${row.fn}FromSyrup throws ${row.code}`, () => {
    assertCode(() => callFrom(row), row.code, row.id);
  });
}

// ---------- L: URI limits ----------

for (const row of L) {
  const name = `${row.id} [${row.ids}] (input length ${row.input.length}) ${row.expect === 'ok' ? 'succeeds' : 'throws ' + row.expect}`;
  const body = (): void => {
    if (row.expect === 'ok') {
      const got = parseUri(row.input);
      assertLocatorShape(got);
      const ref = refParse(row.input);
      assert.ok(ref.ok, 'reference accepts it too');
      assert.deepStrictEqual(got, ref.value);
      assert.equal(formatUri(got), refFormat(ref.value));
    } else {
      assertCode(() => parseUri(row.input), row.expect, row.id);
    }
  };
  if (row.expect === 'ok') test(`LOC-URIP-15: ${name}`, body);
  else test(`LOC-ERR-1: ${name}`, body);
}

test('LOC-URIP-1, LOC-LIM-1: L1/L2 input lengths are 131073 and 131072', () => {
  assert.equal(L[0]!.input.length, 131073);
  assert.equal(L[1]!.input.length, 131072);
});

test('LOC-LIM-1, LOC-URIF-4, LOC-RT-3: L17 the largest valid locator formats to 110604 characters and parses back', () => {
  const impl = sturdyRef(peerLocator('t'.repeat(64), '\u0000'.repeat(1024), L17_HINTS), new Uint8Array(1024));
  assert.deepStrictEqual(impl, L17);
  const uri = formatUri(impl);
  assert.equal(uri.length, L17_LENGTH);
  const back = parseUri(uri);
  assert.deepStrictEqual(back, L17);
  assertSturdyShape(back);
});
