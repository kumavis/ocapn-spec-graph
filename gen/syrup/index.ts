// Syrup (OCapN subset): canonical binary encoding. The contract surface only.

export type {
  SyrupValue,
  SyrupSymbol,
  SyrupList,
  SyrupStructEntry,
  SyrupStruct,
  SyrupRecord,
  SyrupErrorCode,
  DecodeOptions,
  EncodeOptions,
  DecodePrefixResult,
  SyrupStreamDecoder,
} from './types.ts';
export { SyrupError } from './errors.ts';
export { encode } from './encode.ts';
export { decode, decodePrefix, createStreamDecoder } from './decode.ts';
export { compareBytes } from './bytes.ts';
export { symbol, struct, record, isSymbol, isList, isStruct, isRecord } from './helpers.ts';

// req-none: SYRUP-DEC-15 — monotonicity is a consequence of the single left-to-right machine (machine.ts), which checks only bytes already read
// req-none: SYRUP-DEC-17 — round trip follows from strict canonical decoding (machine.ts) and canonical encoding (encode.ts); no code of its own
