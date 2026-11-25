// Canonical encoder: an explicit-stack depth-first walk (no recursion).

import { compareRanges } from './bytes.ts';
import { SyrupError } from './errors.ts';
import { encodeMaxDepth } from './options.ts';
import type { EncodeOptions, SyrupValue } from './types.ts';

const utf8Encoder = new TextEncoder();
// req: SYRUP-ENC-7
const LONE_SURROGATE_RE = /\p{Surrogate}/u;

/** Growable output buffer. */
class Out {
  buf = new Uint8Array(64);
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
  /** Writes an ASCII-only string (digits and one terminator). */
  ascii(s: string): void {
    this.ensure(s.length);
    for (let i = 0; i < s.length; i++) this.buf[this.len++] = s.charCodeAt(i);
  }
  bytes(b: Uint8Array): void {
    this.ensure(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }
}

interface ListFrame {
  readonly t: 'list';
  readonly items: readonly unknown[];
  i: number;
}
interface RecordFrame {
  readonly t: 'record';
  readonly label: unknown;
  readonly fields: readonly unknown[];
  /** -1: label not yet walked. */
  i: number;
}
interface StructFrame {
  readonly t: 'struct';
  /** Flattened snapshot k0, v0, k1, v1, ... in `entries` order. */
  readonly parts: readonly unknown[];
  /** Output offset at the start of each part, then the end offset. */
  readonly bounds: number[];
  readonly bodyStart: number;
}
type Frame = ListFrame | RecordFrame | StructFrame;

function invalid(what: string): SyrupError {
  return new SyrupError('INVALID_VALUE', `cannot encode ${what}`); // req: SYRUP-ERR-4
}

// req: SYRUP-ENC-7
function utf8(s: string): Uint8Array {
  if (LONE_SURROGATE_RE.test(s)) throw new SyrupError('LONE_SURROGATE', 'string is not well-formed Unicode');
  return utf8Encoder.encode(s);
}

const f64 = new DataView(new ArrayBuffer(8));
const f64Bytes = new Uint8Array(f64.buffer);

// req: SYRUP-ENC-1, SYRUP-ENC-2, SYRUP-ENC-3, SYRUP-ENC-4, SYRUP-ENC-5, SYRUP-ENC-6, SYRUP-ENC-8
/** Writes a scalar; returns false if `v` is not a scalar. */
function writeScalar(out: Out, v: unknown): boolean {
  // req: SYRUP-ENC-13 (branches 1-5, in order)
  if (typeof v === 'boolean') {
    out.byte(v ? 0x74 : 0x66); // req: SYRUP-ENC-1
    return true;
  }
  if (typeof v === 'bigint') {
    // req: SYRUP-ENC-2
    out.ascii(v >= 0n ? `${v.toString()}+` : `${(-v).toString()}-`);
    return true;
  }
  if (typeof v === 'number') {
    out.byte(0x44);
    if (Number.isNaN(v)) {
      // req: SYRUP-ENC-4
      out.bytes(CANONICAL_NAN);
    } else {
      // req: SYRUP-ENC-3
      f64.setFloat64(0, v, false);
      out.bytes(f64Bytes);
    }
    return true;
  }
  if (typeof v === 'string') {
    // req: SYRUP-ENC-5
    const b = utf8(v);
    out.ascii(`${b.length}"`);
    out.bytes(b);
    return true;
  }
  if (v instanceof Uint8Array) {
    // req: SYRUP-ENC-8 (set() copies exactly the view's bytes)
    out.ascii(`${v.byteLength}:`);
    out.bytes(v);
    return true;
  }
  return false;
}

const CANONICAL_NAN = new Uint8Array([0x7f, 0xf8, 0, 0, 0, 0, 0, 0]);

function prop(o: object, key: string): unknown {
  return Reflect.get(o, key);
}

// req: SYRUP-ENC-13, SYRUP-ENC-15
/** Classifies and starts one value: scalars are written; containers push a frame. */
function begin(out: Out, stack: Frame[], v: unknown, maxDepth: number): void {
  if (writeScalar(out, v)) return;
  if (Array.isArray(v)) {
    // req: SYRUP-ENC-13 (branch 6)
    const items: readonly unknown[] = v;
    openContainer(stack, maxDepth);
    out.byte(0x5b); // req: SYRUP-ENC-9
    stack.push({ t: 'list', items, i: 0 });
    return;
  }
  if (typeof v !== 'object' || v === null) throw invalid(typeof v);
  const kind = prop(v, 'kind');
  if (kind === 'symbol') {
    // req: SYRUP-ENC-13 (branch 7), SYRUP-ENC-6
    const name = prop(v, 'name');
    if (typeof name !== 'string') throw invalid('symbol without a string name');
    const b = utf8(name);
    out.ascii(`${b.length}'`);
    out.bytes(b);
    return;
  }
  if (kind === 'struct') {
    // req: SYRUP-ENC-13 (branch 8)
    const entries = prop(v, 'entries');
    if (!Array.isArray(entries)) throw invalid('struct without an entries array');
    const es: readonly unknown[] = entries;
    const parts: unknown[] = [];
    for (let i = 0; i < es.length; i++) {
      const e = es[i];
      if (!Array.isArray(e) || e.length !== 2) throw invalid('struct entry that is not a 2-element array');
      const pair: readonly unknown[] = e;
      parts.push(pair[0], pair[1]);
    }
    openContainer(stack, maxDepth);
    out.byte(0x7b); // req: SYRUP-ENC-11
    stack.push({ t: 'struct', parts, bounds: [], bodyStart: out.len });
    return;
  }
  if (kind === 'record') {
    // req: SYRUP-ENC-13 (branch 9)
    const fields = prop(v, 'fields');
    if (!Array.isArray(fields)) throw invalid('record without a fields array');
    const fs: readonly unknown[] = fields;
    openContainer(stack, maxDepth);
    out.byte(0x3c); // req: SYRUP-ENC-10
    stack.push({ t: 'record', label: prop(v, 'label'), fields: fs, i: -1 });
    return;
  }
  throw invalid('object without a recognised kind');
}

// req: SYRUP-ENC-14, SYRUP-LIM-5
function openContainer(stack: Frame[], maxDepth: number): void {
  if (stack.length + 1 > maxDepth) {
    throw new SyrupError('LIMIT_DEPTH', `container depth exceeds maxDepth ${maxDepth}`);
  }
}

// req: SYRUP-ENC-11, SYRUP-ENC-12
/** Sorts a finished struct's entries in place in the output, by encoded key. */
function finishStruct(out: Out, f: StructFrame): void {
  const b = f.bounds;
  const k = f.parts.length / 2;
  const order: number[] = [];
  for (let i = 0; i < k; i++) order.push(i);
  const buf = out.buf;
  const keyCmp = (x: number, y: number): number =>
    compareRanges(buf, b[2 * x] ?? 0, b[2 * x + 1] ?? 0, b[2 * y] ?? 0, b[2 * y + 1] ?? 0);
  order.sort(keyCmp);
  let identity = true;
  for (let i = 0; i < k; i++) {
    if (i > 0 && keyCmp(order[i - 1] ?? 0, order[i] ?? 0) === 0) {
      throw new SyrupError('DUPLICATE_KEY', 'struct has two entries with the same encoded key'); // req: SYRUP-ENC-12
    }
    if (order[i] !== i) identity = false;
  }
  if (identity) return;
  const body = buf.slice(f.bodyStart, out.len);
  let w = f.bodyStart;
  for (const idx of order) {
    const s = (b[2 * idx] ?? 0) - f.bodyStart;
    const e = (b[2 * idx + 2] ?? 0) - f.bodyStart;
    buf.set(body.subarray(s, e), w);
    w += e - s;
  }
}

// req: SYRUP-ENC-15
/** Returns the next child to encode, or closes the top frame. */
function advance(out: Out, stack: Frame[]): Next {
  const top = stack[stack.length - 1];
  if (top === undefined) return CLOSED;
  switch (top.t) {
    case 'list':
      // req: SYRUP-ENC-9
      if (top.i < top.items.length) return { child: true, v: top.items[top.i++] };
      out.byte(0x5d);
      break;
    case 'record':
      // req: SYRUP-ENC-10
      if (top.i === -1) {
        top.i = 0;
        return { child: true, v: top.label };
      }
      if (top.i < top.fields.length) return { child: true, v: top.fields[top.i++] };
      out.byte(0x3e);
      break;
    case 'struct': {
      const c = top.bounds.length;
      top.bounds.push(out.len);
      if (c < top.parts.length) return { child: true, v: top.parts[c] };
      finishStruct(out, top);
      out.byte(0x7d);
      break;
    }
  }
  stack.pop();
  return CLOSED;
}
type Next = { readonly child: true; readonly v: unknown } | { readonly child: false };
const CLOSED: Next = { child: false };

// req: SYRUP-ENC-16, SYRUP-OPT-2
export function encode(value: SyrupValue, options?: EncodeOptions): Uint8Array {
  const maxDepth = encodeMaxDepth(options);
  const out = new Out();
  const stack: Frame[] = [];
  begin(out, stack, value, maxDepth);
  while (stack.length > 0) {
    const next = advance(out, stack);
    if (next.child) begin(out, stack, next.v, maxDepth);
  }
  // req: SYRUP-ENC-16 (slice of a plain Uint8Array owns a fresh, exact buffer)
  return out.buf.slice(0, out.len);
}
