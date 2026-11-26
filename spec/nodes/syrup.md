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
buffer, one decodes a prefix, and one is incremental, for a stream, and hands
each value to a callback as soon as it is complete. Every resource a remote
peer can drive, and the size of every encoding, is capped by an explicit
limit.

## Contract

```ts
// ---------- Values ----------

/** A Syrup value. The JS type alone identifies the Syrup type:
 *  boolean    -> Syrup boolean   (t / f)
 *  bigint     -> Syrup integer   (any size)
 *  number     -> Syrup float64   (every JS number, including NaN, ±Infinity, -0)
 *  string     -> Syrup string    (encode rejects ill-formed strings: SYRUP-ENC-7)
 *  symbol     -> Syrup symbol    (the registered symbol Symbol.for(name);
 *                                 encode rejects any other symbol: SYRUP-ENC-13)
 *  Uint8Array -> Syrup byte array
 *  SyrupList / SyrupStruct / SyrupRecord as below. */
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
  // encode only
  | 'INVALID_VALUE'
  | 'LONE_SURROGATE'
  // both
  | 'DUPLICATE_KEY'
  | 'LIMIT_DEPTH'
  | 'LIMIT_SIZE';

export declare class SyrupError extends Error {
  /** A property of SyrupError.prototype, not of instances (SYRUP-ERR-5). */
  readonly name: 'SyrupError';
  /** Own, enumerable, read-only (SYRUP-ERR-5). */
  readonly code: SyrupErrorCode;
  /** Own, enumerable, read-only, present even when undefined (SYRUP-ERR-5).
   *  Decode errors: absolute byte index (SYRUP-ERR-3). Encode errors: undefined. */
  readonly offset: number | undefined;
  constructor(code: SyrupErrorCode, message: string, offset?: number);
}

// ---------- Options ----------

export interface DecodeOptions {
  /** Max number of simultaneously open containers. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Max digits in one decimal run (integer or length prefix). Integer 1..100000. Default 1024. */
  readonly maxIntegerDigits?: number;
  /** Max encoded size in bytes of one top-level value. Integer 1..2^52. Default 268435456 (256 MiB). */
  readonly maxValueBytes?: number;
}

export interface EncodeOptions {
  /** Max number of nested containers. Integer 0..1000. Default 128. */
  readonly maxDepth?: number;
  /** Max length in bytes of the encoding. Integer 1..2^52. Default 268435456 (256 MiB). */
  readonly maxOutputBytes?: number;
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
  /** Feeds the next chunk. Calls onValue once per value it completes, in stream
   *  order, before returning or throwing (SYRUP-STREAM-2, SYRUP-STREAM-3). */
  push(chunk: Uint8Array): void;
  /** Bytes received but not yet delivered as part of a value (SYRUP-STREAM-5). */
  readonly pending: number;
}

export declare function createStreamDecoder(
  onValue: (value: SyrupValue) => void,
  options?: DecodeOptions,
): SyrupStreamDecoder;

// ---------- Helpers ----------

/** Unsigned lexicographic byte order; a proper prefix sorts first. Returns exactly -1, 0 or 1. */
export declare function compareBytes(a: Uint8Array, b: Uint8Array): -1 | 0 | 1;

/** Returns Symbol.for(name). */
export declare function symbol(name: string): symbol;
export declare function struct(entries: readonly SyrupStructEntry[]): SyrupStruct;
export declare function record(label: SyrupValue, fields?: readonly SyrupValue[]): SyrupRecord;

export declare function isSymbol(value: SyrupValue, name?: string): value is symbol;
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
  is not part of the contract. Besides that:
  - an invalid options argument throws `RangeError`, and options are
    validated before any other argument is examined (SYRUP-OPT-2);
  - a `bytes` or `chunk` argument that is not a `Uint8Array`, or an `onValue`
    argument that is not a function, throws `TypeError` (SYRUP-OPT-3);
  - a `push` made while another `push` on the same decoder is running (from
    inside its `onValue`) throws `TypeError` (SYRUP-STREAM-8);
  - neither `TypeError` applies to a failed stream decoder, which throws its
    stored error instead (SYRUP-STREAM-3);
  - whatever `onValue` throws propagates out of `push` unchanged
    (SYRUP-STREAM-7).

  Nothing else is thrown. In particular, a stack overflow (`RangeError:
  Maximum call stack size exceeded`) never escapes for any input allowed by
  the limits (SYRUP-LIM-5), and `encode` never fails by running out of memory
  for its output, because the output is capped by `maxOutputBytes`
  (SYRUP-ENC-17). The messages of `RangeError` and `TypeError` are not part of
  the contract either.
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
  - `Uint8Array`s whose `ArrayBuffer` is detached, or whose buffer is a
    `SharedArrayBuffer`;
  - an object that passes `instanceof Uint8Array` without being a genuine
    `Uint8Array` (for example `Object.create(Uint8Array.prototype)`, or an
    `Int8Array` whose prototype was set to `Uint8Array.prototype`), and a
    `Uint8Array` whose `buffer`, `byteOffset`, `byteLength` or `length` is
    shadowed by an own property or by an accessor of a subclass. Overridden
    *methods* are inside the contract (SYRUP-OPT-4);
  - calling `push`, or reading `pending`, on any receiver other than the
    decoder object that `createStreamDecoder` returned (for example
    `const { push } = d; push(chunk)`); properties a caller adds to a decoder
    object or its prototype; and whether they are frozen or extensible;
  - a stream decoder once its total input |S| exceeds 2^52 − 1 bytes, where
    an offset could exceed `Number.MAX_SAFE_INTEGER` (SYRUP-ERR-3);
  - own properties an engine adds to an error (V8's non-enumerable `stack`).

  The rule above ("nothing else is thrown") applies to everything else.
- **Incomplete input.** `decodePrefix` reports input that is valid so far but
  unfinished by *returning* `{ status: 'incomplete' }`, never by throwing.
  `decode` reports the same situation by throwing `TRUNCATED`. Each result
  object `decodePrefix` returns is frozen, has prototype `Object.prototype`,
  and has exactly the own enumerable properties shown in its type
  (SYRUP-PREFIX-1, SYRUP-PREFIX-2).
- **Views.** A `bytes` or `chunk` argument, and a `Uint8Array` inside a value
  given to `encode`, means exactly the bytes in the view, from `byteOffset`
  for `byteLength` bytes. No method of such an array is called, and its
  `constructor` and `Symbol.species` are never consulted, so a `Buffer`, or a
  subclass that overrides `subarray`, `slice`, `set` or any other method,
  behaves exactly like a plain `Uint8Array` with the same bytes
  (SYRUP-OPT-4). Offsets are relative to the start of the view (SYRUP-ERR-3).
- **Mutation and aliasing.** No function mutates its arguments. Each
  `Uint8Array` returned by `encode` or found in a decoded value is a plain
  `Uint8Array`, never a `Buffer` or other subclass, whatever the class of the
  input. It owns its `ArrayBuffer` exclusively (`byteOffset === 0` and
  `byteLength === buffer.byteLength`) and shares no memory with any input.
  Every container a decoder produces (list, struct, record and their inner
  arrays) is frozen (SYRUP-TYPE-3).
- **Helpers.** Dependants may rely on these facts (SYRUP-HELP-2 to
  SYRUP-HELP-4):
  - `symbol(name)` is `Symbol.for(name)`, for every string `name`.
  - `struct(entries)` returns a new frozen struct. Its `entries` is a new
    frozen array of new frozen pairs `[e[0], e[1]]`, one per given entry `e`,
    in the given order. It neither sorts nor rejects duplicate keys, and it
    keeps every key and value by identity (it does not copy or freeze them).
  - `record(label, fields)` returns a new frozen record. It keeps `label` by
    identity. Its `fields` is a new frozen array holding the given elements by
    identity, in order, so mutating the caller's array afterwards has no
    effect. An omitted or `undefined` `fields` gives a new empty frozen array.
  - The objects `struct` and `record` return have prototype
    `Object.prototype`, and their inner arrays `Array.prototype`.
  - No helper validates. A `SyrupValue` may contain ill-formed strings or
    symbol names (lone surrogates), symbols that are not registered, duplicate
    struct keys, or containers nested deeper than any limit. Such values are
    `SyrupValue`s, inside the contract of every function that takes one; only
    `encode` rejects them (SYRUP-ENC-7, SYRUP-ENC-12 to SYRUP-ENC-14).
- **Stream decoder.** `push` calls `onValue` synchronously, once per completed
  value, in stream order, as a plain function with exactly one argument and
  `this` undefined; the return value is ignored (SYRUP-STREAM-2). A `push` that
  meets a fault first delivers every value completed before it and then throws,
  in the same call; no failure is deferred to a later call except when an
  `onValue` call throws (SYRUP-STREAM-3, SYRUP-STREAM-7). The sequence of
  `onValue` calls and the error are the same however the stream is split into
  chunks (SYRUP-STREAM-9). `push` and `pending` live on the decoder's
  prototype; `pending` is a getter (SYRUP-STREAM-10).
- **Errors.** `name` is inherited from `SyrupError.prototype`; `code` and
  `offset` are own, enumerable, read-only data properties, so
  `Object.keys(e)` is `['code', 'offset']` (SYRUP-ERR-5).
- **Resources.** This is the bound NQ-1 is measured against.
  - Let n be the number of bytes examined, for `decode` and `decodePrefix`.
    For `encode`, n is the final value of the running output count of
    SYRUP-ENC-17: the length of the encoding when `encode` succeeds, and the
    count reached when it throws, which for `LIMIT_SIZE` is at most
    `maxOutputBytes` plus the length of the one scalar being counted.
  - One key comparison costs O(length of the shorter key).
  - Encoding a struct with k entries costs O(n log k) in its encoded size n
    (sorting its encoded keys). A byte nested inside several struct levels
    may be compared and copied once per enclosing struct level, whether it
    lies in a key or in a value. So `encode` costs
    O(n · min(depth, maxDepth) · log n) in the worst case, where depth is the
    value's container depth. For fixed options this is O(n log n). Because the
    count stops at `maxOutputBytes`, `encode` never walks more than
    `maxOutputBytes` + 1 values, and never allocates output memory beyond
    O(`maxOutputBytes`), whatever the value's shape. A value whose subvalues
    are shared, and whose encoding is exponentially larger than the value, is
    included. Measuring a scalar costs O(its encoded length): for a string,
    O(its length).
  - Decoding compares each key with at most two neighbours, and a byte nested
    inside keys at several struct levels takes part in one comparison per
    level. So decoding costs O(n · min(depth, maxDepth)) time in the worst
    case, which is O(n) for fixed options. `decodePrefix` costs O(bytes
    examined), never O(`bytes.length`).
  - A stream decoder costs O(|S| + number of `push` calls) over its whole
    lifetime, whatever the chunking, where |S| is the total bytes accepted.
    Time spent inside `onValue` is not counted. During one `push`, transient
    memory is O(`pending` + `chunk.byteLength`); the bytes-examined measure
    applies to `decode` and `decodePrefix` only. Between calls, a decoder
    that has not failed holds O(`pending`) bytes, and a failed decoder holds
    O(1) bytes besides its stored error (SYRUP-STREAM-6). Delivered values
    are outputs and are not counted.
  - Memory is otherwise O(n) in the same terms. A decoder never allocates a
    payload ahead of its bytes arriving (SYRUP-LIM-3).
  - There is one stated exception to all of the above: converting a single
    d-digit integer between decimal and `bigint` costs whatever the platform's
    `BigInt` conversion costs. When decoding, d ≤ `maxIntegerDigits`.
  - Recursion depth is bounded by `maxDepth` (NQ-2).
  - *How checks measure memory.* A memory bound is checked as the growth of
    `process.memoryUsage().arrayBuffers` from before the instances are built
    to after, each reading taken after forced garbage collection (enable it
    with `v8.setFlagsFromString('--expose-gc')`, obtain `gc` with
    `vm.runInNewContext('gc')`, and call it at least three times with
    `await new Promise((r) => setImmediate(r))` in between). At least 10
    instances are kept alive until the second reading, and the threshold lies
    far above the bound (at least 8 × it) and no higher than what the faulty
    behaviour would retain. Table R gives the cases.
  - *How checks measure time.* A scaling check must give the same verdict
    when several test suites run concurrently on the same machine. It times
    each size after a warm-up run, takes the minimum of at least 5 runs per
    size, compares n with 8n against the NQ-1 ratio, and repeats a failing
    comparison (at least 3 times) before reporting a failure. A check that
    can count operations instead (for example `onValue` calls) prefers that.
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
  - symbol → `symbol`, the registered symbol `Symbol.for(name)`
    (SYRUP-DEC-7);
  - list → JS array;
  - struct → `SyrupStruct`;
  - record → `SyrupRecord`.
  A decoded integer is never a `number`, and a decoded float64 is never a
  `bigint`.
- **SYRUP-TYPE-2** Each decoded struct or record object has exactly the
  following own enumerable properties, created in the order listed (so
  `Object.keys` returns them in that order), and prototype. The same holds for
  the objects returned by `struct` and `record`:
  - struct: `kind`, `entries`; prototype `Object.prototype`.
  - record: `kind`, `label`, `fields`; prototype `Object.prototype`.
  - list, `entries`, each entry pair and `fields`: plain arrays with prototype
    `Array.prototype` and no holes. Each entry pair has length 2.
  - byte array: prototype `Uint8Array.prototype`, whatever the class of the
    input (a `Buffer` or other subclass included).
  A decoded symbol is a primitive and has no properties of its own.
- **SYRUP-TYPE-3** Every decoded struct and record object, every decoded
  list, `entries` array, entry pair and `fields` array, and every object
  returned by `struct` and `record` (including their inner arrays) satisfies
  `Object.isFrozen`. Decoded `Uint8Array`s are not frozen.
- **SYRUP-TYPE-4** A decoded `Uint8Array` shares no memory with the input
  buffer or chunk, whatever the input's class. It satisfies `byteOffset === 0`
  and `byteLength === buffer.byteLength`. Mutating the input after decoding
  does not change any decoded value.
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
- **SYRUP-ENC-6** A registered `symbol` (one for which `Symbol.keyFor` returns
  a string, its *name*) encodes like a string of its name, with `'` (0x27) in
  place of `"`. The empty name and names beginning with `@@` are encoded like
  any other.
