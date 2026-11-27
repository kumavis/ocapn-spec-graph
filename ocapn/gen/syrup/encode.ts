// Canonical encoder: one iterative depth-first walk (SYRUP-ENC-1 to SYRUP-ENC-17).
import { compareBytes } from './helpers.ts';
import { readEncodeOptions } from './options.ts';
import { SyrupError } from './types.ts';
import type { EncodeOptions, SyrupErrorCode, SyrupValue } from './types.ts';

const B_LIST_OPEN = 0x5b;
const B_LIST_CLOSE = 0x5d;
const B_REC_OPEN = 0x3c;
const B_REC_CLOSE = 0x3e;
const B_STRUCT_OPEN = 0x7b;
const B_STRUCT_CLOSE = 0x7d;

/** Growable byte buffer. Capacity never exceeds max(need, limit). */
class Builder {
  buf: Uint8Array = new Uint8Array(0);
  len = 0;
  readonly limit: number;
  constructor(limit: number) {
    this.limit = limit;
  }
  /** Makes room for n more bytes and returns the offset where they go. */
  reserve(n: number): number {
    const need = this.len + n;
    if (need > this.buf.length) {
      const grown = Math.min(Math.max(this.buf.length * 2, 64), this.limit);
      const next = new Uint8Array(Math.max(need, grown));
      next.set(this.buf.subarray(0, this.len));
      this.buf = next;
    }
    const at = this.len;
    this.len = need;
    return at;
  }
  byte(b: number): void {
    const at = this.reserve(1);
    this.buf[at] = b;
  }
  bytes(src: Uint8Array): void {
    const at = this.reserve(src.length);
    this.buf.set(src, at);
  }
  ascii(text: string): void {
    const at = this.reserve(text.length);
    for (let i = 0; i < text.length; i++) this.buf[at + i] = text.charCodeAt(i);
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
  readonly entries: readonly (readonly unknown[])[];
  i: number;
  /** 0: key next; 1: value next; 2: value done. */
  half: 0 | 1 | 2;
  /** Per entry: key start, key end (= value start), value end, in `out`. */
  readonly bounds: number[];
  readonly out: Builder;
  readonly parent: Builder;
}

type Frame = ListFrame | RecordFrame | StructFrame;

function fail(code: SyrupErrorCode, message: string): never {
  // req: SYRUP-ERR-4 — encode errors carry no offset
  throw new SyrupError(code, message);
}

/** UTF-8 length of a well-formed string, or -1 if it has a lone surrogate. */
// req: SYRUP-ENC-7
function utf8Length(s: string): number {
  let n = 0;
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      const d = i + 1 < len ? s.charCodeAt(i + 1) : 0;
      if (d < 0xdc00 || d > 0xdfff) return -1;
      n += 4;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return -1;
    else n += 3;
  }
  return n;
}

const textEncoder = new TextEncoder();

function asObjectWithKind(v: unknown): { readonly kind: unknown } | undefined {
  if (typeof v !== 'object' || v === null || !('kind' in v)) return undefined;
  return v;
}

class Encoder {
  readonly maxDepth: number;
  readonly limit: number;
  count = 0;
  out: Builder;
  readonly stack: Frame[] = [];
  constructor(maxDepth: number, limit: number) {
    this.maxDepth = maxDepth;
    this.limit = limit;
    this.out = new Builder(limit);
  }

  // req: SYRUP-ENC-17 — step 4: the running output count
  add(n: number): void {
    this.count += n;
    if (this.count > this.limit) fail('LIMIT_SIZE', 'encoding exceeds maxOutputBytes');
  }

  // req: SYRUP-ENC-14 — step 2: container depth (ancestors on the stack, plus itself)
  enterContainer(): void {
    if (this.stack.length + 1 > this.maxDepth) fail('LIMIT_DEPTH', 'container nesting exceeds maxDepth');
    this.add(2);
  }

  writeText(text: string, type: number): void {
    // req: SYRUP-ENC-7, SYRUP-ENC-15 — well-formedness before the count
    const n = utf8Length(text);
    if (n < 0) fail('LONE_SURROGATE', 'string or symbol name is not well-formed Unicode');
    const prefix = String(n);
    this.add(prefix.length + 1 + n);
    // req: SYRUP-ENC-5, SYRUP-ENC-6
    const out = this.out;
    out.ascii(prefix);
    out.byte(type);
    const at = out.reserve(n);
    textEncoder.encodeInto(text, out.buf.subarray(at, at + n));
  }

