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

- **Throws.** This rule covers `encode`, `decode`, `decodePrefix`,
  `createStreamDecoder` and `SyrupStreamDecoder.push`, called with *any*
  arguments, whatever their runtime types. Every failure that depends on the
  value or the bytes is a `SyrupError` (`instanceof SyrupError` and
  `instanceof Error`). Its `code` identifies the failure class, and `message`
  is not part of the contract. An invalid options argument throws `RangeError`
  (SYRUP-OPT-2). A `bytes` or `chunk` argument that is not a `Uint8Array`
  throws `TypeError` (SYRUP-OPT-3), except on a failed stream decoder
  (SYRUP-STREAM-3). Nothing else is thrown. In particular, a stack overflow
  (`RangeError: Maximum call stack size exceeded`) never escapes for any input
  allowed by the limits (SYRUP-LIM-5). The messages of `RangeError` and
  `TypeError` are not part of the contract either.
- **Outside the contract.** Behaviour is unspecified, and checks must not
  exercise it, for:
  - calling `compareBytes`, `symbol`, `struct`, `record`, `isSymbol`,
    `isList`, `isStruct`, `isRecord` or the `SyrupError` constructor with
    arguments that violate their TypeScript parameter types (for example
    `isStruct({ kind: 'struct' })` through `unknown`, or `compareBytes` on a
    non-`Uint8Array`);
  - values or options with accessor properties (getters) or `Proxy` objects
    whose reads throw, have side effects, or return different results on
    repeated reads, and how many times each property is read;
  - `Uint8Array`s whose `ArrayBuffer` is detached.
  The rule above ("nothing else is thrown") applies to everything else.
- **Incomplete input.** `decodePrefix` reports input that is valid so far but
  unfinished by *returning* `{ status: 'incomplete' }`, never by throwing.
  `decode` reports the same situation by throwing `TRUNCATED`. Each result
  object `decodePrefix` returns is frozen, has prototype `Object.prototype`,
  and has exactly the own enumerable properties shown in its type
  (SYRUP-PREFIX-1, SYRUP-PREFIX-2).
- **Views.** A `bytes` or `chunk` argument means exactly the bytes in the view,
  from `byteOffset` for `byteLength` bytes. Offsets are relative to the start
  of the view (SYRUP-ERR-3).
- **Mutation and aliasing.** No function mutates its arguments. Each
  `Uint8Array` returned by `encode` or found in a decoded value is a plain
  `Uint8Array`, never a `Buffer` or other subclass. It owns its `ArrayBuffer`
  exclusively (`byteOffset === 0` and `byteLength === buffer.byteLength`) and
  shares no memory with any input. Every container a decoder produces, and
  every object the `symbol`, `struct` and `record` helpers return, is frozen
  (SYRUP-TYPE-3). The objects returned by `symbol`, `struct` and `record`
  have prototype `Object.prototype`, and their inner arrays
  `Array.prototype` (SYRUP-HELP-2 to SYRUP-HELP-4).
- **Resources.** This is the bound NQ-1 is measured against. Let n be the
  number of bytes examined (decoding) or produced (encoding).
  - One key comparison costs O(length of the shorter key).
  - Encoding a struct with k entries costs O(n log k) in its encoded size n
    (sorting its encoded keys). A struct key that itself contains structs is
    re-compared, and may be re-copied, once per enclosing struct level. So
    `encode` costs O(n · min(depth, maxDepth) · log n) in the worst case, where
    depth is the value's container depth. For fixed options this is
    O(n log n).
  - Decoding compares each key with at most two neighbours, and a byte nested
    inside keys at several struct levels takes part in one comparison per
    level. So decoding costs O(n · min(depth, maxDepth)) time in the worst
    case, which is O(n) for fixed options. `decodePrefix` costs O(bytes
    examined), never O(`bytes.length`).
  - A stream decoder costs O(|S| + number of `push` calls) over its whole
    lifetime, whatever the chunking, where |S| is the total bytes pushed.
  - Memory is O(n) in the same terms. A decoder never allocates a payload
    ahead of its bytes arriving (SYRUP-LIM-3).
  - There is one stated exception to all of the above: converting a single
    d-digit integer between decimal and `bigint` costs whatever the platform's
    `BigInt` conversion costs. When decoding, d ≤ `maxIntegerDigits`.
  - Recursion depth is bounded by `maxDepth` (NQ-2).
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
  enumerable properties, created in the order listed (so `Object.keys`
  returns them in that order), and prototype. The same holds for the objects
  returned by `symbol`, `struct` and `record`:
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
  7. an object whose `kind === 'symbol'` → symbol, valid only if
     `typeof name === 'string'`;
  8. an object whose `kind === 'struct'` → struct, valid only if
     `entries` satisfies `Array.isArray` and every element `entries[i]`
     (0 ≤ i < `entries.length`) satisfies `Array.isArray` with
     `length === 2`;
  9. an object whose `kind === 'record'` → record, valid only if
     `fields` satisfies `Array.isArray` (`label` is validated as a value when
     it is walked).
  Here "an object" means `typeof v === 'object' && v !== null`, so a function
  never reaches branches 7–9. `kind`, `name`, `entries`, `label`, `fields`,
  `length` and array elements are read by ordinary property access, so
  inherited properties count. List elements are `v[i]` for
  0 ≤ i < `v.length`, an entry's key is `pair[0]` and its value `pair[1]`.
  Because the branches are tried in order, a `Uint8Array` or an array is never
  treated as a symbol, struct or record, whatever its `kind`. Any other object
  (a `Map`, a boxed primitive, an object with an inherited `kind`, …) that has
  a recognised `kind` and passes the validity condition *is* encoded as that
  type. Anything else throws `INVALID_VALUE`, as does a branch-7, 8 or 9
  object that fails its validity condition. That includes `undefined`, `null`,
  every function (whatever its properties), a JS `symbol`, and, when they have
  no recognised `kind`, a boxed primitive, a plain object, a `Map`, an
  `Int8Array`, a `Uint8ClampedArray` and a `DataView`. An array hole reads as
  `undefined` and so throws `INVALID_VALUE`.