- **SYRUP-ENC-7** A `string`, or a symbol's name, that is not well-formed
  Unicode throws `LONE_SURROGATE`. A string is well-formed iff every UTF-16
  code unit in 0xD800–0xDBFF is immediately followed by one in 0xDC00–0xDFFF,
  and every code unit in 0xDC00–0xDFFF is immediately preceded by one in
  0xD800–0xDBFF. (This is what `String.prototype.isWellFormed` tests.)
- **SYRUP-ENC-8** A `Uint8Array`, including a `Buffer` or any other
  `instanceof Uint8Array`, encodes as the decimal `byteLength`, then `:`
  (0x3a), then exactly the bytes in the view, from `byteOffset` through
  `byteOffset + byteLength - 1` (SYRUP-OPT-4).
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
  5. `typeof` is `symbol` → symbol, valid only if `Symbol.keyFor(v)` is a
     string (the symbol is registered), which is its name;
  6. `instanceof Uint8Array`;
  7. `Array.isArray` → list;
  8. an object whose `kind === 'struct'` → struct, valid only if
     `entries` satisfies `Array.isArray` and every element `entries[i]`
     (0 ≤ i < `entries.length`) satisfies `Array.isArray` with
     `length === 2`;
  9. an object whose `kind === 'record'` → record, valid only if
     `fields` satisfies `Array.isArray` (`label` is validated as a value when
     it is walked).
  Here "an object" means `typeof v === 'object' && v !== null`, so a function
  never reaches branches 8 and 9. The recognised kinds are exactly the
  strings `'struct'` and `'record'`, compared with `===`. `kind`, `entries`,
  `label`, `fields`, `length` and array elements are read by ordinary property
  access, so inherited properties count. List elements are `v[i]` for
  0 ≤ i < `v.length`, an entry's key is `pair[0]` and its value `pair[1]`.
  Because the branches are tried in order, a `Uint8Array` or an array is never
  treated as a struct or record, whatever its `kind`. Any other object (a
  `Map`, a boxed primitive, a typed array other than `Uint8Array`, a
  `DataView`, an object with an inherited `kind`, …) that has a recognised
  `kind` and passes the validity condition *is* encoded as that type.
  Anything else throws `INVALID_VALUE`, as does a branch-5, 8 or 9 value that
  fails its validity condition. That includes `undefined`, `null`, every
  function (whatever its properties), a symbol that is not registered (such
  as `Symbol('x')`, and the well-known symbols such as `Symbol.iterator`), a
  boxed symbol (`Object(Symbol.for('a'))`), every object whose `kind` is
  `'symbol'` (a Syrup symbol is only ever a JS symbol), and, when they have no
  recognised `kind`, a boxed primitive, a plain object, a `Map`, an
  `Int8Array`, a `Uint8ClampedArray` and a `DataView`. An array hole reads as
  `undefined` and so throws `INVALID_VALUE`.
- **SYRUP-ENC-14** The children of a list are its elements, of a struct its
  keys and values, and of a record its label and fields. The container depth
  of a value is the number of lists, structs and records on the path of
  children from the top-level value to it, counting itself if it is a
  container. `encode` throws `LIMIT_DEPTH` if any container
  has depth greater than `maxDepth`. With `maxDepth: 0`, no container can be
  encoded. A cyclic value never loops or overflows the stack: unless the walk
  of SYRUP-ENC-15 meets another fault first (including `LIMIT_SIZE`), it
  throws `LIMIT_DEPTH`.
- **SYRUP-ENC-15** If a value has several faults, `encode` reports the first
  one met in a depth-first, left-to-right walk of the input as given. On
  reaching a value, the walk does, in this order:
  1. its branch and validity condition (SYRUP-ENC-13). For a struct this
     covers the whole `entries` array: every element must be a 2-element
     array before any key is walked. Failure → `INVALID_VALUE`;
  2. for a container, the depth check (SYRUP-ENC-14) → `LIMIT_DEPTH`;
  3. for a string or symbol, the well-formedness check (SYRUP-ENC-7) →
     `LONE_SURROGATE`;
  4. the output count (SYRUP-ENC-17) → `LIMIT_SIZE`;
  5. for a container, its children are walked: a list's elements in index
     order; a record's label, then its fields in order; a struct's entries in
     `entries` order, key before value;
  6. for a struct, once all its children have been walked without error and
     before anything after the struct is walked, the duplicate check
     (SYRUP-ENC-12) → `DUPLICATE_KEY`.
  So `{ kind: 'struct', entries: [["a", "\uD800"], [1n]] }` throws
  `INVALID_VALUE`, not `LONE_SURROGATE`, `[{ kind: 'struct' }]` with
  `maxDepth: 1` throws `INVALID_VALUE`, not `LIMIT_DEPTH`, and
  `[1n, undefined]` with `maxOutputBytes: 3` throws `LIMIT_SIZE`, while
  `[undefined, 1n]` with the same option throws `INVALID_VALUE`.
- **SYRUP-ENC-16** `encode` returns a new plain `Uint8Array`, as in
  SYRUP-TYPE-4.
- **SYRUP-ENC-17** **Output limit.** Let L be `maxOutputBytes`. The walk of
  SYRUP-ENC-15 keeps a running count that starts at 0. At step 4 for each
  value reached, it adds the value's own bytes: for a boolean, `bigint`,
  `number`, string, symbol or `Uint8Array`, the length of its whole encoding
  (SYRUP-ENC-1 to SYRUP-ENC-8), length prefix and type byte included; for a
  list, struct or record, 2 (its opening and closing bytes). As soon as the
  count exceeds L, `encode` throws `LIMIT_SIZE` (with `offset` undefined) and
  walks nothing more. A value reached several times, because it is shared or
  through a cycle, adds its bytes each time. When the walk completes, the
  count equals the length of the encoding, so `encode` succeeds iff the
  encoding is at most L bytes long; an encoding of exactly L bytes succeeds.
  Every value reached adds at least 1, so `encode` reaches at most L + 1
  values, and it allocates no output beyond O(L) before it throws
  (Resources). For example, after
  `let v: SyrupValue = true; for (let i = 0; i < 60; i++) v = [v, v];`,
  `encode(v)` throws `LIMIT_SIZE` (its encoding would be 3 · 2^60 − 2 bytes).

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
  throws it from the `push` that accepts byte `s + M − 1`.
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
  symbol with decoded name `n` becomes `Symbol.for(n)`, for every well-formed
  name, including the empty name and names beginning with `@@`. So `10'@@iterator`
  decodes to `Symbol.for('@@iterator')`, which is not the well-known
  `Symbol.iterator`.
- **SYRUP-DEC-8** **Float64.** After `D` at index `p` and the SYRUP-DEC-2
  check, bytes `p+1` to `p+8` are read as a big-endian IEEE 754 binary64
  value. If those 8 bytes encode a NaN (exponent bits all ones, mantissa not
  zero) and are not exactly `7f f8 00 00 00 00 00 00`, the decoder throws
  `NON_CANONICAL_NAN` with offset `p`. Every other bit pattern, including -0,
  ±Infinity and subnormals, decodes to the `number` with exactly those bits.
  Exactly one NaN pattern is accepted. Any difference in any bit, including
  the sign bit and the lowest mantissa bit, is rejected (vectors M21–M23,
  M63–M75).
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
  - every container, struct and record is a fresh frozen plain copy.
  (Symbols need no normalisation: `Symbol.for` returns the same symbol for
  the same name, and `deepStrictEqual` compares symbols by identity.)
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
- **SYRUP-PREFIX-4** `decodePrefix`'s result depends only on the bytes at
  indices < `consumed` when it returns `ok`. When it throws, it depends only
  on the bytes up to and including the *trigger index* T of the error: the
  index of the byte (or of the last byte of the payload) whose reading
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
  `offset`, and `decodePrefix(b.subarray(0, T))` does not throw. Its running
  time does not depend on `bytes.length − consumed`, or, when it throws, on
  `bytes.length − T`. Tables M and P give T for every throwing row.

### Stream decoder

- **SYRUP-STREAM-1** `createStreamDecoder(onValue, options)` returns a new
  decoder. A `push` call *accepts* its chunk when it gets past the checks of
  SYRUP-STREAM-3 (not failed), SYRUP-STREAM-8 (not re-entrant) and
  SYRUP-OPT-3 (a `Uint8Array`). The decoder's input S is the concatenation of
  the accepted chunks, in call order, each with the bytes it had when `push`
  was called (SYRUP-STREAM-4). The values of S are v₁, v₂, …, the values that
  repeated `decodePrefix` would produce: v₁ from S starting at 0, v₂ starting
  at v₁'s end e₁, and so on. Each value's `s` is its absolute start index in
  S, and each value's limits (`M`, `D`, `K`) apply afresh from its own `s`. S
  has a *fault* when `decodePrefix`, applied to S from the end of the last
  complete value, would throw. The fault is that error with its `offset` made
  absolute in S, and its trigger index T (SYRUP-PREFIX-4), also absolute. By
  SYRUP-DEC-15, whether a fault exists depends only on whether S has a byte
  at index T, and its code and offset never change as S grows.
- **SYRUP-STREAM-2** **Delivery.** `push(chunk)` behaves exactly as follows.
  After the checks, it appends the chunk to S. Then it repeats: if the next
  undelivered value of S is complete in S, it delivers it, by calling
  `onValue` with it; otherwise, if S has a fault, it fails (SYRUP-STREAM-3);
  otherwise it returns `undefined`. Each delivery is the call
  `onValue(v)` as a plain function: exactly one argument and `this`
  undefined, as in `Reflect.apply(onValue, undefined, [v])`. Its return value
  is ignored. A value counts as delivered when `onValue` is called with it,
  and no value is delivered twice. So when every `onValue` call returns, a
  `push` that returns has delivered every complete value of S, and a push of
  an empty chunk delivers nothing (except after SYRUP-STREAM-7). Delivered
  values are frozen as in SYRUP-TYPE-3.
- **SYRUP-STREAM-3** **Failure.** When `push` fails, it throws the fault as a
  new `SyrupError`, with the code and absolute offset of SYRUP-STREAM-1, in
  the same call that delivered the values before it. Since every value
  delivered first lies entirely before T, the failing push is the one that
  accepts the byte at index T, unless an `onValue` exception kept that push
  from reaching the fault (SYRUP-STREAM-7). After that, the decoder is
  *failed*: every later `push` throws the identical error object (`===`)
  first, whatever its argument, without examining it, and never calls
  `onValue`. This includes an argument that is not a `Uint8Array`, which gets
  the stored error, not `TypeError`. On a decoder that has not failed, a
  `push` whose argument is not a `Uint8Array` throws `TypeError`
  (SYRUP-OPT-3). It does not fail the decoder, accepts nothing, and leaves
  `pending` and all decoder state unchanged, so later pushes behave as if that
  call had not been made.
- **SYRUP-STREAM-4** `push` behaves as if it copied the chunk's bytes when it
  was called, and keeps no reference to `chunk`. Mutating a chunk after
  `push` returns, or from inside an `onValue` call made by that same `push`,
  does not affect the decoder or any value it delivers.
