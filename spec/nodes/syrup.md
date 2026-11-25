---
id: syrup
kind: behaviour
depends: []
upstream:
  - ocapn:draft-specifications/Notation.md
  - ocapn:draft-specifications/Model.md
  - syrup:draft-specification.md
  - syrup:test-data/zoo.bin
  - ocapn-test-suite:contrib/syrup.py
---
# Syrup (OCapN subset): canonical binary encoding

This unit turns Syrup values into bytes and bytes back into Syrup values. It
covers the subset of Syrup that OCapN's Notation.md defines as the "concrete
representation": boolean, integer, float64, string, symbol, byte array, struct,
list and record. It knows nothing about CapTP or the OCapN passable data model;
later nodes build those on top of these values, mostly on records. Encoding is
always canonical. Decoding is strict: it accepts exactly the canonical
encodings, so for every accepted input `encode(decode(b))` is byte-identical to
`b`. Three decoders share one byte-level algorithm: one decodes a complete
buffer, one decodes a prefix, and one is incremental, for a stream. Every
resource a remote peer can drive is capped by an explicit limit.

## Contract

```ts
// ---------- Values ----------

/** A Syrup value. The JS type alone identifies the Syrup type:
 *  boolean    -> Syrup boolean   (t / f)
 *  bigint     -> Syrup integer   (any size)
 *  number     -> Syrup float64   (every JS number, including NaN, ±Infinity, -0)
 *  string     -> Syrup string    (must be well-formed Unicode)
 *  Uint8Array -> Syrup byte array
 *  SyrupSymbol / SyrupList / SyrupStruct / SyrupRecord as below. */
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

// ---------- Errors ----------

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

export declare class SyrupError extends Error {
  readonly name: 'SyrupError';
  readonly code: SyrupErrorCode;
  /** Decode errors: absolute byte index (see SYRUP-ERR-3). Encode errors: undefined. */
  readonly offset: number | undefined;
  constructor(code: SyrupErrorCode, message: string, offset?: number);
}

// ---------- Options ----------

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

// ---------- Encoding ----------

export declare function encode(value: SyrupValue, options?: EncodeOptions): Uint8Array;

// ---------- Decoding ----------

/** Decodes exactly one value occupying all of `bytes`. */
export declare function decode(bytes: Uint8Array, options?: DecodeOptions): SyrupValue;

export type DecodePrefixResult =
  | { readonly status: 'ok'; readonly value: SyrupValue; readonly consumed: number }
  | { readonly status: 'incomplete' };

/** Decodes one value starting at bytes[0]; bytes after it are ignored. */
export declare function decodePrefix(bytes: Uint8Array, options?: DecodeOptions): DecodePrefixResult;

export interface SyrupStreamDecoder {
  /** Feeds the next chunk; returns the values completed by it, in stream order. */
  push(chunk: Uint8Array): readonly SyrupValue[];
  /** Bytes received but not yet part of a completed value (SYRUP-STREAM-5). */
  readonly pending: number;
}

export declare function createStreamDecoder(options?: DecodeOptions): SyrupStreamDecoder;

// ---------- Helpers ----------

/** Unsigned lexicographic byte order; a proper prefix sorts first. Returns exactly -1, 0 or 1. */
export declare function compareBytes(a: Uint8Array, b: Uint8Array): -1 | 0 | 1;

export declare function symbol(name: string): SyrupSymbol;
export declare function struct(entries: readonly SyrupStructEntry[]): SyrupStruct;
export declare function record(label: SyrupValue, fields?: readonly SyrupValue[]): SyrupRecord;

export declare function isSymbol(value: SyrupValue, name?: string): value is SyrupSymbol;
export declare function isList(value: SyrupValue): value is SyrupList;
export declare function isStruct(value: SyrupValue): value is SyrupStruct;
export declare function isRecord(value: SyrupValue): value is SyrupRecord;
```

Observable behaviour that the types do not show:

- **Throws.** Every failure of `encode`, `decode`, `decodePrefix` and
  `SyrupStreamDecoder.push` that depends on the value or the bytes is a
  `SyrupError`. Its `code` identifies the failure class, and `message` is not
  part of the contract. An invalid options object throws `RangeError`
  (SYRUP-OPT-2). A `bytes` or `chunk` argument that is not a `Uint8Array`
  throws `TypeError` (SYRUP-OPT-3). Nothing else is thrown. In particular, a
  stack overflow (`RangeError: Maximum call stack size exceeded`) never escapes
  for any input allowed by the limits (SYRUP-LIM-5).
- **Incomplete input.** `decodePrefix` reports input that is valid so far but
  unfinished by *returning* `{ status: 'incomplete' }`, never by throwing.
  `decode` reports the same situation by throwing `TRUNCATED`.
- **Mutation and aliasing.** No function mutates its arguments. Each
  `Uint8Array` returned by `encode` or found in a decoded value is a plain
  `Uint8Array`, never a `Buffer` or other subclass. It owns its `ArrayBuffer`
  exclusively (`byteOffset === 0` and `byteLength === buffer.byteLength`) and
  shares no memory with any input. Every container a decoder produces, and
  every object the `symbol`, `struct` and `record` helpers return, is frozen
  (SYRUP-TYPE-3).
- **Resources.** For fixed options, time and memory are O(n) in the bytes
  examined or produced. A struct adds O(k log k) key comparisons for k entries
  when encoding. There is one stated exception to NQ-1: converting a single
  d-digit integer between decimal and `bigint` costs whatever the platform's
  `BigInt` conversion costs. When decoding, d ≤ `maxIntegerDigits`.
  `decodePrefix` costs O(bytes examined), never O(`bytes.length`). A stream
  decoder costs O(total bytes + number of `push` calls) over its whole
  lifetime, whatever the chunking. Recursion depth is bounded by `maxDepth`
  (NQ-2).
- **Determinism.** Output depends only on the arguments. The order of struct
  entries given to `encode` never affects its output.

## Requirements

### Value representation

- **SYRUP-TYPE-1** Decoding maps each Syrup type to exactly one JS
  representation:
  - boolean → `boolean`;
  - integer → `bigint`, always, even for small values;
  - float64 → `number`;
  - string → `string`;
  - byte array → `Uint8Array`;
  - symbol → `SyrupSymbol`;
  - list → JS array;
  - struct → `SyrupStruct`;
  - record → `SyrupRecord`.
  A decoded integer is never a `number`, and a decoded float64 is never a
  `bigint`.
- **SYRUP-TYPE-2** Each decoded object has exactly the following own
  enumerable properties and prototype:
  - symbol: `kind`, `name`; prototype `Object.prototype`.
  - struct: `kind`, `entries`; prototype `Object.prototype`.
  - record: `kind`, `label`, `fields`; prototype `Object.prototype`.
  - list, `entries`, each entry pair and `fields`: plain arrays with prototype
    `Array.prototype` and no holes. Each entry pair has length 2.
  - byte array: prototype `Uint8Array.prototype`.
- **SYRUP-TYPE-3** Every decoded symbol, struct and record object, every
  decoded list, `entries` array, entry pair and `fields` array, and every
  object returned by `symbol`, `struct` and `record` (including their inner
  arrays) satisfies `Object.isFrozen`. Decoded `Uint8Array`s are not frozen.
