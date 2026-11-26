// decode and decodePrefix: the shared algorithm run once over a whole view.
import { Parser } from './core.ts';
import { readDecodeOptions } from './options.ts';
import { SyrupError } from './types.ts';
import type { DecodeOptions, DecodePrefixResult, SyrupValue } from './types.ts';

// req: SYRUP-OPT-3
function checkBytes(bytes: unknown): void {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array');
}

// req: SYRUP-DEC-16
export function decode(bytes: Uint8Array, options?: DecodeOptions): SyrupValue {
  // req: SYRUP-OPT-2 — options first
  const limits = readDecodeOptions(options);
  checkBytes(bytes);
  const parser = new Parser(limits);
  parser.reset(0);
  const n = bytes.length;
  // The view is read in place; offsets are relative to it (SYRUP-ERR-3).
  if (!parser.run(bytes, 0, n)) throw new SyrupError('TRUNCATED', 'input ends inside a value', n);
  // The trailing test is not a byte read, so it never raises LIMIT_SIZE.
  if (parser.pos < n) throw new SyrupError('TRAILING_BYTES', 'bytes after the value', parser.pos);
  return parser.value;
}

const INCOMPLETE_STATUS = 'incomplete';

// req: SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-PREFIX-4
export function decodePrefix(bytes: Uint8Array, options?: DecodeOptions): DecodePrefixResult {
  const limits = readDecodeOptions(options);
  checkBytes(bytes);
  const parser = new Parser(limits);
  parser.reset(0);
  // Reads stop at the value's end or the error's trigger byte; nothing after
  // them is examined, so the cost is O(bytes examined).
  if (!parser.run(bytes, 0, bytes.length)) {
    const r: DecodePrefixResult = { status: INCOMPLETE_STATUS };
    return Object.freeze(r);
  }
  const r: DecodePrefixResult = { status: 'ok', value: parser.value, consumed: parser.pos };
  return Object.freeze(r);
}