- **SYRUP-ENC-14** The children of a list are its elements, of a struct its
  keys and values, and of a record its label and fields. The container depth
  of a value is the number of lists, structs and records on the path of
  children from the top-level value to it, counting itself if it is a
  container. `encode` throws `LIMIT_DEPTH` if any container
  has depth greater than `maxDepth`. With `maxDepth: 0`, no container can be
  encoded. A cyclic value throws `LIMIT_DEPTH` and never loops or overflows
  the stack.
- **SYRUP-ENC-15** If a value has several faults, `encode` reports the first
  one met in a depth-first, left-to-right walk of the input as given. On
  reaching a value, the walk does, in this order:
  1. its branch and validity condition (SYRUP-ENC-13). For a struct this
     covers the whole `entries` array: every element must be a 2-element
     array before any key is walked. Failure → `INVALID_VALUE`;
  2. for a container, the depth check (SYRUP-ENC-14) → `LIMIT_DEPTH`;
  3. for a string or symbol, the well-formedness check (SYRUP-ENC-7) →
     `LONE_SURROGATE`;
  4. for a container, its children are walked: a list's elements in index
     order; a record's label, then its fields in order; a struct's entries in
     `entries` order, key before value;
  5. for a struct, once all its children have been walked without error and
     before anything after the struct is walked, the duplicate check
     (SYRUP-ENC-12) → `DUPLICATE_KEY`.
  So `{ kind: 'struct', entries: [["a", "\uD800"], [1n]] }` throws
  `INVALID_VALUE`, not `LONE_SURROGATE`, and `[{ kind: 'struct' }]` with
  `maxDepth: 1` throws `INVALID_VALUE`, not `LIMIT_DEPTH`.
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
  Check 1 runs as soon as the algorithm needs byte `i`, whether or not that
  byte exists. So an unfinished value (for example an unclosed container)
  whose first M bytes are all present throws `LIMIT_SIZE` with offset `s + M`
  instead of being exhausted: `decode(hex('5b313a61'), { maxValueBytes: 4 })`
  (`[1:a`) throws `LIMIT_SIZE` at offset 4, not `TRUNCATED`, `decodePrefix`
  throws the same instead of returning `incomplete`, and a stream decoder
  throws it from the `push` that delivers byte `s + M − 1`.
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
  The test is on the 8 input bytes themselves, not on the decoded JS
  `number`. JS engines may canonicalise NaN payloads when a float is read
  (for example through `DataView.getFloat64`), so reading the number and then
  checking or re-encoding it cannot detect a non-canonical NaN. Exactly one
  NaN pattern is accepted. Any difference in any bit, including the sign bit
  and the lowest mantissa bit, is rejected.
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
  The trailing-bytes test is not a byte read in the sense of SYRUP-DEC-1, so
  it never throws `LIMIT_SIZE`. For example, `decode(hex('7474'),
  { maxValueBytes: 1 })` throws `TRAILING_BYTES` at offset 1.
- **SYRUP-DEC-17** **Round trip.** For every `b` that `decode` accepts,
  `encode(decode(b))` is byte-identical to `b`. For every `v` that `encode`
  accepts, `decode(encode(v))` equals `v`. This holds when `v`'s depth and
  size are within the decode limits used. The normative equality here is
  re-encoding: `a` equals `b` iff `compareBytes(encode(a), encode(b)) === 0`
  (as in D13). For shallow values this gives the same verdict as
  `node:assert` `deepStrictEqual` after three normalisations of `v`:
  - struct entries are in canonical order;
  - every `Uint8Array` is plain, not a subclass;
  - every container, symbol, struct and record is a fresh frozen plain copy.
  `deepStrictEqual` recurses and overflows the stack on values about 1000
  levels deep, so checks compare deep values by re-encoding.

### decodePrefix

