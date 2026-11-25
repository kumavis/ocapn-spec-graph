// Canonical encoder: an iterative depth-first walk over the input value.

import { SyrupError } from './types.ts';
import type { SyrupValue } from './types.ts';
import { readEncodeOptions } from './options.ts';
import type { EncodeOptions } from './options.ts';
import { compareRanges } from './helpers.ts';

const textEncoder = new TextEncoder();
const floatScratch = new DataView(new ArrayBuffer(8));

/** Growable output buffer. Struct encoding rearranges regions in place. */
class Writer {
  buf: Uint8Array = new Uint8Array(64);
  len = 0;

  ensure(extra: number): void {
    const need = this.len + extra;
    if (need <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < need) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  byte(b: number): void {
    this.ensure(1);
    this.buf[this.len++] = b;
  }

  ascii(s: string): void {
    this.ensure(s.length);
    for (let i = 0; i < s.length; i++) this.buf[this.len++] = s.charCodeAt(i);
  }

  bytes(b: Uint8Array): void {
    this.ensure(b.byteLength);
    this.buf.set(b, this.len);
    this.len += b.byteLength;
  }

  // req: SYRUP-ENC-16 — a new plain Uint8Array owning its buffer exclusively
  finish(): Uint8Array {
    const out = new Uint8Array(this.len);
    out.set(this.buf.subarray(0, this.len));
    return out;
  }
}

function fail(code: 'INVALID_VALUE' | 'LONE_SURROGATE' | 'DUPLICATE_KEY' | 'LIMIT_DEPTH', message: string): never {
  // req: SYRUP-ERR-4 — encoding errors carry no offset
  throw new SyrupError(code, message);
}

function isArray(v: unknown): v is readonly unknown[] {
  return Array.isArray(v);
}

// req: SYRUP-ENC-7
function isWellFormed(s: string): boolean {
  const n = s.length;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c < 0xd800 || c > 0xdfff) continue;
    if (c >= 0xdc00) return false; // lone trail surrogate
    const d = i + 1 < n ? s.charCodeAt(i + 1) : 0;
    if (d < 0xdc00 || d > 0xdfff) return false; // lead without trail
    i++;
  }
  return true;
}

// req: SYRUP-ENC-5, SYRUP-ENC-6
function writeText(w: Writer, s: string, sep: number): void {
  if (!isWellFormed(s)) fail('LONE_SURROGATE', 'string is not well-formed Unicode');
  const utf8 = textEncoder.encode(s);
  w.ascii(String(utf8.byteLength));
  w.byte(sep);
  w.bytes(utf8);
}

// req: SYRUP-ENC-3, SYRUP-ENC-4
function writeFloat(w: Writer, x: number): void {
  w.byte(0x44);
  if (Number.isNaN(x)) {
    w.bytes(CANONICAL_NAN);
    return;
  }
  floatScratch.setFloat64(0, x, false);
  w.ensure(8);
  for (let i = 0; i < 8; i++) w.buf[w.len++] = floatScratch.getUint8(i);
}

const CANONICAL_NAN = new Uint8Array([0x7f, 0xf8, 0, 0, 0, 0, 0, 0]);

interface ListFrame {
  readonly t: 'list';
  readonly items: readonly unknown[];
  readonly n: number;
  i: number;
}

interface RecordFrame {
  readonly t: 'record';
  readonly obj: object;
  readonly fields: readonly unknown[];
  readonly n: number;
  i: number; // -1: label next
}

interface StructFrame {
  readonly t: 'struct';
  readonly pairs: readonly (readonly unknown[])[];
  readonly contentStart: number;
  step: number;
  /** Per entry: key start, key end, value end (writer positions). */
  readonly pos: number[];
}

type Frame = ListFrame | RecordFrame | StructFrame;

// req: SYRUP-ENC-11, SYRUP-ENC-12
function finishStruct(w: Writer, f: StructFrame): void {
  const k = f.pairs.length;
  const pos = f.pos;
  const order: number[] = [];
  for (let i = 0; i < k; i++) order.push(i);
  const buf = w.buf;
  // Sort by encoded key bytes; Array.prototype.sort is stable, and equal keys throw below.
  order.sort((a, b) => compareRanges(buf, pos[3 * a]!, pos[3 * a + 1]!, buf, pos[3 * b]!, pos[3 * b + 1]!));
  let inOrder = true;
  for (let x = 0; x < k; x++) {
    const i = order[x]!;
    if (i !== x) inOrder = false;
    if (x > 0) {
      const j = order[x - 1]!;
      if (compareRanges(buf, pos[3 * j]!, pos[3 * j + 1]!, buf, pos[3 * i]!, pos[3 * i + 1]!) === 0) {
        fail('DUPLICATE_KEY', 'struct has two entries with the same encoded key');
      }
    }
  }
  if (!inOrder) {
    const start = f.contentStart;
    const tmp = buf.slice(start, w.len);
    let at = start;
    for (let x = 0; x < k; x++) {
      const i = order[x]!;
      const a = pos[3 * i]! - start;
      const b = pos[3 * i + 2]! - start;
      buf.set(tmp.subarray(a, b), at);
      at += b - a;
    }
  }
  w.byte(0x7d);
}

