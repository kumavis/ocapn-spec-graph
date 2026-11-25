// MessageError and the helpers that wrap dependency errors as its cause.
import { SyrupError } from '../syrup/index.ts';
import { LocatorError } from '../locators/index.ts';

export type MessageErrorCode =
  | 'NOT_RECORD' | 'UNKNOWN_OP' | 'UNKNOWN_DESC' | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE' | 'OUT_OF_RANGE' | 'BAD_LENGTH' | 'UNSUPPORTED_VERSION'
  | 'LIST_LENGTH_MISMATCH' | 'BAD_LOCATOR' | 'TOO_DEEP' | 'SYRUP'
  | 'FRAME_SYNTAX' | 'FRAME_TOO_LARGE';

// req: MSG-ERR-1
export class MessageError extends Error {
  override readonly name: 'MessageError' = 'MessageError';
  readonly code: MessageErrorCode;
  constructor(code: MessageErrorCode, message: string, cause?: unknown) {
    // req: MSG-ERR-1 — `cause` is set only when one is given.
    super(message, cause === undefined ? undefined : { cause });
    this.code = code;
  }
}

export function fail(code: MessageErrorCode, message: string): never {
  throw new MessageError(code, message);
}

/** Runs `f`; a LocatorError becomes BAD_LOCATOR with that error as cause. */
export function withLocator<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    // req: MSG-ERR-1 — BAD_LOCATOR carries the very LocatorError.
    if (e instanceof LocatorError) throw new MessageError('BAD_LOCATOR', `invalid peer locator: ${e.message}`, e);
    throw e;
  }
}

/** Runs `f`; a SyrupError becomes SYRUP with that error as cause. */
export function withSyrup<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    // req: MSG-ERR-1 — SYRUP carries the very SyrupError.
    if (e instanceof SyrupError) throw new MessageError('SYRUP', `syrup: ${e.message}`, e);
    throw e;
  }
}