- **SYRUP-PREFIX-1** `decodePrefix(bytes)` runs the algorithm with `s = 0`. If
  the value completes at index `e`, it returns
  `{ status: 'ok', value, consumed: e }` and ignores bytes from `e` on,
  whatever they are. Every result object (`ok` or `incomplete`) is a new
  frozen object with prototype `Object.prototype` and exactly the own
  enumerable properties of its type, in this order: `status`, `value`,
  `consumed` for `ok`; only `status` for `incomplete`.
- **SYRUP-PREFIX-2** If the input is exhausted (SYRUP-DEC-1) before the value
  completes and no check has thrown, `decodePrefix` returns
  `{ status: 'incomplete' }`. The empty buffer gives `incomplete`.
- **SYRUP-PREFIX-3** `decodePrefix` never throws `TRUNCATED` or
  `TRAILING_BYTES`.
- **SYRUP-PREFIX-4** `decodePrefix` reads no byte at an index ≥ `consumed`.
  When it throws, it reads no byte beyond the *trigger index* T of the error:
  the index of the byte (or of the last byte of the payload) whose reading
  raised it. That is:
  - `LIMIT_SIZE` from SYRUP-DEC-1 check 1: T = `s + M − 1` (byte `s + M` is
    never read);
  - `INVALID_UTF8`: the last payload byte, T = t + L, where `t` is the
    terminator's index;
  - `NON_CANONICAL_NAN`: T = p + 8;
  - `UNSORTED_KEYS` and `DUPLICATE_KEY`: the last byte of the key, T = j − 1;
  - every other error, including `LIMIT_SIZE` from SYRUP-DEC-2: the byte just
    read whose check raised it. For `LEADING_ZERO` and `NEGATIVE_ZERO` this is
    byte r + 1. For `LIMIT_DIGITS`, `UNEXPECTED_BYTE`, `UNSUPPORTED_TYPE`,
    `LIMIT_DEPTH`, `STRUCT_MISSING_VALUE` and `RECORD_MISSING_LABEL` it is
    the error's offset. For SYRUP-DEC-2's `LIMIT_SIZE` it is the `D` or the
    length terminator.
  Testable form: if `decodePrefix(b)` throws an error with trigger index T,
  then `decodePrefix(b.subarray(0, T + 1))` throws the same `code` and
  `offset`. Its running time does not depend on `bytes.length − consumed`, or,
  when it throws, on `bytes.length − T`.

### Stream decoder

- **SYRUP-STREAM-1** `createStreamDecoder(options)` returns a decoder whose
  input is the concatenation S of the chunks of every `push` call that did
  not throw `TypeError`, up to and including the first call that throws a
  `SyrupError`. A call that throws `TypeError` contributes nothing to S. The
  decoder's output is the sequence of values v₁, v₂, … that repeated
  `decodePrefix` would produce: v₁ from S starting at 0, v₂ starting at v₁'s
  end, and so on. Each value's `s` is its absolute start index in S. Each
  value's limits (`M`, `D`, `K`) apply afresh from its own `s`.
- **SYRUP-STREAM-2** Each `push(chunk)` returns, in order, exactly the values
  that the bytes received so far complete and that earlier calls have not
  returned, as a new frozen array. It returns an empty (frozen) array if there
  are none, including for an empty chunk. The values, and the indices at which values complete, do not
  depend on how S is split into chunks.
- **SYRUP-STREAM-3** The `push` call that fails is the first call after which
  `decodePrefix`, applied to S from the failing value's start, would throw.
  That is the call that brings the faulting byte, or the one after which the
  SYRUP-DEC-2 size check fails, or the one that delivers byte `s + M − 1` of
  an unfinished value (SYRUP-DEC-1). It throws the `SyrupError` that
  `decodePrefix` would throw there, with its `offset` made absolute in S. Its
  code and offset do not depend on how S was split into chunks. That call
  returns no values, even values completed earlier in the same chunk. After
  that, the decoder is failed: every later `push` throws the identical error
  object (`===`) first, whatever its argument, without examining it. This
  includes an argument that is not a `Uint8Array`, which gets the stored
  error, not `TypeError`. On a decoder that has not failed, a `push` whose
  argument is not a `Uint8Array` throws `TypeError` (SYRUP-OPT-3). It does
  not fail the decoder, and leaves `pending` and all decoder state unchanged,
  so later pushes behave as if that call had not been made.
- **SYRUP-STREAM-4** `push` does not keep a reference to `chunk`. Mutating a
  chunk after `push` returns does not affect the decoder or any value it
  produces later.