- **SYRUP-STREAM-5** `pending` is |S| − E, where E is the end index of the
  last delivered value (0 if none). It is 0 before any `push`. It changes in
  two ways only: when a `push` accepts a chunk, |S| grows by the chunk's
  length at once, before any delivery; and just before each `onValue` call,
  E becomes the end of the value being delivered. So:
  - during an `onValue` call, `pending` counts the bytes after the value being
    delivered, including the rest of the current chunk;
  - after a `push` that returns, it is the length of the unfinished value
    buffered;
  - a `push` that throws `TypeError` or rethrows a stored error leaves it
    unchanged;
  - after the failing `push`, it counts the bytes of the faulty value and
    everything after it in S, and it never changes again.
  On a decoder that has not failed, `pending > 0` means that bytes are
  buffered: an unfinished value, or values that an `onValue` exception left
  undelivered (SYRUP-STREAM-7). A caller closing the stream treats that case
  as truncation; after an `onValue` exception it can first `push` an empty
  chunk to deliver the rest.
- **SYRUP-STREAM-6** **Resources.** The total time of all `push` calls on one
  decoder, not counting time inside `onValue`, is O(|S| + number of calls)
  for fixed options, whatever the chunking: feeding S one byte per call costs
  O(|S|). After a `push` that returns, `pending` ≤ M − 1. A decoder that has
  not failed holds O(`pending`) bytes of buffer memory between calls. A failed
  decoder holds O(1) bytes besides its stored error, however large `pending`
  is: after the failing `push` it retains no buffer proportional to S, to the
  failing chunk or to `pending`. Checks measure this as the Resources prose
  says (table R).
- **SYRUP-STREAM-7** **`onValue` throws.** If an `onValue` call throws, `push`
  propagates the thrown value unchanged (the same object, whatever it is,
  including a `SyrupError`) and does nothing more. The value passed to that
  call counts as delivered and is never delivered again. The decoder is not
  failed and stays usable. The bytes of S after that value, the rest of the
  current chunk included, stay in S, undelivered and possibly not yet
  examined. The next `push` that accepts a chunk (an empty chunk is enough)
  continues from there as SYRUP-STREAM-2 says: it delivers the values those
  bytes complete, and throws a fault they contain. This is the only case in
  which a fault is thrown by a later `push` than the one that accepted byte
  T.
- **SYRUP-STREAM-8** **Re-entrancy.** While a `push` on a decoder is running
  (that is, from inside one of its `onValue` calls, directly or through other
  calls), a `push` on the same decoder throws `TypeError`. It accepts nothing,
  delivers nothing and changes no state: S, `pending` and whether the decoder
  is failed. This check comes after the failed check of SYRUP-STREAM-3 and
  before the argument check of SYRUP-OPT-3; a decoder cannot fail while one of
  its `onValue` calls is running. Reading `pending`, and using other decoders,
  is allowed inside `onValue`.
- **SYRUP-STREAM-9** **Split independence.** Take any byte sequence B and
  any split of it into chunks (empty chunks allowed). Push the chunks in
  order to a fresh decoder with the same options, every argument a
  `Uint8Array` and every `onValue` call returning normally. Then, for every
  split:
  - the sequence of values passed to `onValue` is the same: the values of B
    that lie entirely before the fault's trigger index T if B has a fault,
    otherwise every complete value of B (equal as in SYRUP-DEC-17);
  - a `push` throws a `SyrupError` iff B has a fault, and the first such
    error has the same `code` and `offset`;
  - the value ending at index e is delivered by the `push` whose chunk holds
    byte e − 1, and the error is thrown by the `push` whose chunk holds byte
    T. That is the only way in which the split matters.
  For example, `tx` pushed as one chunk delivers `true` and then throws
  `UNEXPECTED_BYTE` @1 in that call (S5). Pushed as `t` then `x`, the first
  push delivers `true` and the second throws the same code and offset (S4).
- **SYRUP-STREAM-10** **Decoder object.** Each `createStreamDecoder` call
  returns a new object, sharing no state with any other decoder. It has no own
  enumerable properties (`Object.keys(d)` is `[]`), and neither `push` nor
  `pending` is an own property. Its prototype provides `push` as a method and
  `pending` as an accessor property with a getter and no setter.

### Limits and options

- **SYRUP-LIM-1** The decode defaults are `maxDepth` 128, `maxIntegerDigits`
  1024 and `maxValueBytes` 268435456 (256 MiB). The encode defaults are
  `maxDepth` 128 and `maxOutputBytes` 268435456 (256 MiB).
- **SYRUP-LIM-2** A value whose encoding is exactly M bytes long decodes
  successfully. The first byte at relative index M, or a payload extending
  past it, throws `LIMIT_SIZE` with offset `s + M` (SYRUP-DEC-1,
  SYRUP-DEC-2).
- **SYRUP-LIM-3** Payload buffers are never allocated ahead of the bytes
  arriving. The memory a decoder holds for an incomplete value is O(bytes of
  it received so far), whatever length L any prefix declares. A length beyond
  the limit throws `LIMIT_SIZE` before any payload is buffered (SYRUP-DEC-2).
  For example, with `maxValueBytes: 2 ** 52`, the 16-byte input
  `999999999999999:` (L = 10^15 − 1, so e − s = 10^15 + 15 ≤ M) makes
  `decodePrefix` return `incomplete`, makes `decode` throw `TRUNCATED` at
  offset 16, and leaves a stream decoder with `pending` 16, and none of them
  throws anything else (no `RangeError` from an attempted allocation). The
  same holds with the default limit for a declared length just under it
  (table R, R2).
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
  validate options before doing anything else, and in particular before
  examining any other argument (`bytes`, `onValue` or the value). An options
  argument is valid iff it is `undefined` or
  `typeof options === 'object' && options !== null`. Arrays and boxed
  primitives qualify. Anything else, including `null`, `5`, a string and a
  function, throws `RangeError`. Each option is read from a valid options
  object by ordinary property access, so inherited properties count. A
  property value that is not `undefined`, but is not a `number` for which
  `Number.isInteger` is true and which lies in its documented range, throws
  `RangeError`. The ranges are:
  - `maxDepth` 0–1000;
  - `maxIntegerDigits` 1–100000;
  - `maxValueBytes` 1–2^52 (4503599627370496);
  - `maxOutputBytes` 1–2^52.
  `-0` is accepted and means 0 where 0 is in range (`maxDepth`). A `bigint`,
  a numeric string, `NaN` and ±`Infinity` are rejected. Unknown properties
  are ignored. The decoders read only `maxDepth`, `maxIntegerDigits` and
  `maxValueBytes`, so they ignore `maxOutputBytes` whatever its value; `encode`
  reads only `maxDepth` and `maxOutputBytes`, so it ignores `maxIntegerDigits`
  and `maxValueBytes` whatever their values. `createStreamDecoder` validates
  and reads its options once, at creation, and throws there. Mutating an
  options object after the call that read it has no effect.
- **SYRUP-OPT-3** If the `bytes` or `chunk` argument is not `instanceof
  Uint8Array`, the call throws `TypeError` (after options validation). A
  `Buffer` or any other subclass is accepted. The exception is a failed stream
  decoder, which throws its stored error instead (SYRUP-STREAM-3). If the
  `onValue` argument of `createStreamDecoder` is not a function
  (`typeof onValue !== 'function'`), the call throws `TypeError`, after
  options validation.
- **SYRUP-OPT-4** **Views.** A `Uint8Array` argument (`bytes`, `chunk`, or one
  inside a value given to `encode`) is used only through its bytes, as given
  by its `buffer`, `byteOffset` and `byteLength`. No method of it is called,
  and its `constructor` and `Symbol.species` are never consulted. So a
  `Buffer`, or an instance of a subclass that overrides `subarray`, `slice`,
  `set` or any other method, gives exactly the result a plain `Uint8Array`
  with the same bytes would give, and every byte array in that result is a
  plain `Uint8Array` (SYRUP-TYPE-2, SYRUP-TYPE-4).

### Errors

- **SYRUP-ERR-1** `SyrupError` is a subclass of `Error`. Its `name` is
  `'SyrupError'`. Its `code`, `message` and `offset` are exactly the
  constructor arguments, for a message of any length, including `''`. Its
  `offset` is `undefined` when that argument is omitted or `undefined`.
- **SYRUP-ERR-2** Each decoding failure throws exactly the code named in
  SYRUP-DEC-1 to SYRUP-DEC-16. When an input has several faults, the reported
  one is the first the algorithm meets reading left to right; at a single byte,
  checks run in the order listed.