- **SYRUP-TYPE-4** A decoded `Uint8Array` shares no memory with the input
  buffer or chunk. It satisfies `byteOffset === 0` and
  `byteLength === buffer.byteLength`. Mutating the input after decoding does
  not change any decoded value.
- **SYRUP-TYPE-5** A decoded struct's `entries` are in the order they appear in
  the input. Because input is accepted only in canonical order (SYRUP-DEC-14),
  this is ascending `compareBytes` order of the encoded keys.

### Encoding

- **SYRUP-ENC-1** `encode(false)` is the single byte `f` (0x66), and
  `encode(true)` is `t` (0x74).
- **SYRUP-ENC-2** A `bigint` n ≥ 0 encodes as the ASCII decimal digits of n,
  without leading zeros (0 is the single digit `0`), followed by `+`. A
  `bigint` n < 0 encodes as the decimal digits of −n followed by `-`.
- **SYRUP-ENC-3** A `number` encodes as `D` (0x44) followed by the 8 bytes of
  its IEEE 754 binary64 representation, most significant byte first. -0 is
  `D 80 00 00 00 00 00 00 00`. +Infinity is `D 7f f0 00 …`, and -Infinity is
  `D ff f0 00 …`.
- **SYRUP-ENC-4** Every NaN, whatever its sign or payload bits, encodes as
  exactly `D 7f f8 00 00 00 00 00 00`.
- **SYRUP-ENC-5** A `string` encodes as the decimal byte length of its UTF-8
  encoding (no leading zeros), then `"` (0x22), then its UTF-8 bytes. U+FEFF and
  U+0000 are encoded like any other code point.
- **SYRUP-ENC-6** A `SyrupSymbol` encodes like a string of its `name`, with `'`
  (0x27) in place of `"`.
- **SYRUP-ENC-7** A `string`, or a symbol `name`, that is not well-formed
  Unicode (contains a lone surrogate code unit, i.e.
  `String.prototype.isWellFormed` is false) throws `LONE_SURROGATE`.
- **SYRUP-ENC-8** A `Uint8Array`, including a `Buffer` or any other
  `instanceof Uint8Array`, encodes as the decimal `byteLength`, then `:`
  (0x3a), then exactly the bytes in the view, from `byteOffset` through
  `byteOffset + byteLength - 1`.
- **SYRUP-ENC-9** A list encodes as `[` (0x5b), then each element's encoding in
  array order, then `]` (0x5d).
- **SYRUP-ENC-10** A record encodes as `<` (0x3c), then the label's encoding,
  then each field's encoding in order, then `>` (0x3e).
- **SYRUP-ENC-11** A struct encodes as `{` (0x7b), then for each entry the
  encoded key immediately followed by the encoded value, then `}` (0x7d).
  Entries are emitted in ascending `compareBytes` order of their encoded keys,
  whatever their order in `entries`.
- **SYRUP-ENC-12** If two entries of one struct have byte-identical encoded
  keys, `encode` throws `DUPLICATE_KEY`. For example, two `NaN` keys are
  duplicates, while `0` and `-0` are distinct keys.
- **SYRUP-ENC-13** `encode` checks its argument's runtime type in this order
  and uses the first branch that matches:
  1. `typeof` is `boolean`;
  2. `typeof` is `bigint`;
  3. `typeof` is `number`;
  4. `typeof` is `string`;
  5. `instanceof Uint8Array`;
  6. `Array.isArray` → list;
  7. a non-null object whose `kind` is `'symbol'` → symbol, valid only if
     `typeof name === 'string'`;
  8. a non-null object whose `kind` is `'struct'` → struct, valid only if
     `entries` satisfies `Array.isArray` and every element satisfies
     `Array.isArray` with `length === 2`;
  9. a non-null object whose `kind` is `'record'` → record, valid only if
     `fields` satisfies `Array.isArray` (`label` is validated as a value).
  Anything else throws `INVALID_VALUE`, as does a branch-7, 8 or 9 object that
  fails its validity condition. That includes `undefined`, `null`, a function,
  a JS `symbol`, a boxed primitive, a plain object without a recognised
  `kind`, a `Map`, an `Int8Array`, a `Uint8ClampedArray`, a `DataView`, and an
  array hole (read as `undefined`).
- **SYRUP-ENC-14** The container depth of a value is the number of lists,
  structs and records on the path from the top-level value to it, counting
  itself if it is a container. `encode` throws `LIMIT_DEPTH` if any container
  has depth greater than `maxDepth`. With `maxDepth: 0`, no container can be
  encoded. A cyclic value throws `LIMIT_DEPTH` and never loops or overflows
  the stack.
- **SYRUP-ENC-15** If a value has several faults, `encode` reports the first
  one met in a depth-first, left-to-right walk of the input as given:
  - a list's elements are walked in index order;
  - a record's label is walked, then its fields in order;
  - a struct's entries are walked in `entries` order, key before value;
  - a container's `LIMIT_DEPTH` fires on reaching it, before its children are
    walked;
  - a struct's `DUPLICATE_KEY` is checked only after all its entries have been
    walked without error.
- **SYRUP-ENC-16** `encode` returns a new plain `Uint8Array`, as in
  SYRUP-TYPE-4.

### Decoding: the algorithm

All three decoders follow this single algorithm. Positions are byte indices.
The top-level value starts at index `s`. For `decode` and `decodePrefix`,
`s = 0`. In a stream, `s` is the absolute stream index where the value begins.
`M` is `maxValueBytes`, `D` is `maxDepth` and `K` is `maxIntegerDigits`.

- **SYRUP-DEC-1** **Reading a byte.** Before reading the byte at index `i`, the
  decoder applies these checks in order:
  1. if `i − s ≥ M`, it throws `LIMIT_SIZE` with offset `s + M`;
  2. if byte `i` is not available, the input is *exhausted*: `decode` throws
     `TRUNCATED` with offset equal to the buffer length; `decodePrefix`
     returns `{ status: 'incomplete' }`; a stream decoder waits for more
     input.
  Every check described below runs only after that byte has been read.
- **SYRUP-DEC-2** **Fixed-size and length-prefixed payloads.** Once the decoder
  knows that a value's encoding must extend to index `e` (exclusive), it checks
  `e − s > M` before checking whether those bytes are available. If the check
  fails, it throws `LIMIT_SIZE` with offset `s + M`, even if none of the
  payload bytes have arrived. This applies right after reading `D`
  (e = index of `D` + 9) and right after reading a length terminator at index
  `t` with length L (e = t + 1 + L). L is compared exactly, however many digits
  it has.
- **SYRUP-DEC-3** **Value start.** At a position where a value must begin, the
  byte read selects the type:
  - `0`–`9`: digit run (SYRUP-DEC-4);
  - `t`: `true`;
  - `f`: `false`;
  - `D`: float64 (SYRUP-DEC-8);
  - `[`: list; `{`: struct; `<`: record (each SYRUP-DEC-11);
  - `F` (0x46) or `#` (0x23): throw `UNSUPPORTED_TYPE` at this byte;
  - any other byte: throw `UNEXPECTED_BYTE` at this byte. This includes
    SP, HT, CR, LF, `]`, `}`, `>`, `$`, `+`, `-`, `:`, `"`, `'`, `(`, `l`,
    `d` and `e`.
