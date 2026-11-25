// The three decoders, all driving the one Machine.

import { SyrupError } from './errors.ts';
import { Machine } from './machine.ts';
import { decodeLimits, requireBytes, type DecodeLimits } from './options.ts';
import type { DecodeOptions, DecodePrefixResult, SyrupStreamDecoder, SyrupValue } from './types.ts';

// req: SYRUP-DEC-16
export function decode(bytes: Uint8Array, options?: DecodeOptions): SyrupValue {
  const limits = decodeLimits(options); // req: SYRUP-OPT-2
  const src = requireBytes(bytes, 'bytes'); // req: SYRUP-OPT-3
  const r = new Machine(limits, 0).run(src, 0);
  if (!r.done) throw new SyrupError('TRUNCATED', 'input ends inside a value', src.length);
  if (r.end < src.length) throw new SyrupError('TRAILING_BYTES', 'bytes follow the value', r.end);
  return r.value;
}

// req: SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-PREFIX-4
export function decodePrefix(bytes: Uint8Array, options?: DecodeOptions): DecodePrefixResult {
  const limits = decodeLimits(options); // req: SYRUP-OPT-2
  const src = requireBytes(bytes, 'bytes'); // req: SYRUP-OPT-3
  // The machine stops at the end of the value and reads nothing after it.
  const r = new Machine(limits, 0).run(src, 0);
  if (!r.done) return { status: 'incomplete' };
  return { status: 'ok', value: r.value, consumed: r.end };
}

// req: SYRUP-STREAM-1, SYRUP-STREAM-6
class StreamDecoder implements SyrupStreamDecoder {
  private readonly machine: Machine;
  /** Buffered bytes: buf[x - bufBase] is the byte at absolute index x, for x < bufBase + len. */
  private buf = new Uint8Array(64);
  private len = 0;
  private bufBase = 0;
  /** Absolute end of the last completed value. */
  private lastEnd = 0;
  private pendingCount = 0;
  private failed: SyrupError | undefined;

  constructor(limits: DecodeLimits) {
    this.machine = new Machine(limits, 0);
  }

  // req: SYRUP-STREAM-5
  get pending(): number {
    return this.pendingCount;
  }

  // req: SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-4
  push(chunk: Uint8Array): readonly SyrupValue[] {
    if (this.failed !== undefined) throw this.failed; // req: SYRUP-STREAM-3
    const c = requireBytes(chunk, 'chunk'); // req: SYRUP-OPT-3
    if (c.length === 0) return Object.freeze([]);
    this.append(c); // req: SYRUP-STREAM-4 (copied; no reference kept)
    const out: SyrupValue[] = [];
    try {
      for (;;) {
        const r = this.machine.run(this.buf.subarray(0, this.len), this.bufBase);
        if (!r.done) break;
        out.push(r.value);
        this.lastEnd = r.end;
        this.machine.reset(r.end);
      }
    } catch (e) {
      // req: SYRUP-STREAM-3 (the failing push returns nothing; pending unchanged)
      if (e instanceof SyrupError) this.failed = e;
      throw e;
    }
    if (out.length > 0) this.compact();
    this.pendingCount = this.bufBase + this.len - this.lastEnd; // req: SYRUP-STREAM-5
    return Object.freeze(out);
  }

  // req: SYRUP-STREAM-6 (amortised O(1) per byte)
  private append(c: Uint8Array): void {
    const need = this.len + c.length;
    if (need > this.buf.length) {
      let cap = this.buf.length * 2;
      while (cap < need) cap *= 2;
      const next = new Uint8Array(cap);
      next.set(this.buf.subarray(0, this.len));
      this.buf = next;
    }
    this.buf.set(c, this.len);
    this.len = need;
  }

  // req: SYRUP-STREAM-6 (buffered memory O(pending))
  /** Drops bytes of completed values. Only called when a value completed in
   *  this push, so the bytes kept all arrived in this push's chunk. */
  private compact(): void {
    const keepFrom = this.lastEnd - this.bufBase;
    const keep = this.len - keepFrom;
    const next = new Uint8Array(Math.max(64, keep * 2));
    next.set(this.buf.subarray(keepFrom, this.len));
    this.buf = next;
    this.len = keep;
    this.bufBase = this.lastEnd;
  }
}

// req: SYRUP-STREAM-1, SYRUP-OPT-2
export function createStreamDecoder(options?: DecodeOptions): SyrupStreamDecoder {
  return new StreamDecoder(decodeLimits(options));
}
