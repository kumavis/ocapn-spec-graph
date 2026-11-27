// Incremental stream decoder (SYRUP-STREAM-1 to SYRUP-STREAM-9).
import { Parser } from './core.ts';
import { readDecodeOptions } from './options.ts';
import { SyrupError } from './types.ts';
import type { DecodeOptions, SyrupStreamDecoder, SyrupValue } from './types.ts';

const MIN_CAPACITY = 64;
const EMPTY = new Uint8Array(0);

class StreamDecoder implements SyrupStreamDecoder {
  readonly #onValue: (value: SyrupValue) => void;
  #parser: Parser | undefined;
  /** Holds the bytes of S at absolute indices [#base, #end). */
  #buf: Uint8Array = EMPTY;
  #base = 0;
  /** |S|. */
  #end = 0;
  /** E: end of the last delivered value. */
  #delivered = 0;
  #failed: SyrupError | undefined;
  #pendingAtFailure = 0;
  #running = false;

  constructor(onValue: (value: SyrupValue) => void, parser: Parser) {
    this.#onValue = onValue;
    this.#parser = parser;
  }

  // req: SYRUP-STREAM-5
  get pending(): number {
    if (this.#failed !== undefined) return this.#pendingAtFailure;
    return this.#end - this.#delivered;
  }

  push(chunk: Uint8Array): void {
    // req: SYRUP-STREAM-3 — a failed decoder rethrows its stored error first
    if (this.#failed !== undefined) throw this.#failed;
    // req: SYRUP-STREAM-8
    if (this.#running) throw new TypeError('push called from inside onValue on the same decoder');
    // req: SYRUP-OPT-3
    const c: unknown = chunk;
    if (!(c instanceof Uint8Array)) throw new TypeError('chunk must be a Uint8Array');
    this.#running = true;
    try {
      // req: SYRUP-STREAM-4 — the chunk's bytes are copied now; no reference is kept
      this.#append(c);
      this.#drain();
    } finally {
      this.#running = false;
      if (this.#failed === undefined) this.#shrink();
    }
  }

  // req: SYRUP-STREAM-2, SYRUP-STREAM-1 — deliver every complete value, then fail on a fault
  #drain(): void {
    const parser = this.#parser!;
    for (;;) {
      let done: boolean;
      try {
        done = parser.run(this.#buf, this.#base, this.#end);
      } catch (e) {
        if (e instanceof SyrupError) this.#fail(e);
        throw e;
      }
      if (!done) return;
      const value = parser.value;
      // E moves to the value's end just before onValue (SYRUP-STREAM-5); limits
      // apply afresh from the next value's start.
      this.#delivered = parser.pos;
      parser.reset(parser.pos);
      // req: SYRUP-STREAM-7 — whatever onValue throws propagates unchanged; the decoder stays usable
      const f = this.#onValue;
      f(value);
    }
  }

  // req: SYRUP-STREAM-3, SYRUP-STREAM-6 — store the error, release every buffer
  #fail(e: SyrupError): void {
    this.#pendingAtFailure = this.#end - this.#delivered;
    // The engine's unformatted stack trace keeps the throwing receivers (the
    // parser, and through it the partial value) alive; formatting it now drops
    // them, so the stored error retains O(1) bytes.
    void e.stack;
    this.#failed = e;
    this.#buf = EMPTY;
    this.#parser?.reset(0);
    this.#parser = undefined;
  }

  // req: SYRUP-STREAM-6, SYRUP-LIM-3 — memory follows arrival; amortised O(1) per byte
  #append(chunk: Uint8Array): void {
    const n = chunk.length;
    if (n === 0) return;
    const used = this.#end - this.#base;
    const cap = this.#buf.length;
    if (used + n > cap) {
      const dead = this.#delivered - this.#base;
      const live = this.#end - this.#delivered;
      if (dead >= live && live + n <= cap) {
        this.#buf.copyWithin(0, dead, used);
      } else {
        const next = new Uint8Array(Math.max(live + n, live * 2, MIN_CAPACITY));
        next.set(this.#buf.subarray(dead, used));
        this.#buf = next;
      }
      this.#base = this.#delivered;
    }
    this.#buf.set(chunk, this.#end - this.#base);
    this.#end += n;
  }

  /** Between calls the buffer is O(pending). */
  #shrink(): void {
    const cap = this.#buf.length;
    const live = this.#end - this.#delivered;
    if (cap > MIN_CAPACITY && cap > 4 * live) {
      const next = live === 0 ? EMPTY : new Uint8Array(Math.max(2 * live, MIN_CAPACITY));
      const dead = this.#delivered - this.#base;
      if (live > 0) next.set(this.#buf.subarray(dead, dead + live));
      this.#buf = next;
      this.#base = this.#delivered;
    }
  }
}

export function createStreamDecoder(
  onValue: (value: SyrupValue) => void,
  options?: DecodeOptions,
): SyrupStreamDecoder {
  // req: SYRUP-OPT-2 — options validated and read once, at creation
  const limits = readDecodeOptions(options);
  // req: SYRUP-OPT-3
  if (typeof onValue !== 'function') throw new TypeError('onValue must be a function');
  return new StreamDecoder(onValue, new Parser(limits));
}