- **SYRUP-DEC-4** **Digit run.** A digit run starts at index `r` and consists
  of the digit bytes `0`–`9` read from `r` onwards. For each further digit
  read at index `i > r`, two checks run in order:
  1. if `i = r + 1` and byte `r` is `0`, throw `LEADING_ZERO` with offset `r`;
  2. if `i − r + 1 > K`, throw `LIMIT_DIGITS` with offset `i`.
  The first non-digit byte ends the run. If it is `+`, `-`, `:`, `"` or `'`,
  that byte is the terminator (SYRUP-DEC-5 to SYRUP-DEC-7). Any other byte
  throws `UNEXPECTED_BYTE` at that byte.
- **SYRUP-DEC-5** **Integer.** With terminator `+`, the value is the `bigint`
  whose decimal digits are the run. With terminator `-`, it is the negation of
  that `bigint`, except that the run `0` followed by `-` throws
  `NEGATIVE_ZERO` with offset `r`.
- **SYRUP-DEC-6** **Byte array.** With terminator `:`, the run is a length L.
  After the SYRUP-DEC-2 size check and the availability check, the next L
  bytes are the byte array (L = 0 gives an empty array).
- **SYRUP-DEC-7** **String and symbol.** With terminator `"` (string) or `'`
  (symbol), the run is a length L. After the SYRUP-DEC-2 check, the next L
  bytes must all be available before they are validated. They must be
  well-formed UTF-8 as defined by the Unicode Standard (WHATWG `TextDecoder`
  with `fatal: true`). That rejects:
  - overlong forms;
  - encoded surrogates U+D800–U+DFFF;
  - code points above U+10FFFF;
  - truncated or stray continuation bytes.
  Otherwise the decoder throws `INVALID_UTF8` with offset `r`. The decoded text
  keeps a leading U+FEFF; the BOM is not stripped. Noncharacters such as U+FFFE
  and the code point U+0000 are accepted. A string becomes a JS `string`. A
  symbol becomes `{ kind: 'symbol', name }`.
- **SYRUP-DEC-8** **Float64.** After `D` at index `p` and the SYRUP-DEC-2
  check, bytes `p+1` to `p+8` are read as a big-endian IEEE 754 binary64
  value. If the value is a NaN (exponent bits all ones, mantissa not zero) and
  the 8 bytes are not exactly `7f f8 00 00 00 00 00 00`, the decoder throws
  `NON_CANONICAL_NAN` with offset `p`. Every other bit pattern, including -0,
  ±Infinity and subnormals, decodes to the `number` with exactly those bits.
- **SYRUP-DEC-9** **No whitespace.** No byte is skipped anywhere. Whitespace
  before, between or after tokens is handled like any other unexpected byte:
  `UNEXPECTED_BYTE` where a value or a closer may begin (SYRUP-DEC-3,
  SYRUP-DEC-12), or `TRAILING_BYTES` after a complete top-level value in
  `decode` (SYRUP-DEC-16).
- **SYRUP-DEC-10** **Sets and single floats.** The Syrup set (`#…$`) and single
  float (`F` + 4 bytes) are not part of the OCapN subset. Wherever a value may
  begin, including in nested positions, their type byte throws
  `UNSUPPORTED_TYPE` with the offset of that byte.
- **SYRUP-DEC-11** **Depth.** On reading `[`, `{` or `<` at index `i` in a
  value-start position, if `D` containers are already open, the decoder throws
  `LIMIT_DEPTH` with offset `i`. So `maxDepth: D` accepts exactly the inputs in
  which no more than D containers are open at once. With `D = 0`, scalars are
  still accepted.
- **SYRUP-DEC-12** **List.** After `[`, at each element position: the byte `]`
  closes the list. Any other byte is a value start (SYRUP-DEC-3).
- **SYRUP-DEC-13** **Record.** After `<`, at the label position, the byte `>`
  throws `RECORD_MISSING_LABEL` with its offset. Any other byte is a value
  start for the label. After the label, at each field position, `>` closes
  the record and any other byte is a value start.
- **SYRUP-DEC-14** **Struct.** After `{`, at each key position, the byte `}`
  closes the struct. Any other byte is a value start for a key. When a key ends
  at index `j` (exclusive), having started at index `k`, the decoder compares
  input bytes `[k, j)` with the bytes of the previous key in the same struct,
  if any, using `compareBytes`:
  - less → `UNSORTED_KEYS` with offset `k`;
  - equal → `DUPLICATE_KEY` with offset `k`.
  This comparison runs before the value position is read. At the value
  position, the byte `}` throws `STRUCT_MISSING_VALUE` with its offset. Any
  other byte is a value start for the value.
- **SYRUP-DEC-15** **Monotonicity.** If `decodePrefix(b)` returns `ok`, it
  returns the same `consumed` and an equal value for any `b′` that has `b` as a
  prefix. If it throws, it throws the same `code` and `offset` for any such
  `b′`. This follows from SYRUP-DEC-1 to SYRUP-DEC-14, because each check
  depends only on bytes already read.
- **SYRUP-DEC-16** **`decode`.** `decode(bytes)` runs the algorithm with
  `s = 0`. If the value ends at index `e < bytes.length`, it throws
  `TRAILING_BYTES` with offset `e`. Errors inside the value take precedence,
  since they are found first. An empty buffer throws `TRUNCATED` with offset 0.
- **SYRUP-DEC-17** **Round trip.** For every `b` that `decode` accepts,
  `encode(decode(b))` is byte-identical to `b`. For every `v` that `encode`
  accepts, `decode(encode(v))` equals `v` under `node:assert`
  `deepStrictEqual`, with three normalisations:
  - struct entries are in canonical order;
  - every `Uint8Array` is plain, not a subclass;
  - every container is a fresh frozen copy.
  This holds when `v`'s depth and size are within the decode limits used.

### decodePrefix

- **SYRUP-PREFIX-1** `decodePrefix(bytes)` runs the algorithm with `s = 0`. If
  the value completes at index `e`, it returns
  `{ status: 'ok', value, consumed: e }` and ignores bytes from `e` on,
  whatever they are.
- **SYRUP-PREFIX-2** If the input is exhausted (SYRUP-DEC-1) before the value
  completes and no check has thrown, `decodePrefix` returns
  `{ status: 'incomplete' }`. The empty buffer gives `incomplete`.
- **SYRUP-PREFIX-3** `decodePrefix` never throws `TRUNCATED` or
  `TRAILING_BYTES`.
- **SYRUP-PREFIX-4** `decodePrefix` reads no byte at an index ≥ `consumed`, or,
  when it throws, beyond the error's offset. Its running time does not depend
  on `bytes.length − consumed`.

### Stream decoder

- **SYRUP-STREAM-1** `createStreamDecoder(options)` returns a decoder whose
  input is the concatenation S of all chunks passed to successful `push`
  calls. Its output is the sequence of values v₁, v₂, … that repeated
  `decodePrefix` would produce: v₁ from S starting at 0, v₂ starting at v₁'s
  end, and so on. Each value's `s` is its absolute start index in S.
