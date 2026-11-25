// Option types, defaults and validation.

export interface DecodeOptions {
  readonly maxDepth?: number;
  readonly maxIntegerDigits?: number;
  readonly maxValueBytes?: number;
}

export interface EncodeOptions {
  readonly maxDepth?: number;
}

/** Resolved decode limits: D, K, M of the decoding algorithm. */
export interface DecodeLimits {
  readonly maxDepth: number;
  readonly maxIntegerDigits: number;
  readonly maxValueBytes: number;
}

// req: SYRUP-LIM-1
const DEFAULT_MAX_DEPTH = 128;
const DEFAULT_MAX_INTEGER_DIGITS = 1024;
const DEFAULT_MAX_VALUE_BYTES = 16777216;

// req: SYRUP-OPT-2
function checkOptionsObject(options: unknown): object | undefined {
  if (options === undefined) return undefined; // req: SYRUP-OPT-1
  if (typeof options !== 'object' || options === null) {
    throw new RangeError('options must be an object or undefined');
  }
  return options;
}

// req: SYRUP-OPT-2
function readLimit(options: object | undefined, key: string, lo: number, hi: number, dflt: number): number {
  if (options === undefined) return dflt;
  // Ordinary property access: inherited properties count.
  const v: unknown = Reflect.get(options, key);
  if (v === undefined) return dflt; // req: SYRUP-OPT-1
  if (typeof v !== 'number' || !Number.isInteger(v) || v < lo || v > hi) {
    throw new RangeError(`option ${key} must be an integer in ${lo}..${hi}`);
  }
  return v === 0 ? 0 : v; // -0 means 0
}

// req: SYRUP-OPT-2
export function readDecodeOptions(options: unknown): DecodeLimits {
  const o = checkOptionsObject(options);
  const maxDepth = readLimit(o, 'maxDepth', 0, 1000, DEFAULT_MAX_DEPTH);
  const maxIntegerDigits = readLimit(o, 'maxIntegerDigits', 1, 100000, DEFAULT_MAX_INTEGER_DIGITS);
  const maxValueBytes = readLimit(o, 'maxValueBytes', 1, Number.MAX_SAFE_INTEGER, DEFAULT_MAX_VALUE_BYTES);
  return { maxDepth, maxIntegerDigits, maxValueBytes };
}

// req: SYRUP-OPT-2 — encode reads only maxDepth
export function readEncodeOptions(options: unknown): number {
  const o = checkOptionsObject(options);
  return readLimit(o, 'maxDepth', 0, 1000, DEFAULT_MAX_DEPTH);
}
