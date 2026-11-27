// Stream framing (MSG-FRAME-1 to MSG-FRAME-10): one Syrup ByteArray per operation.
import { SyrupError, decode, encode } from '../syrup/index.ts';
import type { DecodeOptions, EncodeOptions, SyrupValue } from '../syrup/index.ts';
import { MessageError, withSyrup } from './errors.ts';
import { intOption } from './options.ts';
import { opFromSyrup, opToSyrup } from './ops.ts';
import type { Op } from './ops.ts';

export interface FrameDecoderOptions {
  readonly maxFrameBytes?: number;
  readonly maxDepth?: number;
  readonly maxIntegerDigits?: number;
}

export interface FrameDecoder {
  push(chunk: Uint8Array): void;
  readonly pending: number;
}

// req: MSG-BYTES-1
export function encodeOp(op: Op, options?: EncodeOptions): Uint8Array {
  const rec = opToSyrup(op); // MessageError before encode's RangeError
  return withSyrup(() => encode(rec, options));
}

// req: MSG-BYTES-2
export function decodeOp(bytes: Uint8Array, options?: DecodeOptions): Op {
  const v = withSyrup(() => decode(bytes, options)); // RangeError, TypeError unchanged
  return opFromSyrup(v);
}

// req: MSG-FRAME-1
export function frame(op: Op, options?: EncodeOptions): Uint8Array {
  const p = encodeOp(op, options);
  const digits = String(p.length);
  const out = new Uint8Array(digits.length + 1 + p.length);
  for (let i = 0; i < digits.length; i++) out[i] = digits.charCodeAt(i);
  out[digits.length] = 0x3a;
  out.set(p, digits.length + 1);
  return out;
}

const COLON = 0x3a;
const ZERO = 0x30;
const NINE = 0x39;
const SYRUP_MAX_VALUE_BYTES = 2 ** 52;