- **SYRUP-STREAM-5** `pending` is the number of bytes of S, as of the last
  `push` that returned, that lie after the end of the last completed value (0
  before any `push`). A `push` that throws, whether a `SyrupError` or a
  `TypeError`, leaves `pending` unchanged.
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
- **SYRUP-LIM-3** Payload buffers are never allocated ahead of the bytes
  arriving. The memory a decoder holds for an incomplete value is O(bytes of
  it received so far), whatever length L any prefix declares. A length beyond
  the limit throws `LIMIT_SIZE` before any payload is buffered (SYRUP-DEC-2).
  For example, with `maxValueBytes: Number.MAX_SAFE_INTEGER`, the 16-byte
  input `999999999999999:` (L = 10^15 − 1, so e − s = 10^15 + 15 ≤ M) makes
  `decodePrefix` return `incomplete`, makes `decode` throw `TRUNCATED` at
  offset 16, and leaves a stream decoder with `pending` 16, and none of them
  throws anything else (no `RangeError` from an attempted allocation).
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
  validate options before doing anything else. An options argument is valid
  iff it is `undefined` or `typeof options === 'object' && options !== null`.
  Arrays and boxed primitives qualify. Anything else, including `null`, `5`,
  a string and a function, throws `RangeError`. Each option is read from a
  valid options object by ordinary property access, so inherited properties
  count. A property value that is not `undefined`, but is not a `number` for
  which `Number.isInteger` is true and which lies in its documented range,
  throws `RangeError`. The ranges are:
  - `maxDepth` 0–1000;
  - `maxIntegerDigits` 1–100000;
  - `maxValueBytes` 1–`Number.MAX_SAFE_INTEGER`.
  `-0` is accepted and means 0 where 0 is in range (`maxDepth`). A `bigint`,
  a numeric string, `NaN` and ±`Infinity` are rejected. Unknown properties
  are ignored. `encode` reads only `maxDepth`, so it ignores
  `maxIntegerDigits` and `maxValueBytes` whatever their values.
  `createStreamDecoder` validates and reads its options once, at creation,
  and throws there. Mutating an options object after the call that read it
  has no effect.
- **SYRUP-OPT-3** If the `bytes` or `chunk` argument is not `instanceof
  Uint8Array`, the call throws `TypeError` (after options validation). A
  `Buffer` or any other subclass is accepted. The exception is a failed stream
  decoder, which throws its stored error instead (SYRUP-STREAM-3).

### Errors

- **SYRUP-ERR-1** `SyrupError` is a subclass of `Error`. Its `name` is
  `'SyrupError'`. Its `code`, `message` and `offset` are the constructor
  arguments, with `offset` `undefined` when omitted. Whether `offset` is an
  own property when it is `undefined` is not specified; checks test
  `e.offset === undefined`.
- **SYRUP-ERR-2** Each decoding failure throws exactly the code named in
  SYRUP-DEC-1 to SYRUP-DEC-16. When an input has several faults, the reported
  one is the first the algorithm meets reading left to right; at a single byte,
  checks run in the order listed.
