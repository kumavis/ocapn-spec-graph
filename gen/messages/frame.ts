// Stream framing: one Syrup ByteArray per operation, and an incremental frame decoder (MSG-FRAME-*).
import { decode, encode } from '../syrup/index.ts';
import type { DecodeOptions } from '../syrup/index.ts';
import { encodeOp } from './bytes.ts';
import { opFromSyrup } from './codec.ts';
import { MessageError, fail, withSyrup } from './errors.ts';
import { resolveFrame } from './options.ts';
import type { FrameDecoderOptions } from './options.ts';
import type { Op } from './types.ts';

export interface FrameDecoder {
  /** Feeds the next chunk; returns the operations completed by it, in stream order. */
  push(chunk: Uint8Array): readonly Op[];
  /** Bytes received but not yet part of a completed frame (MSG-FRAME-6). */
  readonly pending: number;
}

// req: MSG-FRAME-1 — the Syrup ByteArray encoding of encodeOp(op); no size limit.
export function frame(op: Op): Uint8Array {
  const p = encodeOp(op);
  return withSyrup(() => encode(p));
}

const COLON = 0x3a;
const ZERO = 0x30;
const NINE = 0x39;

// req: MSG-FRAME-2
// req: MSG-FRAME-5
export function createFrameDecoder(options?: FrameDecoderOptions): FrameDecoder {
  // req: MSG-OPT-1 — validated and read once, at creation.
  const opts = resolveFrame(options);
  const maxFrameBytes = opts.maxFrameBytes;
  // req: MSG-FRAME-4 — payloads are decoded with these syrup options.
  const decodeOptions: DecodeOptions = Object.freeze({
    maxDepth: opts.maxDepth,
    maxIntegerDigits: opts.maxIntegerDigits,
    maxValueBytes: maxFrameBytes,
  });

  let failed: MessageError | undefined;
  // Committed pending count, as of the last push that returned normally (MSG-FRAME-6).
  let committedPending = 0;

  // Parser state.
  let inPayload = false;
  let headerLen = 0;   // header bytes seen for the current frame
  let digits = 0;      // digits seen in the current header
  let firstZero = false;
  let n = 0;           // declared payload length
  let buf = new Uint8Array(0); // payload buffer, grown as bytes arrive (MSG-FRAME-7)
  let filled = 0;

  const resetFrame = (): void => {
    inPayload = false;
    headerLen = 0;
    digits = 0;
    firstZero = false;
    n = 0;
    buf = new Uint8Array(0);
    filled = 0;
  };

  // req: MSG-FRAME-4
  const completeFrame = (payload: Uint8Array): Op => {
    const v = withSyrup(() => decode(payload, decodeOptions));
    return opFromSyrup(v);
  };

  const pushImpl = (chunk: Uint8Array): readonly Op[] => {
    const results: Op[] = [];
    const len = chunk.length;
    let p = 0;
    while (p < len) {
      if (!inPayload) {
        // req: MSG-FRAME-3 — header errors at the byte that reveals them, in this order.
        const b = chunk[p]!;
        p++;
        headerLen++;
        if (b >= ZERO && b <= NINE) {
          if (digits > 0 && firstZero) fail('FRAME_SYNTAX', 'leading zero in frame length');
          const d = b - ZERO;
          if (digits === 0) firstZero = d === 0;
          digits++;
          n = n * 10 + d;
          if (n > maxFrameBytes) fail('FRAME_TOO_LARGE', `frame length exceeds ${maxFrameBytes}`);
        } else if (b === COLON) {
          if (digits === 0) fail('FRAME_SYNTAX', "':' with no length digits");
          inPayload = true;
          if (n === 0) {
            results.push(completeFrame(new Uint8Array(0)));
            resetFrame();
          }
        } else {
          fail('FRAME_SYNTAX', `unexpected byte 0x${b.toString(16)} in frame header`);
        }
      } else {
        const take = Math.min(n - filled, len - p);
        const need = filled + take;
        if (need > buf.length) {
          // req: MSG-FRAME-7 — grow geometrically with arriving bytes, capped at n; never allocate n ahead.
          const cap = Math.min(n, Math.max(buf.length * 2, need));
          const nb = new Uint8Array(cap);
          nb.set(buf.subarray(0, filled));
          buf = nb;
        }
        // req: MSG-FRAME-5 — copy the bytes; no reference to chunk is kept.
        buf.set(chunk.subarray(p, p + take), filled);
        filled = need;
        p += take;
        if (filled === n) {
          const payload = buf;
          results.push(completeFrame(payload));
          resetFrame();
        }
      }
    }
    return Object.freeze(results);
  };

  const decoder: FrameDecoder = {
    push(chunk: Uint8Array): readonly Op[] {
      // req: MSG-FRAME-5 — a failed decoder rethrows the identical error without examining the argument.
      if (failed !== undefined) throw failed;
      if (!(chunk instanceof Uint8Array)) throw new TypeError('chunk must be a Uint8Array');
      try {
        const out = pushImpl(chunk);
        // req: MSG-FRAME-6
        committedPending = inPayload ? headerLen + filled : headerLen;
        return out;
      } catch (e) {
        if (e instanceof MessageError) failed = e;
        throw e;
      }
    },
    get pending(): number {
      // req: MSG-FRAME-6
      return committedPending;
    },
  };
  return Object.freeze(decoder);
}