- **SYRUP-ERR-3** A decoding error's `offset` is the index named for it in the
  requirement that raises it. That index is relative to the start of `bytes`
  (index 0 is the view's first byte, at its `byteOffset`) for `decode` and
  `decodePrefix`, and absolute in S for a stream decoder. It is always a
  non-negative integer `number` no greater than `Number.MAX_SAFE_INTEGER`.
  `LIMIT_SIZE`'s offset `s + M` may be ≥ the number of bytes available.
  Because M ≤ 2^52, this holds for every stream with |S| ≤ 2^52 − 1. Longer
  streams are outside the contract.
- **SYRUP-ERR-4** Encoding errors (`INVALID_VALUE`, `LONE_SURROGATE`,
  `DUPLICATE_KEY`, `LIMIT_DEPTH` and `LIMIT_SIZE`) have `offset === undefined`.
- **SYRUP-ERR-5** **Property layout.** Every `SyrupError`, whether built by a
  caller or thrown by this unit, has:
  - no own `name`. `SyrupError.prototype` has an own data property `name`
    with value `'SyrupError'`, `writable: true`, `enumerable: false` and
    `configurable: true`, as the built-in error prototypes do;
  - an own data property `message`, `writable: true`, `enumerable: false`,
    `configurable: true`, as the `Error` constructor creates it;
  - own data properties `code`, then `offset`, each `writable: false`,
    `enumerable: true` and `configurable: false`. `offset` exists even when
    its value is `undefined`;
  - no own `cause`.
  So `Object.keys(e)` is `['code', 'offset']`, and
  `JSON.stringify(new SyrupError('TRUNCATED', 'm', 3))` is
  `'{"code":"TRUNCATED","offset":3}'`.
  `Object.getPrototypeOf(SyrupError.prototype)` is `Error.prototype`.

### Helpers

- **SYRUP-HELP-1** `compareBytes(a, b)` compares the views' bytes as unsigned
  octets, position by position. At the first difference, it returns -1 if `a`'s
  byte is smaller and 1 if it is larger. If one view is a proper prefix of the
  other, the shorter returns -1 (and the longer 1). If the views are equal, it
  returns 0. Only the bytes within each view's `byteOffset`/`byteLength` are
  considered.
- **SYRUP-HELP-2** `symbol(name)` returns `Symbol.for(name)`. It does not
  validate `name`: a name with a lone surrogate gives the registered symbol
  for that name, which `encode` rejects.
- **SYRUP-HELP-3** `struct(entries)` returns a new frozen object with
  prototype `Object.prototype` and exactly the own enumerable properties
  `kind` (`'struct'`) and `entries`. Its `entries` is a new frozen array of
  new frozen 2-element arrays `[e[0], e[1]]`, one per given entry `e`, in the
  given order. All of these arrays have prototype `Array.prototype`. It
  neither sorts nor checks for duplicates, and keeps each key and value by
  identity.
- **SYRUP-HELP-4** `record(label, fields)` returns a new frozen object with
  prototype `Object.prototype` and exactly the own enumerable properties
  `kind` (`'record'`), `label` and `fields`. `label` is the given label
  itself. Its `fields` is a new frozen array copy of `fields`, holding the
  same elements by identity, with prototype `Array.prototype`. When `fields`
  is omitted or `undefined`, it is a new empty frozen array.
- **SYRUP-HELP-5** For every `SyrupValue` `v`: `isList(v)` is
  `Array.isArray(v)`. `isSymbol(v)` is `typeof v === 'symbol'`, whether or not
  the symbol is registered. `isSymbol(v, name)` with a string `name` also
  requires `Symbol.keyFor(v) === name`, so it is false for every symbol that
  is not registered, including the well-known ones. `isSymbol(v, undefined)`
  behaves exactly as if `name` were omitted. `isStruct(v)` and `isRecord(v)`
  return true iff `typeof v === 'object'`, `v` is not an array and not
  `instanceof Uint8Array`, and `v.kind` is `'struct'` or `'record'`
  respectively. None of these validates nested contents. Arguments that are
  not `SyrupValue`s are outside the contract (see the Contract prose).

## Vectors

Notation for the value column:
- TS expressions using this contract's `symbol`, `struct` and `record`.
  `symbol('a')` is the same value as `Symbol.for('a')`;
- `hex('…')`: a test-side helper that returns a plain `Uint8Array` from hex
  digits;
- `ascii('…')`: a test-side helper that returns a plain `Uint8Array` holding
  the ASCII bytes of its argument;
- `NaNp`: the `number` read from bytes `7ff8000000000001` (a NaN with a
  payload), e.g. `new DataView(hex('7ff8000000000001').buffer).getFloat64(0)`.

Byte columns are hex, and an ASCII rendering is given where it helps. Every
vector is self-contained: all bytes and values are written out in this node,
and no vector needs a file or anything else outside it. Upstream names below
only record provenance. Every byte string in tables V and E was cross-checked
with the reference Python encoder (`ocapn-test-suite/contrib/syrup.py`),
except E3 and E4: that encoder keeps a NaN's payload, and canonicalising it is
our rule (D5). Every
expected code, offset and trigger index in tables M, P and S was checked
against a direct transcription of SYRUP-DEC-1 to SYRUP-DEC-16 and
SYRUP-STREAM-1 to SYRUP-STREAM-9.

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
| V54 | `3327404061` | `3'@@a` | `symbol("@@a")` (a name beginning with `@@` is an ordinary name here) |
| V55 | `31302740406974657261746f72` | `10'@@iterator` | `symbol("@@iterator")`, which is not `Symbol.iterator` |
| V56 | `7b3127613127627d` | `{1'a1'b}` | `struct([[symbol("a"), symbol("b")]])` |
| V57 | `5b3127613127615d` | `[1'a1'a]` | `[symbol("a"), symbol("a")]`; the two decoded elements are the same value (`===`) |

V42's entries are in canonical order. Note string < symbol < positive int <
negative int < bytes < record < float < list < `f` < `t` < struct, and the
length prefix sorts before content (V40, V41). V44 shows that +0 and -0 are
distinct keys. There is no row V53 in this table: V53 is the zoo below.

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

### E — encode-only (input not in canonical form, or not encodable)

Every `throws` row throws a `SyrupError` with `offset === undefined`
(SYRUP-ERR-4).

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
| E16 | `{ kind: 'symbol', name: 1 }`, `{ kind: 'struct', entries: [[1n]] }`, `{ kind: 'struct' }`, `{ kind: 'record', label: 1n }`, `{ kind: 'record', fields: [] }`, `{ kind: 'other' }` (each through `unknown`) | throws `INVALID_VALUE` |
| E17 | `[1n, , 2n]` (array hole, through `unknown`) | throws `INVALID_VALUE` |
| E18 | `{ kind: 'struct', entries: [["a", undefined], ["a", 1n]] }` (through `unknown`) | throws `INVALID_VALUE`, not `DUPLICATE_KEY` (SYRUP-ENC-15) |
| E19 | `[undefined, "\uD800"]` (through `unknown`) | throws `INVALID_VALUE` |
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
| E30 | `Object.assign(() => 1, { kind: 'struct', entries: [] })` (through `unknown`) | throws `INVALID_VALUE` (a function is never an object here) |
| E31 | `Object.assign(new Map(), { kind: 'struct', entries: [] })` (through `unknown`) | `7b7d` (`{}`) |
| E32 | `Object.create(struct([]))` (through `unknown`; `kind` and `entries` inherited) | `7b7d` |
| E33 | `Object.assign([1n], { kind: 'struct', entries: [] })` (through `unknown`) | `5b312b5d` (array branch first) |
| E34 | `Object.assign(hex('01'), { kind: 'record', label: 1n, fields: [] })` (through `unknown`) | `313a01` (`Uint8Array` branch first) |
| E35 | `Object.assign(new Number(1), { kind: 'record', label: 1n, fields: [] })` (through `unknown`) | `3c312b3e` (`<1+>`) |
| E36 | `{ kind: 'struct', entries: [ , ["a", 1n]] }` (hole in `entries`, through `unknown`) | throws `INVALID_VALUE` |
| E37 | `[struct([["a", 1n], ["a", 2n]]), undefined]` (through `unknown`) | throws `DUPLICATE_KEY` (checked when the struct's walk ends, before the next element) |
| E38 | `encode(record("\uD800", [[]]), { maxDepth: 1 })` | throws `LONE_SURROGATE` (label walked before fields) |
| E39 | `struct([[1n, "\uD800"], [1n, 2n]])` | throws `LONE_SURROGATE` (children before `DUPLICATE_KEY`) |
| E40 | `Symbol.iterator`, `Symbol.asyncIterator` | throws `INVALID_VALUE` (well-known symbols are not registered) |
| E41 | `Object(Symbol.for("a"))` (a boxed symbol, through `unknown`) | throws `INVALID_VALUE` |
| E42 | `{ kind: 'symbol', name: 'a' }` (through `unknown`) | throws `INVALID_VALUE` (`'symbol'` is not a recognised kind) |
| E43 | `[symbol("a"), Symbol("b")]`, `struct([[Symbol("k"), 1n]])`, `record(Symbol("op"))` | throws `INVALID_VALUE` (an unregistered symbol anywhere) |
| E44 | `Symbol("\uD800")` | throws `INVALID_VALUE` (not `LONE_SURROGATE`: it has no name) |
| E45 | `Object.assign(() => 1, { kind: 'record', label: 1n, fields: [] })` (through `unknown`) | throws `INVALID_VALUE` |
| E46 | `const s = { kind: 'struct', entries: [] as unknown[] }; s.entries.push([s, 1n], [1n]); encode(s)` (through `unknown`) | throws `INVALID_VALUE` (a cycle, but the `entries` shape fails first) |
| E47 | `const c: SyrupValue[] = ["\uD800"]; c.push(c); encode(c)` | throws `LONE_SURROGATE` (a cycle, but the first child fails first) |
| E48 | `const l: SyrupValue[] = []; l.push(l);` then `encode(l, { maxDepth: 1000 })`, and `encode(l, { maxOutputBytes: 10 })` | throws `LIMIT_DEPTH`, then throws `LIMIT_SIZE` (the sixth list would bring the count to 12) |
| E49 | `"퟿"`, and `symbol("퟿")` | `3322ed9fbf`, and `3327ed9fbf` |
| E50 | `""`, and `symbol("")` | `3322ee8080`, and `3327ee8080` |
| E51 | `"𐀀"`, and `symbol("𐀀")` | `3422f0908080`, and `3427f0908080` |
| E52 | `"􏿿"`, and `symbol("􏿿")` | `3422f48fbfbf`, and `3427f48fbfbf` |
| E53 | `"a퟿bc"`, and `symbol("a퟿bc")` | `392261ed9fbf62ee808063`, and `392761ed9fbf62ee808063` |
| E54 | `"￿"`, and `symbol("￿")` | `3322efbfbf`, and `3327efbfbf` |
| E55 | each of `"\uDC00\uDC00"`, `"\uDFFF"`, `"\uDBFF"`, `"\uD800\uDBFF"`, `"\uD800"`, `"\uD800퟿"`, `"\uDBFF􏰀"`, `"x\uDC00\uDC00y"`, both as a string and as `symbol(…)` of it | throws `LONE_SURROGATE` |
| E56 | `Object.create({ kind: 'record', label: 1n, fields: [2n] })` (through `unknown`) | `3c312b322b3e` (`<1+2+>`; all three inherited) |
| E57 | `Object.assign(Object.create({ label: 1n }), { kind: 'record', fields: [] })` (through `unknown`) | `3c312b3e` (`<1+>`; `label` inherited) |
| E58 | `Object.assign(Object.create({ fields: [3n] }), { kind: 'record', label: 1n })` (through `unknown`) | `3c312b332b3e` (`<1+3+>`; `fields` inherited) |
| E59 | `Object.assign(new Int8Array(1), { kind: 'struct', entries: [] })` (through `unknown`) | `7b7d` |
| E60 | `Object.assign(new DataView(new ArrayBuffer(1)), { kind: 'struct', entries: [] })` (through `unknown`) | `7b7d` |
| E61 | `Object.assign(new Uint8ClampedArray(1), { kind: 'record', label: 1n, fields: [] })` (through `unknown`) | `3c312b3e` |
| E62 | `{ kind: 'other', label: 1n, fields: [] }`, `{ label: 1n, fields: [2n] }`, `{ kind: 'Record', label: 1n, fields: [] }`, `Object.assign(new Map(), { label: 1n, fields: [] })`, `Object.assign(new Int8Array(1), { kind: 'symbol', name: 'a' })` (each through `unknown`) | throws `INVALID_VALUE` |
| E63 | `encode(true, { maxOutputBytes: 1 })` | `74` |
| E64 | `encode(1n, { maxOutputBytes: 1 })` | throws `LIMIT_SIZE` |
| E65 | `encode("aaaaaaaaaa", { maxOutputBytes: 13 })` | `31302261616161616161616161` (exactly 13 bytes) |
| E66 | `encode("aaaaaaaaaa", { maxOutputBytes: 12 })` | throws `LIMIT_SIZE` |
| E67 | `encode([], { maxOutputBytes: 2 })`, and `encode([], { maxOutputBytes: 1 })` | `5b5d`, and throws `LIMIT_SIZE` |
| E68 | `encode([1n, undefined], { maxOutputBytes: 3 })` (through `unknown`) | throws `LIMIT_SIZE` (the count reaches 4 at `1n`, before `undefined` is reached) |
| E69 | `encode([undefined, 1n], { maxOutputBytes: 3 })` (through `unknown`) | throws `INVALID_VALUE` |
| E70 | `encode(["\uD800"], { maxOutputBytes: 2 })` | throws `LONE_SURROGATE` (well-formedness before the count) |
| E71 | `encode([[]], { maxDepth: 1, maxOutputBytes: 3 })` | throws `LIMIT_DEPTH` (depth before the count) |
| E72 | `encode(struct([["a", 1n], ["a", 2n]]), { maxOutputBytes: 12 })` | throws `DUPLICATE_KEY` (the count reaches exactly 12) |
| E73 | `encode(struct([["a", 1n], ["a", 2n]]), { maxOutputBytes: 11 })` | throws `LIMIT_SIZE` (at `2n`, before the duplicate check) |
| E74 | `let v: SyrupValue = true; for (let i = 0; i < 60; i++) v = [v, v];` then `encode(v, { maxOutputBytes: 2 ** 20 })` | throws `LIMIT_SIZE` |
| E75 | `let w: SyrupValue = true; for (let i = 0; i < 10; i++) w = [w, w];` then `encode(w, { maxOutputBytes: 3070 })`, and `encode(w, { maxOutputBytes: 3069 })` | the 3070 bytes b₁₀, where b₀ = `74` and bₖ = `5b` + bₖ₋₁ + bₖ₋₁ + `5d`; then throws `LIMIT_SIZE` |
| E76 | `encode(Symbol.for("@@a"))`, `encode(symbol(""))` | `3327404061`, `3027` |
| E77 | `encode(new Uint8Array(268435447))` (default limit) | throws `LIMIT_SIZE` (the encoding would be 268435457 bytes) |
| E78 | `encode(new Uint8Array(268435446))` (default limit) | exactly 268435456 bytes: `3236383433353434363a` (`268435446:`) followed by 268435446 bytes 0x00 |

E74's value has depth 60 and an encoding of 3 · 2^60 − 2 bytes; E75's has
3 · 2^10 − 2 = 3070. With the default limit, E74's value also throws
`LIMIT_SIZE`, but only after about 2^28 steps, so checks do not run it; E77
and E78 sit on either side of the default `maxOutputBytes` instead.

### M — malformed: `decode(bytes, options)` throws `SyrupError` with this code and offset

Column T is the trigger index of SYRUP-PREFIX-4 for `decodePrefix` on the same
bytes and options, which throws the same code and offset. For `LIMIT_SIZE` it
also names the rule that raises it. A dash means that `decodePrefix` does not
throw on these bytes (`TRUNCATED` becomes `incomplete`, and `TRAILING_BYTES`
becomes `ok`).

| # | bytes (hex) | ASCII / note | options | code | offset | T |
|---|---|---|---|---|---|---|
| M1 | `` | empty | | `TRUNCATED` | 0 | – |
| M2 | `78` | `x` | | `UNEXPECTED_BYTE` | 0 | 0 |
| M3 | `2074` | ` t` (leading SP) | | `UNEXPECTED_BYTE` | 0 | 0 |
| M4 | `5b20312b5d` | `[ 1+]` | | `UNEXPECTED_BYTE` | 1 | 1 |
| M5 | `5b312b205d` | `[1+ ]` | | `UNEXPECTED_BYTE` | 3 | 3 |
| M6 | `7474` | `tt` | | `TRAILING_BYTES` | 1 | – |
| M7 | `740a` | `t` LF | | `TRAILING_BYTES` | 1 | – |
| M8 | `30312b` | `01+` | | `LEADING_ZERO` | 0 | 1 |
| M9 | `302d` | `0-` | | `NEGATIVE_ZERO` | 0 | 1 |
| M10 | `30333a616263` | `03:abc` | | `LEADING_ZERO` | 0 | 1 |
| M11 | `30303a` | `00:` | | `LEADING_ZERO` | 0 | 1 |
| M12 | `30312b` | `01+` | `{ maxIntegerDigits: 1 }` | `LEADING_ZERO` | 0 | 1 |
| M13 | `31` | `1` | | `TRUNCATED` | 1 | – |
| M14 | `3522616263` | `5"abc` | | `TRUNCATED` | 5 | – |
| M15 | `313a` | `1:` | | `TRUNCATED` | 2 | – |
| M16 | `44` | `D` | | `TRUNCATED` | 1 | – |
| M17 | `447ff8` | | | `TRUNCATED` | 3 | – |
| M18 | `5b312b322b` | `[1+2+` | | `TRUNCATED` | 5 | – |
| M19 | `7b312261312b` | `{1"a1+` | | `TRUNCATED` | 6 | – |
| M20 | `3c312761` | `<1'a` | | `TRUNCATED` | 4 | – |
| M21 | `447ff8000000000001` | NaN with payload | | `NON_CANONICAL_NAN` | 0 | 8 |
| M22 | `44fff8000000000000` | negative quiet NaN | | `NON_CANONICAL_NAN` | 0 | 8 |
| M23 | `447ff0000000000001` | signalling NaN | | `NON_CANONICAL_NAN` | 0 | 8 |
| M24 | `5b447ff80000000000015d` | nested | | `NON_CANONICAL_NAN` | 1 | 9 |
| M25 | `3222c328` | bad continuation | | `INVALID_UTF8` | 0 | 3 |
| M26 | `3322eda080` | encoded U+D800 | | `INVALID_UTF8` | 0 | 4 |
| M27 | `3222c080` | overlong NUL | | `INVALID_UTF8` | 0 | 3 |
| M28 | `3422f4908080` | U+110000 | | `INVALID_UTF8` | 0 | 5 |
| M29 | `3122c3` | truncated sequence | | `INVALID_UTF8` | 0 | 2 |
| M30 | `3127ff` | symbol, 0xff | | `INVALID_UTF8` | 0 | 2 |
| M31 | `5b3122c35d` | `[1"` c3 `]` | | `INVALID_UTF8` | 1 | 3 |
| M32 | `7b312262312b312261322b7d` | `{1"b1+1"a2+}` | | `UNSORTED_KEYS` | 6 | 8 |
| M33 | `7b32226161312b312262322b7d` | `{2"aa1+1"b2+}` | | `UNSORTED_KEYS` | 7 | 9 |
| M34 | `7b313a61302b312261312b7d` | `{1:a0+1"a1+}` | | `UNSORTED_KEYS` | 6 | 8 |
| M35 | `7b312261312b312261322b7d` | `{1"a1+1"a2+}` | | `DUPLICATE_KEY` | 6 | 8 |
| M36 | `7b7b7d302b7b7d312b7d` | `{{}0+{}1+}` | | `DUPLICATE_KEY` | 5 | 6 |
| M37 | `7b3122617d` | `{1"a}` | | `STRUCT_MISSING_VALUE` | 4 | 4 |
| M38 | `3c3e` | `<>` | | `RECORD_MISSING_LABEL` | 1 | 1 |
| M39 | `5b312b7d` | `[1+}` | | `UNEXPECTED_BYTE` | 3 | 3 |
| M40 | `5d` | `]` | | `UNEXPECTED_BYTE` | 0 | 0 |
| M41 | `3378` | `3x` | | `UNEXPECTED_BYTE` | 1 | 1 |
| M42 | `2b` | `+` | | `UNEXPECTED_BYTE` | 0 | 0 |
| M43 | `2d312b` | `-1+` | | `UNEXPECTED_BYTE` | 0 | 0 |
| M44 | `28333a7a6f6f29` | `(3:zoo)` csexp | | `UNEXPECTED_BYTE` | 0 | 0 |
| M45 | `463f800000` | single float 1.0 | | `UNSUPPORTED_TYPE` | 0 | 0 |
| M46 | `2324` | `#$` empty set | | `UNSUPPORTED_TYPE` | 0 | 0 |
| M47 | `5b23312b245d` | `[#1+$]` | | `UNSUPPORTED_TYPE` | 1 | 1 |
| M48 | 290 bytes, given in full below the table (upstream zoo with sets) | | | `UNSUPPORTED_TYPE` | 44 | 44 |
| M49 | `'5b'.repeat(129) + '5d'.repeat(129)` | | | `LIMIT_DEPTH` | 128 | 128 |
| M50 | `5b5d` | `[]` | `{ maxDepth: 0 }` | `LIMIT_DEPTH` | 0 | 0 |
| M51 | `5b5b5d5d` | `[[]]` | `{ maxDepth: 1 }` | `LIMIT_DEPTH` | 1 | 1 |
| M52 | `'31'.repeat(1025) + '2b'` | | | `LIMIT_DIGITS` | 1024 | 1024 |
| M53 | `'31'.repeat(1025) + '3a'` | length prefix | | `LIMIT_DIGITS` | 1024 | 1024 |
| M54 | `3130303a` | `100:` | `{ maxIntegerDigits: 2 }` | `LIMIT_DIGITS` | 2 | 2 |
| M55 | `352268656c6c6f` | `5"hello` | `{ maxValueBytes: 4 }` | `LIMIT_SIZE` | 4 | 1 (DEC-2, at `"`) |
| M56 | `5b312b322b5d` | `[1+2+]` | `{ maxValueBytes: 5 }` | `LIMIT_SIZE` | 5 | 4 (DEC-1) |
| M57 | `44` | `D` alone | `{ maxValueBytes: 8 }` | `LIMIT_SIZE` | 8 | 0 (DEC-2, at `D`) |
| M58 | `3236383433353434373a` | `268435447:` (no payload; e = 268435457) | | `LIMIT_SIZE` | 268435456 | 9 (DEC-2, at `:`) |
| M59 | `31313131312b` | `11111+` | `{ maxValueBytes: 3 }` | `LIMIT_SIZE` | 3 | 2 (DEC-1) |
| M60 | `5b313a61` | `[1:a` unclosed, exactly M bytes (SYRUP-DEC-1) | `{ maxValueBytes: 4 }` | `LIMIT_SIZE` | 4 | 3 (DEC-1) |
| M61 | `7474` | `tt` (trailing test is not a read, SYRUP-DEC-16) | `{ maxValueBytes: 1 }` | `TRAILING_BYTES` | 1 | – |
| M62 | `3939393939393939393939393939393a` | `999999999999999:` (SYRUP-LIM-3) | `{ maxValueBytes: 2 ** 52 }` | `TRUNCATED` | 16 | – |
| M63 | `447ffc000000000000` | NaN, extra bit in float byte 2 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M64 | `447ff9000000000000` | NaN, low bit of float byte 2 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M65 | `447ff8080000000000` | NaN, bit in float byte 3 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M66 | `447ff8000800000000` | NaN, bit in float byte 4 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M67 | `447ff8000008000000` | NaN, bit in float byte 5 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M68 | `447ff8000000080000` | NaN, bit in float byte 6 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M69 | `447ff8000000000800` | NaN, bit in float byte 7 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M70 | `447ff8000000000008` | NaN, bit in float byte 8 | | `NON_CANONICAL_NAN` | 0 | 8 |
| M71 | `44fff0000000000001` | negative signalling NaN | | `NON_CANONICAL_NAN` | 0 | 8 |
| M72 | `44fff8000000000001` | negative NaN with payload | | `NON_CANONICAL_NAN` | 0 | 8 |
| M73 | `447fffffffffffffff` | all mantissa bits set | | `NON_CANONICAL_NAN` | 0 | 8 |
| M74 | `44ffffffffffffffff` | all ones | | `NON_CANONICAL_NAN` | 0 | 8 |
| M75 | `5b447ff80000000000085d` | nested, low bit only | | `NON_CANONICAL_NAN` | 1 | 9 |
| M76 | `3236383433353434363a` | `268435446:` (no payload; e = 268435456 = M exactly) | | `TRUNCATED` | 10 | – |

"Float byte k" counts the 8 bytes after `D` from 1. Together with M21 (byte 8,
bit 0), M22 (sign bit) and M23 (signalling, `7ff0…01`), M63–M75 cover a set
bit in each of float bytes 2 to 8 and the sign. They fail any implementation
that tests the decoded `number` instead of the input bytes (SYRUP-DEC-8).
M58 and M76 sit on either side of the default `maxValueBytes`: a 9-digit
length L declares e = 10 + L, which exceeds 268435456 for L = 268435447 and
equals it for L = 268435446.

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
| P9 | `3030` | | throws `LEADING_ZERO` @0, T 1 |
| P10 | `3522616263` | | `incomplete` |
| P11 | `3222c3` (payload not yet complete) | | `incomplete` |
| P12 | `3122c3` (payload complete) | | throws `INVALID_UTF8` @0, T 2 |
| P13 | `5b` | | `incomplete` |
| P14 | `7b312261` (`{1"a`) | | `incomplete` |
| P15 | `7b312262312b312261` (`{1"b1+1"a`) | | throws `UNSORTED_KEYS` @6, T 8 |
| P16 | `447ff8` | | `incomplete` |
| P17 | `3236383433353434373a` (`268435447:`) | | throws `LIMIT_SIZE` @268435456, T 9 |
| P18 | `'5b'.repeat(129)` | | throws `LIMIT_DEPTH` @128, T 128 |
| P19 | `78` | | throws `UNEXPECTED_BYTE` @0, T 0 |
| P20 | `2074` | | throws `UNEXPECTED_BYTE` @0, T 0 |
| P21 | `74` | `{ maxValueBytes: 1 }` | ok `true`, consumed 1 |
| P22 | `31` | `{ maxValueBytes: 1 }` | throws `LIMIT_SIZE` @1, T 0 (DEC-1) |
| P23 | `5b313a61` (`[1:a`) | `{ maxValueBytes: 4 }` | throws `LIMIT_SIZE` @4, T 3 (DEC-1; not `incomplete`) |
| P24 | `3939393939393939393939393939393a` (`999999999999999:`) | `{ maxValueBytes: 2 ** 52 }` | `incomplete` |
| P25 | `447ff800000000000178` (NaN payload, then `x`) | | throws `NON_CANONICAL_NAN` @0, T 8 |
| P26 | `3122c378` (`1"` c3 `x`) | | throws `INVALID_UTF8` @0, T 2 |
| P27 | `7b312261312b312261` (`{1"a1+1"a`) | | throws `DUPLICATE_KEY` @6, T 8 |
| P28 | `3236383433353434363a` (`268435446:`) | | `incomplete` |
| P29 | `323638343335343437` (`268435447`: P17 cut to its first T = 9 bytes) | | `incomplete` |

Each `ok` and `incomplete` result above is also checked for the shape in
SYRUP-PREFIX-1: frozen, prototype `Object.prototype`, and own keys exactly
`status`, `value`, `consumed` (for `ok`) or `status` (for `incomplete`).
SYRUP-PREFIX-4's testable form: for every throwing row of tables M and P,
`decodePrefix(b.subarray(0, T + 1))` throws the same code and offset, and
`decodePrefix(b.subarray(0, T))` returns `incomplete` (compare M21 with P25,
and P12 with P26).

### S — stream decoder

Unless a row says otherwise, the decoder is `d = createStreamDecoder(onValue,
options)` with an `onValue` that appends its argument to a log and returns
`undefined`. Chunks are ASCII unless marked hex. Column "delivered" lists the
values appended to the log during each push, in order. Column "push" says how
each push ends: "–" means it returned `undefined`. A thrown `SyrupError` is
given by code and offset, and "same" means the identical object (`===`) that
the decoder threw before.

| # | options / `onValue` | chunks pushed in order | delivered | push | `pending` after each |
|---|---|---|---|---|---|
| S1 | | `t1`, `+`, `5"ab`, `c`, `de[]` | `[true]`, `[1n]`, `[]`, `[]`, `["abcde", []]` | –, –, –, –, – | 1, 0, 4, 5, 0 |
| S2 | | V53's bytes, one byte per push | `[]` ×197, then `[V53 value]` | – ×198 | 1…197, then 0 |
| S3 | | hex `3222c3`, hex `b6` | `[]`, `["ö"]` | –, – | 3, 0 |
| S4 | | `t`, `x`, `t` | `[true]`, `[]`, `[]` | –, `UNEXPECTED_BYTE` @1, same | 0, 1, 1 |
| S5 | | `tx` (the bytes of S4's first two pushes, as one chunk) | `[true]` | `UNEXPECTED_BYTE` @1, after delivering `true` | 1 |
| S6 | | `{1"b1+`, `1"a` | `[]`, `[]` | –, `UNSORTED_KEYS` @6 | 6, 9 |
| S7 | `{ maxValueBytes: 4 }` | `t`, `5"he` | `[true]`, `[]` | –, `LIMIT_SIZE` @5 (DEC-2, T 2) | 0, 4 |
| S8 | | empty chunk, `t` | `[]`, `[true]` | –, – | 0, 0 |
| S9 | | `[`, `]` | `[]`, `[[]]` | –, – | 1, 0 |
| S10 | | `1`, the string `'+'` (through `unknown`), `+` | `[]`, `[]`, `[1n]` | –, `TypeError` (decoder not failed), – | 1, 1, 0 |
| S11 | | `x`, `null` (through `unknown`), `t` | `[]`, `[]`, `[]` | `UNEXPECTED_BYTE` @0, same (not `TypeError`), same | 1, 1, 1 |
| S12 | `{ maxValueBytes: 4 }` | `[1:`, `a` | `[]`, `[]` | –, `LIMIT_SIZE` @4 (DEC-1, T 3) | 3, 4 |
| S13 | `{ maxValueBytes: 4 }` | `t`, `[1:a` | `[true]`, `[]` | –, `LIMIT_SIZE` @5 (DEC-1, T 4) | 0, 4 |
| S14 | `{ maxValueBytes: 2 ** 52 }` | `999999999999999:`, `ab` | `[]`, `[]` | –, – | 16, 18 |
| S15 | `o = { maxDepth: 1 }`; after creation, `o.maxDepth = 0` | `[]` | `[[]]` | – | 0 |
| S16 | | `t1+[]x` | `[true, 1n, []]` | `UNEXPECTED_BYTE` @5, after the three deliveries | 1 |
| S17 | | the 6 bytes of S16, one byte per push | `[true]`, `[]`, `[1n]`, `[]`, `[[]]`, `[]` | –, –, –, –, –, `UNEXPECTED_BYTE` @5 | 0, 1, 0, 1, 0, 1 |
| S18 | `{ maxValueBytes: 4 }` | `5"`, `hello` (M55 split) | `[]`, `[]` | `LIMIT_SIZE` @4 (DEC-2, T 1), same | 2, 2 |
| S19 | `{ maxValueBytes: 5 }` | `[1+2`, `+]` (M56 split) | `[]`, `[]` | –, `LIMIT_SIZE` @5 (DEC-1, T 4) | 4, 6 |
| S20 | `{ maxValueBytes: 5 }` | `[1+2+` | `[]` | `LIMIT_SIZE` @5 (DEC-1, T 4) | 5 |
| S21 | `{ maxValueBytes: 2 ** 52 }` | `tt9007199254740992:` | `[true, true]` | `LIMIT_SIZE` @4503599627370498, that is 2 + 2^52 (DEC-2, T 18) | 17 |
| S22 | `onValue` throws `X = new Error('stop')` on its first call only | `t1+f`, empty chunk, `t` | `[true]`, `[1n, false]`, `[true]` | `X` (the same object), –, – | 3, 0, 0 |
| S23 | `onValue` throws `X = new SyrupError('TRUNCATED', 'cb', 0)` on its first call only | `t1+x`, empty chunk, `t` | `[true]`, `[1n]`, `[]` | `X` (decoder not failed), a new `UNEXPECTED_BYTE` @3 (not `X`), same as the second | 3, 1, 1 |
| S24 | `onValue` records `d.pending`, then calls `d.push(hex('74'))` and records what it throws | `t1+`, `t` | `[true, 1n]`, `[true]` | –, – | 0, 0 |
| S25 | `onValue = function (...a) { calls.push([this, a.length]); }`, defined in strict-mode code (any ES module) | `tf` | `[true, false]` | – | 0 |
| S26 | `c = ascii('t1+')`; on its first call, `onValue` runs `c.fill(0x78)` | `c` | `[true, 1n]` | – | 0 |
| S27 | for each n of 64, 100, 1000 and 70000: c₁ = `ascii(String(n + 10) + ':')` followed by n bytes 0x61; after the first push returns, `c₁.fill(0x7a)` | c₁, then 10 bytes 0x62 | `[]`, then one byte array: n bytes 0x61 followed by 10 bytes 0x62 | –, – | `String(n + 10).length + 1 + n`, 0 |
| S28 | for each (big, partial) of (1000, 100), (5000, 300), (70, 65) and (20000, 2000): c₁ = `ascii(big + ':' + 'a'.repeat(big) + (partial + 10) + '"' + 'b'.repeat(partial))` | c₁, then `ascii('cccccccccct')` | `[hex('61'.repeat(big))]`, then `['b'.repeat(partial) + 'cccccccccc', true]` | –, – | `String(partial + 10).length + 1 + partial`, 0 |
| S29 | | `t`, empty chunk | `[true]`, `[]` | each `push` returns exactly `undefined` | 0, 0 |

Notes:
- S4/S5, and S16/S17, are SYRUP-STREAM-9's property: the same bytes, split
  differently, give the same deliveries and the same error. Only which push
  delivers or throws differs.
- S18 to S20 are the stream splits of M55 and M56. A `LIMIT_SIZE` from DEC-2
  is thrown by the push holding the `D` or the length terminator, and one from
  DEC-1 by the push holding byte `s + M − 1`.
- S21 is the largest exact offset: with M = 2^52 every offset up to
  |S| + 2^52 is a safe integer (SYRUP-ERR-3).
- S22: the second push (an empty chunk) delivers the two values left
  undelivered when `onValue` threw (SYRUP-STREAM-7). `pending` is 3 after the
  first push: four bytes accepted, one delivered.
- S23: the `x` was in the first chunk, but the first push stopped at the
  `onValue` exception before reaching it, so the second push throws the fault.
- S24: the `pending` values recorded are 2, 0 during the first push and 0
  during the second. Every inner `push` throws `TypeError` and contributes
  nothing (SYRUP-STREAM-8), so the second push is decoded as if they had not
  been made.
- S25: `calls` is `[[undefined, 1], [undefined, 1]]`.
- S26: the values come from the bytes as they were when `push` was called
  (SYRUP-STREAM-4).
- S27 and S28 use chunks larger than any small internal buffer: S27 checks
  that a large first chunk is not kept by reference, and S28 that a chunk
  completing a long value and leaving a long partial one is handled like
  `decodePrefix` (no other error).
- Decoders built with `Object.create({ maxDepth: 0 })` and with `[]` as
  options are in table O (O34, O35).

### R — resources (memory and scaling)

These are checked as the Resources prose says. Unless a row says otherwise,
`onValue` discards its argument, so delivered values are not retained.

| # | case | measure | bound |
|---|---|---|---|
| R1 | 12 default decoders, each pushed one chunk: `ascii('8388608:')`, then 8388608 bytes 0x00, then `ascii('t[')`. Each push delivers 2 values and leaves `pending` 1. | growth of retained `ArrayBuffer` memory with all 12 decoders alive | < 96 MiB (a buffer that does not shrink after the 8 MiB value holds at least 8 MiB per decoder) |
| R2 | 12 default decoders, 4 for each of `:`, `"` and `'`, each pushed the 10 bytes `ascii('268435000')` followed by that type byte. Each delivers nothing and leaves `pending` 10 (e = 268435010 ≤ M). | the same | < 128 MiB (allocating the declared payloads would take about 3 GiB) |
| R3 | 10 default decoders each pushed `ascii('8388608:')`, 8388608 bytes 0x00, `ascii('x')`: each delivers 1 value, throws `UNEXPECTED_BYTE` @8388616 and leaves `pending` 1. 10 more each pushed `ascii('[8388608:')`, 8388608 bytes 0x00, `ascii('x')`: each delivers nothing, throws `UNEXPECTED_BYTE` @8388617 and leaves `pending` 8388618. | the same, with all 20 failed decoders alive | < 32 MiB (SYRUP-STREAM-6: a failed decoder retains no buffer, whatever its `pending`; keeping the failing chunk would hold at least 160 MiB) |
| R4 | One value of n bytes (a byte array `${n − k}:` + payload, where k is the prefix length) pushed one byte per push, for n and 8n. | NQ-1 time ratio | below 24 (SYRUP-STREAM-6) |
| R5 | `encode` of a chain of 64 nested structs, each `struct([["b", inner], ["a", "y"]])` (entries given out of canonical order), the innermost `inner` being a string of n bytes, for n and 8n. | NQ-1 time ratio | below 24 (Resources: copies once per level) |
| R6 | E74's value with `maxOutputBytes` 2^20 and with 2^23. Both throw `LIMIT_SIZE`. | NQ-1 time ratio | below 24 (SYRUP-ENC-17: O(L) whatever the output size) |
| R7 | `decodePrefix` of `74` followed by m bytes 0x00, for m = 2^20 and 2^23. | time ratio | below 4 (SYRUP-PREFIX-4: time does not depend on `bytes.length − consumed`) |

### C — `compareBytes`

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

### H — helpers, errors and object shapes

| # | expression | result |
|---|---|---|
| H1 | `isSymbol(symbol('a'))`, `isSymbol(symbol('a'), 'a')`, `isSymbol(symbol('a'), undefined)`, `isSymbol(symbol(''), '')`, `isSymbol(Symbol('a'))`, `isSymbol(Symbol.iterator)` | `true` each |
| H2 | `isSymbol(symbol('a'), 'b')`, `isSymbol('a')`, `isSymbol(hex('00'))`, `isSymbol(struct([]))` | `false` each |
| H3 | `isList([])`, `isStruct(struct([]))`, `isRecord(record(1n))` | `true` each |
| H4 | `isList(hex('00'))`, `isStruct([])`, `isRecord(symbol('record'))`, `isStruct(1n)` | `false` each |
| H5 | `Object.getPrototypeOf(x)` for `x` = `struct([])`, `record(1n)` | `Object.prototype` |
| H6 | `Object.keys(struct([]))`, `Object.keys(record(1n))` | `['kind', 'entries']`, `['kind', 'label', 'fields']` (in this order) |
| H7 | `const p = ["a", 1n] as const; const s = struct([p]);` | `s.entries[0] !== p`, `Object.isFrozen(s.entries[0])`, `Object.getPrototypeOf(s.entries[0]) === Array.prototype`, `s.entries[0][0] === "a"` |
| H8 | `record(1n).fields`, `record(1n, undefined).fields` | a frozen empty array each |
| H9 | `const f = [1n]; const r = record(0n, f); f.push(2n);` | `r.fields` is `[1n]` and `r.fields !== f` |
| H10 | `Symbol.keyFor(symbol('\uD800'))` | `'\uD800'` (not validated) |
| H11 | `new SyrupError('TRUNCATED', 'm', 3)` | `name` `'SyrupError'`, `code` `'TRUNCATED'`, `message` `'m'`, `offset` 3, `instanceof Error` |
| H12 | `new SyrupError('INVALID_VALUE', 'm').offset`, `new SyrupError('INVALID_VALUE', 'm', undefined).offset` | `undefined` each |
| H13 | `symbol('a') === Symbol.for('a')`, `typeof symbol('')`, `Symbol.keyFor(symbol(''))` | `true`, `'symbol'`, `''` |
| H14 | `isSymbol(Symbol('a'), 'a')`, `isSymbol(Symbol.iterator, 'iterator')`, `isSymbol(Symbol.iterator, '@@iterator')`, `isStruct(symbol('struct'))`, `isRecord(symbol('record'))`, `isList(symbol('a'))` | `false` each |
| H15 | `new SyrupError('TRUNCATED', m, 3)` for each `m` of `''`, `'m'`, `'input ends inside a value'` and `'x'.repeat(1000)` | `message === m`, `code === 'TRUNCATED'`, `offset === 3` each |
| H16 | `const e = new SyrupError('TRUNCATED', 'm', 3)`: `Object.keys(e)`, `JSON.stringify(e)`, `Object.getOwnPropertyDescriptor(e, 'code')`, `Object.getOwnPropertyDescriptor(e, 'offset')` | `['code', 'offset']`; `'{"code":"TRUNCATED","offset":3}'`; `{ value: 'TRUNCATED', writable: false, enumerable: true, configurable: false }`; `{ value: 3, writable: false, enumerable: true, configurable: false }` |
| H17 | the same `e`: `Object.hasOwn(e, 'name')`, `Object.getOwnPropertyDescriptor(SyrupError.prototype, 'name')`, `Object.getOwnPropertyDescriptor(e, 'message')`, `Object.hasOwn(e, 'cause')`, `Object.getPrototypeOf(SyrupError.prototype) === Error.prototype` | `false`; `{ value: 'SyrupError', writable: true, enumerable: false, configurable: true }`; `{ value: 'm', writable: true, enumerable: false, configurable: true }`; `false`; `true` |
| H18 | `const e = new SyrupError('INVALID_VALUE', 'm')`: `Object.keys(e)`, `Object.hasOwn(e, 'offset')`, `JSON.stringify(e)` | `['code', 'offset']`, `true`, `'{"code":"INVALID_VALUE"}'` |
| H19 | the errors thrown by `decode(hex('78'))` and by `encode(undefined)` (through `unknown`): `Object.getPrototypeOf(e) === SyrupError.prototype`, `Object.keys(e)`, and the descriptors of `code` and `offset` | `true`, `['code', 'offset']`, as in H16 (values `'UNEXPECTED_BYTE'` and 0; `'INVALID_VALUE'` and `undefined`) |
| H20 | `struct([['a', 1n], ['a', 2n]]).entries.length`, `struct([['b', 1n], ['a', 2n]]).entries[0][0]` | `2` (no error), `'b'` (not sorted) |
| H21 | `const l = struct([]); const x = hex('01'); const r = record(l, [x]);` | `r.label === l`, `r.fields[0] === x`, `Object.isFrozen(l)` is `true` (made by `struct`), `x` is not frozen |
| H22 | `const k = hex('01'); const v: SyrupValue[] = [1n]; const s = struct([[k, v]]);` | `s.entries[0][0] === k`, `s.entries[0][1] === v`, `Object.isFrozen(v)` is `false` |
| H23 | `const s = struct([['\uD800', Symbol('x')]]);` then `encode(s)` | `struct` returns normally; `encode` throws `LONE_SURROGATE` (the key is walked first) |
| H24 | `const d = createStreamDecoder(() => {})`, `P = Object.getPrototypeOf(d)`: `Object.keys(d)`, `Object.hasOwn(d, 'push')`, `Object.hasOwn(d, 'pending')`, `typeof P.push`, `typeof Object.getOwnPropertyDescriptor(P, 'pending')?.get`, `Object.getOwnPropertyDescriptor(P, 'pending')?.set`, `d.pending` | `[]`, `false`, `false`, `'function'`, `'function'`, `undefined`, `0` |
| H25 | `const d1 = createStreamDecoder(f); const d2 = createStreamDecoder(f); d1.push(ascii('[')); d2.push(ascii('t'));` | `d1 !== d2`, `d1.pending` 1, `d2.pending` 0, `f` called once, with `true` |

### O — options and argument validation

| # | call | result |
|---|---|---|
| O1 | `decode(hex('74'), { maxDepth: -1 })`, `{ maxDepth: 1001 }`, `{ maxDepth: 1.5 }`, `{ maxDepth: NaN }` | `RangeError` |
| O2 | `decode(hex('74'), { maxIntegerDigits: 0 })`, `{ maxValueBytes: 0 }`, `{ maxValueBytes: 2 ** 53 }` | `RangeError` |
| O3 | `decode(hex('74'), { maxDepth: '5' })` (through `unknown`) | `RangeError` |
| O4 | `createStreamDecoder(f, { maxDepth: -1 })` | `RangeError` at creation |
| O5 | `encode(1n, { maxDepth: 1001 })` | `RangeError` |
| O6 | `decode(new Uint8Array(0), { maxDepth: -1 })` | `RangeError` (options validated before the input) |
| O7 | `decode([0x74])` (through `unknown`) | `TypeError` |
| O8 | `decode(Buffer.from('t'))` | `true` |
| O9 | `decode(hex('74'), { maxDepth: 1000, maxIntegerDigits: 100000, maxValueBytes: 2 ** 52 })` | `true` |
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
| O21 | `encode(1n, null)`, `createStreamDecoder(f, 5)` (through `unknown`) | `RangeError` |
| O22 | `createStreamDecoder(f).push([0x74])` (through `unknown`) | `TypeError` |
| O23 | `decodePrefix([0x74])` (through `unknown`) | `TypeError` |
| O24 | `decode(hex('747474').subarray(1, 2))` | `true` (only the view's bytes) |
| O25 | `decode(hex('00787400').subarray(1, 3))` | throws `UNEXPECTED_BYTE` @0 (offset relative to the view) |
| O26 | `decodePrefix(hex('0074312b').subarray(1))` | ok `true`, consumed 1 |
| O27 | `const o = { maxDepth: 1 }; const r = decode(hex('5b5d'), o); o.maxDepth = 0;` then `decode(hex('5b5d'), o)` | `r` is `[]`, then throws `LIMIT_DEPTH` @0 (options read per call) |
| O28 | `decode(hex('74'), { maxValueBytes: 2 ** 52 + 1 })`, `{ maxValueBytes: Number.MAX_SAFE_INTEGER }` | `RangeError` |
| O29 | `encode(1n, { maxOutputBytes: 0 })`, `{ maxOutputBytes: 2 ** 52 + 1 }`, `{ maxOutputBytes: 1.5 }`, `{ maxOutputBytes: NaN }`, `{ maxOutputBytes: 1n }` (through `unknown`) | `RangeError` |
| O30 | `encode(1n, { maxDepth: 1000, maxOutputBytes: 2 ** 52 })` | `312b` |
| O31 | `decode(hex('74'), { maxOutputBytes: 0 })`, `decodePrefix(hex('74'), { maxOutputBytes: 'x' })`, `createStreamDecoder(f, { maxOutputBytes: -1 })` (each through `unknown`) | `true`; ok `true`, consumed 1; a decoder (no error: an encode-only name is ignored) |
| O32 | `decodePrefix(hex('5b5d'), Object.create({ maxDepth: 0 }))`; `decodePrefix(hex('5b5d'), Object.create({ maxDepth: -1 }))`; `decodePrefix(hex('74'), Object.create({ maxValueBytes: 0 }))` | throws `LIMIT_DEPTH` @0; `RangeError`; `RangeError` |
| O33 | `encode([[]], Object.create({ maxDepth: 1 }))`; `encode(1n, Object.create({ maxOutputBytes: 1 }))`; `encode(1n, Object.create({ maxDepth: -1 }))` | throws `LIMIT_DEPTH`; throws `LIMIT_SIZE`; `RangeError` |
| O34 | `createStreamDecoder(f, Object.create({ maxDepth: 0 })).push(ascii('['))`; `createStreamDecoder(f, Object.create({ maxDepth: -1 }))` | throws `LIMIT_DEPTH` @0; `RangeError` at creation |
| O35 | for each options object `o` of `[]`, `new Number(5)`, `new String('x')` and `{}` (through `unknown`): `decode(hex('5b'.repeat(128) + '5d'.repeat(128)), o)`; `decode(hex('5b'.repeat(129) + '5d'.repeat(129)), o)`; `decode(hex('31'.repeat(1024) + '2b'), o)`; and a stream decoder with `o` pushed `hex('5b'.repeat(129))` | 128 nested lists; throws `LIMIT_DEPTH` @128; `BigInt('1'.repeat(1024))`; throws `LIMIT_DEPTH` @128 (every default applies) |
| O36 | `createStreamDecoder()`, `createStreamDecoder(undefined)`, `createStreamDecoder({})`, `createStreamDecoder(null)`, `createStreamDecoder('f')` (each through `unknown`) | `TypeError` (`onValue` is not a function) |
| O37 | `createStreamDecoder('f', 5)`, `createStreamDecoder(undefined, null)` (through `unknown`) | `RangeError` (options validated before `onValue`) |
| O38 | each of `decode(b1)`, the `value` of `decodePrefix(b2)`, element 0 of `decode(b3)`, and the value delivered by `createStreamDecoder(f).push(b4)`, where `b1 = Buffer.from('3:abc')`, `b2 = Buffer.from('3:abcXYZ')`, `b3 = Buffer.from('[3:abc]')`, `b4 = Buffer.from('3:abc')` | `hex('616263')`, with `Object.getPrototypeOf(v) === Uint8Array.prototype`, `v.byteOffset === 0`, `v.byteLength === v.buffer.byteLength`, `v.buffer !== input.buffer`, and unchanged after `input.fill(0x7a)` |
| O39 | `class Sub extends Uint8Array { override subarray() { return new Uint8Array([0x5a]); } override slice() { return new Uint8Array([0x5a]); } }`: `decode(Sub.from([0x31, 0x3a, 0x41]))`, `decode(Sub.from([0x31, 0x22, 0x41]))`, `decodePrefix(Sub.from([0x31, 0x3a, 0x41, 0x74]))`, `encode(Sub.from([0x41]))`, and the value delivered by `createStreamDecoder(f).push(Sub.from([0x31, 0x3a, 0x41]))` | `hex('41')` (a plain `Uint8Array`); `'A'`; ok `hex('41')`, consumed 3; `313a41`; `hex('41')` (SYRUP-OPT-4) |
| O40 | `class Strict extends Uint8Array { override subarray(): never { throw new Error('no'); } override slice(): never { throw new Error('no'); } override set(): never { throw new Error('no'); } }`: `decode(Strict.from([0x31, 0x22, 0x41]))`, `decode(Strict.from([0x31, 0x3a, 0x41]))`, `encode(Strict.from([0x41]))` | `'A'`; `hex('41')`; `313a41` (no method of the argument is called) |

In table O, `f` is any function, for example `() => {}`.

## Decisions

Each item names the decision record it corresponds to and that record's
status: `decided` means the owner chose; `convention` and `needs-owner` are
working choices (see the README). Where no record exists, the item says so.

- **D1: Value representation is primitives plus tagged frozen objects.**
  (decision `syrup-value-representation`, convention; its symbol clause is
  superseded by `native-js-symbols`, decided, see D20)
  - Scalars use JS primitives where the JS type alone is unambiguous: integer
    → `bigint` (arbitrary precision); float64 → `number`; string → `string`;
    boolean → `boolean`; symbol → a registered JS `symbol` (D20). Once
    integers are always `bigint`, `number` can only mean float64, so no float
    wrapper is needed, and `-0`/`NaN` behave natively.
  - Byte arrays are `Uint8Array`, the platform type.
  - Lists are plain arrays, so later nodes can destructure them.
  - Struct and record are frozen objects with a `kind` discriminant, so
    pattern matching is `isRecord(v) && isSymbol(v.label, 'op:deliver')`.
  - A struct is an entry array, not a JS object or `Map`. Notation.md §Struct
    allows any value as a key (decision `syrup-any-struct-key`, decided), and
    a JS object or `Map` would key by string or by identity.
  - Decoded containers are frozen so that later nodes can share them safely
    (decision `frozen-returned-values`, decided).
  - (Notation.md §Value; Model.md §Struct, §Symbol.)
- **D2: Canonical struct key order is the encoded key bytes, compared bytewise.**
  (no separate decision record; it is the order `strict-syrup-decoding`,
  decided, and `equality-by-canonical-encoding`, convention, rely on)
  This follows syrup draft-specification.md §Dictionaries and §Sorting
  Algorithm, and both reference encoders sort on the encoded key. zoo.bin
  confirms that the length prefix takes part in the comparison (`4'name`
  before `6'alive?`). Values do not take part in the comparison. Notation.md
  is silent on ordering.
- **D3: Decoding is strict: only canonical input is accepted.** (decision
  `strict-syrup-decoding`, decided) That means no leading zeros, no `0-`,
  keys sorted and unique, the canonical NaN only, and no whitespace. Upstream
  encoders always emit canonical form, and the reference decoders (syrup
  impls, test-suite contrib/syrup.py) check none of this. Strictness makes
  bytes↔value a bijection (SYRUP-DEC-17). Signatures over Syrup bytes (CapTP
  handoffs) and bytewise comparison of encodings (CapTP crossed hellos) then
  cannot be confused by alternate encodings of the same value.
- **D4: Whitespace is rejected.** (decision `reject-syrup-whitespace`,
  decided) Notation.md says that "both grammars ignore" SP/HT/CR/LF between
  tokens, and its examples are spaced (`{ 1"a 10+ … }`). The Python and Racket
  readers skip whitespace before a value, though not before a closing
  delimiter. The Syrup draft spec is silent, and no encoder emits whitespace.
  We read Notation's rule as describing the presentation of the grammar, so
  the spaced examples appear unspaced in V37/V38/V45. Accepting whitespace
  would break SYRUP-DEC-17. It is also ambiguous whether a length prefix and
  its payload count as separate tokens.
- **D5: Non-canonical NaN is rejected on decode, and every NaN is canonicalised
  on encode.** (decisions `reject-noncanonical-nan` and
  `canonical-nan-encoding`, both decided) Model.md §Float64 collapses all
  NaNs to one abstract NaN and names `0x7ff8000000000000` as canonical.
  Notation.md §Float64 gives exactly those bytes for `nan`. Model.md also says
  other NaN encodings "may validly round trip". We reject them anyway, for
  D3's bijection. Implementation note: the test must be on the 8 input bytes.
  JS engines may canonicalise NaN payloads when a float is read (for example
  through `DataView.getFloat64`), so reading the number and then checking or
  re-encoding it cannot detect a non-canonical NaN on every engine, even
  where V8 happens to preserve payloads.
- **D6: -0 is preserved.** (no separate decision record; follows Model.md, and
  the key examples of `syrup-any-struct-key`, decided) Model.md §Float64 says
  "OCapN preserves the distinction between +0 and -0". So +0 and -0 are
  distinct struct keys (V44).
- **D7: Sets and single floats are rejected with `UNSUPPORTED_TYPE`.**
  (decision `syrup-ocapn-subset-only`, decided) Both are in the Syrup draft
  but not in Notation.md's list of concrete types, and Model.md says "OCapN
  provides no support for other floating point precisions". The legacy csexp
  delimiters `(`, `l`, `d`, `e` that the reference readers accept are
  `UNEXPECTED_BYTE`, because they are not in either spec.
- **D8: Strings and symbols must be well-formed Unicode.** (decision
  `strict-unicode-text`, decided) Lone surrogates fail on encode
  (`LONE_SURROGATE`). Invalid UTF-8, including encoded surrogates, fails on
  decode (`INVALID_UTF8`), following Notation.md §String/§Symbol and Model.md
  §String. A leading U+FEFF is content, not a BOM. The empty symbol is
  allowed, because Notation.md defines a symbol as any sequence of code
  points. The abstract-notation `name` grammar restricts only the notation.
  Well-formedness is defined by surrogate pairing (SYRUP-ENC-7) rather than by
  `String.prototype.isWellFormed`, which the `es2023` lib does not type.
- **D9: The record label may be any value, and `<>` is an error.** (decision
  `record-label-any-value`, decided) Notation.md §Record says the first value
  "may be any value". The syrup spec says that a record has a label. A record
  with no label has no representation in our type.
- **D10: Limits.** (decisions `syrup-limits`, needs-owner, and
  `syrup-limit-defaults`, needs-owner; the 256 MiB size default follows the
  owner's rulings on `syrup-limit-defaults` and `frame-size-default`,
  decided)
  - The defaults are depth 128, 1024 digits and 256 MiB per value, and
    256 MiB per encoding (D21). The owner set the size defaults to 256 MiB so
    that one large message (for example a JS bundle sent as a string) passes
    end to end with the messages frame limit. Depth and digits are working
    choices: generous for CapTP traffic and safe for a recursive
    implementation.
  - The option caps (depth 1000, 100000 digits) keep a recursive
    implementation within Node's default stack, and keep `BigInt` conversion
    within a bounded cost. The size caps are 2^52, so that `s + M` is a safe
    integer for every stream shorter than 2^52 bytes (SYRUP-ERR-3; hole
    `syrup-0008`). Longer streams (about 4.5 PB) are outside the contract.
  - Size is checked before availability, so a stream peer cannot make us
    buffer or allocate beyond `maxValueBytes` with a large length prefix.
  - A digit run is bounded before its terminator is seen, because only the
    terminator tells an integer from a length.
  - Upstream sets no limits.
- **D11: The error order is the order of a single left-to-right pass.**
  (decision `fixed-check-order`, convention; the `INVALID_UTF8` offset is
  from `error-classes-and-codes`, convention) Each check has a defined
  position, so error codes and offsets are deterministic when an input has
  several faults, and `decodePrefix` is monotone (SYRUP-DEC-15).
  `INVALID_UTF8` reports the start of the string token, not the position of
  the bad byte, so implementations can use `TextDecoder`.
- **D12: A stream decoder is provided in addition to `decodePrefix`.**
  (decision `syrup-incremental-decoders`, convention) Re-running
  `decodePrefix` on a growing buffer after every chunk is quadratic under
  adversarial chunking (1 byte per packet), which would make the stream
  netlayer violate NQ-1. A resumable decoder makes O(n) possible. How it
  reports values and failures is D22.
- **D13: No `equals` export.** (decision `equality-by-canonical-encoding`,
  convention) `compareBytes(encode(a), encode(b)) === 0` is the canonical
  equality, and it matches Model.md's pass-invariant equality for these
  types: bitwise floats with all NaNs equal, and structs independent of
  order. A separate structural equality would need its own specification and
  could drift from it. `compareBytes` is exported so that later nodes (for
  example, the crossed-hellos comparison in CapTP Specification.md) use
  exactly the canonical order.
- **D14: Helpers do not validate.** (decision
  `syrup-helpers-do-not-validate`, convention) `symbol`, `struct` and
  `record` only build values. All validation happens in `encode`, in one
  place, so there is one rule for what counts as valid. The helpers' copy,
  identity and ordering behaviour is in the Contract prose because dependants
  rely on it (holes `shared-0006`, `shared-0007`).
- **D15: `encode` checks shape, then depth, then well-formedness, then size,
  then children.** (decision `fixed-check-order`, convention) A container's
  own shape (SYRUP-ENC-13) is checked before its depth, and a struct's whole
  `entries` array is checked before any key (SYRUP-ENC-15). A malformed object
  is a caller bug whatever its depth, so it is reported first. Checking the
  shape up front also lets an implementation sort keys with a single
  validated pass. The output count comes after the value's own checks, so a
  value that could never be encoded is reported as such rather than as too
  large.
- **D16: Duck typing for struct and record.** (decision
  `syrup-duck-typed-values`, convention) `encode` recognises them by `kind`
  through ordinary property reads (SYRUP-ENC-13), not by prototype or by
  having been built by a helper. Later nodes and callers can then build values
  as object literals. Functions are excluded so that a callable is never sent
  as data. Branch order makes `Uint8Array` and arrays win over a stray `kind`
  property. Symbols are not duck-typed: only a JS symbol is a Syrup symbol
  (D20).
- **D17: Where the contract stops.** (decision `runtime-argument-checks`,
  convention) `encode`, the decoders and `push` validate any runtime argument,
  because they face remote input or data from later nodes. The helpers,
  `compareBytes` and the `SyrupError` constructor are trusted, typed building
  blocks, and their behaviour on ill-typed arguments is left unspecified so
  that implementations need not pay for checks. Getters, `Proxy` objects,
  detached and shared buffers and fake typed arrays are excluded because
  their behaviour depends on how many reads an implementation makes, or on
  another thread. The closed-world rule proposed in hole `shared-0009` is not
  adopted; exclusions stay explicit.
- **D18: `LIMIT_SIZE` is eager, and allocation follows arrival.** (decision
  `syrup-eager-size-limit`, convention) The size check runs as soon as byte
  `s + M` is needed (SYRUP-DEC-1), not when it arrives, so a stream peer
  cannot park an unfinished value of exactly M bytes, and `pending` stays
  below M (SYRUP-STREAM-6). A payload is never allocated from its declared
  length alone (SYRUP-LIM-3), so a large but allowed length cannot force a
  large allocation, and an allocation failure never surfaces as a
  `RangeError`.
- **D19: A non-`Uint8Array` chunk does not fail a stream.** (decision
  `stream-failure-semantics`, convention, for this part) The `TypeError` is a
  local programming error, not a protocol fault, so the decoder keeps its
  state (SYRUP-STREAM-3). Once a decoder has failed, the stored error takes
  precedence, so a failed connection always reports the protocol fault. A
  re-entrant `push` is the same kind of local error and is treated the same
  way (SYRUP-STREAM-8).
- **D20: A Syrup symbol is the registered JS symbol `Symbol.for(name)`.**
  (decision `native-js-symbols`, decided) This is what Endo's `@endo/ocapn`
  does, so values pass between the layers without conversion. Registered
  symbols are never garbage-collected, so a peer that sends many distinct
  symbol names grows the process-wide symbol registry for the life of the
  process. The owner accepted this to match Endo; the per-value size limit
  bounds each message, not the registry's total. On encode, a symbol that is
  not registered (`Symbol('x')`, or a well-known symbol such as
  `Symbol.iterator`, for which `Symbol.keyFor` is undefined) has no name and
  is `INVALID_VALUE`. Names starting with `@@` are accepted on decode and on
  encode, like any other name. Endo's pass-style maps `@@x` names to
  well-known symbols and its passable layer rejects them; that rejection
  belongs to a later layer (the owner's ruling on `native-js-symbols`), not to
  this codec.
- **D21: `encode` has an output limit.** (owner's ruling on hole
  `syrup-0004`; default from the ruling on `frame-size-default`, decided) A
  value with shared subvalues can have an encoding exponentially larger than
  itself, so without a limit "nothing else is thrown" cannot hold. The count
  is taken during the walk, one value at a time (SYRUP-ENC-17), so `encode`
  stops after O(L) work instead of first building or measuring the whole
  output, and the point at which it stops is defined relative to the other
  encode errors (SYRUP-ENC-15). It reuses `LIMIT_SIZE` with `offset`
  undefined, like every encode error.
- **D22: The stream decoder delivers values through a callback, then throws.**
  (owner's ruling on hole `shared-0008`; it supersedes the "failing push
  returns nothing" part of `stream-failure-semantics`, convention) A failing
  `push` first delivers every value completed before the fault and then
  throws in the same call, as Endo dispatches each message before failing, so
  what a caller receives does not depend on how the bytes were split
  (SYRUP-STREAM-9). Returning an array could not do both, because a call that
  throws returns nothing; carrying the values on the error would make every
  caller handle values in two places. So values go to `onValue` as they
  complete. When `onValue` throws, the decoder stops at once and propagates
  the exception unchanged, but stays usable, with the undelivered bytes kept
  (SYRUP-STREAM-7). This is the least surprising choice: no byte is lost, no
  value is delivered twice, a caller's own exception is never turned into a
  protocol failure or stored and rethrown later, and it is what a direct
  implementation (update the state, then call `onValue`) does anyway. A
  re-entrant `push` would interleave two deliveries on one decoder, so it is
  refused (SYRUP-STREAM-8). `pending` keeps one definition throughout
  (SYRUP-STREAM-5), including after a failure, where the decoder releases its
  buffer but `pending` still reports the bytes it was given and did not
  deliver.
- **D23: Error and decoder property layout.** (no decision record; holes
  `shared-0001` and `shared-0003`, applied here as a convention) `name` lives
  on the prototype as for built-in errors; `code` and `offset` are own,
  enumerable and read-only so that `Object.keys`, `JSON.stringify` and
  structured logging show them. `pending` is a prototype getter so that it
  cannot be assigned by mistake. Methods are defined only for the receiver
  `createStreamDecoder` returned, and `onValue` is called as a plain function
  with one argument, as crypto's `RandomSource` is.
- **D24: Byte arrays are read by their bytes, never through their methods.**
  (no decision record; hole `shared-0002`; extends `fresh-byte-arrays`,
  convention) A subclass may override methods freely (a `Buffer` overrides
  `slice`), so calling them would let the argument choose the bytes or throw
  arbitrary errors. Shadowing the view accessors themselves, or faking a typed
  array, is declared outside the contract instead, so an implementation may
  read `buffer`, `byteOffset` and `byteLength` by ordinary access. For
  example, `new Uint8Array(v.buffer, v.byteOffset, v.byteLength)` yields a
  plain view of the same bytes, and the intrinsic methods of that new view are
  safe to use; `%TypedArray%.prototype.subarray` or `slice` called on the
  argument itself are not, because they consult `constructor` and
  `Symbol.species`.

## Open questions

- **Q1: Whitespace.** Settled by the owner: decision `reject-syrup-whitespace`
  is decided (hole `syrup-0022`). No requirement changes.
- **Q2: NaN strictness.** Settled by the owner: decision
  `reject-noncanonical-nan` is decided (hole `syrup-0023`). No requirement
  changes.
- **Q3: Remaining limit defaults and caps.** The size defaults are settled at
  256 MiB (D10). The depth (128) and digit (1024) defaults, and the caps
  (depth 1000, 100000 digits, 2^52 bytes), remain working choices in
  `syrup-limit-defaults` and `syrup-limits`, both needs-owner. A change would
  affect SYRUP-LIM-1, SYRUP-OPT-2, SYRUP-LIM-5 and vectors V51, V52, M49, M52,
  M53.
