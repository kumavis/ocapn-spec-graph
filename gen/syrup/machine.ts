// The single byte-level decoding algorithm (SYRUP-DEC-1 .. SYRUP-DEC-14),
// written as a resumable state machine with an explicit container stack, so
// that it can pause when input is exhausted and never recurses.

import { compareRanges } from './bytes.ts';
import { SyrupError } from './errors.ts';
import type { DecodeLimits } from './options.ts';
import type { SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupSymbol, SyrupValue } from './types.ts';

const B_PLUS = 0x2b;
const B_MINUS = 0x2d;
const B_COLON = 0x3a;
const B_DQUOTE = 0x22;
const B_SQUOTE = 0x27;
const B_ZERO = 0x30;
const B_NINE = 0x39;

const asciiDecoder = new TextDecoder('utf-8');
// req: SYRUP-DEC-7 (fatal: reject ill-formed UTF-8; ignoreBOM: keep a leading U+FEFF)
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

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
  /** Previous key's range [prevStart, prevEnd); prevStart -1 when none. */
  prevStart: number;
  prevEnd: number;
}
type Frame = ListFrame | RecordFrame | StructFrame;

const MODE_VALUE = 0;
const MODE_DIGITS = 1;
const MODE_PAYLOAD = 2;
const MODE_FLOAT = 3;
type Mode = typeof MODE_VALUE | typeof MODE_DIGITS | typeof MODE_PAYLOAD | typeof MODE_FLOAT;

export type StepResult =
  | { readonly done: true; readonly value: SyrupValue; readonly end: number }
  | { readonly done: false };

const NEED: StepResult = { done: false };

function fail(code: 'UNEXPECTED_BYTE' | 'UNSUPPORTED_TYPE' | 'LEADING_ZERO' | 'NEGATIVE_ZERO' | 'NON_CANONICAL_NAN'
  | 'INVALID_UTF8' | 'UNSORTED_KEYS' | 'STRUCT_MISSING_VALUE' | 'RECORD_MISSING_LABEL' | 'LIMIT_DIGITS'
  | 'LIMIT_SIZE' | 'DUPLICATE_KEY' | 'LIMIT_DEPTH', message: string, offset: number): SyrupError {
  // req: SYRUP-ERR-2, SYRUP-ERR-3
  return new SyrupError(code, message, offset);
}

/**
 * Decodes one top-level value starting at absolute index `s`.
 * Bytes are supplied on each `run` call as `src`, where src[x - base] is the
 * byte at absolute index x; every byte from `s` onward that has been supplied
 * before must be supplied again (the stream decoder keeps them buffered).
 */
export class Machine {
  private readonly D: number;
  private readonly K: number;
  private readonly M: number;
  /** Absolute start index of the top-level value. */
  private s: number;
  /** Absolute index of the next byte to read. */
  private pos: number;
  private mode: Mode = MODE_VALUE;
  private readonly stack: Frame[] = [];
  /** Digit run start (DIGITS), or token start r (PAYLOAD), or index of `D` (FLOAT). */
  private r = 0;
  /** PAYLOAD: terminator byte and exclusive end. FLOAT: exclusive end. */
  private term = 0;
  private end = 0;
  /** The buffer of the current run, used for struct key comparison. */
  private keySrc: Uint8Array = new Uint8Array(0);
  private keyBase = 0;

  constructor(limits: DecodeLimits, start: number) {
    this.D = limits.maxDepth;
    this.K = limits.maxIntegerDigits;
    this.M = limits.maxValueBytes;
    this.s = start;
    this.pos = start;
  }

  /** Begins a fresh top-level value at absolute index `start`. */
  reset(start: number): void {
    this.s = start;
    this.pos = start;
    this.mode = MODE_VALUE;
    this.stack.length = 0;
  }

  // req: SYRUP-DEC-1
  /** Size check before reading the byte at `i`; returns whether it is available. */
  private canRead(i: number, avail: number): boolean {
    if (i - this.s >= this.M) throw this.sizeError();
    return i < avail;
  }

  // req: SYRUP-LIM-2, SYRUP-ERR-3
  private sizeError(): SyrupError {
    return fail('LIMIT_SIZE', `value exceeds maxValueBytes ${this.M}`, this.s + this.M);
  }

