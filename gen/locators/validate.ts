// Field validation (LOC-VAL-*) and construction of normal forms (LOC-DEF-2,
// LOC-TYPE-*). Every entry point funnels through here.

import { compareBytes } from '../syrup/index.ts';
import { fail, LOCATOR_LIMITS } from './errors.ts';
import { utf8Encode, utf8LengthOrIll } from './text.ts';
import type { HintEntry, Hints, Locator, PeerLocator, SturdyRef } from './types.ts';

// req: LOC-VAL-1
export function checkTransport(t: string): void {
  if (t.length < 1 || t.length > LOCATOR_LIMITS.maxTransportLength) fail('BAD_TRANSPORT', 'transport length out of range');
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    const ok = (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c === 0x5f || c === 0x2d;
    if (!ok) fail('BAD_TRANSPORT', 'transport has a character outside [a-z0-9_-]');
  }
}

// req: LOC-VAL-2
export function checkDesignator(d: string): void {
  if (d.length === 0) fail('BAD_DESIGNATOR', 'empty designator');
  const n = utf8LengthOrIll(d);
  if (n < 0) fail('BAD_DESIGNATOR', 'designator is not well-formed');
  if (n > LOCATOR_LIMITS.maxDesignatorBytes) fail('BAD_DESIGNATOR', 'designator too long');
}

// req: LOC-VAL-3
export function checkHintKey(k: string): void {
  if (k.length === 0) fail('BAD_HINT', 'empty hint key');
  const n = utf8LengthOrIll(k);
  if (n < 0) fail('BAD_HINT', 'hint key is not well-formed');
  if (n > LOCATOR_LIMITS.maxHintKeyBytes) fail('BAD_HINT', 'hint key too long');
}

// req: LOC-VAL-4
export function checkHintValue(v: string): void {
  const n = utf8LengthOrIll(v);
  if (n < 0) fail('BAD_HINT', 'hint value is not well-formed');
  if (n > LOCATOR_LIMITS.maxHintValueBytes) fail('BAD_HINT', 'hint value too long');
}

// req: LOC-VAL-5 — the count is decided before any entry is read
export function checkHintCount(count: number): void {
  if (count > LOCATOR_LIMITS.maxHints) fail('TOO_MANY_HINTS', 'more than 32 hints');
}

/** Collects already key/value-checked hint entries, rejecting duplicates in
 *  the order given, and builds the frozen key-ordered hints array. */
export class HintCollector {
  readonly #seen = new Set<string>();
  readonly #keys: string[] = [];
  readonly #values: string[] = [];

  // req: LOC-VAL-5, LOC-SYR-4, LOC-URIP-13 — duplicate check after key and value
  add(key: string, value: string): void {
    if (this.#seen.has(key)) fail('DUPLICATE_HINT', 'duplicate hint key');
    this.#seen.add(key);
    this.#keys.push(key);
    this.#values.push(value);
  }

  // req: LOC-DEF-1, LOC-DEF-2, LOC-TYPE-3, LOC-CTOR-2 — key order is compareBytes of UTF-8
  finish(): readonly HintEntry[] {
    const keys = this.#keys;
    const values = this.#values;
    const enc = keys.map((k) => utf8Encode(k));
    const order = keys.map((_, i) => i);
    order.sort((a, b) => compareBytes(enc[a]!, enc[b]!));
    const out: HintEntry[] = [];
    for (const i of order) out.push(Object.freeze([keys[i]!, values[i]!] as const));
    return Object.freeze(out);
  }
}

/** Validates a caller-supplied hints value (LOC-VAL-5) and returns its normal form. */
export function normalizeHints(h: Hints): Hints {
  if (h === false) return false;
  checkHintCount(h.length);
  const col = new HintCollector();
  for (let i = 0; i < h.length; i++) {
    const e = h[i]!;
    const k = e[0];
    const v = e[1];
    checkHintKey(k);
    checkHintValue(v);
    col.add(k, v);
  }
  return col.finish();
}

// req: LOC-TYPE-1 — fresh frozen plain object with exactly these keys, in order
export function makePeer(transport: string, designator: string, hints: Hints): PeerLocator {
  return Object.freeze({ kind: 'peer', transport, designator, hints } as const);
}

// req: LOC-TYPE-2 — fresh frozen plain object; swissNum must already be a fresh plain copy
export function makeSturdy(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  return Object.freeze({ kind: 'sturdyref', peer, swissNum } as const);
}

// req: LOC-TYPE-2, LOC-CTOR-3 — exactly the view's bytes, a plain Uint8Array owning its buffer
export function copyBytes(src: Uint8Array): Uint8Array {
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out;
}

// req: LOC-VAL-6
export function checkSwiss(s: Uint8Array): void {
  const n = s.byteLength;
  if (n < 1 || n > LOCATOR_LIMITS.maxSwissBytes) fail('BAD_SWISS', 'swiss number length out of range');
}

// req: LOC-VAL-7, LOC-VAL-8, LOC-DEF-2 — transport, designator, hints; reads only those
export function normalizePeer(p: PeerLocator): PeerLocator {
  const transport = p.transport;
  const designator = p.designator;
  const hints = p.hints;
  checkTransport(transport);
  checkDesignator(designator);
  return makePeer(transport, designator, normalizeHints(hints));
}

// req: LOC-VAL-7, LOC-VAL-8, LOC-DEF-2 — peer first, then swiss number
export function normalizeSturdyParts(peer: PeerLocator, swissNum: Uint8Array): SturdyRef {
  const np = normalizePeer(peer);
  checkSwiss(swissNum);
  return makeSturdy(np, copyBytes(swissNum));
}

export function normalizeSturdy(r: SturdyRef): SturdyRef {
  return normalizeSturdyParts(r.peer, r.swissNum);
}

// req: LOC-VAL-8 — `kind` tells a peer from a sturdyref
export function normalizeLocator(x: Locator): Locator {
  return x.kind === 'peer' ? normalizePeer(x) : normalizeSturdy(x);
}
