// The single resumable byte-level decoding algorithm (SYRUP-DEC-1 to SYRUP-DEC-14)
// shared by decode, decodePrefix and the stream decoder. It is iterative: open
// containers live on an explicit stack, so remote nesting never grows the JS stack.

import { SyrupError } from './types.ts';
import type { SyrupErrorCode, SyrupStructEntry, SyrupValue } from './types.ts';
import type { DecodeLimits } from './options.ts';
import { compareRanges } from './helpers.ts';

// req: SYRUP-DEC-7 — fatal: well-formed UTF-8 only; ignoreBOM: keep a leading U+FEFF
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const floatScratch = new DataView(new ArrayBuffer(8));

const MODE_VALUE = 0;
const MODE_DIGITS = 1;
const MODE_PAYLOAD = 2;
const MODE_FLOAT = 3;

const PAYLOAD_BYTES = 0;
const PAYLOAD_STRING = 1;
const PAYLOAD_SYMBOL = 2;

interface ListFrame {
  readonly t: 'list';
  readonly items: SyrupValue[];
}

interface RecordFrame {
  readonly t: 'record';
  hasLabel: boolean;
  label: SyrupValue;
  readonly fields: SyrupValue[];
}

interface StructFrame {
  readonly t: 'struct';
  readonly entries: SyrupStructEntry[];
  inValue: boolean;
  key: SyrupValue;
  keyStart: number;
  prevStart: number; // -1: no previous key
  prevEnd: number;
}

type Frame = ListFrame | RecordFrame | StructFrame;

function err(code: SyrupErrorCode, message: string, offset: number): SyrupError {
  return new SyrupError(code, message, offset);
}

/**
 * Positions (`s`, `pos`, ...) are absolute indices into the logical input.
 * The owner supplies the bytes as `buf`, holding input indices
 * [`base`, `base + len`) at buf[0 .. len).
 */
// req: SYRUP-ERR-2 — faults are reported in the order of this single left-to-right pass
// req: SYRUP-LIM-5 — open containers live on `stack`, never on the JS call stack
export class Parser {
  buf: Uint8Array;
  base = 0;
  len: number;

  readonly D: number;
  readonly K: number;
  readonly M: number;

  /** Start index of the current top-level value. */
  s = 0;
  /** Next index to read. */
  pos = 0;
  private mode = MODE_VALUE;
  /** Digit run start (also the INVALID_UTF8 offset). */
  private r = 0;
  /** Exclusive end of the pending payload / float. */
  private e = 0;
  private ptype = PAYLOAD_BYTES;
  private stack: Frame[] = [];

  /** Set when run() returns true. */
  result: SyrupValue = false;
  end = 0;

  constructor(buf: Uint8Array, len: number, limits: DecodeLimits) {
    this.buf = buf;
    this.len = len;
    this.D = limits.maxDepth;
    this.K = limits.maxIntegerDigits;
    this.M = limits.maxValueBytes;
  }

  /** Starts the next top-level value at absolute index s. */
  reset(s: number): void {
    this.s = s;
    this.pos = s;
    this.mode = MODE_VALUE;
    this.stack = [];
  }

  // req: SYRUP-DEC-1 — size check first, then availability
  private byteAt(i: number): number {
    if (i - this.s >= this.M) throw this.limitSize(); // req: SYRUP-LIM-2
    const idx = i - this.base;
    if (idx >= this.len) return -1;
    return this.buf[idx]!;
  }

  private limitSize(): SyrupError {
    return err('LIMIT_SIZE', 'value exceeds maxValueBytes', this.s + this.M);
  }

  private at(i: number): number {
    return this.buf[i - this.base]!;
  }

