// Public surface of the syrup unit: exactly the node's contract.

export type {
  SyrupValue,
  SyrupSymbol,
  SyrupList,
  SyrupStructEntry,
  SyrupStruct,
  SyrupRecord,
  SyrupErrorCode,
} from './types.ts';
export { SyrupError } from './types.ts';
export type { DecodeOptions, EncodeOptions } from './options.ts';
export { encode } from './encode.ts';
export { decode, decodePrefix, createStreamDecoder } from './decode.ts';
export type { DecodePrefixResult, SyrupStreamDecoder } from './decode.ts';
export {
  compareBytes,
  symbol,
  struct,
  record,
  isSymbol,
  isList,
  isStruct,
  isRecord,
} from './helpers.ts';

// req-none: SYRUP-DEC-15 — monotonicity follows from the single left-to-right pass in parser.ts, where every check depends only on bytes already read.
// req-none: SYRUP-DEC-17 — the round trip follows from canonical encoding (encode.ts) plus strict decoding (parser.ts); no code of its own.
