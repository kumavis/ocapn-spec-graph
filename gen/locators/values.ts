// Locator value types, field validation, normal form and constructors.

import { fail, LOCATOR_LIMITS } from './errors.ts';
import { isValidText, sortedHints } from './text.ts';

export type HintEntry = readonly [key: string, value: string];

export type Hints = false | readonly HintEntry[];

export interface PeerLocator {
  readonly kind: 'peer';
  readonly transport: string;
  readonly designator: string;
  readonly hints: Hints;
}

export interface SturdyRef {
  readonly kind: 'sturdyref';
  readonly peer: PeerLocator;
  readonly swissNum: Uint8Array;
}

export type Locator = PeerLocator | SturdyRef;

// ---------- field validation ----------

// req: LOC-VAL-1
export function checkTransport(t: string): void {
  if (t.indexOf('.') !== -1 || !isValidText(t, LOCATOR_LIMITS.maxTransportBytes)) {
    fail('BAD_TRANSPORT', 'invalid transport');
  }
}

// req: LOC-VAL-2
export function checkDesignator(d: string): void {
  if (!isValidText(d, LOCATOR_LIMITS.maxDesignatorBytes)) {
    fail('BAD_DESIGNATOR', 'invalid designator');
  }
}

// req: LOC-VAL-3
export function checkHintKey(k: string): void {
  if (!isValidText(k, LOCATOR_LIMITS.maxHintKeyBytes)) fail('BAD_HINT', 'invalid hint key');
}

// req: LOC-VAL-4
export function checkHintValue(v: string): void {
  if (!isValidText(v, LOCATOR_LIMITS.maxHintValueBytes)) fail('BAD_HINT', 'invalid hint value');
}

// req: LOC-VAL-5
export function checkHints(h: Hints): void {
  if (h === false) return;
  if (h.length > LOCATOR_LIMITS.maxHints) fail('TOO_MANY_HINTS', 'too many hints');
  const seen = new Set<string>();
  for (const entry of h) {
    const key = entry[0];
    checkHintKey(key);
    checkHintValue(entry[1]);
    if (seen.has(key)) fail('DUPLICATE_HINT', 'duplicate hint key');
    seen.add(key);
  }
}

// req: LOC-VAL-6
export function checkSwiss(s: Uint8Array): void {
  if (s.byteLength > LOCATOR_LIMITS.maxSwissBytes) fail('BAD_SWISS', 'swiss number too long');
}

// req: LOC-VAL-7 — transport, designator, hints, in that order
export function checkPeer(p: PeerLocator): void {
  checkTransport(p.transport);
  checkDesignator(p.designator);
  checkHints(p.hints);
}

// req: LOC-VAL-7 — peer first, then swiss number
export function checkSturdyRef(r: SturdyRef): void {
  checkPeer(r.peer);
  checkSwiss(r.swissNum);
}

// ---------- normal form (inputs already validated) ----------

/** A fresh plain Uint8Array owning its buffer, holding a copy of the view. */
// req: LOC-TYPE-2, LOC-CTOR-3
export function copyBytes(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.byteLength);
  out.set(b);
  return out;
}

// req: LOC-DEF-2, LOC-TYPE-1, LOC-TYPE-3
export function normalPeer(transport: string, designator: string, hints: Hints): PeerLocator {
  const h: Hints = hints === false ? false : sortedHints(hints);
  return Object.freeze({ kind: 'peer', transport, designator, hints: h } as const);
}

// req: LOC-DEF-2, LOC-TYPE-2
export function normalSturdyRef(peer: PeerLocator, ownedSwiss: Uint8Array): SturdyRef {
  return Object.freeze({ kind: 'sturdyref', peer, swissNum: ownedSwiss } as const);
}

/** Validates then normalises a peer argument (LOC-VAL-8). */
// req: LOC-VAL-8
export function validPeer(p: PeerLocator): PeerLocator {
  checkPeer(p);
  return normalPeer(p.transport, p.designator, p.hints);
}

/** Validates then normalises a sturdyref argument (LOC-VAL-8). */
// req: LOC-VAL-8
export function validSturdyRef(r: SturdyRef): SturdyRef {
  checkSturdyRef(r);
  return normalSturdyRef(validPeer(r.peer), copyBytes(r.swissNum));
}

// ---------- constructors ----------

// req: LOC-CTOR-1
export function peerLocator(transport: string, designator: string, hints?: Hints): PeerLocator {
  const h: Hints = hints === undefined ? false : hints;
  checkPeer({ kind: 'peer', transport, designator, hints: h });
  return normalPeer(transport, designator, h);
}

// req: LOC-CTOR-3
export function sturdyRef(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  checkPeer(peer);
  checkSwiss(swissNum);
  return normalSturdyRef(normalPeer(peer.transport, peer.designator, peer.hints), copyBytes(swissNum));
}
