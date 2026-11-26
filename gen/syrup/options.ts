// Option defaults and validation (SYRUP-LIM-1, SYRUP-OPT-1, SYRUP-OPT-2).
import type { DecodeOptions, EncodeOptions } from './types.ts';

export interface DecodeLimits {
  readonly maxDepth: number;
  readonly maxIntegerDigits: number;
  readonly maxValueBytes: number;
}

export interface EncodeLimits {
  readonly maxDepth: number;
  readonly maxOutputBytes: number;
}

const SIZE_CAP = 4503599627370496; // 2^52

// req: SYRUP-LIM-1
const DEFAULT_DEPTH = 128;
const DEFAULT_DIGITS = 1024;
const DEFAULT_SIZE = 268435456; // 256 MiB

// req: SYRUP-OPT-1, SYRUP-OPT-2
function readOption(raw: unknown, name: string, min: number, max: number, dflt: number): number {
  if (raw === undefined) return dflt;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < min || raw > max) {
    throw new RangeError(`option ${name} must be an integer in ${min}..${max}`);
  }
  return raw;
}

// req: SYRUP-OPT-2 — reads only the decode names, once, into a private copy
export function readDecodeOptions(options: DecodeOptions | undefined): DecodeLimits {
  const o: DecodeOptions = options ?? {};
  return {
    maxDepth: readOption(o.maxDepth, 'maxDepth', 0, 1000, DEFAULT_DEPTH),
    maxIntegerDigits: readOption(o.maxIntegerDigits, 'maxIntegerDigits', 1, 100000, DEFAULT_DIGITS),
    maxValueBytes: readOption(o.maxValueBytes, 'maxValueBytes', 1, SIZE_CAP, DEFAULT_SIZE),
  };
}

// req: SYRUP-OPT-2 — reads only the encode names
export function readEncodeOptions(options: EncodeOptions | undefined): EncodeLimits {
  const o: EncodeOptions = options ?? {};
  return {
    maxDepth: readOption(o.maxDepth, 'maxDepth', 0, 1000, DEFAULT_DEPTH),
    maxOutputBytes: readOption(o.maxOutputBytes, 'maxOutputBytes', 1, SIZE_CAP, DEFAULT_SIZE),
  };
}