- **SYRUP-STREAM-2** Each `push(chunk)` returns, in order, exactly the values
  that the bytes received so far complete and that earlier calls have not
  returned, as a new frozen array. It returns an empty array if there are none, including for an
  empty chunk. The values, and the indices at which values complete, do not
  depend on how S is split into chunks.
- **SYRUP-STREAM-3** If the bytes received so far contain a fault, the `push`
  call that brings the faulting byte (or that triggers the SYRUP-DEC-2 size
  check) throws the `SyrupError` that `decodePrefix` would throw on S from the
  failing value's start. Its `offset` is absolute in S. Its code and offset
  do not depend on how S was split into chunks. That call returns no values, even values completed earlier in the same chunk. After that, the
  decoder is failed: every later `push` throws the identical error object
  (`===`) without examining its chunk.
- **SYRUP-STREAM-4** `push` does not keep a reference to `chunk`. Mutating a
  chunk after `push` returns does not affect the decoder or any value it
  produces later.
- **SYRUP-STREAM-5** `pending` is the number of bytes of S, as of the last
  successful `push`, that lie after the end of the last completed value (0
  before any `push`). A failed `push` leaves `pending` unchanged.
  `pending > 0` therefore means that a partial value is buffered. A caller
  closing the stream treats that case as truncation.
- **SYRUP-STREAM-6** The total time of all `push` calls on one decoder is
  O(|S| + number of calls) for fixed options, whatever the chunking: feeding S
  one byte per call costs O(|S|). The decoder's buffered memory is O(`pending`),
  and `pending` never exceeds M − 1.

### Limits and options

- **SYRUP-LIM-1** The defaults are `maxDepth` 128, `maxIntegerDigits` 1024 and
  `maxValueBytes` 16777216 (16 MiB). `EncodeOptions.maxDepth` defaults to 128.
- **SYRUP-LIM-2** A value whose encoding is exactly M bytes long decodes
  successfully. The first byte at relative index M, or a payload extending
  past it, throws `LIMIT_SIZE` with offset `s + M` (SYRUP-DEC-1,
  SYRUP-DEC-2).
- **SYRUP-LIM-3** A length prefix never causes an allocation larger than
  min(L, M) bytes, plus O(1). A length beyond the limit throws `LIMIT_SIZE`
  before any payload is buffered.
- **SYRUP-LIM-4** `maxIntegerDigits` bounds every digit run, so it also bounds
  length prefixes. With `maxIntegerDigits: 2`, the input `100:` throws
  `LIMIT_DIGITS` with offset 2.
- **SYRUP-LIM-5** For every allowed `maxDepth` (up to 1000), decoding or
  encoding a value nested `maxDepth` containers deep succeeds without a stack
  overflow. One more level throws `LIMIT_DEPTH`. Neither ever throws
  `RangeError: Maximum call stack size exceeded`.
- **SYRUP-OPT-1** An omitted options argument, an omitted property, or a
  property whose value is `undefined` all mean the default.
- **SYRUP-OPT-2** `decode`, `decodePrefix`, `createStreamDecoder` and `encode`
  validate options before doing anything else. A property that is present and
  not `undefined`, but is not a `number` that is an integer in its documented
  range, throws `RangeError`. The ranges are:
  - `maxDepth` 0–1000;
  - `maxIntegerDigits` 1–100000;
  - `maxValueBytes` 1–`Number.MAX_SAFE_INTEGER`.
  An options argument that is neither `undefined` nor a non-null object (for
  example `null` or `5`) also throws `RangeError`. Unknown properties are
  ignored. `createStreamDecoder` throws at creation.
- **SYRUP-OPT-3** If the `bytes` or `chunk` argument is not `instanceof
  Uint8Array`, the call throws `TypeError` (after options validation).

### Errors

- **SYRUP-ERR-1** `SyrupError` is a subclass of `Error`. Its `name` is
  `'SyrupError'`. Its `code` and `offset` are the constructor arguments, with
  `offset` `undefined` when omitted.
- **SYRUP-ERR-2** Each decoding failure throws exactly the code named in
  SYRUP-DEC-1 to SYRUP-DEC-16. When an input has several faults, the reported
  one is the first the algorithm meets reading left to right; at a single byte,
  checks run in the order listed.
- **SYRUP-ERR-3** A decoding error's `offset` is the index named for it in the
  requirement that raises it. That index is relative to the start of `bytes`
  for `decode` and `decodePrefix`, and absolute in S for a stream decoder.
  `LIMIT_SIZE`'s offset `s + M` may be ≥ the number of bytes available.
- **SYRUP-ERR-4** Encoding errors have `offset === undefined`.

### Helpers

- **SYRUP-HELP-1** `compareBytes(a, b)` compares the views' bytes as unsigned
  octets, position by position. At the first difference, it returns -1 if `a`'s
  byte is smaller and 1 if it is larger. If one view is a proper prefix of the
  other, the shorter returns -1 (and the longer 1). If the views are equal, it
  returns 0. Only the bytes within each view's `byteOffset`/`byteLength` are
  considered.
- **SYRUP-HELP-2** `symbol(name)` returns a frozen `{ kind: 'symbol', name }`
  and does not validate `name`; `encode` does.
- **SYRUP-HELP-3** `struct(entries)` returns a frozen
  `{ kind: 'struct', entries }`. Its `entries` is a new frozen array of new
  frozen 2-element arrays, in the given order. It neither sorts nor checks for
  duplicates.
- **SYRUP-HELP-4** `record(label, fields)` returns a frozen
  `{ kind: 'record', label, fields }`. Its `fields` is a new frozen array copy
  of `fields`, or an empty frozen array when `fields` is omitted.
- **SYRUP-HELP-5** `isList(v)` is `Array.isArray(v)`. `isSymbol(v, name?)`,
  `isStruct(v)` and `isRecord(v)` return true iff `v` is a non-null object,
  not an array, not a `Uint8Array`, and has `kind` equal to `'symbol'`,
  `'struct'` or `'record'` respectively. `isSymbol` with a `name` argument
  also requires `v.name === name`. None of these validates nested contents.

## Vectors

Notation for the value column:
- TS expressions using this contract's `symbol`, `struct` and `record`;
- `hex('…')`: a test-side helper that returns a plain `Uint8Array` from hex
  digits;
- `NaNp`: the `number` read from bytes `7ff8000000000001` (a NaN with a
  payload), e.g. `new DataView(hex('7ff8000000000001').buffer).getFloat64(0)`.

Byte columns are hex, and an ASCII rendering is given where it helps. Every
value in tables V and E was cross-checked with the reference Python encoder
(`ocapn-test-suite/contrib/syrup.py`).

### V — valid: `decode(bytes)` deep-equals value and `encode(value)` equals bytes

