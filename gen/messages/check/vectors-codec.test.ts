// OP, DE, MF and TE vector tables (spec/nodes/messages.md ## Vectors), row by row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode } from '../../syrup/index.ts';
import {
  opToSyrup, opFromSyrup, descToSyrup, descFromSyrup, encodeOp, decodeOp, frame, collectDescriptors,
} from '../index.ts';
import { OP_ROWS, DE_ROWS, MF_ROWS, TE_ROWS } from './vectors.ts';
import { hex, toHex, ascii, concat } from './hex.ts';
import { assertMsgError, assertTypedShape, callUnknown } from './util.ts';
import { refOpFromSyrup, refDescFromSyrup, refOpToSyrup, refDescToSyrup, RefError } from './ref.ts';

test('MSG-REC-1: the vector tables have the expected row counts', () => {
  assert.equal(OP_ROWS.length, 21);
  assert.equal(DE_ROWS.length, 21);
  assert.equal(MF_ROWS.length, 136);
  assert.equal(TE_ROWS.length, 21);
});

for (const row of OP_ROWS) {
  test(`MSG-DEC-1, MSG-REC-1, MSG-TYPE-1: ${row.id} opFromSyrup(decode(hex)) deep-equals the typed value (${row.note})`, () => {
    const v = decode(hex(row.hex));
    const t = opFromSyrup(v);
    assert.deepStrictEqual(t, row.value);
    assertTypedShape(t);
  });
  test(`MSG-BYTES-2: ${row.id} decodeOp(hex) deep-equals the typed value`, () => {
    const t = decodeOp(hex(row.hex));
    assert.deepStrictEqual(t, row.value);
    assertTypedShape(t);
  });
  test(`MSG-ENC-2, MSG-REC-1: ${row.id} toHex(encode(opToSyrup(t))) equals the hex`, () => {
    assert.equal(toHex(encode(opToSyrup(row.value))), row.hex);
  });
  test(`MSG-BYTES-1: ${row.id} toHex(encodeOp(t)) equals the hex`, () => {
    assert.equal(toHex(encodeOp(row.value)), row.hex);
  });
  test(`MSG-FRAME-1: ${row.id} frame(t) is the ASCII payload length, ':', then the payload`, () => {
    const p = hex(row.hex);
    const f = frame(row.value);
    assert.deepStrictEqual(f, concat([ascii(String(p.length)), ascii(':'), p]));
    assert.deepStrictEqual(f, encode(p));
  });
  test(`MSG-RT-1: ${row.id} encode(opToSyrup(opFromSyrup(v))) is byte-identical to encode(v)`, () => {
    const v = decode(hex(row.hex));
    assert.equal(toHex(encode(opToSyrup(opFromSyrup(v)))), toHex(encode(v)));
    assert.equal(toHex(encodeOp(decodeOp(hex(row.hex)))), row.hex);
  });
  test(`MSG-ENC-3, MSG-RT-2: ${row.id} the normal form of the typed value deep-equals it`, () => {
    assert.deepStrictEqual(opFromSyrup(opToSyrup(row.value)), row.value);
  });
}

for (const row of DE_ROWS) {
  test(`MSG-DEC-2, MSG-REC-1, MSG-TYPE-1: ${row.id} descFromSyrup(decode(hex)) deep-equals the typed value`, () => {
    const t = descFromSyrup(decode(hex(row.hex)));
    assert.deepStrictEqual(t, row.value);
    assertTypedShape(t);
  });
  test(`MSG-ENC-2, MSG-REC-1: ${row.id} toHex(encode(descToSyrup(t))) equals the hex`, () => {
    assert.equal(toHex(encode(descToSyrup(row.value))), row.hex);
  });
  test(`MSG-WALK-2, MSG-WALK-4: ${row.id} collectDescriptors(decode(hex)) deep-equals [t]`, () => {
    const c = collectDescriptors(decode(hex(row.hex)));
    assert.deepStrictEqual(c, [row.value]);
    assert.ok(Object.isFrozen(c));
    assertTypedShape(c[0]);
  });
  test(`MSG-RT-1: ${row.id} encode(descToSyrup(descFromSyrup(v))) is byte-identical to encode(v)`, () => {
    const v = decode(hex(row.hex));
    assert.equal(toHex(encode(descToSyrup(descFromSyrup(v)))), toHex(encode(v)));
  });
  test(`MSG-ENC-3, MSG-RT-2: ${row.id} the normal form of the typed value deep-equals it`, () => {
    assert.deepStrictEqual(descFromSyrup(descToSyrup(row.value)), row.value);
  });
}

for (const row of MF_ROWS) {
  const fn = row.fn === 'opFromSyrup' ? opFromSyrup : descFromSyrup;
  test(`MSG-DEC-1, MSG-DEC-2, MSG-DEC-3, MSG-REC-2, MSG-ERR-1: ${row.id} ${row.fn} on a malformed value -> ${row.code} (${row.note})`, () => {
    const v = decode(hex(row.hex));
    if (row.code === 'accepted') {
      const t = fn(v);
      assertTypedShape(t);
      assert.equal(toHex(encode(row.fn === 'opFromSyrup' ? opToSyrup(opFromSyrup(v)) : descToSyrup(descFromSyrup(v)))), row.hex);
    } else {
      assertMsgError(() => fn(v), row.code, row.cause);
    }
  });
  if (row.fn === 'opFromSyrup') {
    test(`MSG-BYTES-2: ${row.id} decodeOp(hex) behaves as opFromSyrup`, () => {
      if (row.code === 'accepted') assert.deepStrictEqual(decodeOp(hex(row.hex)), opFromSyrup(decode(hex(row.hex))));
      else assertMsgError(() => decodeOp(hex(row.hex)), row.code, row.cause);
    });
  }
  test(`MSG-DEC-1: ${row.id} the reference model agrees with the vector (self-check of the oracle)`, () => {
    const v = decode(hex(row.hex));
    const r = row.fn === 'opFromSyrup' ? refOpFromSyrup : refDescFromSyrup;
    if (row.code === 'accepted') { r(v); return; }
    try {
      r(v);
      assert.fail('reference accepted');
    } catch (e) {
      assert.ok(e instanceof RefError);
      assert.equal(e.code, row.code);
      if (row.cause) assert.equal(e.causeCode, row.cause);
    }
  });
}

for (const row of TE_ROWS) {
  const fn = row.fn === 'opToSyrup' ? opToSyrup : descToSyrup;
  test(`MSG-ENC-1, MSG-REC-2, MSG-ERR-1: ${row.id} ${row.fn} on an invalid typed value -> ${row.code}`, () => {
    assertMsgError(() => callUnknown(fn, row.arg), row.code, row.cause);
  });
  if (row.fn === 'opToSyrup') {
    test(`MSG-BYTES-1, MSG-FRAME-1: ${row.id} encodeOp and frame throw the same`, () => {
      assertMsgError(() => callUnknown(encodeOp, row.arg), row.code, row.cause);
      assertMsgError(() => callUnknown(frame, row.arg), row.code, row.cause);
    });
  }
  test(`MSG-ENC-1: ${row.id} the reference model agrees with the vector (self-check of the oracle)`, () => {
    const r = row.fn === 'opToSyrup' ? refOpToSyrup : refDescToSyrup;
    const arg = row.arg;
    if (typeof arg !== 'object' || arg === null) assert.fail('object expected');
    try {
      r(arg);
      assert.fail('reference accepted');
    } catch (e) {
      assert.ok(e instanceof RefError);
      assert.equal(e.code, row.code);
      if (row.cause) assert.equal(e.causeCode, row.cause);
    }
  });
}
