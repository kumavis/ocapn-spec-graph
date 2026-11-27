import { SyrupError } from '../syrup/index.ts';
import { LocatorError } from '../locators/index.ts';
import { CryptoError } from '../crypto/index.ts';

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
    super(message, cause === undefined ? undefined : { cause });
    this.code = code;
  }
}

export function fail(code: MessageErrorCode, message: string): never {
  throw new MessageError(code, message);
}

/** Runs f; a LocatorError becomes BAD_LOCATOR with it as cause (MSG-ERR-1). */
export function withLocator<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    // req: MSG-ERR-1
    if (e instanceof LocatorError) throw new MessageError('BAD_LOCATOR', `bad locator: ${e.code}`, e);
    throw e;
  }
}

/** Runs f; a CryptoError becomes BAD_CRYPTO with it as cause (MSG-ERR-1). */
export function withCrypto<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    // req: MSG-ERR-1
    if (e instanceof CryptoError) throw new MessageError('BAD_CRYPTO', `bad crypto structure: ${e.code}`, e);
    throw e;
  }
}

/** Runs f; a SyrupError becomes SYRUP with it as cause (MSG-ERR-1). */
export function withSyrup<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    // req: MSG-ERR-1
    if (e instanceof SyrupError) throw new MessageError('SYRUP', `syrup: ${e.code}`, e);
    throw e;
  }
}
