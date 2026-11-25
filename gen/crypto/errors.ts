// Error type and argument validation helpers for the crypto unit.

export type CryptoErrorCode =
  | 'PUBLIC_KEY_LENGTH'
  | 'SIGNATURE_LENGTH'
  | 'SEED_LENGTH'
  | 'PUBLIC_ID_LENGTH'
  | 'RANDOM_SOURCE'
  | 'PRIVATE_KEY_EXPORT';

// req: CRYPTO-ERR-1
export class CryptoError extends Error {
  override readonly name: 'CryptoError' = 'CryptoError';
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// req: CRYPTO-ERR-2 — kind first (TypeError), then length (CryptoError).
export function checkBytes(
  value: unknown,
  what: string,
  length: number,
  code: CryptoErrorCode,
): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${what} must be a Uint8Array`);
  }
  if (value.byteLength !== length) {
    throw new CryptoError(code, `${what} must be ${length} bytes, got ${value.byteLength}`);
  }
  return value;
}

export function checkKind(value: unknown, what: string): Uint8Array {
  if (!(value instanceof Uint8Array)) {
    throw new TypeError(`${what} must be a Uint8Array`);
  }
  return value;
}

// req: CRYPTO-OUT-1 — a new plain Uint8Array owning its own ArrayBuffer.
// req: CRYPTO-OUT-2 — only the bytes inside the view are copied.
export function copyBytes(view: Uint8Array): Uint8Array {
  const out = new Uint8Array(view.byteLength);
  out.set(view);
  return out;
}