| # | bytes (hex) | ASCII | value |
|---|---|---|---|
| V1 | `66` | `f` | `false` |
| V2 | `74` | `t` | `true` |
| V3 | `302b` | `0+` | `0n` |
| V4 | `34322b` | `42+` | `42n` |
| V5 | `312d` | `1-` | `-1n` |
| V6 | `31383434363734343037333730393535313631362b` | `18446744073709551616+` | `18446744073709551616n` |
| V7 | `31383434363734343037333730393535313631362d` | `18446744073709551616-` | `-18446744073709551616n` |
| V8 | `440000000000000000` | | `0` |
| V9 | `448000000000000000` | | `-0` |
| V10 | `443ff0000000000000` | | `1` |
| V11 | `447ff8000000000000` | | `NaN` |
| V12 | `447ff0000000000000` | | `Infinity` |
| V13 | `44fff0000000000000` | | `-Infinity` |
| V14 | `444020666666666666` | `D@ ffffff` | `8.2` |
| V15 | `44c041400000000000` | | `-34.5` |
| V16 | `4440313d70a3d70a3d` | | `17.24` |
| V17 | `440000000000000001` | | `5e-324` |
| V18 | `447fefffffffffffff` | | `Number.MAX_VALUE` |
| V19 | `3022` | `0"` | `""` |
| V20 | `35227477696e65` | `5"twine` | `"twine"` |
| V21 | `3622626ac3b6726e` | `6"björn` | `"björn"` |
| V22 | `3322e7868a` | `3"熊` | `"熊"` |
| V23 | `3422f09f9880` | | `"\u{1F600}"` |
| V24 | `3322efbbbf` | | `"﻿"` |
| V25 | `3322efbfbe` | | `"￾"` |
| V26 | `312200` | | `"\u0000"` |
| V27 | `313227666c6575722d64652d6c6973` | `12'fleur-de-lis` | `symbol("fleur-de-lis")` |
| V28 | `3027` | `0'` | `symbol("")` |
| V29 | `362768c3a46d7461` | `6'hämta` | `symbol("hämta")` |
| V30 | `303a` | `0:` | `hex('')` |
| V31 | `383ab0b5c0ffeefacade` | | `hex('b0b5c0ffeefacade')` |
| V32 | `333a636174` | `3:cat` | `hex('636174')` |
| V33 | `5b5d` | `[]` | `[]` |
| V34 | `5b312b322b332b5d` | `[1+2+3+]` | `[1n, 2n, 3n]` |
| V35 | `5b5b5b5d5d5d` | `[[[]]]` | `[[[]]]` |
| V36 | `7b7d` | `{}` | `struct([])` |
| V37 | `7b31226131302b312262322b7d` | `{1"a10+1"b2+}` | `struct([["a", 10n], ["b", 2n]])` |
| V38 | `7b31276131302b312762322b7d` | `{1'a10+1'b2+}` | `struct([[symbol("a"), 10n], [symbol("b"), 2n]])` |
| V39 | `7b332261676533302b34226e616d653522416c69636537226973416c697665747d` | `{3"age30+4"name5"Alice7"isAlivet}` | `struct([["age", 30n], ["name", "Alice"], ["isAlive", true]])` |
| V40 | `7b312262312b32226161322b7d` | `{1"b1+2"aa2+}` | `struct([["b", 1n], ["aa", 2n]])` |
| V41 | `7b31302261616161616161616161312b3922626262626262626262322b7d` | `{10"aaaaaaaaaa1+9"bbbbbbbbb2+}` | `struct([["aaaaaaaaaa", 1n], ["bbbbbbbbb", 2n]])` |
| V42 | `7b312261302b312761312b312b322b312d332b313a61342b3c3127613e352b440000000000000000362b5b5d372b66382b74392b7b7d31302b7d` | `{1"a0+1'a1+1+2+1-3+1:a4+<1'a>5+D…6+[]7+f8+t9+{}10+}` | `struct([["a", 0n], [symbol("a"), 1n], [1n, 2n], [-1n, 3n], [hex('61'), 4n], [record(symbol("a")), 5n], [0, 6n], [[], 7n], [false, 8n], [true, 9n], [struct([]), 10n]])` |
| V43 | `7b3c3127613e312b5b5d302b7d` | `{<1'a>1+[]0+}` | `struct([[record(symbol("a")), 1n], [[], 0n]])` |
| V44 | `7b440000000000000000322b448000000000000000312b7d` | | `struct([[0, 2n], [-0, 1n]])` |
| V45 | `3c3327666f6f312b322b332b3e` | `<3'foo1+2+3+>` | `record(symbol("foo"), [1n, 2n, 3n])` |
| V46 | `3c3322666f6f312b322b332b3e` | `<3"foo1+2+3+>` | `record("foo", [1n, 2n, 3n])` |
| V47 | `3c302b3e` | `<0+>` | `record(0n)` |
| V48 | `3c3127613e` | `<1'a>` | `record(symbol("a"))` |
| V49 | `3c3627706572736f6e3522416c69636533302b743e` | `<6'person5"Alice30+t>` | `record(symbol("person"), ["Alice", 30n, true])` |
| V50 | `3c3c3127613e3e` | `<<1'a>>` | `record(record(symbol("a")))` |
| V51 | `'5b'.repeat(128) + '5d'.repeat(128)` | | 128 nested empty lists (succeeds at default `maxDepth`) |
| V52 | `'31'.repeat(1024) + '2b'` | | `BigInt('1'.repeat(1024))` (succeeds at default `maxIntegerDigits`) |

V42's entries are in canonical order. Note string < symbol < positive int <
negative int < bytes < record < float < list < `f` < `t` < struct, and the
length prefix sorts before content (V40, V41). V44 shows that +0 and -0 are
distinct keys.

V53 is a zoo without sets, adapted from `syrup/test-data/zoo.bin` (198 bytes):

```
hex: 3c333a7a6f6f313922546865204772616e64204d656e6167657269655b7b332761676531322b3427656174735b343a6d696365343a66697368363a6b6962626c655d34276e616d653722546162617468613627616c6976653f743627776569676874444020666666666666372773706563696573333a6361747d7b332761676531322d3427656174735b5d34276e616d6536224361737065723627616c6976653f66362777656967687444c041400000000000372773706563696573353a67686f73747d5d3e
value: record(hex('7a6f6f'), ["The Grand Menagerie", [
  struct([[symbol("age"), 12n], [symbol("eats"), [hex('6d696365'), hex('66697368'), hex('6b6962626c65')]],
          [symbol("name"), "Tabatha"], [symbol("alive?"), true], [symbol("weight"), 8.2], [symbol("species"), hex('636174')]]),
  struct([[symbol("age"), -12n], [symbol("eats"), []], [symbol("name"), "Casper"], [symbol("alive?"), false],
          [symbol("weight"), -34.5], [symbol("species"), hex('67686f7374')]])]])
```

### E — encode-only (input not in canonical form)

