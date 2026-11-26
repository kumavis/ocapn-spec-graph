// Value, error and option types of the syrup unit (Contract).

export type SyrupValue =
  | boolean
  | bigint
  | number
  | string
  | symbol
  | Uint8Array
  | SyrupList
  | SyrupStruct
  | SyrupRecord;

export type SyrupList = readonly SyrupValue[];

export type SyrupStructEntry = readonly [key: SyrupValue, value: SyrupValue];

export interface SyrupStruct {
  readonly kind: 'struct';
  readonly entries: readonly SyrupStructEntry[];
}

export interface SyrupRecord {
  readonly kind: 'record';
  readonly label: SyrupValue;
  readonly fields: readonly SyrupValue[];
}

export type SyrupErrorCode =
  | 'UNEXPECTED_BYTE'
  | 'UNSUPPORTED_TYPE'
  | 'TRUNCATED'
  | 'TRAILING_BYTES'
  | 'LEADING_ZERO'
  | 'NEGATIVE_ZERO'
  | 'NON_CANONICAL_NAN'
  | 'INVALID_UTF8'
  | 'UNSORTED_KEYS'
  | 'STRUCT_MISSING_VALUE'
  | 'RECORD_MISSING_LABEL'
  | 'LIMIT_DIGITS'
  | 'INVALID_VALUE'
  | 'LONE_SURROGATE'
  | 'DUPLICATE_KEY'
  | 'LIMIT_DEPTH'
  | 'LIMIT_SIZE';

// req: SYRUP-ERR-1
export class SyrupError extends Error {
  override readonly name: 'SyrupError' = 'SyrupError';
  readonly code: SyrupErrorCode;
  readonly offset: number | undefined;
  constructor(code: SyrupErrorCode, message: string, offset?: number) {
    super(message);
    this.code = code;
    this.offset = offset;
  }
}

export interface DecodeOptions {
  readonly maxDepth?: number;
  readonly maxIntegerDigits?: number;
  readonly maxValueBytes?: number;
}

export interface EncodeOptions {
  readonly maxDepth?: number;
  readonly maxOutputBytes?: number;
}

export type DecodePrefixResult =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' };

export interface SyrupStreamDecoder {
  push(chunk: Uint8Array): void;
  readonly pending: number;
}
