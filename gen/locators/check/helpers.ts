// Shared test helpers: hex, error assertions, shape assertions (LOC-TYPE-*),
// a deterministic PRNG and generators, and a timing helper for NQ-1.
import assert from 'node:assert/strict';
import { LocatorError, type HintEntry, type Hints, type Locator, type LocatorErrorCode, type PeerLocator, type SturdyRef } from '../index.ts';
import { cmpKeys, LIM, utf8Length, type Outcome } from './ref.ts';

// ---------- bytes ----------

export function hex(s: string): Uint8Array {
  assert.equal(s.length % 2, 0, 'hex(): odd length');
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) {
    const b = Number.parseInt(s.slice(2 * i, 2 * i + 2), 16);
    assert.ok(!Number.isNaN(b), 'hex(): bad digit');
    out[i] = b;
  }
  return out;
}

export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

// ---------- errors ----------

export function assertLocatorError(err: unknown, code: LocatorErrorCode, label: string): void {
  assert.ok(err instanceof LocatorError, `${label}: expected LocatorError ${code}, got ${describe(err)}`);
  assert.ok(err instanceof Error, `${label}: not instanceof Error`);
  assert.equal(err.name, 'LocatorError', `${label}: name`);
  assert.equal(err.code, code, `${label}: code`);
}

export function describe(err: unknown): string {
  if (err instanceof LocatorError) return `LocatorError(${err.code})`;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return `non-error ${typeof err}`;
}

export function assertCode(fn: () => unknown, code: LocatorErrorCode, label = ''): void {
  let threw = false;
  let err: unknown;
  try {
    fn();
  } catch (e) {
    threw = true;
    err = e;
  }
  assert.ok(threw, `${label}: expected ${code}, but it returned`);
  assertLocatorError(err, code, label);
}

/** Runs an implementation call; LocatorError becomes a failure outcome, anything else is re-thrown. */
export function implRun<T>(fn: () => T): Outcome<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof LocatorError) {
      assert.ok(e instanceof Error);
      assert.equal(e.name, 'LocatorError');
      return { ok: false, code: e.code };
    }
    throw e;
  }
}

export function sameOutcome<T>(actual: Outcome<T>, expected: Outcome<T>, label: string): string | undefined {
  if (actual.ok && expected.ok) {
    try {
      assert.deepStrictEqual(actual.value, expected.value);
      return undefined;
    } catch {
      return `${label}: value differs from reference`;
    }
  }
  if (!actual.ok && !expected.ok) {
    return actual.code === expected.code ? undefined : `${label}: code ${actual.code}, reference ${expected.code}`;
  }
  if (actual.ok && !expected.ok) return `${label}: returned, reference throws ${expected.code}`;
  if (!actual.ok && expected.ok) return `${label}: throws ${actual.code}, reference returns`;
  return undefined;
}

// ---------- LOC-TYPE-1..3 shape checks ----------

export function assertHintsShape(h: Hints, label: string): void {
  if (h === false) return;
  assert.equal(Array.isArray(h), true, `${label}: hints is false or an array`);
  assert.ok(Object.isFrozen(h), `${label}: hints frozen`);
  assert.equal(Object.getPrototypeOf(h), Array.prototype, `${label}: hints prototype`);
  for (let i = 0; i < h.length; i++) {
    assert.ok(Object.hasOwn(h, i), `${label}: hints has a hole at ${i}`);
    const e: HintEntry = h[i]!;
    assert.equal(Array.isArray(e), true, `${label}: entry is an array`);
    assert.ok(Object.isFrozen(e), `${label}: entry frozen`);
    assert.equal(e.length, 2, `${label}: entry length`);
    assert.equal(typeof e[0], 'string');
    assert.equal(typeof e[1], 'string');
    if (i > 0) assert.ok(cmpKeys(h[i - 1]![0], e[0]) < 0, `${label}: entries in strict key order`);
  }
}