| # | `encode(…)` | result |
|---|---|---|
| E1 | `struct([["b", 1n], ["a", 2n]])` | `7b312261322b312262312b7d` (`{1"a2+1"b1+}`) |
| E2 | V42's struct with its entries reversed | V42's bytes |
| E3 | `NaNp` | `447ff8000000000000` |
| E4 | `new DataView(hex('fff8000000000000').buffer).getFloat64(0)` | `447ff8000000000000` |
| E5 | `hex('01020304').subarray(1, 3)` | `323a0203` |
| E6 | `Buffer.from('hi')` | `323a6869` |
| E7 | `struct([[-0, 1n], [0, 2n]])` | V44's bytes |
| E8 | `struct([["a", "x"], ["a", "y"]])` | throws `DUPLICATE_KEY` |
| E9 | `struct([[NaN, 1n], [NaNp, 2n]])` | throws `DUPLICATE_KEY` |
| E10 | `struct([[struct([]), 1n], [struct([]), 2n]])` | throws `DUPLICATE_KEY` |
| E11 | `"\uD800"` | throws `LONE_SURROGATE` |
| E12 | `"a\uDC00b"` | throws `LONE_SURROGATE` |
| E13 | `symbol("\uD83D")` | throws `LONE_SURROGATE` |
| E14 | `struct([["\uD800", 1n]])` | throws `LONE_SURROGATE` |
| E15 | `undefined`, `null`, `{}`, `new Number(1)`, `Symbol("x")`, `() => 1`, `new Map()`, `new Int8Array(1)`, `new Uint8ClampedArray(1)` (each through `unknown`) | throws `INVALID_VALUE` |
| E16 | `{ kind: 'symbol', name: 1 }`, `{ kind: 'struct', entries: [[1n]] }`, `{ kind: 'struct' }`, `{ kind: 'record', label: 1n }`, `{ kind: 'record', fields: [] }`, `{ kind: 'other' }` | throws `INVALID_VALUE` |
| E17 | `[1n, , 2n]` (array hole) | throws `INVALID_VALUE` |
| E18 | `struct([["a", undefined], ["a", 1n]])` | throws `INVALID_VALUE`, not `DUPLICATE_KEY` (SYRUP-ENC-15) |
| E19 | `[undefined, "\uD800"]` | throws `INVALID_VALUE` |
| E20 | `encode([[]], { maxDepth: 1 })` | throws `LIMIT_DEPTH` |
| E21 | `encode([], { maxDepth: 0 })` | throws `LIMIT_DEPTH` |
| E22 | `encode(1n, { maxDepth: 0 })` | `312b` |
| E23 | `const a: SyrupValue[] = []; a.push(a); encode(a)` | throws `LIMIT_DEPTH` |
| E24 | `encode(x, { maxDepth: 1000 })`, x = 1000 nested empty lists | `'5b'.repeat(1000) + '5d'.repeat(1000)` |
| E25 | `[-0, 0n, 0]` | `5b448000000000000000302b4400000000000000005d` |

### M — malformed: `decode(bytes, options)` throws `SyrupError` with this code and offset

| # | bytes (hex) | ASCII / note | options | code | offset |
|---|---|---|---|---|---|
| M1 | `` | empty | | `TRUNCATED` | 0 |
| M2 | `78` | `x` | | `UNEXPECTED_BYTE` | 0 |
| M3 | `2074` | ` t` (leading SP) | | `UNEXPECTED_BYTE` | 0 |
| M4 | `5b20312b5d` | `[ 1+]` | | `UNEXPECTED_BYTE` | 1 |
| M5 | `5b312b205d` | `[1+ ]` | | `UNEXPECTED_BYTE` | 3 |
| M6 | `7474` | `tt` | | `TRAILING_BYTES` | 1 |
| M7 | `740a` | `t` LF | | `TRAILING_BYTES` | 1 |
| M8 | `30312b` | `01+` | | `LEADING_ZERO` | 0 |
| M9 | `302d` | `0-` | | `NEGATIVE_ZERO` | 0 |
| M10 | `30333a616263` | `03:abc` | | `LEADING_ZERO` | 0 |
| M11 | `30303a` | `00:` | | `LEADING_ZERO` | 0 |
| M12 | `30312b` | `01+` | `{ maxIntegerDigits: 1 }` | `LEADING_ZERO` | 0 |
| M13 | `31` | `1` | | `TRUNCATED` | 1 |
| M14 | `3522616263` | `5"abc` | | `TRUNCATED` | 5 |
| M15 | `313a` | `1:` | | `TRUNCATED` | 2 |
| M16 | `44` | `D` | | `TRUNCATED` | 1 |
| M17 | `447ff8` | | | `TRUNCATED` | 3 |
| M18 | `5b312b322b` | `[1+2+` | | `TRUNCATED` | 5 |
| M19 | `7b312261312b` | `{1"a1+` | | `TRUNCATED` | 6 |
| M20 | `3c312761` | `<1'a` | | `TRUNCATED` | 4 |
| M21 | `447ff8000000000001` | NaN with payload | | `NON_CANONICAL_NAN` | 0 |
| M22 | `44fff8000000000000` | negative quiet NaN | | `NON_CANONICAL_NAN` | 0 |
| M23 | `447ff0000000000001` | signalling NaN | | `NON_CANONICAL_NAN` | 0 |
| M24 | `5b447ff80000000000015d` | nested | | `NON_CANONICAL_NAN` | 1 |
| M25 | `3222c328` | bad continuation | | `INVALID_UTF8` | 0 |
| M26 | `3322eda080` | encoded U+D800 | | `INVALID_UTF8` | 0 |
| M27 | `3222c080` | overlong NUL | | `INVALID_UTF8` | 0 |
| M28 | `3422f4908080` | U+110000 | | `INVALID_UTF8` | 0 |
| M29 | `3122c3` | truncated sequence | | `INVALID_UTF8` | 0 |
| M30 | `3127ff` | symbol, 0xff | | `INVALID_UTF8` | 0 |
| M31 | `5b3122c35d` | `[1"` c3 `]` | | `INVALID_UTF8` | 1 |
| M32 | `7b312262312b312261322b7d` | `{1"b1+1"a2+}` | | `UNSORTED_KEYS` | 6 |
| M33 | `7b32226161312b312262322b7d` | `{2"aa1+1"b2+}` | | `UNSORTED_KEYS` | 7 |
| M34 | `7b313a61302b312261312b7d` | `{1:a0+1"a1+}` | | `UNSORTED_KEYS` | 6 |
| M35 | `7b312261312b312261322b7d` | `{1"a1+1"a2+}` | | `DUPLICATE_KEY` | 6 |
| M36 | `7b7b7d302b7b7d312b7d` | `{{}0+{}1+}` | | `DUPLICATE_KEY` | 5 |
| M37 | `7b3122617d` | `{1"a}` | | `STRUCT_MISSING_VALUE` | 4 |
| M38 | `3c3e` | `<>` | | `RECORD_MISSING_LABEL` | 1 |
| M39 | `5b312b7d` | `[1+}` | | `UNEXPECTED_BYTE` | 3 |
| M40 | `5d` | `]` | | `UNEXPECTED_BYTE` | 0 |
| M41 | `3378` | `3x` | | `UNEXPECTED_BYTE` | 1 |
| M42 | `2b` | `+` | | `UNEXPECTED_BYTE` | 0 |
| M43 | `2d312b` | `-1+` | | `UNEXPECTED_BYTE` | 0 |
| M44 | `28333a7a6f6f29` | `(3:zoo)` csexp | | `UNEXPECTED_BYTE` | 0 |
| M45 | `463f800000` | single float 1.0 | | `UNSUPPORTED_TYPE` | 0 |
| M46 | `2324` | `#$` empty set | | `UNSUPPORTED_TYPE` | 0 |
| M47 | `5b23312b245d` | `[#1+$]` | | `UNSUPPORTED_TYPE` | 1 |
| M48 | contents of `syrup/test-data/zoo.bin` (290 bytes, has sets) | | | `UNSUPPORTED_TYPE` | 44 |
| M49 | `'5b'.repeat(129) + '5d'.repeat(129)` | | | `LIMIT_DEPTH` | 128 |
| M50 | `5b5d` | `[]` | `{ maxDepth: 0 }` | `LIMIT_DEPTH` | 0 |
| M51 | `5b5b5d5d` | `[[]]` | `{ maxDepth: 1 }` | `LIMIT_DEPTH` | 1 |
| M52 | `'31'.repeat(1025) + '2b'` | | | `LIMIT_DIGITS` | 1024 |
| M53 | `'31'.repeat(1025) + '3a'` | length prefix | | `LIMIT_DIGITS` | 1024 |
| M54 | `3130303a` | `100:` | `{ maxIntegerDigits: 2 }` | `LIMIT_DIGITS` | 2 |
| M55 | `352268656c6c6f` | `5"hello` | `{ maxValueBytes: 4 }` | `LIMIT_SIZE` | 4 |
| M56 | `5b312b322b5d` | `[1+2+]` | `{ maxValueBytes: 5 }` | `LIMIT_SIZE` | 5 |
| M57 | `44` | `D` alone | `{ maxValueBytes: 8 }` | `LIMIT_SIZE` | 8 |
| M58 | `31363737373231373a` | `16777217:` (no payload) | | `LIMIT_SIZE` | 16777216 |
| M59 | `31313131312b` | `11111+` | `{ maxValueBytes: 3 }` | `LIMIT_SIZE` | 3 |

