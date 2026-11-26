// MessageError (MSG-ERR-1) and option validation (MSG-OPT-1).

export type MessageErrorCode =
  | 'NOT_RECORD' | 'UNKNOWN_OP' | 'UNKNOWN_DESC' | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE' | 'OUT_OF_RANGE' | 'BAD_LENGTH' | 'UNSUPPORTED_VERSION'
  | 'LIST_LENGTH_MISMATCH' | 'BAD_LOCATOR' | 'BAD_CRYPTO' | 'TOO_DEEP' | 'SYRUP'
  | 'FRAME_SYNTAX' | 'FRAME_TOO_LARGE';

// req: MSG-ERR-1
export class MessageError extends Error {
  override readonly name: 'MessageError' = 'MessageError';
  readonly code: MessageErrorCode;
  constructor(code: MessageErrorCode, message: string, cause?: unknown) {
    // An omitted or undefined cause leaves `cause` unset (=== undefined).
    super(message, cause === undefined ? undefined : { cause });
    this.code = code;
  }
}

/** Reads one integer option: undefined → default; otherwise an integer in lo..hi or RangeError. */
// req: MSG-OPT-1
export function intOption(
  options: object | undefined,
  value: unknown,
  name: string,
  lo: number,
  hi: number,
  dflt: number,
): number {
  if (options === undefined || value === undefined) return dflt;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < lo || value > hi) {
    throw new RangeError(`${name} must be an integer in ${lo}..${hi}`);
  }
  return value + 0; // -0 → 0
}
