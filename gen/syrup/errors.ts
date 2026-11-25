import type { SyrupErrorCode } from './types.ts';

// req: SYRUP-ERR-1
export class SyrupError extends Error {
  declare readonly name: 'SyrupError';
  readonly code: SyrupErrorCode;
  /** Decode errors: absolute byte index (see SYRUP-ERR-3). Encode errors: undefined. */
  readonly offset: number | undefined;
  constructor(code: SyrupErrorCode, message: string, offset?: number) {
    super(message);
    this.code = code;
    this.offset = offset;
  }
}

// req: SYRUP-ERR-1
Object.defineProperty(SyrupError.prototype, 'name', {
  value: 'SyrupError',
  writable: true,
  enumerable: false,
  configurable: true,
});
