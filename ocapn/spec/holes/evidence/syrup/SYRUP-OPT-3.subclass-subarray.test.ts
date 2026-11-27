// SYRUP-OPT-3: "A Buffer or any other subclass is accepted."
// Contract, Views: "A bytes or chunk argument means exactly the bytes in the view, from
// byteOffset for byteLength bytes." Contract, Throws: "Nothing else is thrown."
// A subclass that overrides the (non-accessor) method `subarray` does not change the bytes
// in the view, yet decode/decodePrefix take payload bytes from bytes.subarray().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, decodePrefix, SyrupError } from '/home/user/empty/gen/syrup/index.ts';

class Sub extends Uint8Array {
  // e.g. a subclass whose subarray returns a defensive copy of something else / logs / etc.
  override subarray(): Uint8Array { return new Uint8Array([0x5a]); }
}
class Strict extends Uint8Array {
  override subarray(): Uint8Array { throw new Error('subarray disabled'); }
}

test('SYRUP-OPT-3 / Views: decode of a Uint8Array subclass returns the bytes in the view (byte array)', () => {
  const b = Sub.from([0x31, 0x3a, 0x41]); // 1:A
  assert.deepEqual([...(decode(b) as Uint8Array)], [0x41]);
});

test('SYRUP-OPT-3 / Views: decode of a Uint8Array subclass returns the bytes in the view (string)', () => {
  assert.equal(decode(Sub.from([0x31, 0x22, 0x41])), 'A'); // 1"A
});

test('SYRUP-OPT-3 / Views: decodePrefix of a Uint8Array subclass', () => {
  const r = decodePrefix(Sub.from([0x31, 0x3a, 0x41, 0x74]));
  assert.equal(r.status, 'ok');
  assert.deepEqual([...((r as any).value as Uint8Array)], [0x41]);
});

test('SYRUP-OPT-3 / Throws: decode of a subclass with a throwing subarray method throws nothing but SyrupError/TypeError/RangeError', () => {
  assert.equal(decode(Strict.from([0x31, 0x22, 0x41])), 'A');
});
