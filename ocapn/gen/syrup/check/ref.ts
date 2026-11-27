// An independent reference model of the node, written from spec/nodes/syrup.md
// only (SYRUP-ENC-1 to SYRUP-ENC-17, SYRUP-DEC-1 to SYRUP-DEC-16,
// SYRUP-PREFIX-4, SYRUP-STREAM-1 to SYRUP-STREAM-9). It is deliberately simple
// (recursive, unoptimised) and is used as an oracle by the property tests.
import type { SyrupErrorCode, SyrupValue } from '../index.ts';
import { record, struct } from './notation.ts';

// ---------------------------------------------------------------------------
// Bytes

export function refCompare(a: Uint8Array, b: Uint8Array): -1 | 0 | 1 {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
}

function cat(parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const asciiBytes = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** SYRUP-ENC-7: every high surrogate is followed by a low one, every low one preceded by a high one. */
export function wellFormed(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (!(d >= 0xdc00 && d <= 0xdfff)) return false;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

/** UTF-8 of a well-formed string, by hand (not via TextEncoder). */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return Uint8Array.from(out);
}

export function floatBytes(x: number): Uint8Array {
  const out = new Uint8Array(8);
  if (Number.isNaN(x)) out.set([0x7f, 0xf8]);
  else new DataView(out.buffer).setFloat64(0, x);
  return out;
}

// ---------------------------------------------------------------------------
// Encoder (SYRUP-ENC-15 walk)

export type RefEncodeResult = { readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false; readonly code: SyrupErrorCode };

class EncFault {
  readonly code: SyrupErrorCode;
  constructor(code: SyrupErrorCode) {
    this.code = code;
  }
}

export function refEncode(value: unknown, options: { maxDepth?: number; maxOutputBytes?: number } = {}): RefEncodeResult {
  const maxDepth = options.maxDepth ?? 128;
  const limit = options.maxOutputBytes ?? 268435456;
  let count = 0;
  const add = (n: number): void => {
    count += n;
    if (count > limit) throw new EncFault('LIMIT_SIZE');
  };
  const lenPrefixed = (payload: Uint8Array, type: string): Uint8Array => cat([asciiBytes(String(payload.length) + type), payload]);

  function walk(v: unknown, parentDepth: number): Uint8Array {
    // 1. branch and validity
    if (typeof v === 'boolean') {
      add(1);
      return Uint8Array.of(v ? 0x74 : 0x66);
    }
    if (typeof v === 'bigint') {
      const b = asciiBytes((v < 0n ? -v : v).toString() + (v < 0n ? '-' : '+'));
      add(b.length);
      return b;
    }
    if (typeof v === 'number') {
      add(9);
      return cat([Uint8Array.of(0x44), floatBytes(v)]);
    }
    if (typeof v === 'string' || typeof v === 'symbol') {
      let text: string;
      if (typeof v === 'symbol') {
        const name = Symbol.keyFor(v);
        if (name === undefined) throw new EncFault('INVALID_VALUE');
        text = name;
      } else text = v;
      if (!wellFormed(text)) throw new EncFault('LONE_SURROGATE');
      const b = lenPrefixed(utf8(text), typeof v === 'string' ? '"' : "'");
      add(b.length);
      return b;
    }
    if (v instanceof Uint8Array) {
      const payload = Uint8Array.from(v);
      const b = lenPrefixed(payload, ':');
      add(b.length);
      return b;
    }
    const depth = parentDepth + 1;
    if (Array.isArray(v)) {
      if (depth > maxDepth) throw new EncFault('LIMIT_DEPTH');
      add(2);
      const parts: Uint8Array[] = [Uint8Array.of(0x5b)];
      for (let i = 0; i < v.length; i++) parts.push(walk(v[i], depth));
      parts.push(Uint8Array.of(0x5d));
      return cat(parts);
    }
    if (typeof v === 'object' && v !== null) {
      const kind: unknown = Reflect.get(v, 'kind');
      if (kind === 'struct') {
        const entries: unknown = Reflect.get(v, 'entries');
        if (!Array.isArray(entries)) throw new EncFault('INVALID_VALUE');
        for (let i = 0; i < entries.length; i++) {
          const e: unknown = entries[i];
          if (!Array.isArray(e) || e.length !== 2) throw new EncFault('INVALID_VALUE');
        }
        if (depth > maxDepth) throw new EncFault('LIMIT_DEPTH');
        add(2);
        const encoded: Array<{ k: Uint8Array; v: Uint8Array }> = [];
        for (let i = 0; i < entries.length; i++) {
          const e: unknown[] = entries[i];
          const k = walk(e[0], depth);
          const val = walk(e[1], depth);
          encoded.push({ k, v: val });
        }
        encoded.sort((a, b) => refCompare(a.k, b.k));
        for (let i = 1; i < encoded.length; i++) {
          if (refCompare(encoded[i - 1]?.k ?? new Uint8Array(0), encoded[i]?.k ?? new Uint8Array(0)) === 0) throw new EncFault('DUPLICATE_KEY');
        }
        return cat([Uint8Array.of(0x7b), ...encoded.flatMap((e) => [e.k, e.v]), Uint8Array.of(0x7d)]);
      }
      if (kind === 'record') {
        const fields: unknown = Reflect.get(v, 'fields');
        if (!Array.isArray(fields)) throw new EncFault('INVALID_VALUE');
        if (depth > maxDepth) throw new EncFault('LIMIT_DEPTH');
        add(2);
        const parts: Uint8Array[] = [Uint8Array.of(0x3c), walk(Reflect.get(v, 'label'), depth)];
        for (let i = 0; i < fields.length; i++) parts.push(walk(fields[i], depth));
        parts.push(Uint8Array.of(0x3e));
        return cat(parts);
      }
    }
    throw new EncFault('INVALID_VALUE');
  }

  try {
    const bytes = walk(value, 0);
    if (bytes.length !== count) throw new Error('reference encoder: count mismatch');
    return { ok: true, bytes };
  } catch (e) {
    if (e instanceof EncFault) return { ok: false, code: e.code };
    throw e;
  }
}

/** The reference encoding of a value that must be encodable. */
export function refBytes(v: unknown): Uint8Array {
  const r = refEncode(v, { maxDepth: 1000, maxOutputBytes: 2 ** 52 });
  if (!r.ok) throw new Error(`refBytes: ${r.code}`);
  return r.bytes;
}

// ---------------------------------------------------------------------------
// Decoder (SYRUP-DEC-1 to SYRUP-DEC-16), with trigger indices (SYRUP-PREFIX-4)

export interface RefDecodeOptions {
  readonly maxDepth?: number | undefined;
  readonly maxIntegerDigits?: number | undefined;
  readonly maxValueBytes?: number | undefined;
}

export type RefPrefixResult =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' }
  | { readonly status: 'error'; readonly code: SyrupErrorCode; readonly offset: number; readonly T: number };

class DecFault {
  readonly code: SyrupErrorCode;
  readonly offset: number;
  readonly T: number;
  constructor(code: SyrupErrorCode, offset: number, T: number) {
    this.code = code;
    this.offset = offset;
    this.T = T;
  }
}
class Exhausted {}

const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const isDigit = (b: number): boolean => b >= 0x30 && b <= 0x39;
/** SYRUP-DEC-7: the largest string or symbol payload length any decoder accepts, 2^29 − 24. */
export const REF_MAX_STRING_BYTES = 536870888n;

/** decodePrefix semantics on `bytes`, with s = 0. */
export function refDecodePrefix(bytes: Uint8Array, options: RefDecodeOptions = {}): RefPrefixResult {
  const D = options.maxDepth ?? 128;
  const K = options.maxIntegerDigits ?? 1024;
  const M = options.maxValueBytes ?? 268435456;
  const s = 0;
  const len = bytes.length;

  const need = (i: number): number => {
    if (i - s >= M) throw new DecFault('LIMIT_SIZE', s + M, s + M - 1);
    if (i >= len) throw new Exhausted();
    return bytes[i] ?? 0;
  };
  const sizeCheck = (e: number, trigger: number): void => {
    if (e - s > M) throw new DecFault('LIMIT_SIZE', s + M, trigger);
  };

  function value(p: number, open: number): [SyrupValue, number] {
    const b = need(p);
    if (isDigit(b)) return digitRun(p);
    switch (b) {
      case 0x74:
        return [true, p + 1];
      case 0x66:
        return [false, p + 1];
      case 0x44: {
        const e = p + 9;
        sizeCheck(e, p);
        if (e > len) throw new Exhausted();
        const f = bytes.subarray(p + 1, p + 9);
        const exp = (((f[0] ?? 0) & 0x7f) << 4) | ((f[1] ?? 0) >> 4);
        const mantNonZero = ((f[1] ?? 0) & 0x0f) !== 0 || f.subarray(2).some((x) => x !== 0);
        const canonical = [0x7f, 0xf8, 0, 0, 0, 0, 0, 0].every((x, i) => f[i] === x);
        if (exp === 0x7ff && mantNonZero && !canonical) throw new DecFault('NON_CANONICAL_NAN', p, p + 8);
        return [new DataView(Uint8Array.from(f).buffer).getFloat64(0), e];
      }
      case 0x5b:
      case 0x7b:
      case 0x3c:
        if (open >= D) throw new DecFault('LIMIT_DEPTH', p, p);
        if (b === 0x5b) return list(p, open + 1);
        if (b === 0x7b) return structAt(p, open + 1);
        return recordAt(p, open + 1);
      case 0x46:
      case 0x23:
        throw new DecFault('UNSUPPORTED_TYPE', p, p);
      default:
        throw new DecFault('UNEXPECTED_BYTE', p, p);
    }
  }

  function digitRun(r: number): [SyrupValue, number] {
    let i = r + 1;
    for (;;) {
      const b = need(i);
      if (!isDigit(b)) break;
      if (i === r + 1 && bytes[r] === 0x30) throw new DecFault('LEADING_ZERO', r, i);
      if (i - r + 1 > K) throw new DecFault('LIMIT_DIGITS', i, i);
      i++;
    }
    const t = i;
    const term = bytes[t] ?? 0;
    let run = '';
    for (let k = r; k < t; k++) run += String.fromCharCode(bytes[k] ?? 0);
    if (term === 0x2b) return [BigInt(run), t + 1];
    if (term === 0x2d) {
      if (run === '0') throw new DecFault('NEGATIVE_ZERO', r, r + 1);
      return [-BigInt(run), t + 1];
    }
    if (term === 0x3a || term === 0x22 || term === 0x27) {
      const L = BigInt(run);
      const eBig = BigInt(t) + 1n + L;
      if (eBig - BigInt(s) > BigInt(M)) throw new DecFault('LIMIT_SIZE', s + M, t);
      // SYRUP-DEC-7: the fixed string and symbol limit, after the SYRUP-DEC-2 check and
      // before availability; offset r, trigger index t (SYRUP-PREFIX-4)
      if (term !== 0x3a && L > REF_MAX_STRING_BYTES) throw new DecFault('LIMIT_SIZE', r, t);
      const e = Number(eBig);
      if (e > len) throw new Exhausted();
      const payload = bytes.subarray(t + 1, e);
      if (term === 0x3a) return [Uint8Array.from(payload), e];
      let text: string;
      try {
        text = utf8Decoder.decode(payload);
      } catch {
        throw new DecFault('INVALID_UTF8', r, t + Number(L));
      }
      return [term === 0x22 ? text : Symbol.for(text), e];
    }
    throw new DecFault('UNEXPECTED_BYTE', t, t);
  }

  function list(p: number, open: number): [SyrupValue, number] {
    const items: SyrupValue[] = [];
    let i = p + 1;
    for (;;) {
      if (need(i) === 0x5d) return [Object.freeze(items), i + 1];
      const [v, e] = value(i, open);
      items.push(v);
      i = e;
    }
  }

  function recordAt(p: number, open: number): [SyrupValue, number] {
    if (need(p + 1) === 0x3e) throw new DecFault('RECORD_MISSING_LABEL', p + 1, p + 1);
    const [label, e0] = value(p + 1, open);
    const fields: SyrupValue[] = [];
    let i = e0;
    for (;;) {
      if (need(i) === 0x3e) return [record(label, fields), i + 1];
      const [v, e] = value(i, open);
      fields.push(v);
      i = e;
    }
  }

  function structAt(p: number, open: number): [SyrupValue, number] {
    const entries: Array<readonly [SyrupValue, SyrupValue]> = [];
    let prev: Uint8Array | null = null;
    let i = p + 1;
    for (;;) {
      if (need(i) === 0x7d) return [struct(entries), i + 1];
      const k = i;
      const [key, j] = value(k, open);
      const kb = bytes.subarray(k, j);
      if (prev !== null) {
        const c = refCompare(kb, prev);
        if (c < 0) throw new DecFault('UNSORTED_KEYS', k, j - 1);
        if (c === 0) throw new DecFault('DUPLICATE_KEY', k, j - 1);
      }
      prev = kb;
      if (need(j) === 0x7d) throw new DecFault('STRUCT_MISSING_VALUE', j, j);
      const [val, e] = value(j, open);
      entries.push([key, val]);
      i = e;
    }
  }

  try {
    const [v, e] = value(0, 0);
    return { status: 'ok', value: v, consumed: e };
  } catch (e) {
    if (e instanceof Exhausted) return { status: 'incomplete' };
    if (e instanceof DecFault) return { status: 'error', code: e.code, offset: e.offset, T: e.T };
    throw e;
  }
}

export type RefDecodeResult = { readonly ok: true; readonly value: SyrupValue } | { readonly ok: false; readonly code: SyrupErrorCode; readonly offset: number };

/** decode semantics (SYRUP-DEC-16). */
export function refDecode(bytes: Uint8Array, options: RefDecodeOptions = {}): RefDecodeResult {
  const r = refDecodePrefix(bytes, options);
  if (r.status === 'incomplete') return { ok: false, code: 'TRUNCATED', offset: bytes.length };
  if (r.status === 'error') return { ok: false, code: r.code, offset: r.offset };
  if (r.consumed < bytes.length) return { ok: false, code: 'TRAILING_BYTES', offset: r.consumed };
  return { ok: true, value: r.value };
}

// ---------------------------------------------------------------------------
// Stream (SYRUP-STREAM-1 to SYRUP-STREAM-9)

export interface StreamPlan {
  /** values of S lying before the fault (all complete values if none), with their end indices */
  readonly values: ReadonlyArray<{ readonly value: SyrupValue; readonly end: number }>;
  readonly fault: { readonly code: SyrupErrorCode; readonly offset: number; readonly T: number } | null;
}

/** Splits S into values and its fault, by repeated decodePrefix (SYRUP-STREAM-1). */
export function refStreamPlan(bytes: Uint8Array, options: RefDecodeOptions = {}): StreamPlan {
  const values: Array<{ value: SyrupValue; end: number }> = [];
  let pos = 0;
  for (;;) {
    const r = refDecodePrefix(bytes.subarray(pos), options);
    if (r.status === 'ok') {
      pos += r.consumed;
      values.push({ value: r.value, end: pos });
      continue;
    }
    if (r.status === 'incomplete') return { values, fault: null };
    return { values, fault: { code: r.code, offset: r.offset + pos, T: r.T + pos } };
  }
}

export type PushExpect =
  | { readonly delivered: readonly SyrupValue[]; readonly outcome: 'return'; readonly pending: number }
  | { readonly delivered: readonly SyrupValue[]; readonly outcome: 'throw'; readonly code: SyrupErrorCode; readonly offset: number; readonly pending: number }
  | { readonly delivered: readonly []; readonly outcome: 'same'; readonly pending: number };

/** What each push of a chunking should do (SYRUP-STREAM-2, -3, -5, -9), when every onValue returns normally. */
export function expectedPushes(plan: StreamPlan, chunkLengths: readonly number[]): PushExpect[] {
  const out: PushExpect[] = [];
  let size = 0;
  let next = 0;
  let E = 0;
  let failed = false;
  let failedPending = 0;
  for (const n of chunkLengths) {
    if (failed) {
      out.push({ delivered: [], outcome: 'same', pending: failedPending });
      continue;
    }
    size += n;
    const delivered: SyrupValue[] = [];
    while (next < plan.values.length && (plan.values[next]?.end ?? Infinity) <= size) {
      const v = plan.values[next];
      if (v === undefined) break;
      delivered.push(v.value);
      E = v.end;
      next++;
    }
    if (plan.fault !== null && next === plan.values.length && plan.fault.T < size) {
      failed = true;
      failedPending = size - E;
      out.push({ delivered, outcome: 'throw', code: plan.fault.code, offset: plan.fault.offset, pending: failedPending });
    } else out.push({ delivered, outcome: 'return', pending: size - E });
  }
  return out;
}
