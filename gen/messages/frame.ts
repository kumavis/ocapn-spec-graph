// Stream framing: frame() and the incremental frame decoder (MSG-FRAME-1 .. MSG-FRAME-10).
import { decode, SyrupError } from '../syrup/index.ts';
import type { EncodeOptions, DecodeOptions, SyrupValue } from '../syrup/index.ts';
import { MessageError, intOption } from './errors.ts';
import { encodeOp, opFromSyrup } from './codec.ts';
import type { Op, FrameDecoder, FrameDecoderOptions } from './types.ts';

const COLON = 0x3a;
const DIGIT_0 = 0x30;
const DIGIT_9 = 0x39;
const EMPTY = new Uint8Array(0);
const MIN_ACC = 256;
// req: MSG-FRAME-4 — the largest maxValueBytes the syrup contract accepts
const SYRUP_MAX_VALUE_BYTES = 4503599627370496; // 2 ** 52

// req: MSG-FRAME-1
export function frame(op: Op, options?: EncodeOptions): Uint8Array {
  const p = encodeOp(op, options);
  const header = `${p.length}:`; // decimal, no leading zeros
  const out = new Uint8Array(header.length + p.length);
  for (let i = 0; i < header.length; i++) out[i] = header.charCodeAt(i);
  out.set(p, header.length);
  return out;
}

/** A copy of exactly the bytes in the view, as a plain Uint8Array owning its buffer. */
function copyOf(b: Uint8Array): Uint8Array {
  return new Uint8Array(b);
}

class StreamFrameDecoder implements FrameDecoder {
  readonly #onOp: (op: Op) => void;
  readonly #maxFrameBytes: number;
  readonly #decodeOptions: DecodeOptions;

  #total = 0;      // |S|
  #delivered = 0;  // E: end index of the last delivered frame
  #pos = 0;        // bytes of S examined so far

  // header state
  #digits = 0;
  #n = 0;
  #leadingZero = false;
  // payload state
  #inPayload = false;
  #need = 0;
  #acc: Uint8Array | null = null;
  #accLen = 0;

  // undelivered, unexamined bytes left behind by an onOp exception (MSG-FRAME-9)
  #queue: Uint8Array[] = [];
  #qHead = 0;

  #failed: MessageError | null = null;
  #running = false;

  constructor(onOp: (op: Op) => void, maxFrameBytes: number, maxDepth: number, maxIntegerDigits: number) {
    this.#onOp = onOp;
    this.#maxFrameBytes = maxFrameBytes;
    // req: MSG-FRAME-4 — maxValueBytes at syrup's maximum (2^52): the frame limit already bounds
    // the payload, so the payload decode never reports LIMIT_SIZE (an inner length running past
    // the payload's end is TRUNCATED, whatever maxFrameBytes is)
    this.#decodeOptions = Object.freeze({ maxDepth, maxIntegerDigits, maxValueBytes: SYRUP_MAX_VALUE_BYTES });
  }

  // req: MSG-FRAME-6
  get pending(): number {
    return this.#total - this.#delivered;
  }