The same bytes decode successfully when the limit is one larger: M56 with
`maxValueBytes: 6` gives `[1n, 2n]`, and M51 with `maxDepth: 2` gives `[[]]`.

### P — `decodePrefix(bytes, options)`

| # | bytes (hex) | options | result |
|---|---|---|---|
| P1 | `` | | `incomplete` |
| P2 | `74` | | ok `true`, consumed 1 |
| P3 | `74312b` | | ok `true`, consumed 1 |
| P4 | `312b5b` | | ok `1n`, consumed 2 |
| P5 | `5b5d5b5d` | | ok `[]`, consumed 2 |
| P6 | `7478` (`tx`) | | ok `true`, consumed 1 |
| P7 | `31` | | `incomplete` |
| P8 | `30` | | `incomplete` |
| P9 | `3030` | | throws `LEADING_ZERO` @0 |
| P10 | `3522616263` | | `incomplete` |
| P11 | `3222c3` (payload not yet complete) | | `incomplete` |
| P12 | `3122c3` (payload complete) | | throws `INVALID_UTF8` @0 |
| P13 | `5b` | | `incomplete` |
| P14 | `7b312261` (`{1"a`) | | `incomplete` |
| P15 | `7b312262312b312261` (`{1"b1+1"a`) | | throws `UNSORTED_KEYS` @6 |
| P16 | `447ff8` | | `incomplete` |
| P17 | `31363737373231373a` | | throws `LIMIT_SIZE` @16777216 |
| P18 | `'5b'.repeat(129)` | | throws `LIMIT_DEPTH` @128 |
| P19 | `78` | | throws `UNEXPECTED_BYTE` @0 |
| P20 | `2074` | | throws `UNEXPECTED_BYTE` @0 |
| P21 | `74` | `{ maxValueBytes: 1 }` | ok `true`, consumed 1 |
| P22 | `31` | `{ maxValueBytes: 1 }` | throws `LIMIT_SIZE` @1 |

### S — stream decoder (`createStreamDecoder(options)`, chunks as ASCII or hex)

| # | options | chunks pushed in order | each push returns / throws | `pending` after each |
|---|---|---|---|---|
| S1 | | `t1`, `+`, `5"ab`, `c`, `de[]` | `[true]`, `[1n]`, `[]`, `[]`, `["abcde", []]` | 1, 0, 4, 5, 0 |
| S2 | | V53's bytes, one byte per push | `[]` ×197, then `[V53 value]` | 1…197, then 0 |
| S3 | | hex `3222c3`, hex `b6` | `[]`, `["ö"]` | 3, 0 |
| S4 | | `t`, `x`, `t` | `[true]`, throws `UNEXPECTED_BYTE` @1, throws the same object | 0, 0, 0 |
| S5 | | `tx` | throws `UNEXPECTED_BYTE` @1 (no values returned) | 0 |
| S6 | | `{1"b1+`, `1"a` | `[]`, throws `UNSORTED_KEYS` @6 | 6, 6 |
| S7 | `{ maxValueBytes: 4 }` | `t`, `5"he` | `[true]`, throws `LIMIT_SIZE` @5 | 0, 0 |
| S8 | | empty chunk, `t` | `[]`, `[true]` | 0, 0 |
| S9 | | `[`, `]` | `[]`, `[[]]` | 1, 0 |

### C — `compareBytes`

| a (hex) | b (hex) | result |
|---|---|---|
| `` | `` | 0 |
| `01` | `02` | -1 |
| `02` | `01` | 1 |
| `01` | `0100` | -1 |
| `0100` | `01` | 1 |
| `ff` | `0000` | 1 |
| `hex('000102').subarray(1)` | `0102` | 0 |

### O — options and argument validation

| call | result |
|---|---|
| `decode(hex('74'), { maxDepth: -1 })`, `{ maxDepth: 1001 }`, `{ maxDepth: 1.5 }`, `{ maxDepth: NaN }` | `RangeError` |
| `decode(hex('74'), { maxIntegerDigits: 0 })`, `{ maxValueBytes: 0 }`, `{ maxValueBytes: 2 ** 53 }` | `RangeError` |
| `decode(hex('74'), { maxDepth: '5' })` (through `unknown`) | `RangeError` |
| `createStreamDecoder({ maxDepth: -1 })` | `RangeError` at creation |
| `encode(1n, { maxDepth: 1001 })` | `RangeError` |
| `decode(new Uint8Array(0), { maxDepth: -1 })` | `RangeError` (options validated before the input) |
| `decode([0x74])` (through `unknown`) | `TypeError` |
| `decode(Buffer.from('t'))` | `true` |
| `decode(hex('74'), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: Number.MAX_SAFE_INTEGER })` | `true` |
| `decode(hex('74'), { maxDepth: undefined })` (through `unknown`) | `true` |
| `decode(hex('74'), null)` (through `unknown`) | `RangeError` |
| `decode(hex('74'), { unknownOption: 1 })` (through `unknown`) | `true` |

## Decisions

