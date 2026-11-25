// TR, SG and SV vector tables.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode } from '../../syrup/index.ts';
import { sign, verify } from '../../crypto/index.ts';
import {
  collectDescriptors, mapDescriptors, myLocationRecord, descToSyrup, encodeOp, MessageError,
} from '../index.ts';
import type { Descriptor } from '../index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { TR_ROWS, SG_ROWS, SV_ROWS, kp, A, B, PUB_A, PUB_B } from './vectors.ts';
import { hex, toHex } from './hex.ts';
import { assertMsgError, assertTypedShape } from './util.ts';

test('MSG-WALK-1: the TR, SG and SV tables have 18, 5 and 12 rows', () => {
  assert.equal(TR_ROWS.length, 18);
  assert.equal(SG_ROWS.length, 5);
  assert.equal(SV_ROWS.length, 12);
});

test('MSG-SIG-2: the notation keys A and B have the stated public keys', () => {
  assert.equal(toHex(kp(A).publicKey), PUB_A);
  assert.equal(toHex(kp(B).publicKey), PUB_B);
});

for (const row of TR_ROWS) {
  test(`MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4: ${row.id} collectDescriptors`, () => {
    const call = (): readonly Descriptor[] => row.options === undefined ? collectDescriptors(row.value) : collectDescriptors(row.value, row.options);
    if (row.collect.kind === 'throws') {
      assertMsgError(call, row.collect.code);
    } else {
      const r = call();
      assert.deepStrictEqual(r, row.collect.value);
      assert.ok(Object.isFrozen(r));
      assert.equal(Object.getPrototypeOf(r), Array.prototype);
      for (const d of r) assertTypedShape(d);
    }
  });
  test(`MSG-WALK-5: ${row.id} mapDescriptors(value, (d, i) => BigInt(i))`, () => {
    let calls = 0;
    const fn = (_d: Descriptor, i: number): SyrupValue => { calls++; return BigInt(i); };
    const call = (): SyrupValue => row.options === undefined ? mapDescriptors(row.value, fn) : mapDescriptors(row.value, fn, row.options);
    if (row.map.kind === 'throws') {
      assertMsgError(call, row.map.code);
      assert.equal(calls, 0, 'fn was never called');
    } else {
      const r = call();
      assert.deepStrictEqual(r, row.map.value);
      if (row.collect.kind === 'ok') assert.equal(calls, row.collect.value.length);
    }
  });
}

for (const row of SG_ROWS) {
  test(`MSG-SIG-1, MSG-SIG-2, MSG-SIG-4, MSG-SIG-6, MSG-ENC-3: ${row.id} ${row.callText}`, () => {
    const result = row.call();
    if (row.result.kind === 'value') assert.deepStrictEqual(result, row.result.value);
    else {
      assert.equal(result.type, 'op:start-session');
      if (result.type === 'op:start-session') assert.equal(toHex(encodeOp(result)), row.result.hex);
    }
    assertTypedShape(result);
    let signed: Uint8Array;
    let signature: Uint8Array;
    if (result.type === 'op:start-session') {
      signed = encode(myLocationRecord(result.acceptableLocation));
      signature = result.acceptableLocationSig;
    } else {
      signed = encode(descToSyrup(result.signed));
      signature = result.signature;
    }
    assert.equal(toHex(signed), row.signedHex);
    assert.equal(toHex(signature), row.signatureHex);
    const k = kp(row.key === 'A' ? A : B);
    assert.equal(toHex(sign(k.privateKey, signed)), row.signatureHex);
    assert.equal(verify(k.publicKey, signed, signature), true);
  });
}

for (const row of SV_ROWS) {
  test(`MSG-SIG-3, MSG-SIG-5, MSG-SIG-6: ${row.id} ${row.callText} is ${String(row.expected)}`, () => {
    let r: boolean;
    try {
      r = row.call();
    } catch (e) {
      assert.fail(`threw ${String(e)}${e instanceof MessageError ? ` ${e.code}` : ''}`);
    }
    assert.equal(r, row.expected);
  });
}

void hex;
