/** Errors a Session method throws (Contract, "Throws"). */

export type SessionErrorCode =
  | 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';

// req: SES-API-5
export class SessionError extends Error {
  override readonly name: 'SessionError' = 'SessionError';
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
