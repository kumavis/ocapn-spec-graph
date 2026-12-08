import type { SessionErrorCode } from './types.ts';

// req: SES-API-5
export class SessionError extends Error {
  override readonly name = 'SessionError' as const;
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}
