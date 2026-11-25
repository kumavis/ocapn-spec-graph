// Byte-level entry points: encodeOp, decodeOp.
import { decode, encode } from '../syrup/index.ts';
import type { DecodeOptions } from '../syrup/index.ts';
import { opFromSyrup, opToSyrup } from './codec.ts';
import { withSyrup } from './errors.ts';
import type { Op } from './types.ts';

// req: MSG-BYTES-1
export function encodeOp(op: Op): Uint8Array {
  const r = opToSyrup(op);
  return withSyrup(() => encode(r));
}

// req: MSG-BYTES-2 — RangeError / TypeError from decode propagate; SyrupError becomes SYRUP.
export function decodeOp(bytes: Uint8Array, options?: DecodeOptions): Op {
  const v = withSyrup(() => decode(bytes, options));
  return opFromSyrup(v);
}