  /**
   * Advances as far as the supplied bytes allow. Returns the completed value
   * and its exclusive end index, or NEED when the input is exhausted.
   * Throws SyrupError on a fault.
   */
  run(src: Uint8Array, base: number): StepResult {
    this.keySrc = src;
    this.keyBase = base;
    const avail = base + src.length;
    for (;;) {
      switch (this.mode) {
        case MODE_VALUE: {
          const i = this.pos;
          if (!this.canRead(i, avail)) return NEED;
          const b = src[i - base] ?? 0;
          this.pos = i + 1;
          const top = this.stack[this.stack.length - 1];
          if (top !== undefined) {
            if (top.t === 'list') {
              // req: SYRUP-DEC-12
              if (b === 0x5d) {
                this.stack.pop();
                const r = this.deliver(Object.freeze(top.items), i + 1);
                if (r !== undefined) return r;
                continue;
              }
            } else if (top.t === 'record') {
              // req: SYRUP-DEC-13
              if (b === 0x3e) {
                if (!top.hasLabel) throw fail('RECORD_MISSING_LABEL', 'record has no label', i);
                this.stack.pop();
                const rec: SyrupRecord = { kind: 'record', label: top.label, fields: Object.freeze(top.fields) };
                const r = this.deliver(Object.freeze(rec), i + 1);
                if (r !== undefined) return r;
                continue;
              }
            } else {
              // req: SYRUP-DEC-14
              if (b === 0x7d) {
                if (top.inValue) throw fail('STRUCT_MISSING_VALUE', 'struct key has no value', i);
                this.stack.pop();
                const st: SyrupStruct = { kind: 'struct', entries: Object.freeze(top.entries) };
                const r = this.deliver(Object.freeze(st), i + 1);
                if (r !== undefined) return r;
                continue;
              }
              if (!top.inValue) top.keyStart = i;
            }
          }
          // req: SYRUP-DEC-3
          if (b >= B_ZERO && b <= B_NINE) {
            this.r = i; // req: SYRUP-DEC-4
            this.mode = MODE_DIGITS;
            continue;
          }
          switch (b) {
            case 0x74: {
              const r = this.deliver(true, i + 1);
              if (r !== undefined) return r;
              continue;
            }
            case 0x66: {
              const r = this.deliver(false, i + 1);
              if (r !== undefined) return r;
              continue;
            }
            case 0x44:
              // req: SYRUP-DEC-8, SYRUP-DEC-2
              this.r = i;
              this.end = i + 9;
              if (this.end - this.s > this.M) throw this.sizeError();
              this.mode = MODE_FLOAT;
              continue;
            case 0x5b:
            case 0x7b:
            case 0x3c:
              // req: SYRUP-DEC-11, SYRUP-LIM-5
              if (this.stack.length >= this.D) {
                throw fail('LIMIT_DEPTH', `more than maxDepth ${this.D} containers open`, i);
              }
              // req: SYRUP-TYPE-2, SYRUP-TYPE-3 (plain arrays and literals, frozen when closed)
              if (b === 0x5b) this.stack.push({ t: 'list', items: [] });
              else if (b === 0x3c) this.stack.push({ t: 'record', hasLabel: false, label: false, fields: [] });
              else {
                this.stack.push({
                  t: 'struct', entries: [], inValue: false, key: false, keyStart: 0, prevStart: -1, prevEnd: -1,
                });
              }
              continue;
            case 0x46:
            case 0x23:
              // req: SYRUP-DEC-10
              throw fail('UNSUPPORTED_TYPE', 'sets and single floats are not supported', i);
            default:
              // req: SYRUP-DEC-9
              throw fail('UNEXPECTED_BYTE', `unexpected byte 0x${b.toString(16)}`, i);
          }
        }
        case MODE_DIGITS: {
          // req: SYRUP-DEC-4
          const i = this.pos;
          if (!this.canRead(i, avail)) return NEED;
          const b = src[i - base] ?? 0;
          const r = this.r;
          if (b >= B_ZERO && b <= B_NINE) {
            if (i === r + 1 && src[r - base] === B_ZERO) throw fail('LEADING_ZERO', 'leading zero', r);
            if (i - r + 1 > this.K) {
              // req: SYRUP-LIM-4
              throw fail('LIMIT_DIGITS', `digit run exceeds maxIntegerDigits ${this.K}`, i);
            }
            this.pos = i + 1;
            continue;
          }
          if (b === B_PLUS || b === B_MINUS) {
            // req: SYRUP-DEC-5
            const digits = asciiDecoder.decode(src.subarray(r - base, i - base));
            if (b === B_MINUS && digits === '0') throw fail('NEGATIVE_ZERO', 'negative zero integer', r);
            const n = BigInt(digits);
            this.pos = i + 1;
            const res = this.deliver(b === B_PLUS ? n : -n, i + 1);
            if (res !== undefined) return res;
            continue;
          }
          if (b === B_COLON || b === B_DQUOTE || b === B_SQUOTE) {
            // req: SYRUP-DEC-2, SYRUP-DEC-6, SYRUP-DEC-7, SYRUP-LIM-3
            this.end = this.payloadEnd(src, base, r, i);
            this.term = b;
            this.pos = i + 1;
            this.mode = MODE_PAYLOAD;
            continue;
          }
          throw fail('UNEXPECTED_BYTE', `unexpected byte 0x${b.toString(16)} after digits`, i);
        }
        case MODE_PAYLOAD: {
          const e = this.end;
          if (e > avail) return NEED;
          const a = this.pos;
          const payload = src.subarray(a - base, e - base);
          let v: SyrupValue;
          if (this.term === B_COLON) {
            // req: SYRUP-DEC-6, SYRUP-TYPE-4
            const copy = new Uint8Array(payload.length);
            copy.set(payload);
            v = copy;
          } else {
            // req: SYRUP-DEC-7
            let text: string;
            try {
              text = utf8Decoder.decode(payload);
            } catch {
              throw fail('INVALID_UTF8', 'payload is not well-formed UTF-8', this.r);
            }
            if (this.term === B_DQUOTE) v = text;
            else {
              const sym: SyrupSymbol = { kind: 'symbol', name: text };
              v = Object.freeze(sym);
            }
          }
          this.pos = e;
          const res = this.deliver(v, e);
          if (res !== undefined) return res;
          continue;
        }
        case MODE_FLOAT: {
          // req: SYRUP-DEC-8
          const e = this.end;
          if (e > avail) return NEED;
          const p = this.r;
          const o = p + 1 - base;
          const b0 = src[o] ?? 0;
          const b1 = src[o + 1] ?? 0;
          if ((b0 & 0x7f) === 0x7f && (b1 & 0xf0) === 0xf0) {
            let mantissa = b1 & 0x0f;
            for (let k = 2; k < 8; k++) mantissa |= src[o + k] ?? 0;
            if (mantissa !== 0) {
              const canonical = b0 === 0x7f && b1 === 0xf8 && mantissa === 0x08;
              if (!canonical) throw fail('NON_CANONICAL_NAN', 'NaN is not 7ff8000000000000', p);
            }
          }
          const v = new DataView(src.buffer, src.byteOffset + o, 8).getFloat64(0, false);
          this.pos = e;
          const res = this.deliver(v, e);
          if (res !== undefined) return res;
          continue;
        }
      }
    }
  }