export function assertPeerShape(p: PeerLocator, label = 'peer'): void {
  assert.ok(Object.isFrozen(p), `${label}: frozen`);
  assert.equal(Object.getPrototypeOf(p), Object.prototype, `${label}: prototype`);
  assert.deepStrictEqual(Object.keys(p), ['kind', 'transport', 'designator', 'hints'], `${label}: keys`);
  assert.equal(p.kind, 'peer');
  assert.equal(typeof p.transport, 'string');
  assert.equal(typeof p.designator, 'string');
  assertHintsShape(p.hints, label);
}

export function assertSwissShape(s: Uint8Array, label: string): void {
  assert.equal(Object.getPrototypeOf(s), Uint8Array.prototype, `${label}: swissNum is a plain Uint8Array`);
  assert.equal(s.byteOffset, 0, `${label}: byteOffset`);
  assert.equal(s.byteLength, s.buffer.byteLength, `${label}: owns its buffer`);
  assert.ok(!Object.isFrozen(s), `${label}: swissNum not frozen`);
}

export function assertSturdyShape(r: SturdyRef, label = 'sturdyref'): void {
  assert.ok(Object.isFrozen(r), `${label}: frozen`);
  assert.equal(Object.getPrototypeOf(r), Object.prototype, `${label}: prototype`);
  assert.deepStrictEqual(Object.keys(r), ['kind', 'peer', 'swissNum'], `${label}: keys`);
  assert.equal(r.kind, 'sturdyref');
  assertPeerShape(r.peer, `${label}.peer`);
  assertSwissShape(r.swissNum, label);
}

export function assertLocatorShape(x: Locator, label = 'locator'): void {
  if (x.kind === 'peer') assertPeerShape(x, label);
  else assertSturdyShape(x, label);
}

/** Collects every object and buffer reachable in a locator-ish value. */
function parts(x: Locator): { objs: object[]; bufs: ArrayBufferLike[] } {
  const objs: object[] = [x];
  const bufs: ArrayBufferLike[] = [];
  const peer = x.kind === 'peer' ? x : x.peer;
  if (x.kind === 'sturdyref') {
    objs.push(peer, x.swissNum);
    bufs.push(x.swissNum.buffer);
  }
  if (peer.hints !== false) {
    objs.push(peer.hints);
    for (const e of peer.hints) objs.push(e);
  }
  return { objs, bufs };
}

/** LOC-TYPE-1..3 / Contract "Immutability and aliasing": result shares nothing with the argument. */
export function assertNoAlias(result: Locator, arg: Locator, label: string): void {
  const r = parts(result);
  const a = parts(arg);
  for (const o of r.objs) assert.ok(!a.objs.includes(o), `${label}: result shares an object with the argument`);
  for (const b of r.bufs) assert.ok(!a.bufs.includes(b), `${label}: result shares memory with the argument`);
}

// ---------- deterministic PRNG ----------

export class Rng {
  #s: number;
  constructor(seed: number) {
    this.#s = seed >>> 0;
  }
  next(): number {
    this.#s = (this.#s + 0x6d2b79f5) >>> 0;
    let t = this.#s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number {
    return Math.floor(this.next() * n);
  }
  range(lo: number, hi: number): number {
    return lo + this.int(hi - lo + 1);
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(a.length)]!;
  }
  shuffle<T>(a: readonly T[]): T[] {
    const out = [...a];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = out[i]!;
      out[i] = out[j]!;
      out[j] = t;
    }
    return out;
  }
}

// ---------- generators of valid values ----------

const CP_POOL: readonly string[] = [
  'a', 'Z', 'q', '0', '9', '.', '-', '_', '~', '%', '+', ' ', '/', '?', '#', '&', '=', '!', '$', "'", '(', ')',
  '*', ',', ';', ':', '@', '[', ']', '\\', '"', '<', '>', '\u0000', '\u0001', '\u007F', '\u0080', 'ö',
  'é', '́', '߿', 'ࠀ', '﻿', '｡', '熊', '', '�', '￿',
  '\u{1F600}', '\u{10000}', '\u{10FFFF}',
];

export function randomCodePoint(r: Rng): string {
  const k = r.int(10);
  if (k < 5) return r.pick(CP_POOL);
  if (k < 8) return String.fromCharCode(r.range(0x20, 0x7e));
  if (k < 9) {
    let c = r.range(0x80, 0xfffd);
    if (c >= 0xd800 && c <= 0xdfff) c -= 0x800;
    return String.fromCharCode(c);
  }
  return String.fromCodePoint(r.range(0x10000, 0x10ffff));
}

