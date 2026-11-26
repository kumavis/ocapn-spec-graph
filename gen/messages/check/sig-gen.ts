// Typed wrappers over gen.ts for the signing tests, and invalid peer locators.
import assert from 'node:assert/strict';
import * as L from '../../locators/index.ts';
import type { DescHandoffGive, DescHandoffReceive } from '../index.ts';
import { Rng, genPeer, genGive as g, genReceive as rc } from './gen.ts';

export { Rng, genPeer };

export function genGive(r: Rng): DescHandoffGive {
  const x: unknown = g(r);
  assert.ok(typeof x === 'object' && x !== null && 'type' in x && x.type === 'desc:handoff-give');
  // narrow: generator output with the give type tag
  return x as DescHandoffGive;
}
export function genReceive(r: Rng): DescHandoffReceive {
  const x: unknown = rc(r);
  assert.ok(typeof x === 'object' && x !== null && 'type' in x && x.type === 'desc:handoff-receive');
  // narrow: generator output with the receive type tag
  return x as DescHandoffReceive;
}

/** PeerLocator objects the locators contract rejects, with the code it gives. */
export function invalidPeers(): [L.PeerLocator, string][] {
  const cands: L.PeerLocator[] = [
    { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] },
    { kind: 'peer', transport: 'tcp', designator: 'x'.repeat(1025), hints: false },
    { kind: 'peer', transport: 't'.repeat(65), designator: 'a', hints: false },
    { kind: 'peer', transport: 'tcp', designator: 'a', hints: Array.from({ length: 33 }, (_x, i): readonly [string, string] => [`k${i}`, 'v']) },
    { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['k'.repeat(65), 'v']] },
    { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['k', 'v'.repeat(1025)]] },
  ];
  const out: [L.PeerLocator, string][] = [];
  for (const p of cands) {
    try {
      L.peerToSyrup(p);
    } catch (e) {
      if (e instanceof L.LocatorError) out.push([p, e.code]);
    }
  }
  assert.ok(out.length >= 2, 'the DUPLICATE_HINT and BAD_DESIGNATOR cases are rejected');
  return out;
}
