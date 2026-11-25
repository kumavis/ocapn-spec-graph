// Option validation shared by encode and the decoders.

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
function optionsObject(options: unknown): object | undefined {
  if (options === undefined) return undefined; // req: SYRUP-OPT-1
  if (typeof options !== 'object' || options === null) {
    throw new RangeError('options must be undefined or a non-null object');
  }
  return options;
}

// req: SYRUP-OPT-1, SYRUP-OPT-2
function intOption(o: object | undefined, key: string, min: number, max: number, dflt: number): number {
  if (o === undefined) return dflt;
  const v: unknown = Reflect.get(o, key);
  if (v === undefined) return dflt;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new RangeError(`option ${key} must be an integer in ${min}..${max}`);
  }
  return v;
}

// req: SYRUP-OPT-2
export function decodeLimits(options: unknown): DecodeLimits {
  const o = optionsObject(options);
  return {
    maxDepth: intOption(o, 'maxDepth', 0, 1000, DEFAULT_MAX_DEPTH),
    maxIntegerDigits: intOption(o, 'maxIntegerDigits', 1, 100000, DEFAULT_MAX_INTEGER_DIGITS),
    maxValueBytes: intOption(o, 'maxValueBytes', 1, Number.MAX_SAFE_INTEGER, DEFAULT_MAX_VALUE_BYTES),
  };
}

// req: SYRUP-OPT-2
export function encodeMaxDepth(options: unknown): number {
  return intOption(optionsObject(options), 'maxDepth', 0, 1000, DEFAULT_MAX_DEPTH);
}

// req: SYRUP-OPT-3
export function requireBytes(bytes: unknown, what: string): Uint8Array {
  if (!(bytes instanceof Uint8Array)) throw new TypeError(`${what} must be a Uint8Array`);
  return bytes;
}
