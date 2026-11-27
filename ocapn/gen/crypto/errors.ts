export type CryptoErrorCode =
  | 'PUBLIC_KEY_LENGTH'
  | 'SIGNATURE_LENGTH'
  | 'SEED_LENGTH'
  | 'PUBLIC_ID_LENGTH'
  | 'RANDOM_SOURCE'
  | 'PRIVATE_KEY_EXPORT'
  | 'MALFORMED_STRUCTURE';

// req: CRYPTO-ERR-1
export class CryptoError extends Error {
  override readonly name: 'CryptoError' = 'CryptoError';
  readonly code: CryptoErrorCode;
  constructor(code: CryptoErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
