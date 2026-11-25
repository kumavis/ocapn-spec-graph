// Value types and the error class of the syrup unit.

/** A Syrup value. The JS type alone identifies the Syrup type. */
// req: SYRUP-TYPE-1
export type SyrupValue =
  | boolean
  | bigint
  | number
  | string
  | Uint8Array
  | SyrupSymbol
  | SyrupList
  | SyrupStruct
  | SyrupRecord;

export interface SyrupSymbol {
  readonly kind: 'symbol';
  readonly name: string;
}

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
  // decode only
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
  | 'LIMIT_SIZE'
  // encode only
  | 'INVALID_VALUE'
  | 'LONE_SURROGATE'
  // both
  | 'DUPLICATE_KEY'
  | 'LIMIT_DEPTH';

// req: SYRUP-ERR-1
export class SyrupError extends Error {
  readonly name: 'SyrupError' = 'SyrupError';
  readonly code: SyrupErrorCode;
  readonly offset: number | undefined;
  constructor(code: SyrupErrorCode, message: string, offset?: number) {
    super(message);
    this.code = code;
    this.offset = offset;
  }
}
