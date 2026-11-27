// The single resumable byte-level decoding algorithm shared by decode,
// decodePrefix and the stream decoder (SYRUP-DEC-1 to SYRUP-DEC-14).
//
// Positions are absolute indices. The caller hands `run` a buffer `buf` whose
// element 0 is absolute index `base`, holding the bytes [base, end). The parser
// keeps all its state between calls, so it can resume at any byte: every byte is
// examined once, whatever the chunking (SYRUP-STREAM-6, SYRUP-STREAM-9). It never
// recurses: open containers live on an explicit stack bounded by maxDepth
// (SYRUP-LIM-5).
import { compareBytes } from './helpers.ts';
import type { DecodeLimits } from './options.ts';
import { SyrupError } from './types.ts';
import type { SyrupErrorCode, SyrupRecord, SyrupStruct, SyrupStructEntry, SyrupValue } from './types.ts';

const MODE_VALUE = 0;
const MODE_DIGITS = 1;
const MODE_PAYLOAD = 2;
const MODE_FLOAT = 3;

const PAY_BYTES = 0;
const PAY_STRING = 1;
const PAY_SYMBOL = 2;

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
  /** Absolute start of the key being read (set when a key position begins). */
  keyStart: number;
  /** Previous key's absolute range, or prevStart = -1 if none. */
  prevStart: number;
  prevEnd: number;
}

type Frame = ListFrame | RecordFrame | StructFrame;

const EMPTY = new Uint8Array(0);
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const ascii = new TextDecoder('utf-8');

// req: SYRUP-ERR-2, SYRUP-ERR-3 — each check raises its own code at the index its requirement names, absolute in the input
function err(code: SyrupErrorCode, message: string, offset: number): SyrupError {
  return new SyrupError(code, message, offset);
}

function isDigit(b: number): boolean {
  return b >= 0x30 && b <= 0x39;
}

// req: SYRUP-LIM-5 — no recursion: open containers live on an explicit stack of at most maxDepth frames
export class Parser {
  readonly D: number;
  readonly K: number;
  readonly M: number;
  /** Absolute start of the current top-level value. */
  s = 0;
  /** Absolute index of the next byte to read. */
  pos = 0;
  mode = MODE_VALUE;
  stack: Frame[] = [];
  /** Digit run start (also the token start reported by INVALID_UTF8). */
  r = 0;
  payType = PAY_BYTES;
  /** Payload [payStart, payEnd) or float payload for MODE_FLOAT. */
  payStart = 0;
  payEnd = 0;
  /** The completed top-level value after `run` returns true. */
  value: SyrupValue = false;
  /** The buffer of the current `run` (key comparisons read it); released afterwards. */
  buf: Uint8Array = EMPTY;
  base = 0;

  constructor(limits: DecodeLimits) {
    this.D = limits.maxDepth;
    this.K = limits.maxIntegerDigits;
    this.M = limits.maxValueBytes;
  }

  /** Starts a new top-level value at absolute index s. */
  reset(s: number): void {
    this.s = s;
    this.pos = s;
    this.mode = MODE_VALUE;
    this.stack = [];
    this.value = false;
  }

  /**
   * Advances over the available bytes. Returns true when the top-level value is
   * complete (`value`, and `pos` = its end), false when the input is exhausted
   * before that. Throws a SyrupError (absolute offset) on a fault.
   */
  run(buf: Uint8Array, base: number, end: number): boolean {
    this.buf = buf;
    this.base = base;
    try {
      return this.loop(buf, base, end);
    } finally {
      this.buf = EMPTY;
    }
  }

  loop(buf: Uint8Array, base: number, end: number): boolean {
    const s = this.s;
    const M = this.M;
    for (;;) {
      if (this.mode === MODE_PAYLOAD) {
        if (end < this.payEnd) return false;
        if (this.emit(this.takePayload(buf, base))) return true;
        continue;
      }
      if (this.mode === MODE_FLOAT) {
        if (end < this.payEnd) return false;
        if (this.emit(this.takeFloat(buf, base))) return true;
        continue;
      }
      // Reading byte i (SYRUP-DEC-1).
      const i = this.pos;
      // req: SYRUP-DEC-1, SYRUP-LIM-2 — check 1: size before availability
      if (i - s >= M) throw err('LIMIT_SIZE', 'value exceeds maxValueBytes', s + M);
      // req: SYRUP-DEC-1 — check 2: exhausted
      if (i >= end) return false;
      const b = buf[i - base]!;
      if (this.mode === MODE_DIGITS) {
        if (this.digit(buf, base, i, b)) return true;
        continue;
      }
      if (this.valuePosition(i, b)) return true;
    }
  }

