// Data-driven tests for every row of every vector table (vectors.ts), run against an Api.
// The expected values (`locator` cells and expression cells) are evaluated with the reference model,
// so a fault in the unit's constructors cannot mask a fault elsewhere; the cells are also evaluated
// with the unit itself and must agree.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, encode } from '../../syrup/index.ts';
import type { Api } from './api.ts';
import { ref } from './ref.ts';
import { maybeShape } from './shape.ts';
import { hex, outcome, sameOutcome, throwsCode, toHex } from './util.ts';
import type { Expect } from './vectors.ts';
import { C, F, K, Lim, M, N, S, U } from './vectors.ts';

function checkExpect(api: Api, id: string, call: (L: Api) => unknown, exp: Expect): void {
  if (exp.kind === 'code') {
    throwsCode(api, () => call(api), exp.code, id);
    return;
  }
  const got = outcome(api, () => call(api));
  if (!got.ok) assert.fail(`${id}: expected success, threw ${got.code ?? String('error' in got ? got.error : '')}`);
  maybeShape(got.value, id);
  if (exp.kind === 'value') {
    assert.deepStrictEqual(got.value, exp.value(ref), `${id}: value (expected evaluated with the reference)`);
    assert.deepStrictEqual(got.value, exp.value(api), `${id}: value (expected evaluated with the unit)`);
  } else {
    // `succeeds`: the result must also be the normal form the reference computes.
    const want = outcome(ref, () => call(ref));
    sameOutcome(got, want, `${id} (vs reference)`);
  }
}

export function vectorTests(api: Api, tag: string): void {
  for (const v of U) {
    const isRef = v.uri.includes('/s/');
    test(`LOC-URIP-15, LOC-RT-3, LOC-URIP-4, LOC-URIP-6: ${v.id} parseUri(uri) deep-equals locator${tag}`, () => {
      const want = v.locator(ref);
      const got = api.parseUri(v.uri);
      maybeShape(got, v.id);
      assert.deepStrictEqual(got, want);
      assert.deepStrictEqual(v.locator(api), want, `${v.id}: locator built with the unit equals the reference`);
    });
    const fmt = (): void => {
      assert.equal(api.formatUri(v.locator(ref)), v.uri);
      assert.equal(api.formatUri(v.locator(api)), v.uri);
    };
    if (isRef) test(`LOC-URIF-3, LOC-URIF-5, LOC-URIF-1: ${v.id} formatUri(locator) === uri${tag}`, fmt);
    else test(`LOC-URIF-2, LOC-URIF-1: ${v.id} formatUri(locator) === uri${tag}`, fmt);
    test(`LOC-SYR-3, LOC-SYR-1, LOC-SYR-2: ${v.id} encode(locatorToSyrup(locator)) bytes${tag}`, () => {
      assert.equal(toHex(encode(api.locatorToSyrup(v.locator(ref)))), v.syrup);
      const direct = isRef
        ? (() => { const x = v.locator(ref); return x.kind === 'sturdyref' ? api.sturdyRefToSyrup(x) : assert.fail('kind'); })()
        : (() => { const x = v.locator(ref); return x.kind === 'peer' ? api.peerToSyrup(x) : assert.fail('kind'); })();
      assert.equal(toHex(encode(direct)), v.syrup);
    });
    test(`LOC-SYR-4, LOC-SYR-6, LOC-RT-2: ${v.id} fromSyrup(decode(syrup)) deep-equals locator${tag}`, () => {
      const val = decode(hex(v.syrup));
      const got = isRef ? api.sturdyRefFromSyrup(val) : api.peerFromSyrup(val);
      maybeShape(got, v.id);
      assert.deepStrictEqual(got, v.locator(ref));
      const back = got.kind === 'peer' ? api.peerToSyrup(got) : api.sturdyRefToSyrup(got);
      assert.equal(toHex(encode(back)), v.syrup, 'LOC-RT-2 byte-identical');
    });
  }

  for (const v of N) {
    test(`LOC-URIP-15, LOC-RT-4: ${v.id} non-canonical ${JSON.stringify(v.input)} parses and reformats canonically${tag}`, () => {
      const got = api.parseUri(v.input);
      maybeShape(got, v.id);
      assert.deepStrictEqual(got, v.locator(ref));
      assert.deepStrictEqual(v.locator(api), v.locator(ref));
      assert.equal(api.formatUri(got), v.canonical);
      assert.deepStrictEqual(api.parseUri(v.canonical), got, 'LOC-RT-4 parseUri(c) deep-equals parseUri(u)');
    });
  }

  for (const v of S) {
    test(`LOC-SYR-1, LOC-SYR-2, LOC-SYR-4: ${v.id} Syrup-only behaviour${tag}`, () => checkExpect(api, v.id, v.call, v.expected));
  }
  for (const v of C) {
    test(`LOC-VAL-7, LOC-VAL-8, LOC-CTOR-1: ${v.id} typed construction and validation${tag}`, () =>
      checkExpect(api, v.id, v.call, v.expected));
  }
  for (const v of F) {
    test(`LOC-SYR-4, LOC-SYR-5, LOC-SYR-6: ${v.id} malformed Syrup gives ${v.code}${tag}`, () => {
      throwsCode(api, () => v.call(api), v.code, v.id);
    });
  }
  for (const v of M) {
    test(`LOC-URIP-14, LOC-URIP-15: ${v.id}${v.pinsOrder ? ' (pins check order)' : ''} parseUri(${JSON.stringify(v.input)}) gives ${v.code}${tag}`, () => {
      throwsCode(api, () => api.parseUri(v.input), v.code, v.id);
    });
  }
  for (const v of Lim) {
    test(`LOC-LIM-1, LOC-URIP-1: ${v.id} URI limits${tag}`, () => {
      // Rows other than L17 and L19 call parseUri on the expression.
      const call = v.id === 'L17' || v.id === 'L19' ? v.expr : (L: Api): unknown => {
        const s = v.expr(L);
        if (typeof s !== 'string') throw new Error('expression must be a string');
        return L.parseUri(s);
      };
      checkExpect(api, v.id, call, v.expected);
    });
  }
  for (const v of K) {
    test(`LOC-ID-1, LOC-ID-2: ${v.id} peer identity${tag}`, () => checkExpect(api, v.id, v.call, v.expected));
  }
}