- **SYRUP-ERR-3** A decoding error's `offset` is the index named for it in the
  requirement that raises it. That index is relative to the start of `bytes`
  (index 0 is the view's first byte, at its `byteOffset`) for `decode` and
  `decodePrefix`, and absolute in S for a stream decoder. It is always a
  non-negative integer `number`.
  `LIMIT_SIZE`'s offset `s + M` may be ≥ the number of bytes available.
- **SYRUP-ERR-4** Encoding errors have `offset === undefined`.

### Helpers

- **SYRUP-HELP-1** `compareBytes(a, b)` compares the views' bytes as unsigned
  octets, position by position. At the first difference, it returns -1 if `a`'s
  byte is smaller and 1 if it is larger. If one view is a proper prefix of the
  other, the shorter returns -1 (and the longer 1). If the views are equal, it
  returns 0. Only the bytes within each view's `byteOffset`/`byteLength` are
  considered.
- **SYRUP-HELP-2** `symbol(name)` returns a new frozen object with prototype
  `Object.prototype` and exactly the own enumerable properties `kind`
  (`'symbol'`) and `name`. It does not validate `name` (for example, a lone
  surrogate is kept); `encode` does.
- **SYRUP-HELP-3** `struct(entries)` returns a new frozen object with
  prototype `Object.prototype` and exactly the own enumerable properties
  `kind` (`'struct'`) and `entries`. Its `entries` is a new frozen array of
  new frozen 2-element arrays `[e[0], e[1]]`, one per given entry `e`, in the
  given order. All of these arrays have prototype `Array.prototype`. It
  neither sorts nor checks for duplicates.
- **SYRUP-HELP-4** `record(label, fields)` returns a new frozen object with
  prototype `Object.prototype` and exactly the own enumerable properties
  `kind` (`'record'`), `label` and `fields`. Its `fields` is a new frozen
  array copy of `fields` with prototype `Array.prototype`. When `fields` is
  omitted or `undefined`, it is a new empty frozen array.
- **SYRUP-HELP-5** For every `SyrupValue` `v`: `isList(v)` is
  `Array.isArray(v)`. `isSymbol(v, name?)`, `isStruct(v)` and `isRecord(v)`
  return true iff `typeof v === 'object'`, `v` is not an array and not
  `instanceof Uint8Array`, and `v.kind` is `'symbol'`, `'struct'` or
  `'record'` respectively. `isSymbol` with a `name` argument also requires
  `v.name === name`. `isSymbol(v, undefined)` behaves exactly as if `name`
  were omitted. None of these validates nested contents. Arguments that are
  not `SyrupValue`s are outside the contract (see the Contract prose).

## Vectors

Notation for the value column:
- TS expressions using this contract's `symbol`, `struct` and `record`;
- `hex('…')`: a test-side helper that returns a plain `Uint8Array` from hex
  digits;
- `NaNp`: the `number` read from bytes `7ff8000000000001` (a NaN with a
  payload), e.g. `new DataView(hex('7ff8000000000001').buffer).getFloat64(0)`.

Byte columns are hex, and an ASCII rendering is given where it helps. Every
vector is self-contained: all bytes and values are written out in this node,
and no vector needs a file or anything else outside it. Upstream names below
only record provenance. Every value in tables V and E was cross-checked with
the reference Python encoder (`ocapn-test-suite/contrib/syrup.py`). Every
expected code and offset in tables M and P was checked against a direct
transcription of SYRUP-DEC-1 to SYRUP-DEC-16.

"Through `unknown`" means the argument is cast so that it type-checks. Such a
call is still inside the contract for `encode`, `decode`, `decodePrefix`,
`createStreamDecoder` and `push`, which accept any runtime argument.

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

V53 (198 bytes) is a zoo without sets. It was adapted from upstream
`syrup/test-data/zoo.bin`, and its full bytes are given here:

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
| E26 | `{ kind: 'struct', entries: [["a", "\uD800"], [1n]] }` (through `unknown`) | throws `INVALID_VALUE` (whole `entries` shape before any key, SYRUP-ENC-15) |
| E27 | `encode([{ kind: 'struct' }], { maxDepth: 1 })` (through `unknown`) | throws `INVALID_VALUE` (shape before depth) |
| E28 | `encode({ kind: 'struct' }, { maxDepth: 0 })` (through `unknown`) | throws `INVALID_VALUE` |
| E29 | `encode([[undefined]], { maxDepth: 1 })` (through `unknown`) | throws `LIMIT_DEPTH` (the inner list's depth check comes before its children) |
| E30 | `Object.assign(() => 1, { kind: 'symbol', name: 'a' })` (through `unknown`) | throws `INVALID_VALUE` (a function is never an object here) |
| E31 | `Object.assign(new Map(), { kind: 'symbol', name: 'a' })` (through `unknown`) | `312761` (`1'a`) |
| E32 | `Object.create(symbol('a'))` (through `unknown`; `kind` and `name` inherited) | `312761` |
| E33 | `Object.assign([1n], { kind: 'symbol', name: 'a' })` (through `unknown`) | `5b312b5d` (array branch first) |
| E34 | `Object.assign(hex('01'), { kind: 'symbol', name: 'a' })` (through `unknown`) | `313a01` (`Uint8Array` branch first) |
| E35 | `Object.assign(new Number(1), { kind: 'record', label: 1n, fields: [] })` (through `unknown`) | `3c312b3e` (`<1+>`) |
| E36 | `{ kind: 'struct', entries: [ , ["a", 1n]] }` (hole in `entries`, through `unknown`) | throws `INVALID_VALUE` |
| E37 | `[struct([["a", 1n], ["a", 2n]]), undefined]` (through `unknown`) | throws `DUPLICATE_KEY` (checked when the struct's walk ends, before the next element) |
| E38 | `encode(record("\uD800", [[]]), { maxDepth: 1 })` | throws `LONE_SURROGATE` (label walked before fields) |
| E39 | `struct([[1n, "\uD800"], [1n, 2n]])` | throws `LONE_SURROGATE` (children before `DUPLICATE_KEY`) |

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
| M48 | 290 bytes, given in full below the table (upstream zoo with sets) | | | `UNSUPPORTED_TYPE` | 44 |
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
| M60 | `5b313a61` | `[1:a` unclosed, exactly M bytes (SYRUP-DEC-1) | `{ maxValueBytes: 4 }` | `LIMIT_SIZE` | 4 |
| M61 | `7474` | `tt` (trailing test is not a read, SYRUP-DEC-16) | `{ maxValueBytes: 1 }` | `TRAILING_BYTES` | 1 |
| M62 | `3939393939393939393939393939393a` | `999999999999999:` (SYRUP-LIM-3) | `{ maxValueBytes: Number.MAX_SAFE_INTEGER }` | `TRUNCATED` | 16 |
| M63 | `447ffc000000000000` | NaN, extra bit in float byte 2 | | `NON_CANONICAL_NAN` | 0 |
| M64 | `447ff9000000000000` | NaN, low bit of float byte 2 | | `NON_CANONICAL_NAN` | 0 |
| M65 | `447ff8080000000000` | NaN, bit in float byte 3 | | `NON_CANONICAL_NAN` | 0 |
| M66 | `447ff8000800000000` | NaN, bit in float byte 4 | | `NON_CANONICAL_NAN` | 0 |
| M67 | `447ff8000008000000` | NaN, bit in float byte 5 | | `NON_CANONICAL_NAN` | 0 |
| M68 | `447ff8000000080000` | NaN, bit in float byte 6 | | `NON_CANONICAL_NAN` | 0 |
| M69 | `447ff8000000000800` | NaN, bit in float byte 7 | | `NON_CANONICAL_NAN` | 0 |
| M70 | `447ff8000000000008` | NaN, bit in float byte 8 | | `NON_CANONICAL_NAN` | 0 |
| M71 | `44fff0000000000001` | negative signalling NaN | | `NON_CANONICAL_NAN` | 0 |
| M72 | `44fff8000000000001` | negative NaN with payload | | `NON_CANONICAL_NAN` | 0 |
| M73 | `447fffffffffffffff` | all mantissa bits set | | `NON_CANONICAL_NAN` | 0 |
| M74 | `44ffffffffffffffff` | all ones | | `NON_CANONICAL_NAN` | 0 |
| M75 | `5b447ff80000000000085d` | nested, low bit only | | `NON_CANONICAL_NAN` | 1 |

"Float byte k" counts the 8 bytes after `D` from 1. Together with M21 (byte 8,
bit 0), M22 (sign bit) and M23 (signalling, `7ff0…01`), M63–M75 cover a set
bit in each of float bytes 2 to 8 and the sign. They fail any implementation
that tests the decoded `number` instead of the input bytes (SYRUP-DEC-8).

M48's bytes (290 bytes; the first `#`, which opens a set, is at index 44):

```
3c333a7a6f6f313922546865204772616e64204d656e6167657269655b7b332761676531322b34276561747323343a66697368343a6d696365363a6b6962626c652434276e616d653722546162617468613627616c6976653f743627776569676874444020666666666666372773706563696573333a6361747d7b3327616765362b34276561747323373a62616e616e6173373a696e73656374732434276e616d65362247656f7267653627616c6976653f6636277765696768744440313d70a3d70a3d372773706563696573363a6d6f6e6b65797d7b332761676531322d342765617473232434276e616d6536224361737065723627616c6976653f66362777656967687444c041400000000000372773706563696573353a67686f73747d5d3e
```

In ASCII it begins `<3:zoo19"The Grand Menagerie[{3'age12+4'eats#4:fish…`.
Everything before index 44 is valid: a record, a bytes label, a string, a
list, a struct, the key `3'age`, the value `12+`, and the key `4'eats`, which
sorts after `3'age`.

The same bytes decode successfully when the limit is one larger: M56 with
`maxValueBytes: 6` gives `[1n, 2n]`, and M51 with `maxDepth: 2` gives `[[]]`.
M60 with `maxValueBytes: 5` throws `TRUNCATED` at offset 4.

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
| P23 | `5b313a61` (`[1:a`) | `{ maxValueBytes: 4 }` | throws `LIMIT_SIZE` @4 (not `incomplete`) |
| P24 | `3939393939393939393939393939393a` (`999999999999999:`) | `{ maxValueBytes: Number.MAX_SAFE_INTEGER }` | `incomplete` |
| P25 | `447ff800000000000178` (NaN payload, then `x`) | | throws `NON_CANONICAL_NAN` @0 |
| P26 | `3122c378` (`1"` c3 `x`) | | throws `INVALID_UTF8` @0 |
| P27 | `7b312261312b312261` (`{1"a1+1"a`) | | throws `DUPLICATE_KEY` @6 |

Each `ok` and `incomplete` result above is also checked for the shape in
SYRUP-PREFIX-1: frozen, prototype `Object.prototype`, and own keys exactly
`status`, `value`, `consumed` (for `ok`) or `status` (for `incomplete`).
SYRUP-PREFIX-4's testable form: P25 has trigger index 8 and P26 has 2. The
same error is thrown on `subarray(0, T + 1)` (compare M21 and P12). P27's key
ends at index 8, which is also its trigger index. For every throwing vector in
tables M and P, a check may compare `decodePrefix(b)` with
`decodePrefix(b.subarray(0, T + 1))`, with T derived as SYRUP-PREFIX-4 says.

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
| S10 | | `1`, the string `'+'` (through `unknown`), `+` | `[]`, throws `TypeError` (decoder not failed), `[1n]` | 1, 1, 0 |
| S11 | | `x`, `null` (through `unknown`), `t` | throws `UNEXPECTED_BYTE` @0, throws the same object (not `TypeError`), throws the same object | 0, 0, 0 |
| S12 | `{ maxValueBytes: 4 }` | `[1:`, `a` | `[]`, throws `LIMIT_SIZE` @4 | 3, 3 |
| S13 | `{ maxValueBytes: 4 }` | `t`, `[1:a` | `[true]`, throws `LIMIT_SIZE` @5 | 0, 0 |
| S14 | `{ maxValueBytes: Number.MAX_SAFE_INTEGER }` | `999999999999999:`, `ab` | `[]`, `[]` | 16, 18 |
| S15 | `{ maxDepth: 1 }` (options object `o`; after creation set `o.maxDepth = 0`) | `[]` | `[[]]` | 0 |

### C — `compareBytes`

The rows were unnumbered before. IDs C1–C7 were assigned in order, and the
rows are unchanged.

| # | a (hex) | b (hex) | result |
|---|---|---|---|
| C1 | `` | `` | 0 |
| C2 | `01` | `02` | -1 |
| C3 | `02` | `01` | 1 |
| C4 | `01` | `0100` | -1 |
| C5 | `0100` | `01` | 1 |
| C6 | `ff` | `0000` | 1 |
| C7 | `hex('000102').subarray(1)` | `0102` | 0 |
| C8 | `80` | `7f` | 1 (unsigned) |

### H — helpers

| # | expression | result |
|---|---|---|
| H1 | `isSymbol(symbol('a'))`, `isSymbol(symbol('a'), 'a')`, `isSymbol(symbol('a'), undefined)` | `true` each |
| H2 | `isSymbol(symbol('a'), 'b')`, `isSymbol('a')`, `isSymbol(hex('00'))`, `isSymbol(struct([]))` | `false` each |
| H3 | `isList([])`, `isStruct(struct([]))`, `isRecord(record(1n))` | `true` each |
| H4 | `isList(hex('00'))`, `isStruct([])`, `isRecord(symbol('record'))`, `isStruct(1n)` | `false` each |
| H5 | `Object.getPrototypeOf(x)` for `x` = `symbol('a')`, `struct([])`, `record(1n)` | `Object.prototype` |
| H6 | `Object.keys(symbol('a'))`, `Object.keys(struct([]))`, `Object.keys(record(1n))` | `['kind', 'name']`, `['kind', 'entries']`, `['kind', 'label', 'fields']` (in this order) |
| H7 | `const p = ["a", 1n] as const; const s = struct([p]);` | `s.entries[0] !== p`, `Object.isFrozen(s.entries[0])`, `Object.getPrototypeOf(s.entries[0]) === Array.prototype`, `s.entries[0][0] === "a"` |
| H8 | `record(1n).fields`, `record(1n, undefined).fields` | a frozen empty array each |
| H9 | `const f = [1n]; const r = record(0n, f); f.push(2n);` | `r.fields` is `[1n]` and `r.fields !== f` |
| H10 | `symbol('\uD800').name` | `'\uD800'` (not validated) |
| H11 | `new SyrupError('TRUNCATED', 'm', 3)` | `name` `'SyrupError'`, `code` `'TRUNCATED'`, `message` `'m'`, `offset` 3, `instanceof Error` |
| H12 | `new SyrupError('INVALID_VALUE', 'm').offset` | `undefined` |

### O — options and argument validation

The rows were unnumbered before. IDs O1–O12 were assigned in order, and the
rows are unchanged.

| # | call | result |
|---|---|---|
| O1 | `decode(hex('74'), { maxDepth: -1 })`, `{ maxDepth: 1001 }`, `{ maxDepth: 1.5 }`, `{ maxDepth: NaN }` | `RangeError` |
| O2 | `decode(hex('74'), { maxIntegerDigits: 0 })`, `{ maxValueBytes: 0 }`, `{ maxValueBytes: 2 ** 53 }` | `RangeError` |
| O3 | `decode(hex('74'), { maxDepth: '5' })` (through `unknown`) | `RangeError` |
| O4 | `createStreamDecoder({ maxDepth: -1 })` | `RangeError` at creation |
| O5 | `encode(1n, { maxDepth: 1001 })` | `RangeError` |
| O6 | `decode(new Uint8Array(0), { maxDepth: -1 })` | `RangeError` (options validated before the input) |
| O7 | `decode([0x74])` (through `unknown`) | `TypeError` |
| O8 | `decode(Buffer.from('t'))` | `true` |
| O9 | `decode(hex('74'), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: Number.MAX_SAFE_INTEGER })` | `true` |
| O10 | `decode(hex('74'), { maxDepth: undefined })` (through `unknown`) | `true` |
| O11 | `decode(hex('74'), null)` (through `unknown`) | `RangeError` |
| O12 | `decode(hex('74'), { unknownOption: 1 })` (through `unknown`) | `true` |
| O13 | `decode(hex('74'), [])` (through `unknown`) | `true` (an array is an options object) |
| O14 | `decode(hex('74'), () => ({}))`, `decode(hex('74'), 'x')`, `decode(hex('74'), 5)` (each through `unknown`) | `RangeError` |
| O15 | `decode(hex('5b5d'), { maxDepth: -0 })` | throws `SyrupError` `LIMIT_DEPTH` @0 (`-0` means 0) |
| O16 | `decode(hex('74'), Object.create({ maxDepth: -1 }))` | `RangeError` (inherited property counts) |
| O17 | `decode(hex('5b5d'), Object.create({ maxDepth: 0 }))` | throws `SyrupError` `LIMIT_DEPTH` @0 |
| O18 | `decode(hex('74'), { maxDepth: 5n })`, `{ maxDepth: Infinity }`, `{ maxValueBytes: -0 }` (through `unknown`) | `RangeError` |
| O19 | `encode(1n, { maxValueBytes: 0, maxIntegerDigits: 0 })` (through `unknown`) | `312b` (DecodeOptions-only names ignored) |
| O20 | `encode(undefined, { maxDepth: -1 })` (through `unknown`) | `RangeError` (options before value) |
| O21 | `encode(1n, null)`, `createStreamDecoder(5)` (through `unknown`) | `RangeError` |
| O22 | `createStreamDecoder().push([0x74])` (through `unknown`) | `TypeError` |
| O23 | `decodePrefix([0x74])` (through `unknown`) | `TypeError` |
| O24 | `decode(hex('747474').subarray(1, 2))` | `true` (only the view's bytes) |
| O25 | `decode(hex('00787400').subarray(1, 3))` | throws `UNEXPECTED_BYTE` @0 (offset relative to the view) |
| O26 | `decodePrefix(hex('0074312b').subarray(1))` | ok `true`, consumed 1 |
| O27 | `const o = { maxDepth: 1 }; const r = decode(hex('5b5d'), o); o.maxDepth = 0;` then `decode(hex('5b5d'), o)` | `r` is `[]`, then throws `LIMIT_DEPTH` @0 (options read per call) |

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
- **D15: `encode` checks shape, then depth, then children.** A container's
  own shape (SYRUP-ENC-13) is checked before its depth, and a struct's whole
  `entries` array is checked before any key (SYRUP-ENC-15). A malformed object
  is a caller bug whatever its depth, so it is reported first. Checking the
  shape up front also lets an implementation sort keys with a single
  validated pass.
- **D16: Duck typing for symbol, struct and record.** `encode` recognises them
  by `kind` through ordinary property reads (SYRUP-ENC-13), not by prototype
  or by having been built by a helper. Later nodes and callers can then
  build values as object literals. Functions are excluded so that a callable
  is never sent as data. Branch order makes `Uint8Array` and arrays win over
  a stray `kind` property.
- **D17: Where the contract stops.** `encode`, the decoders and `push`
  validate any runtime argument, because they face remote input or data from
  later nodes. The helpers, `compareBytes` and the `SyrupError` constructor
  are trusted, typed building blocks, and their behaviour on ill-typed
  arguments is left unspecified so that implementations need not pay for
  checks. Getters, `Proxy` objects and detached buffers are excluded because
  their behaviour depends on how many reads an implementation makes.
- **D18: `LIMIT_SIZE` is eager, and allocation follows arrival.** The size
  check runs as soon as byte `s + M` is needed (SYRUP-DEC-1), not when it
  arrives, so a stream peer cannot park an unfinished value of exactly M
  bytes, and `pending` stays below M (SYRUP-STREAM-6). A payload is never
  allocated from its declared length alone (SYRUP-LIM-3), so a large but
  allowed length cannot force a large allocation, and an allocation failure
  never surfaces as a `RangeError`.
- **D19: A non-`Uint8Array` chunk does not fail a stream.** The `TypeError` is
  a local programming error, not a protocol fault, so the decoder keeps its
  state (SYRUP-STREAM-3). Once a decoder has failed, the stored error takes
  precedence, so a failed connection always reports the protocol fault.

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
  and vectors M21–M24, M63–M75 and P25.
- **Q3: Limit defaults.** Are 128 / 1024 / 16 MiB acceptable defaults for
  interop with other OCapN implementations, none of which document limits?
  This affects SYRUP-LIM-1 and vectors V51, V52, M49, M52, M53, M58 and P17.

### Pending corrections (found by generation 2; apply at the next revision)

These are defects in this node, not owner decisions. They are parked here so
the locked unit stays fresh; applying them changes normative text and
regenerates the unit.

- **E30 cannot be constructed as written.** `Object.assign(() => 1, { kind:
  'symbol', name: 'a' })` throws in JS because a function's own `name` is
  read-only. Rewrite with `Object.defineProperty`, or use a function carrying
  `{ kind: 'struct', entries: [] }`. Affects SYRUP-ENC-13 vectors only.
- **E18 calls the `struct` helper with an ill-typed argument**, which the
  contract prose puts outside the contract. Build the value as an object
  literal instead.
- **SYRUP-STREAM-2** does not say whether an empty result must be a new array
  on each call.
- **SYRUP-ERR-3 / SYRUP-DEC-1:** the `LIMIT_SIZE` offset `s + M` can exceed
  `Number.MAX_SAFE_INTEGER` on a long stream when M is near it. Cap M lower or
  bound the offset.
- **SYRUP-ERR-1, SyrupStreamDecoder:** unpinned whether `name`, `code`,
  `offset` are own enumerable properties, and whether `pending` is an own
  property or a prototype getter.
- **SYRUP-ENC-7** defines well-formedness by `String.prototype.isWellFormed`,
  which the `es2023` lib in tsconfig does not type. Define it by surrogate
  pairing instead.
- **Contract "Resources":** reordering a struct re-copies its whole content,
  values included, once per enclosing reordered level; the prose mentions keys
  only. The stated overall bound still holds.
- **M-table trigger indices for LIMIT_SIZE** depend on whether DEC-1 or DEC-2
  raised it; state the trigger per vector (M55–M60, P17, P22, P23).
