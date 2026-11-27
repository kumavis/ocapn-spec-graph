// Peer identity: transport and designator only.

import { validPeer } from './values.ts';
import type { PeerLocator } from './values.ts';

// req: LOC-ID-1, LOC-VAL-8 — a fully validated before b
export function samePeer(a: PeerLocator, b: PeerLocator): boolean {
  const na = validPeer(a);
  const nb = validPeer(b);
  return na.transport === nb.transport && na.designator === nb.designator;
}
