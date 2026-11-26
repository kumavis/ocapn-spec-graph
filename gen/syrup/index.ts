// Syrup (OCapN subset): canonical binary encoding. Exports exactly the contract.
//
// req-none: SYRUP-DEC-15 — monotonicity follows from the single left-to-right algorithm in core.ts, whose checks read only bytes already read
// req-none: SYRUP-DEC-17 — the round trip follows from canonical encoding plus strict decoding; no code of its own
// req-none: SYRUP-STREAM-9 — split independence follows from the resumable parser in core.ts examining each byte once, whatever the chunking

export type {
  SyrupValue,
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
export { SyrupError } from './types.ts';
export { encode } from './encode.ts';
export { decode, decodePrefix } from './decode.ts';
export { createStreamDecoder } from './stream.ts';
export { compareBytes, symbol, struct, record, isSymbol, isList, isStruct, isRecord } from './helpers.ts';