/** A well-formed string of minLen..(about) maxCp code points and at most maxBytes UTF-8 bytes. */
export function randomString(r: Rng, minCp: number, maxBytes: number): string {
  const big = r.chance(0.04);
  const target = big ? r.range(minCp, maxBytes) : r.range(minCp, Math.min(12, maxBytes));
  let s = '';
  let bytes = 0;
  let cps = 0;
  let guard = 0;
  while (cps < target && guard++ < target * 4 + 8) {
    const c = randomCodePoint(r);
    const n = utf8Length(c);
    if (bytes + n > maxBytes) continue;
    s += c;
    bytes += n;
    cps++;
  }
  while (cps < minCp) {
    s += 'a';
    cps++;
  }
  return s;
}

const TCHARS = 'abcdefghijklmnopqrstuvwxyz0123456789_-';

export function randomTransport(r: Rng): string {
  const n = r.chance(0.05) ? r.range(1, LIM.transport) : r.range(1, 10);
  let s = '';
  for (let i = 0; i < n; i++) s += TCHARS[r.int(TCHARS.length)]!;
  return s;
}

/** Hints in a random (not key) order, unfrozen. */
export function randomHints(r: Rng): Hints {
  const k = r.int(10);
  if (k < 3) return false;
  if (k < 4) return [];
  const count = r.chance(0.05) ? LIM.hints : r.range(1, 6);
  const seen = new Set<string>();
  const out: HintEntry[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 10) {
    const key = randomString(r, 1, LIM.key);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push([key, randomString(r, 0, LIM.value)]);
  }
  return out;
}

export function randomPeer(r: Rng): PeerLocator {
  return {
    kind: 'peer',
    transport: randomTransport(r),
    designator: randomString(r, 1, LIM.designator),
    hints: randomHints(r),
  };
}

const BYTE_BIAS = [0x00, 0xff, 0x25, 0x2b, 0x2e, 0x2f, 0x3f, 0x23, 0x26, 0x3d, 0x20, 0x41, 0x7e, 0x80];

export function randomSwiss(r: Rng): Uint8Array {
  const n = r.chance(0.04) ? r.range(1, LIM.swiss) : r.range(1, 40);
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = r.chance(0.3) ? r.pick(BYTE_BIAS) : r.int(256);
  return out;
}

export function randomLocator(r: Rng): Locator {
  const peer = randomPeer(r);
  if (r.chance(0.5)) return peer;
  const s: SturdyRef = { kind: 'sturdyref', peer, swissNum: randomSwiss(r) };
  return s;
}

// ---------- timing (check files may read a clock: DET scope note) ----------

export function timeMin(fn: () => void, reps: number, runs = 7): number {
  for (let w = 0; w < 2; w++) for (let i = 0; i < reps; i++) fn();
  let best = Infinity;
  for (let k = 0; k < runs; k++) {
    const t0 = performance.now();
    for (let i = 0; i < reps; i++) fn();
    const dt = performance.now() - t0;
    if (dt < best) best = dt;
  }
  return best;
}

/** Runs `fn(size)` at n and 8n; asserts the time ratio is below 24 (NQ-1). */
export function assertScales(fn: (size: number) => () => void, n: number, reps: number, label: string): void {
  const small = fn(n);
  const large = fn(8 * n);
  // Calibrate so the small run takes long enough to time reliably.
  let k = reps;
  while (k < 1 << 20 && timeMin(small, k, 2) < 3) k *= 2;
  let ratio = Infinity;
  // Retry a few times to filter scheduler noise; the bound itself is not relaxed.
  for (let attempt = 0; attempt < 3 && ratio >= 24; attempt++) {
    const ts = timeMin(small, k);
    const tl = timeMin(large, k);
    ratio = tl / ts;
  }
  assert.ok(ratio < 24, `${label}: time ratio 8n/n = ${ratio.toFixed(2)} (must be < 24)`);
}
