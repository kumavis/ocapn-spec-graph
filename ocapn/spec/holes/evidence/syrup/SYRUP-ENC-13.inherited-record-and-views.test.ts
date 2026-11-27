import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encode } from '../index.ts';

function hexOf(b: Uint8Array): string { return Buffer.from(b).toString('hex'); }
function encodeU(v: unknown): Uint8Array { return Reflect.apply(encode, undefined, [v]) as Uint8Array; }

test('SYRUP-ENC-13: a record whose label and fields are inherited is encoded (ordinary property access)', () => {
  const r = Object.create({ kind: 'record', label: 1n, fields: [2n] });
  assert.equal(hexOf(encodeU(r)), Buffer.from('<1+2+>').toString('hex'));
  const r2 = Object.assign(Object.create({ label: 1n }), { kind: 'record', fields: [] });
  assert.equal(hexOf(encodeU(r2)), Buffer.from('<1+>').toString('hex'));
  const r3 = Object.assign(Object.create({ fields: [3n] }), { kind: 'record', label: 1n });
  assert.equal(hexOf(encodeU(r3)), Buffer.from('<1+3+>').toString('hex'));
});

test('SYRUP-ENC-13: a non-Uint8Array typed array or DataView with a recognised kind is encoded as that type', () => {
  assert.equal(hexOf(encodeU(Object.assign(new Int8Array(1), { kind: 'symbol', name: 'a' }))), Buffer.from("1'a").toString('hex'));
  assert.equal(hexOf(encodeU(Object.assign(new DataView(new ArrayBuffer(1)), { kind: 'struct', entries: [] }))), Buffer.from('{}').toString('hex'));
  assert.equal(hexOf(encodeU(Object.assign(new Uint8ClampedArray(1), { kind: 'record', label: 1n, fields: [] }))), Buffer.from('<1+>').toString('hex'));
});
