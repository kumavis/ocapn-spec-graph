// LOC-ERR-3 / "Throws" bullet: no function throws anything other than a LocatorError.
// LOC-CTOR-3: the swissNum copy is "exactly the bytes in the argument's view (byteOffset for byteLength bytes)";
// LOC-VAL-6: the empty swiss number is valid. A detached (or out-of-bounds resizable) Uint8Array is a genuine
// Uint8Array whose view holds 0 bytes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as I from '/home/user/empty/gen/locators/index.ts';
import { record, symbol } from '/home/user/empty/gen/syrup/index.ts';

function detached() { const u = new Uint8Array(4); structuredClone(u.buffer, { transfer: [u.buffer] }); return u; }
function outOfBounds() { const b = new ArrayBuffer(8, { maxByteLength: 16 }); const u = new Uint8Array(b, 4, 4); b.resize(2); return u; }
const peer = I.peerLocator('tcp', 'd');
const onlyLocatorError = (f) => { try { f(); } catch (e) { assert.ok(e instanceof I.LocatorError, `threw ${e?.constructor?.name}: ${e?.message}`); } };

for (const [name, mk] of [['detached', detached], ['out-of-bounds resizable view', outOfBounds]]) {
  test(`LOC-ERR-3: sturdyRef with a ${name} swissNum throws nothing but LocatorError`, () => onlyLocatorError(() => I.sturdyRef(peer, mk())));
  test(`LOC-ERR-3: formatUri with a ${name} swissNum throws nothing but LocatorError`, () => onlyLocatorError(() => I.formatUri({ kind: 'sturdyref', peer, swissNum: mk() })));
  test(`LOC-ERR-3: sturdyRefToSyrup with a ${name} swissNum throws nothing but LocatorError`, () => onlyLocatorError(() => I.sturdyRefToSyrup({ kind: 'sturdyref', peer, swissNum: mk() })));
  test(`LOC-ERR-3, LOC-SYR-6: sturdyRefFromSyrup with a ${name} byte array throws nothing but LocatorError`, () =>
    onlyLocatorError(() => I.sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]), mk()]))));
  test(`LOC-CTOR-3, LOC-VAL-6: sturdyRef with a ${name} (0-byte view) swissNum returns the empty swiss number`, () =>
    assert.deepStrictEqual(I.sturdyRef(peer, mk()), I.sturdyRef(peer, new Uint8Array(0))));
}