  // req: SYRUP-DEC-2, SYRUP-LIM-3
  /** Exact size check for a length prefix in [r, t) terminated at t; returns the payload end. */
  private payloadEnd(src: Uint8Array, base: number, r: number, t: number): number {
    const headerRel = t + 1 - this.s;
    const ndigits = t - r;
    // A 17+ digit length (no leading zeros) is >= 1e16 > MAX_SAFE_INTEGER >= M.
    if (ndigits > 16) throw this.sizeError();
    const digits = asciiDecoder.decode(src.subarray(r - base, t - base));
    if (ndigits >= 16) {
      if (BigInt(headerRel) + BigInt(digits) > BigInt(this.M)) throw this.sizeError();
    }
    const L = Number(digits);
    if (headerRel + L > this.M) throw this.sizeError();
    return t + 1 + L;
  }

  /** Hands a completed value to its parent; returns a result if it was top-level. */
  private deliver(v: SyrupValue, end: number): StepResult | undefined {
    this.mode = MODE_VALUE;
    const top = this.stack[this.stack.length - 1];
    if (top === undefined) return { done: true, value: v, end };
    if (top.t === 'list') top.items.push(v);
    else if (top.t === 'record') {
      if (top.hasLabel) top.fields.push(v);
      else {
        top.label = v;
        top.hasLabel = true;
      }
    } else if (top.inValue) {
      top.entries.push(Object.freeze([top.key, v] as const));
      top.inValue = false;
    } else {
      // req: SYRUP-DEC-14, SYRUP-TYPE-5
      return this.keyDone(top, v, end);
    }
    return undefined;
  }

  // req: SYRUP-DEC-14
  private keyDone(top: StructFrame, v: SyrupValue, end: number): undefined {
    const k = top.keyStart;
    if (top.prevStart >= 0) {
      const src = this.keySrc;
      const base = this.keyBase;
      const c = compareRanges(src, k - base, end - base, top.prevStart - base, top.prevEnd - base);
      if (c < 0) throw fail('UNSORTED_KEYS', 'struct keys are not in canonical order', k);
      if (c === 0) throw fail('DUPLICATE_KEY', 'struct has a duplicate key', k);
    }
    top.prevStart = k;
    top.prevEnd = end;
    top.key = v;
    top.inValue = true;
    return undefined;
  }
}