  /** A byte read at a position where a value (or a closer) may begin. */
  valuePosition(i: number, b: number): boolean {
    const top = this.stack.length > 0 ? this.stack[this.stack.length - 1]! : undefined;
    if (top !== undefined) {
      if (top.t === 'list') {
        // req: SYRUP-DEC-12
        if (b === 0x5d) {
          this.pos = i + 1;
          this.stack.pop();
          return this.emit(Object.freeze(top.items));
        }
      } else if (top.t === 'record') {
        // req: SYRUP-DEC-13
        if (b === 0x3e) {
          if (!top.hasLabel) throw err('RECORD_MISSING_LABEL', 'record has no label', i);
          this.pos = i + 1;
          this.stack.pop();
          const rec: SyrupRecord = { kind: 'record', label: top.label, fields: Object.freeze(top.fields) };
          return this.emit(Object.freeze(rec));
        }
      } else if (b === 0x7d) {
        // req: SYRUP-DEC-14
        if (top.inValue) throw err('STRUCT_MISSING_VALUE', 'struct key has no value', i);
        this.pos = i + 1;
        this.stack.pop();
        const st: SyrupStruct = { kind: 'struct', entries: Object.freeze(top.entries) };
        return this.emit(Object.freeze(st));
      }
    }
    // req: SYRUP-DEC-3, SYRUP-DEC-9 (no byte is skipped)
    if (isDigit(b)) {
      this.mode = MODE_DIGITS;
      this.r = i;
      this.pos = i + 1;
      return false;
    }
    switch (b) {
      case 0x74:
        this.pos = i + 1;
        return this.emit(true);
      case 0x66:
        this.pos = i + 1;
        return this.emit(false);
      case 0x44: {
        // req: SYRUP-DEC-2 — e = index of D + 9, checked before availability
        const e = i + 9;
        if (e - this.s > this.M) throw err('LIMIT_SIZE', 'value exceeds maxValueBytes', this.s + this.M);
        this.mode = MODE_FLOAT;
        this.payStart = i;
        this.payEnd = e;
        this.pos = i + 1;
        return false;
      }
      case 0x5b:
      case 0x7b:
      case 0x3c: {
        // req: SYRUP-DEC-11
        if (this.stack.length >= this.D) throw err('LIMIT_DEPTH', 'container nesting exceeds maxDepth', i);
        this.pos = i + 1;
        if (b === 0x5b) this.stack.push({ t: 'list', items: [] });
        else if (b === 0x3c) this.stack.push({ t: 'record', hasLabel: false, label: false, fields: [] });
        else {
          this.stack.push({
            t: 'struct', entries: [], inValue: false, key: false, keyStart: i + 1, prevStart: -1, prevEnd: -1,
          });
        }
        return false;
      }
      case 0x46:
      case 0x23:
        // req: SYRUP-DEC-10
        throw err('UNSUPPORTED_TYPE', 'sets and single floats are not supported', i);
      default:
        throw err('UNEXPECTED_BYTE', 'unexpected byte', i);
    }
  }

  /** A byte read inside a digit run (SYRUP-DEC-4). */
  digit(buf: Uint8Array, base: number, i: number, b: number): boolean {
    const r = this.r;
    // req: SYRUP-DEC-4
    if (isDigit(b)) {
      if (i === r + 1 && buf[r - base] === 0x30) throw err('LEADING_ZERO', 'leading zero', r);
      // req: SYRUP-LIM-4
      if (i - r + 1 > this.K) throw err('LIMIT_DIGITS', 'digit run exceeds maxIntegerDigits', i);
      this.pos = i + 1;
      return false;
    }
    const digits = buf.subarray(r - base, i - base);
    if (b === 0x2b || b === 0x2d) {
      // req: SYRUP-DEC-5
      if (b === 0x2d && i === r + 1 && buf[r - base] === 0x30) {
        throw err('NEGATIVE_ZERO', 'negative zero integer', r);
      }
      const n = BigInt(ascii.decode(digits));
      this.pos = i + 1;
      this.mode = MODE_VALUE;
      return this.emit(b === 0x2d ? -n : n);
    }
    let type: number;
    if (b === 0x3a) type = PAY_BYTES;
    else if (b === 0x22) type = PAY_STRING;
    else if (b === 0x27) type = PAY_SYMBOL;
    else throw err('UNEXPECTED_BYTE', 'unexpected byte after digits', i);
    // req: SYRUP-DEC-2 — e − s > M compared exactly, whatever the digit count; SYRUP-LIM-3
    const count = i - r;
    const rel = i - this.s + 1; // bytes up to and including the terminator
    let L = 0;
    let tooBig = count > 16;
    if (!tooBig) {
      L = Number(ascii.decode(digits)); // exact for L <= 2^53
      tooBig = L > this.M || rel + L > this.M;
    }
    if (tooBig) throw err('LIMIT_SIZE', 'value exceeds maxValueBytes', this.s + this.M);
    // req: SYRUP-DEC-7, SYRUP-PREFIX-4 — fixed string/symbol limit at the run start, before availability
    if (type !== PAY_BYTES && L > 536870888) throw err('LIMIT_SIZE', 'string exceeds 536870888 bytes', r);
    this.mode = MODE_PAYLOAD;
    this.payType = type;
    this.payStart = i + 1;
    this.payEnd = i + 1 + L;
    this.pos = i + 1;
    return false;
  }

