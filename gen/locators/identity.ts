// Construction and peer identity (LOC-CTOR-*, LOC-ID-*).

import { authorityUri } from './uri.ts';
import { makePeer, normalizeHints, normalizePeer, normalizeSturdyParts, checkDesignator, checkTransport } from './validate.ts';
import type { Hints, PeerLocator, SturdyRef } from './types.ts';

// req: LOC-CTOR-1 — omitted/undefined hints mean false; validate in LOC-VAL-7 order
export function peerLocator(transport: string, designator: string, hints?: Hints): PeerLocator {
  checkTransport(transport);
  checkDesignator(designator);
  return makePeer(transport, designator, normalizeHints(hints === undefined ? false : hints));
}

// req: LOC-CTOR-3 — peer, then swiss; new peer object; plain copy of the view's bytes
export function sturdyRef(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  return normalizeSturdyParts(peer, swissNum);
}

// req: LOC-ID-1 — validate a fully, then b; hints ignored; no folding
export function samePeer(a: PeerLocator, b: PeerLocator): boolean {
  const na = normalizePeer(a);
  const nb = normalizePeer(b);
  return na.transport === nb.transport && na.designator === nb.designator;
}

// req: LOC-ID-2, LOC-ID-3 — the hint-free canonical URI, injective (D15)
export function peerKey(peer: PeerLocator): string {
  return authorityUri(normalizePeer(peer));
}