  push(chunk: Uint8Array): void {
    // req: MSG-FRAME-8 — a failed decoder rethrows the identical error first
    if (this.#failed !== null) throw this.#failed;
    // req: MSG-FRAME-9 — re-entrant push
    if (this.#running) throw new TypeError('re-entrant push on a frame decoder');
    // req: MSG-FRAME-8 — argument check; changes no state
    if (!(chunk instanceof Uint8Array)) throw new TypeError('chunk must be a Uint8Array');
    // req: MSG-FRAME-5 — the chunk is accepted
    this.#total += chunk.byteLength;
    this.#running = true;
    try {
      if (this.#qHead < this.#queue.length) {
        // Earlier bytes are still undelivered: queue a snapshot of this chunk behind them.
        if (chunk.byteLength > 0) this.#queue.push(copyOf(chunk));
        while (this.#qHead < this.#queue.length) {
          const b = this.#queue[this.#qHead]!;
          this.#queue[this.#qHead] = EMPTY;
          this.#qHead++;
          this.#scan(b, true);
        }
        this.#queue = [];
        this.#qHead = 0;
      } else {
        this.#scan(chunk, false);
      }
    } finally {
      this.#running = false;
    }
  }

  #fail(err: MessageError): never {
    // req: MSG-FRAME-7 — a failed decoder keeps O(1) bytes besides its error
    this.#failed = err;
    this.#acc = null;
    this.#accLen = 0;
    this.#queue = [];
    this.#qHead = 0;
    throw err;
  }

  /** Keeps the unexamined rest of a buffer for the next push (MSG-FRAME-9). */
  #keep(rest: Uint8Array): void {
    if (rest.byteLength > 0) {
      // req: MSG-FRAME-7 — never retain more than about twice the bytes still pending
      const kept = rest.byteLength * 2 < rest.buffer.byteLength ? copyOf(rest) : rest;
      if (this.#qHead > 0) this.#queue[--this.#qHead] = kept;
      else this.#queue.unshift(kept);
    }
    if (this.#qHead > 0 && this.#qHead * 2 >= this.#queue.length) {
      this.#queue = this.#queue.slice(this.#qHead);
      this.#qHead = 0;
    }
  }

  // req: MSG-FRAME-7 — the partial payload grows geometrically, only as bytes arrive
  #append(bytes: Uint8Array): void {
    const len = bytes.byteLength;
    const acc = this.#acc;
    if (acc === null || this.#accLen + len > acc.length) {
      const cap = Math.min(this.#need, Math.max(this.#accLen + len, 2 * (acc === null ? 0 : acc.length), MIN_ACC));
      const grown = new Uint8Array(cap);
      if (acc !== null) grown.set(acc.subarray(0, this.#accLen));
      this.#acc = grown;
    }
    this.#acc!.set(bytes, this.#accLen);
    this.#accLen += len;
  }

  // req: MSG-FRAME-4
  #decodePayload(payload: Uint8Array): Op {
    let value: SyrupValue;
    try {
      value = decode(payload, this.#decodeOptions);
    } catch (e) {
      if (e instanceof SyrupError) this.#fail(new MessageError('SYRUP', e.message, e));
      throw e;
    }
    try {
      return opFromSyrup(value);
    } catch (e) {
      if (e instanceof MessageError) this.#fail(e);
      throw e;
    }
  }

  /** Processes one buffer of S. `owned` buffers belong to the decoder; others are snapshotted before onOp. */
  #scan(input: Uint8Array, owned: boolean): void {
    let buf = input;
    let isOwned = owned;
    let i = 0;
    while (i < buf.byteLength) {
      let payload: Uint8Array | null = null;
      if (!this.#inPayload) {
        // req: MSG-FRAME-2, MSG-FRAME-3 — header, one byte at a time
        const b = buf[i]!;
        i++;
        this.#pos++;
        if (b >= DIGIT_0 && b <= DIGIT_9) {
          if (this.#digits > 0 && this.#leadingZero) {
            this.#fail(new MessageError('FRAME_SYNTAX', 'leading zero in frame length'));
          }
          if (this.#digits === 0 && b === DIGIT_0) this.#leadingZero = true;
          this.#n = this.#n * 10 + (b - DIGIT_0);
          this.#digits++;
          if (this.#n > this.#maxFrameBytes) {
            this.#fail(new MessageError('FRAME_TOO_LARGE', 'frame length exceeds maxFrameBytes'));
          }
          continue;
        }
        if (b !== COLON) this.#fail(new MessageError('FRAME_SYNTAX', 'unexpected byte in frame header'));
        if (this.#digits === 0) this.#fail(new MessageError('FRAME_SYNTAX', 'frame header without digits'));
        this.#need = this.#n;
        this.#digits = 0;
        this.#n = 0;
        this.#leadingZero = false;
        this.#inPayload = true;
        if (this.#need === 0) payload = EMPTY;
      } else {
        const avail = buf.byteLength - i;
        const want = this.#need - this.#accLen;
        if (this.#accLen === 0 && avail >= want) {
          // Whole payload in this buffer: decode it in place, no copy.
          payload = buf.subarray(i, i + want);
          i += want;
          this.#pos += want;
        } else {
          const take = Math.min(avail, want);
          this.#append(buf.subarray(i, i + take));
          i += take;
          this.#pos += take;
          if (this.#accLen === this.#need) {
            const acc = this.#acc!;
            payload = acc.length === this.#need ? acc : acc.subarray(0, this.#need);
          }
        }
      }
      if (payload === null) continue;

      // A frame is complete.
      const op = this.#decodePayload(payload);
      this.#inPayload = false;
      this.#need = 0;
      this.#acc = null;
      this.#accLen = 0;
      // req: MSG-FRAME-5 — the caller's chunk may be mutated by onOp: snapshot the rest first
      if (!isOwned) {
        buf = copyOf(buf.subarray(i));
        i = 0;
        isOwned = true;
      }
      // req: MSG-FRAME-6 — E moves just before onOp is called
      this.#delivered = this.#pos;
      try {
        this.#onOp(op);
      } catch (e) {
        // req: MSG-FRAME-9 — propagate unchanged; the rest stays in S for the next push
        this.#keep(buf.subarray(i));
        throw e;
      }
    }
  }
}

// req: MSG-FRAME-5
export function createFrameDecoder(onOp: (op: Op) => void, options?: FrameDecoderOptions): FrameDecoder {
  // req: MSG-OPT-1 — options validated and read once, before onOp
  const o = options;
  const maxFrameBytes = intOption(o, o === undefined ? undefined : o.maxFrameBytes, 'maxFrameBytes', 1, 1073741824, 268435456);
  const maxDepth = intOption(o, o === undefined ? undefined : o.maxDepth, 'maxDepth', 0, 1000, 128);
  const maxIntegerDigits = intOption(o, o === undefined ? undefined : o.maxIntegerDigits, 'maxIntegerDigits', 1, 100000, 1024);
  if (typeof onOp !== 'function') throw new TypeError('onOp must be a function');
  return new StreamFrameDecoder(onOp, maxFrameBytes, maxDepth, maxIntegerDigits);
}