  /** Steps 1 to 4 of SYRUP-ENC-15 for one value; scalars are written, containers pushed. */
  // req: SYRUP-ENC-13, SYRUP-ENC-15
  visit(v: unknown): void {
    switch (typeof v) {
      case 'boolean':
        this.add(1);
        // req: SYRUP-ENC-1
        this.out.byte(v ? 0x74 : 0x66);
        return;
      case 'bigint': {
        // req: SYRUP-ENC-2
        const digits = (v < 0n ? -v : v).toString();
        this.add(digits.length + 1);
        this.out.ascii(digits);
        this.out.byte(v < 0n ? 0x2d : 0x2b);
        return;
      }
      case 'number': {
        this.add(9);
        const at = this.out.reserve(9);
        const buf = this.out.buf;
        buf[at] = 0x44;
        if (Number.isNaN(v)) {
          // req: SYRUP-ENC-4
          buf[at + 1] = 0x7f;
          buf[at + 2] = 0xf8;
          for (let k = 3; k < 9; k++) buf[at + k] = 0;
        } else {
          // req: SYRUP-ENC-3
          new DataView(buf.buffer, buf.byteOffset + at + 1, 8).setFloat64(0, v, false);
        }
        return;
      }
      case 'string':
        this.writeText(v, 0x22);
        return;
      case 'symbol': {
        const name = Symbol.keyFor(v);
        if (name === undefined) fail('INVALID_VALUE', 'symbol is not registered');
        this.writeText(name, 0x27);
        return;
      }
      default:
        break;
    }
    if (v instanceof Uint8Array) {
      // req: SYRUP-ENC-8
      const prefix = String(v.byteLength);
      this.add(prefix.length + 1 + v.byteLength);
      this.out.ascii(prefix);
      this.out.byte(0x3a);
      this.out.bytes(v);
      return;
    }
    if (Array.isArray(v)) {
      const items: readonly unknown[] = v;
      this.enterContainer();
      // req: SYRUP-ENC-9
      this.out.byte(B_LIST_OPEN);
      this.stack.push({ t: 'list', items, i: 0 });
      return;
    }
    const obj = asObjectWithKind(v);
    if (obj !== undefined && obj.kind === 'struct') {
      const raw: unknown = 'entries' in obj ? obj.entries : undefined;
      if (!Array.isArray(raw)) fail('INVALID_VALUE', 'struct entries is not an array');
      const entries: readonly unknown[] = raw;
      const pairs: (readonly unknown[])[] = [];
      // req: SYRUP-ENC-15 — the whole entries shape before any key is walked
      for (let i = 0; i < entries.length; i++) {
        const e: unknown = entries[i];
        if (!Array.isArray(e) || e.length !== 2) fail('INVALID_VALUE', 'struct entry is not a 2-element array');
        const pair: readonly unknown[] = e;
        pairs.push(pair);
      }
      this.enterContainer();
      const sub = new Builder(this.limit);
      this.stack.push({ t: 'struct', entries: pairs, i: 0, half: 0, bounds: [], out: sub, parent: this.out });
      this.out = sub;
      return;
    }
    if (obj !== undefined && obj.kind === 'record') {
      const raw: unknown = 'fields' in obj ? obj.fields : undefined;
      if (!Array.isArray(raw)) fail('INVALID_VALUE', 'record fields is not an array');
      const fields: readonly unknown[] = raw;
      const label: unknown = 'label' in obj ? obj.label : undefined;
      this.enterContainer();
      // req: SYRUP-ENC-10
      this.out.byte(B_REC_OPEN);
      this.stack.push({ t: 'record', label, fields, i: -1 });
      return;
    }
    fail('INVALID_VALUE', 'not a Syrup value');
  }

  // req: SYRUP-ENC-11, SYRUP-ENC-12 — sort by encoded key, then reject equal neighbours
  finishStruct(f: StructFrame): void {
    const buf = f.out.buf;
    const b = f.bounds;
    const n = f.entries.length;
    const keys: Uint8Array[] = [];
    const order: number[] = [];
    for (let i = 0; i < n; i++) {
      keys.push(buf.subarray(b[3 * i]!, b[3 * i + 1]!));
      order.push(i);
    }
    order.sort((x, y) => compareBytes(keys[x]!, keys[y]!));
    for (let i = 1; i < n; i++) {
      if (compareBytes(keys[order[i - 1]!]!, keys[order[i]!]!) === 0) {
        fail('DUPLICATE_KEY', 'struct has two entries with the same encoded key');
      }
    }
    const parent = f.parent;
    parent.byte(B_STRUCT_OPEN);
    for (const i of order) parent.bytes(buf.subarray(b[3 * i]!, b[3 * i + 2]!));
    parent.byte(B_STRUCT_CLOSE);
    this.out = parent;
  }

  run(value: unknown): Uint8Array {
    this.visit(value);
    const stack = this.stack;
    // req: SYRUP-ENC-15 — step 5: children depth-first, left to right; no recursion (SYRUP-LIM-5)
    while (stack.length > 0) {
      const f = stack[stack.length - 1]!;
      if (f.t === 'list') {
        if (f.i < f.items.length) {
          const child: unknown = f.items[f.i];
          f.i++;
          this.visit(child);
        } else {
          stack.pop();
          this.out.byte(B_LIST_CLOSE);
        }
      } else if (f.t === 'record') {
        if (f.i < 0) {
          f.i = 0;
          this.visit(f.label);
        } else if (f.i < f.fields.length) {
          const child: unknown = f.fields[f.i];
          f.i++;
          this.visit(child);
        } else {
          stack.pop();
          this.out.byte(B_REC_CLOSE);
        }
      } else if (f.half === 0) {
        if (f.i < f.entries.length) {
          f.bounds.push(f.out.len);
          f.half = 1;
          this.visit(f.entries[f.i]![0]);
        } else {
          stack.pop();
          // req: SYRUP-ENC-15 — step 6, before anything after the struct is walked
          this.finishStruct(f);
        }
      } else if (f.half === 1) {
        f.bounds.push(f.out.len);
        f.half = 2;
        this.visit(f.entries[f.i]![1]);
      } else {
        f.bounds.push(f.out.len);
        f.half = 0;
        f.i++;
      }
    }
    // req: SYRUP-ENC-16 — a new plain Uint8Array owning its buffer exactly
    const out = this.out;
    if (out.len === out.buf.length) return out.buf;
    return out.buf.slice(0, out.len);
  }
}

export function encode(value: SyrupValue, options?: EncodeOptions): Uint8Array {
  // req: SYRUP-OPT-2 — options before the value
  const limits = readEncodeOptions(options);
  return new Encoder(limits.maxDepth, limits.maxOutputBytes).run(value);
}