// req: SYRUP-ENC-13, SYRUP-ENC-14, SYRUP-ENC-15
export function encode(value: SyrupValue, options?: EncodeOptions): Uint8Array {
  const maxDepth = readEncodeOptions(options);
  const w = new Writer();
  const stack: Frame[] = []; // req: SYRUP-LIM-5 — explicit stack, no recursion
  let cur: unknown = value;

  for (;;) {
    // ---- visit `cur` (SYRUP-ENC-15 steps 1-3, then push a frame for step 4) ----
    if (typeof cur === 'boolean') {
      w.byte(cur ? 0x74 : 0x66); // req: SYRUP-ENC-1
    } else if (typeof cur === 'bigint') {
      // req: SYRUP-ENC-2
      if (cur < 0n) {
        w.ascii((-cur).toString());
        w.byte(0x2d);
      } else {
        w.ascii(cur.toString());
        w.byte(0x2b);
      }
    } else if (typeof cur === 'number') {
      writeFloat(w, cur);
    } else if (typeof cur === 'string') {
      writeText(w, cur, 0x22);
    } else if (cur instanceof Uint8Array) {
      // req: SYRUP-ENC-8 — exactly the bytes in the view
      w.ascii(String(cur.byteLength));
      w.byte(0x3a);
      w.bytes(cur);
    } else if (isArray(cur)) {
      // req: SYRUP-ENC-9
      if (stack.length + 1 > maxDepth) fail('LIMIT_DEPTH', 'value nests deeper than maxDepth');
      w.byte(0x5b);
      stack.push({ t: 'list', items: cur, n: cur.length, i: 0 });
    } else if (typeof cur === 'object' && cur !== null) {
      const kind: unknown = Reflect.get(cur, 'kind');
      if (kind === 'symbol') {
        // req: SYRUP-ENC-6
        const name: unknown = Reflect.get(cur, 'name');
        if (typeof name !== 'string') fail('INVALID_VALUE', 'symbol name is not a string');
        writeText(w, name, 0x27);
      } else if (kind === 'struct') {
        const entries: unknown = Reflect.get(cur, 'entries');
        if (!isArray(entries)) fail('INVALID_VALUE', 'struct entries is not an array');
        const pairs: (readonly unknown[])[] = [];
        const n = entries.length;
        for (let i = 0; i < n; i++) {
          const e: unknown = entries[i];
          if (!isArray(e) || e.length !== 2) fail('INVALID_VALUE', 'struct entry is not a 2-element array');
          pairs.push(e);
        }
        if (stack.length + 1 > maxDepth) fail('LIMIT_DEPTH', 'value nests deeper than maxDepth');
        w.byte(0x7b);
        stack.push({ t: 'struct', pairs, contentStart: w.len, step: 0, pos: [] });
      } else if (kind === 'record') {
        // req: SYRUP-ENC-10
        const fields: unknown = Reflect.get(cur, 'fields');
        if (!isArray(fields)) fail('INVALID_VALUE', 'record fields is not an array');
        if (stack.length + 1 > maxDepth) fail('LIMIT_DEPTH', 'value nests deeper than maxDepth');
        w.byte(0x3c);
        stack.push({ t: 'record', obj: cur, fields, n: fields.length, i: -1 });
      } else {
        fail('INVALID_VALUE', 'object has no recognised kind');
      }
    } else {
      fail('INVALID_VALUE', 'not a Syrup value');
    }

    // ---- find the next child to visit, closing finished containers ----
    let next: { v: unknown } | undefined;
    while (next === undefined) {
      const top = stack[stack.length - 1];
      if (top === undefined) return w.finish();
      if (top.t === 'list') {
        if (top.i < top.n) {
          next = { v: top.items[top.i++] };
        } else {
          stack.pop();
          w.byte(0x5d);
        }
      } else if (top.t === 'record') {
        if (top.i === -1) {
          top.i = 0;
          next = { v: Reflect.get(top.obj, 'label') };
        } else if (top.i < top.n) {
          next = { v: top.fields[top.i++] };
        } else {
          stack.pop();
          w.byte(0x3e);
        }
      } else {
        const step = top.step;
        if (step > 0) top.pos.push(w.len); // end of previous key (odd step) or value (even step)
        if (step < 2 * top.pairs.length) {
          const pair = top.pairs[step >> 1]!;
          if ((step & 1) === 0) {
            top.pos.push(w.len); // key start
            next = { v: pair[0] };
          } else {
            next = { v: pair[1] };
          }
          top.step = step + 1;
        } else {
          stack.pop();
          finishStruct(w, top);
        }
      }
    }
    cur = next.v;
  }
}
