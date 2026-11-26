// LOC-TYPE-1, LOC-TYPE-3, LOC-CTOR-3 and the Contract's "Immutability and aliasing" bullet:
// results are new objects, never === to an argument or part of one -- also when the argument is
// itself a frozen result of this unit (the existing checks only pass unfrozen literals).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseUri, peerFromSyrup, peerLocator, peerToSyrup, sturdyRef, sturdyRefFromSyrup, sturdyRefToSyrup } from '../index.ts';
import type { PeerLocator } from '../index.ts';

function noSharing(out: PeerLocator, arg: PeerLocator, what: string): void {
  assert.notEqual(out, arg, `${what}: peer`);
  if (out.hints !== false && arg.hints !== false) {
    assert.notEqual(out.hints, arg.hints, `${what}: hints array`);
    for (const e of out.hints) for (const a of arg.hints) assert.notEqual(e, a, `${what}: hint entry`);
  }
}

test('LOC-TYPE-1, LOC-TYPE-3, LOC-CTOR-1, LOC-CTOR-3: frozen results passed back in are never returned or reused', () => {
  for (const hints of [false, [], [['a', '1']], [['b', '2'], ['a', '1']]] as const) {
    // narrow: deliberately loose value for a negative test
    const p = peerLocator('tcp', 'd', hints as never);
    assert.ok(Object.isFrozen(p));
    noSharing(peerLocator(p.transport, p.designator, p.hints), p, 'peerLocator');
    noSharing(sturdyRef(p, new Uint8Array(1)).peer, p, 'sturdyRef');
    const r = sturdyRef(p, new Uint8Array([1, 2]));
    noSharing(sturdyRef(r.peer, r.swissNum).peer, r.peer, 'sturdyRef(result)');
  }
  // two independent results never share a hints array or entry
  const a = peerLocator('t', 'd', []);
  const b = parseUri('ocapn://d.t?');
  const c = peerFromSyrup(peerToSyrup(a));
  const d = sturdyRefFromSyrup(sturdyRefToSyrup(sturdyRef(a, new Uint8Array(0)))).peer;
  const arrays = [a.hints, b.kind === 'peer' ? b.hints : false, c.hints, d.hints];
  for (let i = 0; i < arrays.length; i++) for (let j = 0; j < i; j++) assert.notEqual(arrays[i], arrays[j], `results ${i} and ${j} share hints`);
  noSharing(peerLocator('t', 'd', a.hints), a, 'peerLocator([] result)');
});
