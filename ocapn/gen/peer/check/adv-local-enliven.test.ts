// Adversary test (hole peer-0013, mutation round 2026-12-08, local-enliven), kept apart from the blind
// checks until the node's next revision promotes it.
// PEER-REF-3: enliven of a sturdyref naming this peer "returns a promise resolved at once with the Ref
// PEER-REF-1 stores": a promise Ref (Ref.type 'promise', session contract), not the stored Ref itself,
// whose settlement is fulfilled with the stored Ref.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { Net, loc, bytes } from './net.ts';

test('PEER-REF-3: a local enliven returns a promise fulfilled with the registered Ref, not the Ref itself', () => {
  const net = new Net(Unit);
  const a = net.mk('a');
  const o = a.vat.makeObject(() => 1);
  a.register(bytes('obj'), o);
  const p = a.enliven(sturdyRef(loc('a'), bytes('obj')));
  assert.equal(p.type, 'promise');
  assert.notEqual(p, o);
  const s = a.vat.settlement(p);
  assert.ok(s.state === 'fulfilled' && s.value === o);
  assert.equal(net.allDials.length, 0);
});
