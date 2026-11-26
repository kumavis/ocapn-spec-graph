// Random locator generators (deterministic, driven by Rng).
import { Buffer } from 'node:buffer';
import type { HintEntry, Hints, Locator, PeerLocator, SturdyRef } from '../index.ts';
import { utf8 } from './ref.ts';
import type { Rng } from './util.ts';

/** Well-formed atoms; together they cover ASCII specials, controls, non-ASCII, astral, BOM, combining marks. */
export const ATOMS: readonly string[] = [
  'a', 'b', 'Z', 'k', '0', '9', '-', '_', '~', '.', '%', '+', ' ', '/', '?', '#', '&', '=', '!', '$', "'", '(', ')',
  '*', ',', ';', ':', '@', '[', ']', '\\', '"', '<', '\u0000', '\u0001', '\u001f', '\u007f', '\u0080', 'é',
  'é', '﻿', '\u{1F600}', '｡', '熊', '￿', '\u{10FFFF}', '%2E', '%41', '%ZZ', 'ß', 'I',
  'İ', 'K', '퟿', '',
];
const NO_DOT = ATOMS.map((a) => a.replaceAll('.', '')).filter((a) => a !== '');

export function randString(rng: Rng, maxBytes: number, noDot = false): string {
  const atoms = noDot ? NO_DOT : ATOMS;
  const r = rng.next();
  if (r < 0.12) return '';
  // target byte size: mostly small, sometimes at or near the limit
  const target = r < 0.8 ? 1 + rng.int(12) : r < 0.9 ? maxBytes : maxBytes - rng.int(4);
  let s = '';
  let n = 0;
  let misses = 0;
  while (n < target && misses < 20) {
    const a = rng.bool(0.15) ? 'x' : rng.pick(atoms);
    const len = utf8(a).length;
    if (n + len > target) {
      misses++;
      continue;
    }
    s += a;
    n += len;
  }
  return s;
}

export function randHints(rng: Rng): Hints {
  const r = rng.next();
  if (r < 0.3) return false;
  if (r < 0.45) return [];
  const count = rng.bool(0.1) ? 32 : 1 + rng.int(5);
  const seen = new Set<string>();
  const out: HintEntry[] = [];
  for (let i = 0; i < count * 3 && out.length < count; i++) {
    const k = rng.bool(0.3) ? rng.pick(['', 'host', 'port', 'aa', 'b', '｡', '\u{1F600}', 'k 1', 'a=b&c']) : randString(rng, 64);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push([k, randString(rng, 1024)]);
  }
  return rng.shuffle(out);
}

export function randBytes(rng: Rng, n: number): Uint8Array {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = rng.bool(0.2) ? rng.pick([0, 255, 0x3e, 0x2f, 0x25]) : rng.int(256);
  return b;
}

/** A swiss number argument: sometimes a Buffer or a view into a larger buffer. */
export function randSwiss(rng: Rng): Uint8Array {
  const r = rng.next();
  const n = r < 0.15 ? 0 : r < 0.85 ? 1 + rng.int(40) : r < 0.92 ? 1024 : 1020 + rng.int(5);
  const bytes = randBytes(rng, n);
  const k = rng.int(3);
  if (k === 0) return bytes;
  if (k === 1) return Buffer.from(bytes);
  const big = new Uint8Array(n + 7);
  big.set(bytes, 3);
  return big.subarray(3, 3 + n);
}

/** A valid peer locator as a plain unfrozen literal, hints in arbitrary order. */
export function randPeer(rng: Rng): PeerLocator {
  const transport = rng.bool(0.3) ? rng.pick(['tcp', 'onion', 'TCP', '', 'tcp-testing-only', 'a/b', 'b%2Ec', 'c']) : randString(rng, 64, true);
  const designator = rng.bool(0.2) ? rng.pick(['d', 'a.b', '', 'x.', '.', 'abc']) : randString(rng, 1024);
  return { kind: 'peer', transport, designator, hints: randHints(rng) };
}

export function randRef(rng: Rng): SturdyRef {
  return { kind: 'sturdyref', peer: randPeer(rng), swissNum: randSwiss(rng) };
}

export function randLocator(rng: Rng): Locator {
  return rng.bool() ? randPeer(rng) : randRef(rng);
}

// ---------- possibly-invalid typed values ----------

const BAD_STRINGS: readonly string[] = ['\uD800', '\uDC00', 'a\uD800b', '\uDBFF\uDBFF', 'x\uDFFF'];

function breakString(rng: Rng, s: string, maxBytes: number, dot: boolean): string {
  const r = rng.int(dot ? 4 : 3);
  if (r === 0) return s + rng.pick(BAD_STRINGS);
  if (r === 1) return 'x'.repeat(maxBytes + 1 - Math.min(utf8(s).length, maxBytes)) + s;
  if (r === 2) return 'é'.repeat(Math.ceil((maxBytes + 1) / 2));
  return s.slice(0, 1) + '.' + s.slice(1);
}

/** A peer that is valid, or broken in one or more fields. */
export function maybeBadPeer(rng: Rng): PeerLocator {
  const p = randPeer(rng);
  let { transport, designator } = p;
  let hints: Hints = p.hints;
  if (rng.bool(0.25)) transport = breakString(rng, transport, 64, true);
  if (rng.bool(0.25)) designator = breakString(rng, designator, 1024, false);
  if (rng.bool(0.35)) {
    const base: HintEntry[] = hints === false ? [] : [...hints];
    const r = rng.int(6);
    if (r === 0) for (let i = base.length; i < 33 + rng.int(3); i++) base.push(['z' + i, 'v']);
    else if (r === 1 && base.length > 0) base.splice(rng.int(base.length + 1), 0, [base[rng.int(base.length)]![0], 'dup']);
    else if (r === 2) base.splice(rng.int(base.length + 1), 0, [rng.pick(BAD_STRINGS), 'v']);
    else if (r === 3) base.splice(rng.int(base.length + 1), 0, ['q', rng.pick(BAD_STRINGS)]);
    else if (r === 4) base.splice(rng.int(base.length + 1), 0, ['k'.repeat(65), 'v']);
    else base.splice(rng.int(base.length + 1), 0, ['q2', 'v'.repeat(1025)]);
    hints = base;
  }
  return { kind: 'peer', transport, designator, hints };
}

export function maybeBadLocator(rng: Rng): Locator {
  const peer = maybeBadPeer(rng);
  if (rng.bool()) return peer;
  const swissNum = rng.bool(0.2) ? new Uint8Array(1025 + rng.int(3)) : randSwiss(rng);
  return { kind: 'sturdyref', peer, swissNum };
}
