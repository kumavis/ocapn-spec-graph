// The three decoders, all driving the shared Parser.

import { SyrupError } from './types.ts';
import type { SyrupValue } from './types.ts';
import { readDecodeOptions } from './options.ts';
import type { DecodeLimits, DecodeOptions } from './options.ts';
import { Parser } from './parser.ts';

export type DecodePrefixResult =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' };

export interface SyrupStreamDecoder {
  push(chunk: Uint8Array): readonly SyrupValue[];
  readonly pending: number;
}

// req: SYRUP-OPT-3
function checkBytes(bytes: unknown, what: string): Uint8Array {
  if (!(bytes instanceof Uint8Array)) throw new TypeError(`${what} must be a Uint8Array`);
  return bytes;
}

// req: SYRUP-DEC-16
export function decode(bytes: Uint8Array, options?: DecodeOptions): SyrupValue {
  const limits = readDecodeOptions(options); // req: SYRUP-OPT-2 — options first
  const b = checkBytes(bytes, 'bytes');
  const n = b.byteLength;
  const p = new Parser(b, n, limits); // req: SYRUP-ERR-3 — offsets relative to the view
  if (!p.run()) throw new SyrupError('TRUNCATED', 'input ends inside a value', n);
  if (p.end < n) throw new SyrupError('TRAILING_BYTES', 'bytes after the value', p.end);
  return p.result;
}

// req: SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-PREFIX-4
export function decodePrefix(bytes: Uint8Array, options?: DecodeOptions): DecodePrefixResult {
  const limits = readDecodeOptions(options);
  const b = checkBytes(bytes, 'bytes');
  const p = new Parser(b, b.byteLength, limits);
  // The parser reads byte by byte and stops at the value's end or at the trigger byte.
  if (!p.run()) return Object.freeze({ status: 'incomplete' }); // req: SYRUP-PREFIX-2
  return Object.freeze({ status: 'ok', value: p.result, consumed: p.end });
}

const MIN_CAPACITY = 64;

// req: SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-4, SYRUP-STREAM-5, SYRUP-STREAM-6
class StreamDecoder implements SyrupStreamDecoder {
  private readonly parser: Parser;
  private failure: SyrupError | undefined = undefined;
  private pendingCount = 0;

  constructor(limits: DecodeLimits) {
    this.parser = new Parser(new Uint8Array(MIN_CAPACITY), 0, limits);
  }

  get pending(): number {
    return this.pendingCount;
  }

  push(chunk: Uint8Array): readonly SyrupValue[] {
    // req: SYRUP-STREAM-3 — a failed decoder rethrows the identical error, before looking at chunk
    if (this.failure !== undefined) throw this.failure;
    const c = checkBytes(chunk, 'chunk'); // TypeError leaves all state unchanged
    const p = this.parser;
    this.append(c);
    const out: SyrupValue[] = [];
    try {
      while (p.run()) {
        out.push(p.result);
        p.reset(p.end);
      }
    } catch (e) {
      if (e instanceof SyrupError) this.failure = e;
      throw e; // pending stays as of the last successful push (SYRUP-STREAM-5)
    }
    this.pendingCount = p.base + p.len - p.s;
    this.shrink();
    return Object.freeze(out);
  }

  /** Copies chunk into the buffer (SYRUP-STREAM-4), dropping bytes before the current value. */
  private append(c: Uint8Array): void {
    const p = this.parser;
    const add = c.byteLength;
    if (add === 0) return;
    const cap = p.buf.length;
    if (p.len + add <= cap) {
      p.buf.set(c, p.len);
      p.len += add;
      return;
    }
    // Amortised O(1) per byte: after compaction at least half the capacity is free.
    const dead = p.s - p.base;
    const live = p.len - dead;
    let newCap = cap;
    while ((live + add) * 2 > newCap) newCap *= 2;
    if (newCap === cap) {
      p.buf.copyWithin(0, dead, p.len);
    } else {
      const next = new Uint8Array(newCap);
      next.set(p.buf.subarray(dead, p.len));
      p.buf = next;
    }
    p.base += dead;
    p.len = live;
    p.buf.set(c, p.len);
    p.len += add;
  }

  /** Keeps buffered memory O(pending) once completed values have been dropped. */
  private shrink(): void {
    const p = this.parser;
    const cap = p.buf.length;
    const live = this.pendingCount;
    if (cap <= MIN_CAPACITY || live * 4 > cap) return;
    let newCap = cap;
    while (newCap > MIN_CAPACITY && live * 4 <= newCap) newCap = newCap >> 1;
    if (newCap < MIN_CAPACITY) newCap = MIN_CAPACITY;
    const dead = p.s - p.base;
    const next = new Uint8Array(newCap);
    next.set(p.buf.subarray(dead, p.len));
    p.buf = next;
    p.base += dead;
    p.len = live;
  }
}

// req: SYRUP-OPT-2 — options validated and read once, at creation
export function createStreamDecoder(options?: DecodeOptions): SyrupStreamDecoder {
  return new StreamDecoder(readDecodeOptions(options));
}