  /**
   * Advances as far as the available bytes allow. Returns true when the
   * top-level value completed (see `result`, `end`), false when the input is
   * exhausted. Throws SyrupError on a fault.
   */
  run(): boolean {
    for (;;) {
      switch (this.mode) {
        case MODE_VALUE: {
          const i = this.pos;
          const b = this.byteAt(i);
          if (b < 0) return false;
          const top = this.stack[this.stack.length - 1];
          if (top !== undefined) {
            if (top.t === 'list') {
              // req: SYRUP-DEC-12
              if (b === 0x5d) {
                this.stack.pop();
                if (this.done(Object.freeze(top.items), i + 1)) return true;
                continue;
              }
            } else if (top.t === 'record') {
              // req: SYRUP-DEC-13
              if (b === 0x3e) {
                if (!top.hasLabel) throw err('RECORD_MISSING_LABEL', 'record has no label', i);
                this.stack.pop();
                const rec = Object.freeze({ kind: 'record' as const, label: top.label, fields: Object.freeze(top.fields) });
                if (this.done(rec, i + 1)) return true;
                continue;
              }
            } else {
              // req: SYRUP-DEC-14
              if (b === 0x7d) {
                if (top.inValue) throw err('STRUCT_MISSING_VALUE', 'struct key has no value', i);
                this.stack.pop();
                const st = Object.freeze({ kind: 'struct' as const, entries: Object.freeze(top.entries) });
                if (this.done(st, i + 1)) return true;
                continue;
              }
              if (!top.inValue) top.keyStart = i;
            }
          }
          if (this.valueStart(b, i)) return true;
          continue;
        }
        case MODE_DIGITS: {
          if (this.digits()) return true;
          if (this.mode === MODE_DIGITS) return false;
          continue;
        }
        case MODE_PAYLOAD: {
          // req: SYRUP-LIM-3 — nothing is allocated until every payload byte is present
          if (this.e - this.base > this.len) return false;
          if (this.payload()) return true;
          continue;
        }
        default: {
          if (this.e - this.base > this.len) return false;
          if (this.float()) return true;
          continue;
        }
      }
    }
  }

  // req: SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-10, SYRUP-DEC-11
  private valueStart(b: number, i: number): boolean {
    if (b >= 0x30 && b <= 0x39) {
      this.r = i;
      this.pos = i + 1;
      this.mode = MODE_DIGITS;
      return false;
    }
    switch (b) {
      case 0x74: return this.done(true, i + 1);
      case 0x66: return this.done(false, i + 1);
      case 0x44: {
        // req: SYRUP-DEC-2 — size checked before availability
        const e = i + 9;
        if (e - this.s > this.M) throw this.limitSize();
        this.r = i;
        this.e = e;
        this.mode = MODE_FLOAT;
        return false;
      }
      case 0x5b:
      case 0x7b:
      case 0x3c: {
        // req: SYRUP-DEC-11
        if (this.stack.length >= this.D) throw err('LIMIT_DEPTH', 'too many open containers', i);
        if (b === 0x5b) this.stack.push({ t: 'list', items: [] });
        else if (b === 0x3c) this.stack.push({ t: 'record', hasLabel: false, label: false, fields: [] });
        else this.stack.push({ t: 'struct', entries: [], inValue: false, key: false, keyStart: 0, prevStart: -1, prevEnd: -1 });
        this.pos = i + 1;
        this.mode = MODE_VALUE;
        return false;
      }
      case 0x46:
      case 0x23:
        // req: SYRUP-DEC-10
        throw err('UNSUPPORTED_TYPE', 'sets and single floats are not supported', i);
      default:
        throw err('UNEXPECTED_BYTE', 'unexpected byte at value start', i);
    }
  }

  // req: SYRUP-DEC-4
  private digits(): boolean {
    const r = this.r;
    const K = this.K;
    for (;;) {
      const i = this.pos;
      const b = this.byteAt(i);
      if (b < 0) return false;
      if (b >= 0x30 && b <= 0x39) {
        if (i === r + 1 && this.at(r) === 0x30) throw err('LEADING_ZERO', 'leading zero in digit run', r);
        if (i - r + 1 > K) throw err('LIMIT_DIGITS', 'digit run exceeds maxIntegerDigits', i); // req: SYRUP-LIM-4
        this.pos = i + 1;
        continue;
      }
      switch (b) {
        case 0x2b: // '+'
          // req: SYRUP-DEC-5
          return this.done(BigInt(this.digitString(r, i)), i + 1);
        case 0x2d: // '-'
          // req: SYRUP-DEC-5
          if (i === r + 1 && this.at(r) === 0x30) throw err('NEGATIVE_ZERO', 'negative zero integer', r);
          return this.done(-BigInt(this.digitString(r, i)), i + 1);
        case 0x3a: // ':'
          this.ptype = PAYLOAD_BYTES; // req: SYRUP-DEC-6
          break;
        case 0x22: // '"'
          this.ptype = PAYLOAD_STRING; // req: SYRUP-DEC-7
          break;
        case 0x27: // "'"
          this.ptype = PAYLOAD_SYMBOL; // req: SYRUP-DEC-7
          break;
        default:
          throw err('UNEXPECTED_BYTE', 'unexpected byte after digits', i);
      }
      // Length terminator at index t = i.
      this.e = this.payloadEnd(r, i);
      this.mode = MODE_PAYLOAD;
      return false;
    }
  }