// req: MSG-FRAME-5
export function createFrameDecoder(onOp: (op: Op) => void, options?: FrameDecoderOptions): FrameDecoder {
  // req: MSG-OPT-1 — validated and read once, at creation, before onOp
  const maxFrameBytes = intOption(options === undefined ? undefined : options.maxFrameBytes,
    'maxFrameBytes', 1, 1073741824, 268435456);
  const maxDepth = intOption(options === undefined ? undefined : options.maxDepth, 'maxDepth', 0, 1000, 128);
  const maxIntegerDigits = intOption(options === undefined ? undefined : options.maxIntegerDigits,
    'maxIntegerDigits', 1, 100000, 1024);
  if (typeof onOp !== 'function') throw new TypeError('onOp must be a function');

  // req: MSG-FRAME-4 — the payload decode ignores maxFrameBytes: maxValueBytes is syrup's maximum
  const decodeOptions: DecodeOptions = { maxDepth, maxIntegerDigits, maxValueBytes: SYRUP_MAX_VALUE_BYTES };

  let failed: MessageError | null = null;
  let running = false;
  let callbackActive = false;
  let total = 0; // |S|
  let delivered = 0; // E

  // req: MSG-FRAME-2 — header state: one or more digits, no leading zero, then ":"
  let digits = 0;
  let declared = 0;
  let firstZero = false;
  // payload state
  let inPayload = false;
  let buf: Uint8Array | null = null;
  let have = 0;

  // Bytes of S accepted but not yet examined, left by an onOp exception: backlog[bOff, bEnd).
  let backlog: Uint8Array | null = null;
  let bOff = 0;
  let bEnd = 0;

  let cursor = 0; // position in the segment being consumed

  function fault(code: 'FRAME_SYNTAX' | 'FRAME_TOO_LARGE', message: string): never {
    throw new MessageError(code, message);
  }

  function resetFrame(): void {
    digits = 0;
    declared = 0;
    firstZero = false;
    inPayload = false;
    buf = null;
    have = 0;
  }

  function appendPayload(seg: Uint8Array, start: number, take: number): void {
    // req: MSG-FRAME-7 — the buffer grows with the bytes that arrived, never from the declared length
    const needed = have + take;
    if (buf === null || needed > buf.length) {
      const cap = Math.min(declared, Math.max(needed, buf === null ? 256 : 2 * buf.length));
      const nb = new Uint8Array(cap);
      if (buf !== null) nb.set(buf.subarray(0, have));
      buf = nb;
    }
    buf.set(seg.subarray(start, start + take), have);
    have = needed;
  }

  /** Appends bytes to the backlog (amortised doubling, live part compacted to the front). */
  function appendBacklog(bytes: Uint8Array): void {
    const live = backlog === null ? 0 : bEnd - bOff;
    const needed = live + bytes.byteLength;
    if (backlog === null || bEnd + bytes.byteLength > backlog.length) {
      const nb = new Uint8Array(Math.max(needed, 2 * live));
      if (backlog !== null) nb.set(backlog.subarray(bOff, bEnd));
      backlog = nb;
      bOff = 0;
      bEnd = live;
    }
    backlog.set(bytes, bEnd);
    bEnd += bytes.byteLength;
  }

  /** Decodes a complete payload and delivers its operation (MSG-FRAME-4, MSG-FRAME-5). */
  function complete(payload: Uint8Array, frameEnd: number): void {
    // No closure over `payload`: a captured stack trace would otherwise keep it alive in the stored error.
    let value: SyrupValue;
    try {
      value = decode(payload, decodeOptions);
    } catch (e) {
      if (e instanceof SyrupError) throw new MessageError('SYRUP', `syrup: ${e.code}`, e);
      throw e;
    }
    const op = opFromSyrup(value);
    resetFrame();
    // req: MSG-FRAME-6 — E moves to the frame's end just before onOp is called
    delivered = frameEnd;
    callbackActive = true;
    onOp(op);
    callbackActive = false;
  }

  /** Consumes seg[cursor, end), whose byte at `end` would be S index endAbs, or throws. */
  function consume(seg: Uint8Array, end: number, endAbs: number): void {
    while (cursor < end) {
      if (!inPayload) {
        const b = seg[cursor]!;
        cursor++;
        // req: MSG-FRAME-3 — header errors at the byte that reveals them, in this order
        if (b >= ZERO && b <= NINE) {
          if (digits > 0 && firstZero) fault('FRAME_SYNTAX', 'leading zero in frame length');
          if (digits === 0) firstZero = b === ZERO;
          declared = declared * 10 + (b - ZERO);
          digits++;
          if (declared > maxFrameBytes) fault('FRAME_TOO_LARGE', `frame length exceeds ${maxFrameBytes}`);
        } else if (b === COLON) {
          if (digits === 0) fault('FRAME_SYNTAX', "':' with no length digits");
          inPayload = true;
          // req: MSG-FRAME-4 — at the ':' when N = 0
          if (declared === 0) complete(new Uint8Array(0), endAbs - (end - cursor));
        } else {
          fault('FRAME_SYNTAX', `unexpected byte 0x${b.toString(16)} in frame header`);
        }
        continue;
      }
      const take = Math.min(declared - have, end - cursor);
      const start = cursor;
      cursor += take;
      const frameEnd = endAbs - (end - cursor);
      if (have === 0 && take === declared) {
        complete(seg.subarray(start, start + take), frameEnd); // the whole payload is in this segment
      } else {
        appendPayload(seg, start, take);
        if (have === declared) {
          const b2 = buf!;
          complete(b2.length === have ? b2 : b2.subarray(0, have), frameEnd);
        }
      }
    }
  }

  function push(chunk: Uint8Array): void {
    // req: MSG-FRAME-8 — a failed decoder rethrows its stored error first, without examining the argument
    if (failed !== null) throw failed;
    // req: MSG-FRAME-9 — re-entrant push, after the failed check and before the argument check
    if (running) throw new TypeError('re-entrant push on a frame decoder');
    // req: MSG-FRAME-8 — a non-Uint8Array chunk changes no state
    if (!(chunk instanceof Uint8Array)) throw new TypeError('chunk must be a Uint8Array');
    running = true;
    total += chunk.byteLength;
    try {
      // req: MSG-FRAME-5 — S keeps the bytes the chunk had when push was called: push works on its own
      // copy, so mutating the chunk afterwards or from inside onOp has no effect.
      // req: MSG-FRAME-9 — bytes an onOp exception left unexamined come first
      appendBacklog(chunk);
      const seg: Uint8Array = backlog!;
      cursor = bOff;
      consume(seg, bEnd, total);
      backlog = null;
      bOff = 0;
      bEnd = 0;
    } catch (e) {
      if (callbackActive) {
        // req: MSG-FRAME-9 — onOp threw: propagate unchanged; the rest of S stays, unexamined
        callbackActive = false;
        bOff = cursor;
        if (backlog !== null && bOff > bEnd - bOff) {
          // req: MSG-FRAME-7 — keep O(pending) bytes: drop the examined front (amortised linear)
          const nb = new Uint8Array(bEnd - bOff);
          nb.set(backlog.subarray(bOff, bEnd));
          backlog = nb.length === 0 ? null : nb;
          bOff = 0;
          bEnd = nb.length;
        }
        throw e;
      }
      if (e instanceof MessageError) {
        // req: MSG-FRAME-8 — the fault fails the decoder; it keeps O(1) bytes besides the error
        failed = e;
        backlog = null;
        bOff = 0;
        bEnd = 0;
        resetFrame();
      }
      throw e;
    } finally {
      running = false;
    }
  }

  // req: MSG-FRAME-6
  return Object.freeze({
    push,
    get pending(): number {
      return total - delivered;
    },
  });
}
