// Value and option types of the syrup contract.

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
  /** Entry order carries no meaning when encoding. Decoded structs list
   *  entries in canonical (wire) order. */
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

export interface DecodeOptions {
  /** Max number of simultaneously open containers. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Max digits in one decimal run (integer or length prefix). Integer 1..100000. Default 1024. */
  readonly maxIntegerDigits?: number;
  /** Max encoded size in bytes of one top-level value. Integer 1..Number.MAX_SAFE_INTEGER. Default 16777216. */
  readonly maxValueBytes?: number;
}

export interface EncodeOptions {
  /** Max number of nested containers. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
}

export type DecodePrefixResult =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' };

export interface SyrupStreamDecoder {
  /** Feeds the next chunk; returns the values completed by it, in stream order. */
  push(chunk: Uint8Array): readonly SyrupValue[];
  /** Bytes received but not yet part of a completed value (SYRUP-STREAM-5). */
  readonly pending: number;
}