- **D1: Value representation is primitives plus tagged frozen objects.**
  - Scalars use JS primitives where the JS type alone is unambiguous: integer
    → `bigint` (arbitrary precision); float64 → `number`; string → `string`;
    boolean → `boolean`. Once integers are always `bigint`, `number` can only
    mean float64, so no float wrapper is needed, and `-0`/`NaN` behave
    natively.
  - Byte arrays are `Uint8Array`, the platform type.
  - Lists are plain arrays, so later nodes can destructure them.
  - Symbol, struct and record are frozen objects with a `kind` discriminant,
    so pattern matching is `isRecord(v) && isSymbol(v.label, 'op:deliver')`.
  - A struct is an entry array, not a JS object or `Map`. Notation.md §Struct
    allows any value as a key, and a JS object or `Map` would key by string or
    by identity.
  - Symbols are not JS `Symbol.for()`. Registered symbols are never garbage
    collected, so a peer could exhaust memory by sending unique names. They
    also cannot carry the full name space.
  - Decoded containers are frozen so that later nodes can share them safely.
  - (Notation.md §Value; Model.md §Struct, §Symbol.)
- **D2: Canonical struct key order is the encoded key bytes, compared bytewise.**
  This follows syrup draft-specification.md §Dictionaries and §Sorting
  Algorithm, and both reference encoders sort on the encoded key. zoo.bin
  confirms that the length prefix takes part in the comparison (`4'name`
  before `6'alive?`). Values do not take part in the comparison. Notation.md
  is silent on ordering.
- **D3: Decoding is strict: only canonical input is accepted.** That means no
  leading zeros, no `0-`, keys sorted and unique, the canonical NaN only, and
  no whitespace. Upstream encoders always emit canonical form, and the
  reference decoders (syrup impls, test-suite contrib/syrup.py) check none of
  this. Strictness makes bytes↔value a bijection (SYRUP-DEC-17). Signatures
  over Syrup bytes (CapTP handoffs) and bytewise comparison of encodings
  (CapTP crossed hellos) then cannot be confused by alternate encodings of the
  same value.
- **D4: Whitespace is rejected.** Notation.md says that "both grammars ignore"
  SP/HT/CR/LF between tokens, and its examples are spaced (`{ 1"a 10+ … }`).
  The Python and Racket readers skip whitespace before a value, though not
  before a closing delimiter. The Syrup draft spec is silent, and no encoder
  emits whitespace. We read Notation's rule as describing the presentation of
  the grammar, so the spaced examples appear unspaced in V37/V38/V45. Accepting
  whitespace would break SYRUP-DEC-17. It is also ambiguous whether a length
  prefix and its payload count as separate tokens. See Q1.
- **D5: Non-canonical NaN is rejected on decode, and every NaN is canonicalised
  on encode.** Model.md §Float64 collapses all NaNs to one abstract NaN and
  names `0x7ff8000000000000` as canonical. Notation.md §Float64 gives exactly
  those bytes for `nan`. Model.md also says other NaN encodings "may validly
  round trip". We reject them anyway, for D3's bijection. See Q2.
- **D6: -0 is preserved.** Model.md §Float64 says "OCapN preserves the
  distinction between +0 and -0". So +0 and -0 are distinct struct keys
  (V44).
- **D7: Sets and single floats are rejected with `UNSUPPORTED_TYPE`.** Both are
  in the Syrup draft but not in Notation.md's list of concrete types, and
  Model.md says "OCapN provides no support for other floating point
  precisions". The legacy csexp delimiters `(`, `l`, `d`, `e` that the
  reference readers accept are `UNEXPECTED_BYTE`, because they are not in
  either spec.
- **D8: Strings and symbols must be well-formed Unicode.** Lone surrogates fail
  on encode (`LONE_SURROGATE`). Invalid UTF-8, including encoded surrogates,
  fails on decode (`INVALID_UTF8`), following Notation.md §String/§Symbol and
  Model.md §String. A leading U+FEFF is content, not a BOM. The empty symbol is
  allowed, because Notation.md defines a symbol as any sequence of code points.
  The abstract-notation `name` grammar restricts only the notation.
- **D9: The record label may be any value, and `<>` is an error.** Notation.md
  §Record says the first value "may be any value". The syrup spec says that a
  record has a label. A record with no label has no representation in our
  type.
- **D10: Limits.**
  - The defaults are depth 128, 1024 digits and 16 MiB per value. Each is
    generous for CapTP traffic and safe for a recursive implementation.
  - The option caps (depth 1000, 100000 digits) keep a recursive
    implementation within Node's default stack, and keep `BigInt` conversion
    within a bounded cost.
  - Size is checked before availability, so a stream peer cannot make us
    buffer or allocate beyond `maxValueBytes` with a large length prefix.
  - A digit run is bounded before its terminator is seen, because only the
    terminator tells an integer from a length.
  - Upstream sets no limits.
- **D11: The error order is the order of a single left-to-right pass.** Each
  check has a defined position, so error codes and offsets are deterministic
  when an input has several faults, and `decodePrefix` is monotone
  (SYRUP-DEC-15). `INVALID_UTF8` reports the start of the string token, not the
  position of the bad byte, so implementations can use `TextDecoder`.
- **D12: A stream decoder is provided in addition to `decodePrefix`.**
  Re-running `decodePrefix` on a growing buffer after every chunk is quadratic
  under adversarial chunking (1 byte per packet), which would make the stream
  netlayer violate NQ-1. A resumable decoder makes O(n) possible. A failing
  `push` discards values completed earlier in the same chunk, because the
  connection is unusable afterwards and the rule is simpler to specify than
  partial delivery.
- **D13: No `equals` export.** `compareBytes(encode(a), encode(b)) === 0` is the
  canonical equality, and it matches Model.md's pass-invariant equality for
  these types: bitwise floats with all NaNs equal, and structs independent of
  order. A separate structural equality would need its own specification and
  could drift from it. `compareBytes` is exported so that later nodes (for
  example, the crossed-hellos comparison in CapTP Specification.md) use
  exactly the canonical order.
- **D14: Helpers do not validate.** `symbol`, `struct` and `record` only build
  frozen values. All validation happens in `encode`, in one place, so there is
  one rule for what counts as valid.

## Open questions

- **Q1: Whitespace.** Should decoders accept SP/HT/CR/LF between tokens, as
  Notation.md's sentence literally says (D4)? If yes, then:
  - SYRUP-DEC-3, SYRUP-DEC-9, SYRUP-DEC-12 to SYRUP-DEC-14 and SYRUP-DEC-16
    change;
  - SYRUP-DEC-17 must weaken to "`encode(decode(b))` is the canonical form of
    `b`";
  - SYRUP-DEC-14 must compare re-encoded keys rather than raw input slices;
  - vectors M3–M5, M7 and P20 flip.
- **Q2: NaN strictness.** Should non-canonical NaNs be accepted on decode and
  collapsed to `NaN`, as Model.md's "any concrete NaN representation may
  validly round trip" suggests (D5)? This affects SYRUP-DEC-8, SYRUP-DEC-17
  and vectors M21–M24.
- **Q3: Limit defaults.** Are 128 / 1024 / 16 MiB acceptable defaults for
  interop with other OCapN implementations, none of which document limits?
  This affects SYRUP-LIM-1 and vectors V51, V52, M49, M52, M53, M58 and P17.