  private digitString(r: number, t: number): string {
    let s = '';
    for (let i = r; i < t; i++) s += String.fromCharCode(this.at(i));
    return s;
  }

  /** e = t + 1 + L, after SYRUP-DEC-2's exact check e - s > M. */
  // req: SYRUP-DEC-2, SYRUP-LIM-3
  private payloadEnd(r: number, t: number): number {
    const d = t - r;
    const head = t + 1 - this.s; // safe integer, < M
    if (d <= 15) {
      let L = 0;
      for (let i = r; i < t; i++) L = L * 10 + (this.at(i) - 0x30); // exact: L < 10^15
      const rel = head + L; // exact when it is a safe integer; otherwise > MAX_SAFE_INTEGER >= M
      if (rel > this.M) throw this.limitSize();
      return this.s + rel;
    }
    // d >= 16: compare exactly as bigint (no leading zeros, so L >= 10^15).
    if (d >= 17 || BigInt(head) + BigInt(this.digitString(r, t)) > BigInt(this.M)) throw this.limitSize();
    // d = 16 and within M: the sum is <= M, a safe integer, so Number() is exact.
    const rel = head + Number(this.digitString(r, t));
    return this.s + rel;
  }

  // req: SYRUP-DEC-6, SYRUP-DEC-7
  private payload(): boolean {
    const e = this.e;
    // `pos` still points at the length terminator t; the payload is [t + 1, e).
    const a = this.pos + 1 - this.base;
    const b = e - this.base;
    const view = this.buf.subarray(a, b);
    if (this.ptype === PAYLOAD_BYTES) {
      // req: SYRUP-TYPE-4 — a fresh, exclusively owned plain Uint8Array
      const out = new Uint8Array(b - a);
      out.set(view);
      return this.done(out, e);
    }
    let text: string;
    try {
      text = utf8Decoder.decode(view);
    } catch {
      throw err('INVALID_UTF8', 'payload is not well-formed UTF-8', this.r);
    }
    if (this.ptype === PAYLOAD_STRING) return this.done(text, e);
    return this.done(Object.freeze({ kind: 'symbol' as const, name: text }), e);
  }

  // req: SYRUP-DEC-8
  private float(): boolean {
    const p = this.r;
    const o = p + 1 - this.base;
    const buf = this.buf;
    const b0 = buf[o]!;
    const b1 = buf[o + 1]!;
    // NaN test on the 8 input bytes: exponent all ones and mantissa non-zero.
    if ((b0 & 0x7f) === 0x7f && (b1 & 0xf0) === 0xf0) {
      let mant = b1 & 0x0f;
      for (let k = 2; k < 8; k++) mant |= buf[o + k]!;
      if (mant !== 0) {
        let canonical = b0 === 0x7f && b1 === 0xf8;
        for (let k = 2; k < 8 && canonical; k++) if (buf[o + k] !== 0) canonical = false;
        if (!canonical) throw err('NON_CANONICAL_NAN', 'non-canonical NaN', p);
        return this.done(NaN, this.e);
      }
    }
    for (let k = 0; k < 8; k++) floatScratch.setUint8(k, buf[o + k]!);
    return this.done(floatScratch.getFloat64(0, false), this.e);
  }

  /** A value ended at `end` (exclusive). Attaches it to the open container. */
  private done(v: SyrupValue, end: number): boolean {
    this.pos = end;
    this.mode = MODE_VALUE;
    const top = this.stack[this.stack.length - 1];
    if (top === undefined) {
      this.result = v;
      this.end = end;
      return true;
    }
    if (top.t === 'list') {
      top.items.push(v);
    } else if (top.t === 'record') {
      if (top.hasLabel) top.fields.push(v);
      else {
        top.label = v;
        top.hasLabel = true;
      }
    } else if (!top.inValue) {
      // req: SYRUP-DEC-14 — compare raw key bytes with the previous key, before the value position
      const k = top.keyStart;
      if (top.prevStart >= 0) {
        const buf = this.buf;
        const base = this.base;
        const c = compareRanges(buf, k - base, end - base, buf, top.prevStart - base, top.prevEnd - base);
        if (c < 0) throw err('UNSORTED_KEYS', 'struct keys out of canonical order', k);
        if (c === 0) throw err('DUPLICATE_KEY', 'duplicate struct key', k);
      }
      top.prevStart = k;
      top.prevEnd = end;
      top.key = v;
      top.inValue = true;
    } else {
      // req: SYRUP-TYPE-5 — entries in input order
      const pair: SyrupStructEntry = [top.key, v];
      top.entries.push(Object.freeze(pair));
      top.inValue = false;
    }
    return false;
  }
}
