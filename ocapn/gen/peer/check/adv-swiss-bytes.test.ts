// Adversary test (hole peer-0013, mutation round 2026-12-08, swiss-bytes), kept apart from the blind
// checks until the node's next revision promotes it.
// PEER-REF-1, PEER-REF-3: register stores under the BYTES of swissNum (byte arrays compared byte for
// byte). A swiss number given as a view into a larger buffer (a genuine Uint8Array) is the same key as a
// fresh array with the same bytes, and two views of one buffer with different bytes are different keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { Net, loc, bytes, errText } from './net.ts';

test('PEER-REF-1, PEER-REF-3: a swiss number registered as a view into a larger buffer is found by its bytes', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const big = bytes('xxkeepyyy');
  const o1 = a.vat.makeObject(() => 1);
  const o2 = a.vat.makeObject(() => 2);
  a.register(big.subarray(2, 6), o1);      // bytes "keep"
  a.register(big.subarray(6, 9), o2);      // bytes "yyy", same buffer
  const p1 = a.enliven(sturdyRef(loc('a'), bytes('keep')));
  const p2 = a.enliven(sturdyRef(loc('a'), bytes('yyy')));
  const s1 = a.vat.settlement(p1);
  const s2 = a.vat.settlement(p2);
  assert.ok(s1.state === 'fulfilled' && s1.value === o1, `keep: ${s1.state} ${s1.state === 'broken' ? errText(s1.reason) : ''}`);
  assert.ok(s2.state === 'fulfilled' && s2.value === o2, `yyy: ${s2.state}`);
  // And the other way: a fresh registration found by a view.
  a.register(bytes('zz'), o2);
  const s3 = a.vat.settlement(a.enliven(sturdyRef(loc('a'), bytes('..zz..').subarray(2, 4))));
  assert.ok(s3.state === 'fulfilled' && s3.value === o2, `zz: ${s3.state}`);
});
