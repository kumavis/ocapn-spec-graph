// Error type and fixed limits of the locators unit.

export type LocatorErrorCode =
  | 'BAD_TRANSPORT'
  | 'BAD_DESIGNATOR'
  | 'BAD_HINT'
  | 'DUPLICATE_HINT'
  | 'TOO_MANY_HINTS'
  | 'BAD_SWISS'
  | 'NOT_RECORD'
  | 'WRONG_LABEL'
  | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE'
  | 'URI_TOO_LONG'
  | 'BAD_SCHEME'
  | 'FRAGMENT'
  | 'BAD_CHAR'
  | 'MISSING_SEPARATOR'
  | 'BAD_PERCENT'
  | 'BAD_UTF8'
  | 'BAD_PATH'
  | 'BAD_QUERY';

// req: LOC-ERR-1, LOC-ERR-2
export class LocatorError extends Error {
  override readonly name: 'LocatorError' = 'LocatorError';
  readonly code: LocatorErrorCode;
  constructor(code: LocatorErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Throws a LocatorError with the given code. */
export function fail(code: LocatorErrorCode, message: string): never {
  throw new LocatorError(code, message);
}

// req: LOC-LIM-1 — fixed, frozen, not configurable
export const LOCATOR_LIMITS: {
  readonly maxTransportBytes: 64;
  readonly maxDesignatorBytes: 1024;
  readonly maxHints: 32;
  readonly maxHintKeyBytes: 64;
  readonly maxHintValueBytes: 1024;
  readonly maxSwissBytes: 1024;
  readonly maxUriLength: 131072;
} = Object.freeze({
  maxTransportBytes: 64,
  maxDesignatorBytes: 1024,
  maxHints: 32,
  maxHintKeyBytes: 64,
  maxHintValueBytes: 1024,
  maxSwissBytes: 1024,
  maxUriLength: 131072,
} as const);
