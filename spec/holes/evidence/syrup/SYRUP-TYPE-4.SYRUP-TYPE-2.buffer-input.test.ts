import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder, decode, decodePrefix } from '../index.ts';
import type { SyrupValue } from '../index.ts';

function check(v: SyrupValue, input: Uint8Array, label: string): void {
  assert.ok(v instanceof Uint8Array, label);
  assert.equal(Object.getPrototypeOf(v), Uint8Array.prototype, `${label}: plain Uint8Array (SYRUP-TYPE-2)`);
  assert.equal(v.byteOffset, 0, `${label}: byteOffset 0`);
  assert.equal(v.byteLength, v.buffer.byteLength, `${label}: owns its buffer`);
  assert.notEqual(v.buffer, input.buffer, `${label}: shares no memory with the input`);
  const before = Buffer.from(v).toString('hex');
  input.fill(0x7a);
  assert.equal(Buffer.from(v).toString('hex'), before, `${label}: mutating the input does not change the value`);
}

test('SYRUP-TYPE-4, SYRUP-TYPE-2: byte arrays decoded from a Buffer are plain, exclusively owned copies', () => {
  const b1 = Buffer.from('3:abc');
  check(decode(b1), b1, 'decode');
  const b2 = Buffer.from('3:abcXYZ');
  const r = decodePrefix(b2);
  assert.equal(r.status, 'ok');
  if (r.status === 'ok') check(r.value, b2, 'decodePrefix');
  const b3 = Buffer.from('[3:abc]');
  const l = decode(b3);
  assert.ok(Array.isArray(l));
  check((l as SyrupValue[])[0]!, b3, 'nested');
  const b4 = Buffer.from('3:abc');
  const s = createStreamDecoder().push(b4);
  check(s[0]!, b4, 'stream');
});