  takePayload(buf: Uint8Array, base: number): SyrupValue {
    const view = buf.subarray(this.payStart - base, this.payEnd - base);
    this.pos = this.payEnd;
    this.mode = MODE_VALUE;
    if (this.payType === PAY_BYTES) {
      // req: SYRUP-DEC-6, SYRUP-TYPE-4 — a fresh plain copy, allocated only once all bytes arrived
      const out = new Uint8Array(view.length);
      out.set(view);
      return out;
    }
    // req: SYRUP-DEC-7
    let text: string;
    try {
      text = utf8.decode(view);
    } catch {
      throw err('INVALID_UTF8', 'invalid UTF-8', this.r);
    }
    return this.payType === PAY_STRING ? text : Symbol.for(text);
  }

  takeFloat(buf: Uint8Array, base: number): number {
    const p = this.payStart;
    const o = p + 1 - base;
    this.pos = this.payEnd;
    this.mode = MODE_VALUE;
    // req: SYRUP-DEC-8 — the NaN test is on the 8 input bytes
    const b0 = buf[o]!;
    const b1 = buf[o + 1]!;
    if ((b0 & 0x7f) === 0x7f && (b1 & 0xf0) === 0xf0) {
      let rest = 0;
      for (let k = 2; k < 8; k++) rest |= buf[o + k]!;
      if ((b1 & 0x0f) !== 0 || rest !== 0) {
        // A NaN: only 7f f8 00 00 00 00 00 00 is accepted.
        if (b0 !== 0x7f || b1 !== 0xf8 || rest !== 0) throw err('NON_CANONICAL_NAN', 'non-canonical NaN', p);
        return NaN;
      }
    }
    const tmp = new Uint8Array(8);
    tmp.set(buf.subarray(o, o + 8));
    return new DataView(tmp.buffer).getFloat64(0, false);
  }

  // req: SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-TYPE-3 — one JS representation per type; containers are new frozen plain arrays and objects
  /** Hands a completed value to its parent. Returns true if it is the top-level value. */
  emit(v: SyrupValue): boolean {
    const n = this.stack.length;
    if (n === 0) {
      this.value = v;
      return true;
    }
    const top = this.stack[n - 1]!;
    if (top.t === 'list') {
      top.items.push(v);
    } else if (top.t === 'record') {
      if (top.hasLabel) top.fields.push(v);
      else {
        top.label = v;
        top.hasLabel = true;
      }
    } else if (!top.inValue) {
      // req: SYRUP-DEC-14, SYRUP-TYPE-5 — compare raw key bytes with the previous key
      const k = top.keyStart;
      const j = this.pos;
      if (top.prevStart >= 0) {
        const base = this.base;
        const buf = this.buf;
        const c = compareBytes(buf.subarray(k - base, j - base), buf.subarray(top.prevStart - base, top.prevEnd - base));
        if (c < 0) throw err('UNSORTED_KEYS', 'struct keys are not in canonical order', k);
        if (c === 0) throw err('DUPLICATE_KEY', 'duplicate struct key', k);
      }
      top.prevStart = k;
      top.prevEnd = j;
      top.key = v;
      top.inValue = true;
    } else {
      const pair: SyrupStructEntry = Object.freeze([top.key, v] as const);
      top.entries.push(pair);
      top.inValue = false;
      top.keyStart = this.pos;
    }
    return false;
  }
}
