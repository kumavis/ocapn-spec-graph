---
id: locators
prefix: LOC
kind: behaviour
depends: [syrup]
upstream:
  - ocapn:draft-specifications/Locators.md
  - ocapn:draft-specifications/Netlayers.md
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn:implementation-guide/Implementation Guide.md
  - ocapn-test-suite:utils/ocapn_uris.py
  - ocapn-test-suite:netlayers/testing_only_tcp.py
---
# OCapN locators: peer locators and sturdyrefs, in Syrup and as `ocapn://` URIs

This unit defines the two OCapN locators. A **peer locator** names an OCapN
peer: a transport (which netlayer), a designator (which peer on that netlayer,
usually a key) and hints (extra connection data). A **sturdyref** is a peer
locator plus a swiss number, which names one object on that peer. Each has an
in-band form, a Syrup record carried inside CapTP messages (for example
`op:start-session`'s `acceptable-location` and `desc:handoff-give`'s
`exporter-location`), and an out-of-band form, an `ocapn://` URI given to
people. This unit converts between plain immutable TS values, Syrup values
(through the `syrup` contract) and URI strings, validates all three
strictly, and defines peer identity. It does no I/O and knows nothing about
netlayers beyond the field shapes.

## Contract

```ts
import type { SyrupRecord, SyrupValue } from '../syrup/index.ts';

// ---------- Values ----------

/** One hint: [key, value]. */
export type HintEntry = readonly [key: string, value: string];

/** `false` is the Syrup `f` form. An array is the Syrup struct form, and `[]`
 *  is the empty struct `{}`. `false` and `[]` are different values (they encode
 *  differently) that mean the same thing for peer identity. */
export type Hints = false | readonly HintEntry[];

export interface PeerLocator {
  readonly kind: 'peer';
  /** The netlayer name (a Syrup Symbol on the wire). LOC-VAL-1. */
  readonly transport: string;
  /** The netlayer-defined peer name (a Syrup String on the wire). LOC-VAL-2. */
  readonly designator: string;
  readonly hints: Hints;
}

export interface SturdyRef {
  readonly kind: 'sturdyref';
  readonly peer: PeerLocator;
  /** The swiss number (a Syrup ByteArray on the wire). LOC-VAL-6. */
  readonly swissNum: Uint8Array;
}

export type Locator = PeerLocator | SturdyRef;

/** Fixed limits (LOC-LIM-1). Byte counts are UTF-8 bytes. */
export declare const LOCATOR_LIMITS: {
  readonly maxTransportLength: 64;
  readonly maxDesignatorBytes: 1024;
  readonly maxHints: 32;
  readonly maxHintKeyBytes: 64;
  readonly maxHintValueBytes: 1024;
  readonly maxSwissBytes: 1024;
  readonly maxUriLength: 131072;
};

// ---------- Errors ----------

export type LocatorErrorCode =
  // field values (every entry point)
  | 'BAD_TRANSPORT'
  | 'BAD_DESIGNATOR'
  | 'BAD_HINT'
  | 'DUPLICATE_HINT'
  | 'TOO_MANY_HINTS'
  | 'BAD_SWISS'
  // Syrup shape (fromSyrup functions)
  | 'NOT_RECORD'
  | 'WRONG_LABEL'
  | 'WRONG_ARITY'
  | 'BAD_FIELD_TYPE'
  // URI syntax (parseUri)
  | 'URI_TOO_LONG'
  | 'BAD_SCHEME'
  | 'FRAGMENT'
  | 'BAD_CHAR'
  | 'MISSING_SEPARATOR'
  | 'BAD_PERCENT'
  | 'BAD_UTF8'
  | 'BAD_PATH'
  | 'BAD_QUERY';

export declare class LocatorError extends Error {
  readonly name: 'LocatorError';
  readonly code: LocatorErrorCode;
  constructor(code: LocatorErrorCode, message: string);
}

// ---------- Construction ----------

/** `hints` omitted or `undefined` means `false`. */
export declare function peerLocator(transport: string, designator: string, hints?: Hints): PeerLocator;
export declare function sturdyRef(peer: PeerLocator, swissNum: Uint8Array): SturdyRef;

// ---------- Syrup form ----------

export declare function peerToSyrup(peer: PeerLocator): SyrupRecord;
export declare function sturdyRefToSyrup(ref: SturdyRef): SyrupRecord;
export declare function locatorToSyrup(loc: Locator): SyrupRecord;

export declare function peerFromSyrup(value: SyrupValue): PeerLocator;
export declare function sturdyRefFromSyrup(value: SyrupValue): SturdyRef;
/** Dispatches on the record label: `ocapn-peer` or `ocapn-sturdyref`. */
export declare function locatorFromSyrup(value: SyrupValue): Locator;

// ---------- URI form ----------

export declare function formatUri(loc: Locator): string;
export declare function parseUri(uri: string): Locator;

// ---------- Peer identity ----------

/** True iff same transport and same designator; hints are ignored. */
export declare function samePeer(a: PeerLocator, b: PeerLocator): boolean;
/** A string equal for two peers iff `samePeer` is true. Usable as a Map key. */
export declare function peerKey(peer: PeerLocator): string;
```

Observable behaviour that the types do not show:

- **Throws.** For arguments that satisfy the TypeScript parameter types, every
  function here either returns or throws a `LocatorError` (`instanceof
  LocatorError` and `instanceof Error`). Its `code` identifies the failure;
  its `message` is not part of the contract. Nothing else is thrown: no
  `SyrupError`, `TypeError`, `RangeError` or `URIError`, and no stack
  overflow. When an input has several faults, the code reported is the first
  one in the check order the requirements fix (LOC-VAL-7, LOC-SYR-5,
  LOC-SYR-6, LOC-URIP-14).
- **Validation everywhere.** Every function that takes a `PeerLocator`,
  `SturdyRef` or `Locator` validates it with the same rules (LOC-VAL-8). It
  also accepts objects this unit did not create, such as object literals,
  unfrozen objects and hints in any order. So no function can produce a
  Syrup value or URI that this unit would reject on the way back in.
- **Outside the contract.** Behaviour is unspecified, and checks must not
  exercise it, for:
  - arguments that violate their TypeScript parameter types. Examples: a
    non-string `uri`; a `Locator` whose `kind` is neither `'peer'` nor
    `'sturdyref'`; a `PeerLocator` whose `transport` is not a `string`; a
    `swissNum` that is not a `Uint8Array`; a hints array with an element that
    is not a 2-element array of strings; a `SyrupValue` argument that is not a
    value the `syrup` contract's types describe. A `SyrupValue` of the wrong
    *Syrup* type is a typed value and is inside the contract (LOC-SYR-5);
  - objects with accessor properties (getters) or `Proxy` objects whose reads
    throw, have side effects or return different results on repeated reads,
    and how many times each property is read;
  - `Uint8Array`s whose `ArrayBuffer` is detached, or that are backed by a
    `SharedArrayBuffer`.
- **Immutability and aliasing.** No function mutates its arguments. Every
  `PeerLocator`, `SturdyRef`, hints array and hint entry returned is a new
  frozen object (LOC-TYPE-1 to LOC-TYPE-3). It is never `===` to an argument
  or to part of one. A `Uint8Array` cannot be frozen. Every `swissNum`
  returned, and every byte array inside a returned Syrup value, is a fresh
  copy that shares no memory with any argument. If a caller mutates such an
  array, only that one value changes, and it stays valid because every byte
  string of its length is valid.
- **No library URI semantics.** The URI grammar is defined here in full
  (LOC-URIF-*, LOC-URIP-*). The WHATWG `URL` and `URLSearchParams` classes,
  `encodeURIComponent` and `decodeURIComponent` all differ from it in places.
  For example, `encodeURIComponent` leaves `!'()*` unescaped,
  `decodeURIComponent` throws `URIError`, and `URLSearchParams` accepts
  invalid percent sequences. An implementation may use them only where the
  result is identical to the rules here.
- **Resources.** These are the bounds NQ-1 is measured against. `parseUri`
  costs O(`uri.length`) time and memory, and any `uri` longer than
  `maxUriLength` is rejected in O(1) (LOC-URIP-1). The `fromSyrup` functions
  cost O(the total UTF-16 length of the strings, plus the byte length of the
  byte array, that they read from the fields named in LOC-SYR-5 and
  LOC-SYR-6). A struct with more than `maxHints` entries is rejected before
  any entry is read. Every other function costs O(n log n), where n is the
  total size of its argument's strings and bytes. Recursion depth never
  depends on input: a sturdyref holds one peer record, which holds nothing
  nested, so NQ-2 needs no configurable limit.
- **Determinism.** Every output depends only on the argument values. The
  order of hint entries given to any function never affects its output
  (LOC-CTOR-2).

## Requirements

### Definitions used below

- **LOC-DEF-1** *UTF-8 length* of a string is the byte length of its UTF-8
  encoding. For a well-formed string this equals
  `new TextEncoder().encode(s).length`. *Well-formed* means
  `String.prototype.isWellFormed` is true. *Key order* is ascending
  `compareBytes` (from the `syrup` contract) order of the UTF-8 encodings of
  the hint keys. This is not JS `<` on strings: `'\uFF61'` sorts before
  `'\u{1F600}'` (vector U21).
- **LOC-DEF-2** The *normal form* of a valid peer locator `p` is
  `{ kind: 'peer', transport: p.transport, designator: p.designator, hints }`.
  Here `hints` is `false` if `p.hints` is `false`; otherwise it is a new array
  of new `[key, value]` pairs, one for each entry of `p.hints`, in key order.
  The strings are copied unchanged, with no Unicode normalisation and no case
  folding. The normal form of a valid sturdyref `r` is
  `{ kind: 'sturdyref', peer: <normal form of r.peer>, swissNum: <copy of the bytes of r.swissNum> }`.
  In this node, "deep-equals" means `node:assert`'s `deepStrictEqual`, and
  "returns the normal form" means the result deep-equals the normal form and
  meets LOC-TYPE-1 to LOC-TYPE-3.

### Returned values

- **LOC-TYPE-1** Every `PeerLocator` that a function of this unit returns,
  including one nested in a returned `SturdyRef`, is a new object.
  `Object.isFrozen` is true for it, its prototype is `Object.prototype`, and
  `Object.keys` returns exactly `['kind', 'transport', 'designator', 'hints']`.
  Its `kind` is `'peer'`.
- **LOC-TYPE-2** Every returned `SturdyRef` is a new object. It is frozen, its
  prototype is `Object.prototype`, and `Object.keys` returns exactly
  `['kind', 'peer', 'swissNum']`. Its `kind` is `'sturdyref'`. Its `swissNum`
  has prototype `Uint8Array.prototype` (never a `Buffer`), satisfies
  `byteOffset === 0` and `byteLength === buffer.byteLength`, shares no memory
  with any argument, and is not frozen.
- **LOC-TYPE-3** A returned `hints` is either `false` or a frozen array with
  prototype `Array.prototype` and no holes. Each element is a frozen array of
  length 2 holding two strings, `[key, value]`. Elements are in key order, and
  no two keys are equal.

### Field validation (applies at every entry point)

- **LOC-VAL-1** A transport is valid iff it has 1 to 64 UTF-16 code units
  (`maxTransportLength`) and each one is in `a`–`z` (U+0061–U+007A), `0`–`9`
  (U+0030–U+0039), `_` (U+005F) or `-` (U+002D). Otherwise the failure is
  `BAD_TRANSPORT`. Upper-case letters, `.` and every other character are
  invalid. Nothing is case-folded or trimmed.
- **LOC-VAL-2** A designator is valid iff it is non-empty, well-formed, and
  has a UTF-8 length of at most 1024 (`maxDesignatorBytes`). Otherwise the
  failure is `BAD_DESIGNATOR`. Every other code point is allowed, including
  `.`, `/`, `%`, space, U+0000 and U+FEFF, in any position (vectors U5–U7,
  U14, U16). Case is significant.
- **LOC-VAL-3** A hint key is valid iff it is non-empty, well-formed, and has
  a UTF-8 length of at most 64 (`maxHintKeyBytes`). Otherwise the failure is
  `BAD_HINT`.
- **LOC-VAL-4** A hint value is valid iff it is well-formed and has a UTF-8
  length of at most 1024 (`maxHintValueBytes`). The empty string is valid.
  Otherwise the failure is `BAD_HINT`.
- **LOC-VAL-5** A hints value `h` is checked as follows. `false` is valid.
  For an array: if `h.length > 32` (`maxHints`), the failure is
  `TOO_MANY_HINTS`, decided before any entry is read. Otherwise the entries
  are checked in the order given. For each entry: the key (LOC-VAL-3), then
  the value (LOC-VAL-4), then the duplicate check. If the key is `===` to the
  key of an earlier entry, the failure is `DUPLICATE_HINT`. `[]` is valid.
- **LOC-VAL-6** A swiss number is valid iff its `byteLength` is 1 to 1024
  (`maxSwissBytes`). Otherwise the failure is `BAD_SWISS`. Any byte values are
  allowed.
- **LOC-VAL-7** Peer locator fields are checked in the order transport
  (LOC-VAL-1), designator (LOC-VAL-2), hints (LOC-VAL-5), and the first
  failure is thrown. For a sturdyref, its peer is checked first, then its
  swiss number (LOC-VAL-6).
- **LOC-VAL-8** `sturdyRef`, `peerToSyrup`, `sturdyRefToSyrup`,
  `locatorToSyrup`, `formatUri`, `samePeer` and `peerKey` validate each
  locator argument by LOC-VAL-7 before doing anything else, and throw the
  first failure. `samePeer` validates `a` fully before `b`. They read only
  `kind` (to tell a peer from a sturdyref), `transport`, `designator`,
  `hints`, `peer` and `swissNum`, and ignore every other property. They
  accept any object of the right TypeScript type, frozen or not, with hints
  in any order, and compute their result from its normal form.

### Construction

- **LOC-CTOR-1** `peerLocator(t, d, h)` treats an omitted or `undefined` `h`
  as `false`. It validates `{ transport: t, designator: d, hints: h }` by
  LOC-VAL-7 and returns its normal form.
- **LOC-CTOR-2** For valid arguments, the result of every function in this
  unit is the same (deep-equal, or `===` for strings and booleans) when the
  hints entries of its argument are permuted. For invalid arguments the
  reported code may depend on entry order (LOC-VAL-5). For example,
  `peerLocator('tcp', 'd', [['b', '1'], ['a', '2']])` deep-equals
  `peerLocator('tcp', 'd', [['a', '2'], ['b', '1']])`.
- **LOC-CTOR-3** `sturdyRef(peer, swissNum)` validates `peer`, then
  `swissNum` (LOC-VAL-7), and returns the normal form. Its `peer` is a new
  object, never `===` to the argument. Its `swissNum` is a copy of exactly the
  bytes in the argument's view (`byteOffset` for `byteLength` bytes). A
  `Buffer` or other `Uint8Array` subclass argument is accepted, and the copy
  is a plain `Uint8Array`.

### Syrup form

- **LOC-SYR-1** `peerToSyrup(p)` returns
  `record(symbol('ocapn-peer'), [symbol(n.transport), n.designator, H])`,
  where `n` is the normal form of `p`. `H` is `false` when `n.hints` is
  `false`, and otherwise `struct(E)`, where `E` lists the entries of
  `n.hints` in key order. It is built with the `syrup` contract's `record`,
  `symbol` and `struct` helpers. So `false` hints encode as `f` (0x66), `[]`
  encodes as `{}` (0x7b 0x7d), and the struct's wire order is Syrup's
  canonical order, which can differ from key order (vector U22).
- **LOC-SYR-2** `sturdyRefToSyrup(r)` returns
  `record(symbol('ocapn-sturdyref'), [peerToSyrup(r.peer), S])`, where `S` is
  a new plain `Uint8Array` holding a copy of the bytes of `r.swissNum`.
  `locatorToSyrup(x)` returns `peerToSyrup(x)` when `x.kind === 'peer'`, and
  `sturdyRefToSyrup(x)` when `x.kind === 'sturdyref'`.
- **LOC-SYR-3** For every valid locator `x`, the bytes `encode(locatorToSyrup(x))`
  are those given by the Syrup encoding of LOC-SYR-1 and LOC-SYR-2. In
  particular a peer is `<` `10'ocapn-peer` transport-symbol designator-string
  hints `>`, and a sturdyref is `<` `15'ocapn-sturdyref` peer-record
  swiss-bytearray `>` (vectors U1–U30, S1–S3).
- **LOC-SYR-4** `peerFromSyrup(v)` returns the normal form of the peer locator
  that `v` encodes. It applies these checks in order and throws the first
  failure:
  1. `v` is not a record (`!isRecord(v)`) → `NOT_RECORD`;
  2. the label is not the Symbol `ocapn-peer` (`!isSymbol(v.label, 'ocapn-peer')`,
     so this includes a String label `"ocapn-peer"`) → `WRONG_LABEL`;
  3. `v.fields.length !== 3` → `WRONG_ARITY`;
  4. `fields[0]` is not a Symbol → `BAD_FIELD_TYPE`; its `name` fails
     LOC-VAL-1 → `BAD_TRANSPORT`;
  5. `fields[1]` is not a `string` → `BAD_FIELD_TYPE`; it fails LOC-VAL-2 →
     `BAD_DESIGNATOR`;
  6. `fields[2]` is `false` → hints `false`. Otherwise, if it is not a struct
     (`!isStruct`), for example `true`, a list, a record or a string →
     `BAD_FIELD_TYPE`;
  7. for a struct: if `entries.length > 32` → `TOO_MANY_HINTS`. Otherwise the
     entries are checked in `entries` order. For each entry: a key that is not
     a `string`, or that fails LOC-VAL-3 → `BAD_HINT`; a value that is not a
     `string`, or that fails LOC-VAL-4 → `BAD_HINT`; a key `===` to an
     earlier entry's key → `DUPLICATE_HINT`. The hints are the entries as
     `[key, value]` pairs in key order, so an empty struct gives `[]`.
- **LOC-SYR-5** No field is ignored and no extra field is tolerated: arity is
  exact (LOC-SYR-4 step 3, LOC-SYR-6 step 3). A String in the swiss position
  (the form in Locators.md and the Implementation Guide examples) and a URI
  string in place of a peer record are both rejected (vectors F1, F29).
- **LOC-SYR-6** `sturdyRefFromSyrup(v)` applies these checks in order:
  1. not a record → `NOT_RECORD`;
  2. label is not the Symbol `ocapn-sturdyref` → `WRONG_LABEL`;
  3. `v.fields.length !== 2` → `WRONG_ARITY`;
  4. `fields[0]` is processed exactly as `peerFromSyrup(fields[0])`, and any
     error it throws propagates unchanged (so a non-record peer field is
     `NOT_RECORD`);
  5. `fields[1]` is not a `Uint8Array` → `BAD_FIELD_TYPE`; it fails LOC-VAL-6
     → `BAD_SWISS`.
  It returns the normal form. Its `swissNum` is a copy that shares no memory
  with `v`.
- **LOC-SYR-7** `locatorFromSyrup(v)` throws `NOT_RECORD` if `v` is not a
  record. If the label is the Symbol `ocapn-peer` it returns
  `peerFromSyrup(v)`; if the label is the Symbol `ocapn-sturdyref` it returns
  `sturdyRefFromSyrup(v)`; otherwise it throws `WRONG_LABEL`.

### URI form: formatting

- **LOC-URIF-1** *Percent-encoding* `PE(bytes)` maps each byte to text. A byte
  that is an RFC 3986 *unreserved* character (`A`–`Z`, `a`–`z`, `0`–`9`, `-`,
  `.`, `_`, `~`) becomes that character. Every other byte becomes `%`
  followed by two **upper-case** hex digits. A string is percent-encoded as
  `PE` of its UTF-8 encoding.
- **LOC-URIF-2** For a peer locator with normal form `n`, `formatUri` returns
  `'ocapn://' + PE(n.designator) + '.' + n.transport + Q(n.hints)`. Here
  `Q(false)` and `Q([])` are `''`. For a non-empty array, `Q(h)` is `'?'`
  followed by the entries in key order, each written as `PE(key) + '=' + PE(value)`
  and joined with `'&'`. The transport is written as-is (LOC-VAL-1 makes it
  unreserved).
- **LOC-URIF-3** For a sturdyref with normal form `r`, `formatUri` returns
  `'ocapn://' + PE(r.peer.designator) + '.' + r.peer.transport + '/s/' + PE(r.swissNum) + Q(r.peer.hints)`.
- **LOC-URIF-4** So `formatUri`'s output consists only of unreserved
  characters and `:`, `/`, `?`, `=`, `&` and `%`. Its scheme is lower-case,
  every hex digit is upper-case, and it never contains `+`, `#`, an empty
  query or a trailing `/`. Its `length` is at most `maxUriLength` for every
  valid locator (LOC-LIM-1).

### URI form: parsing

In this section, *U* is the RFC 3986 unreserved set `A`–`Z` `a`–`z` `0`–`9`
`-` `.` `_` `~`, and *SD* is the RFC 3986 sub-delims set `!` `$` `&` `'` `(`
`)` `*` `+` `,` `;` `=`. Characters are UTF-16 code units of `uri`.
"Contains" and "split" work on raw characters, before any percent-decoding.

- **LOC-URIP-1** If `uri.length > 131072` (`maxUriLength`), `parseUri`
  throws `URI_TOO_LONG` before it examines any character.
- **LOC-URIP-2** The first 8 characters must equal `ocapn://` under ASCII
  case-insensitive comparison, in which only `A`–`Z` are folded to `a`–`z`.
  Otherwise `parseUri` throws `BAD_SCHEME`, which includes inputs shorter than
  8 characters, leading whitespace, and `ocapn:` without `//`. Let `R` be
  the rest of `uri` after those 8 characters.
- **LOC-URIP-3** If `R` contains `#`, `parseUri` throws `FRAGMENT`.
- **LOC-URIP-4** If `R` contains `?`, then `P` is the part before the first
  `?` and `Q` is the part after it. `Q` may be empty and may contain further
  `?`. Otherwise `P` is `R` and there is no query. `A` (the authority) is `P`
  up to, but not including, its first `/`, or all of `P` if it has no `/`.
  `T` (the path) is the rest of `P`, which is empty or starts with `/`.
- **LOC-URIP-5** Every character of `A` must be in *U*, *SD* or `%`.
  Otherwise `parseUri` throws `BAD_CHAR`. So userinfo (`@`), ports (`:`), IP
  literals (`[`, `]`), spaces, `\` and every non-ASCII character are
  rejected.
- **LOC-URIP-6** If `A` contains no `.`, `parseUri` throws
  `MISSING_SEPARATOR`. Otherwise `A` is split at its **last** `.`: `Draw` is
  the part before it and `Traw` the part after it.
- **LOC-URIP-7** `Traw` is the transport, taken verbatim with no
  percent-decoding, and validated by LOC-VAL-1 (`BAD_TRANSPORT`). So `%`,
  sub-delims and upper-case letters in the transport position are
  `BAD_TRANSPORT`.
- **LOC-URIP-8** *Percent-decoding* `PD(s, plusIsSpace)` scans `s` from left
  to right and produces bytes:
  - `%` followed by two hex digits (`0`–`9`, `A`–`F`, `a`–`f`) gives that
    byte;
  - `%` not followed by two hex digits, including at the end of `s`, throws
    `BAD_PERCENT`;
  - when `plusIsSpace` is true, `+` gives byte 0x20;
  - every other character gives its ASCII code. After LOC-URIP-5, 11 and 13,
    all such characters are ASCII.
- **LOC-URIP-9** *UTF-8 decoding* `UD(bytes)` returns the string the bytes
  encode. If they are not well-formed UTF-8 per RFC 3629, it throws
  `BAD_UTF8`. Ill-formed means: an invalid or truncated sequence, an overlong
  form, an encoded surrogate (U+D800–U+DFFF), or a code point above U+10FFFF.
  A leading EF BB BF is kept as U+FEFF and is not stripped as a BOM. This is
  the behaviour of `new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })`.
- **LOC-URIP-10** The designator is `UD(PD(Draw, false))`, validated by
  LOC-VAL-2 (`BAD_DESIGNATOR`). A raw `+` in the designator stands for itself.
  A `%2E` decodes to `.` inside the designator and does not act as the
  separator.
- **LOC-URIP-11** If `T` is empty, the result is a peer locator. Otherwise:
  `T` must start with `/s/` (lower-case `s`), else `BAD_PATH`. Let `G` be the
  rest of `T`. If `G` contains `/`, the result is `BAD_PATH`. Every
  character of `G` must be in *U*, *SD*, `:`, `@` or `%`, else `BAD_CHAR`.
  The swiss number is `PD(G, false)` as bytes, with no UTF-8 decoding, so a
  raw `+` is byte 0x2B. It is validated by LOC-VAL-6 (`BAD_SWISS`, which
  covers `/s/` with nothing after it). The result is a sturdyref.
- **LOC-URIP-12** If there is no query, or `Q` is empty, the hints are
  `false`.
- **LOC-URIP-13** For a non-empty `Q`:
  1. every character of `Q` must be in *U*, *SD*, `:`, `@`, `/`, `?` or `%`,
     else `BAD_CHAR`;
  2. `Q` is split at every `&` into pairs, so k `&` characters give k + 1
     pairs. More than 32 pairs is `TOO_MANY_HINTS`;
  3. each pair is processed from left to right:
     - a pair with no `=`, including an empty pair, is `BAD_QUERY`;
     - otherwise it is split at its **first** `=`;
     - the key is `UD(PD(keyRaw, true))`, and then the value is
       `UD(PD(valueRaw, true))`. Either can throw `BAD_PERCENT` or
       `BAD_UTF8`;
     - the key is checked by LOC-VAL-3, then the value by LOC-VAL-4
       (`BAD_HINT`);
     - a decoded key `===` to an earlier pair's decoded key is
       `DUPLICATE_HINT`.

  The hints are the decoded pairs in key order, which is never `[]`.
- **LOC-URIP-14** The checks run in this order, and the first failure is
  thrown: LOC-URIP-1, 2, 3, 5, 6, 7; then LOC-URIP-10 (`PD`, then `UD`, then
  LOC-VAL-2); then LOC-URIP-11 (in the order written); then LOC-URIP-13 (in
  the order written). So the authority is fully checked before the path, and
  the path before the query.
- **LOC-URIP-15** On success, `parseUri` returns the normal form of the
  locator it parsed: a `PeerLocator` when `T` is empty, otherwise a
  `SturdyRef`. No other input is accepted. In particular `parseUri` does not
  trim, does not accept IRIs (raw non-ASCII), and does not accept a trailing
  `/` or any path other than `/s/<segment>`.

### Peer identity

- **LOC-ID-1** `samePeer(a, b)` validates `a`, then `b` (LOC-VAL-8). It
  returns `true` iff `a.transport === b.transport` and
  `a.designator === b.designator`. Hints are ignored entirely, so `false`,
  `[]` and any two different hint sets all compare equal. There is no Unicode
  normalisation and no case folding.
- **LOC-ID-2** `peerKey(p)` validates `p` and returns
  `'ocapn://' + PE(p.designator) + '.' + p.transport`, which equals
  `formatUri(peerLocator(p.transport, p.designator))`.
- **LOC-ID-3** For all valid `a` and `b`, `peerKey(a) === peerKey(b)` iff
  `samePeer(a, b)`.

### Round trips

- **LOC-RT-1** For every valid peer locator `p`, `peerFromSyrup(peerToSyrup(p))`
  returns the normal form of `p`. For every valid sturdyref `r`,
  `sturdyRefFromSyrup(sturdyRefToSyrup(r))` returns the normal form of `r`.
  `locatorFromSyrup(locatorToSyrup(x))` does the same for both. Hints `[]`
  and `false` are each preserved.
- **LOC-RT-2** For every byte string `b` such that `decode(b)` succeeds and
  `locatorFromSyrup(decode(b))` succeeds, `encode(locatorToSyrup(locatorFromSyrup(decode(b))))`
  is byte-identical to `b`. The same holds through `peerFromSyrup` with
  `peerToSyrup`, and through `sturdyRefFromSyrup` with `sturdyRefToSyrup`.
- **LOC-RT-3** For every valid locator `x`, `parseUri(formatUri(x))` returns
  the normal form of `x`, except that hints `[]` come back as `false`. This
  is the only information the URI form loses.
- **LOC-RT-4** For every `u` that `parseUri` accepts, let
  `c = formatUri(parseUri(u))`. Then `parseUri(c)` deep-equals `parseUri(u)`,
  and `formatUri(parseUri(c)) === c`. `c` is *the canonical form* of `u`, and
  `u` is canonical iff `u === c`.

### Errors and limits

- **LOC-ERR-1** Every failure that the requirements name is thrown as a
  `LocatorError` whose `code` is the code named. `err.name === 'LocatorError'`,
  `err instanceof LocatorError` and `err instanceof Error` all hold.
- **LOC-ERR-2** `new LocatorError(code, message)` returns an object whose
  `code` is `code`, whose `message` is `message`, and whose `name` is
  `'LocatorError'`.
- **LOC-ERR-3** For arguments that satisfy the TypeScript parameter types, no
  function throws anything other than a `LocatorError` (see "Throws").
- **LOC-LIM-1** `LOCATOR_LIMITS` is a frozen object that deep-equals
  `{ maxTransportLength: 64, maxDesignatorBytes: 1024, maxHints: 32, maxHintKeyBytes: 64, maxHintValueBytes: 1024, maxSwissBytes: 1024, maxUriLength: 131072 }`.
  `Object.keys` returns the keys in that order. The limits are fixed and
  cannot be configured. They are chosen so that the longest valid locator
  formats to 110604 characters, below `maxUriLength`, so LOC-RT-3 has no
  exceptions.
- **LOC-LIM-2** `parseUri` runs in time linear in `uri.length` for every
  input, including inputs with many `%`, `&`, `=` or `.` characters, and
  in O(1) for inputs longer than `maxUriLength`. `peerFromSyrup` and
  `sturdyRefFromSyrup` decide `TOO_MANY_HINTS` without reading any struct
  entry, and otherwise run in time linear in the size of the fields they
  read. No function's recursion depth depends on its input. The NQ-1 scaling
  tests apply to `parseUri`, which is given inputs of length n and 8n, both at
  most `maxUriLength`, and to `peerFromSyrup` on designators and hint values
  of growing size.

## Vectors

Notation:

- `hex('…')` is a test-side helper that returns a plain `Uint8Array` from hex
  digits. `toHex(bytes)` is its inverse, using lower-case digits.
- `symbol`, `struct`, `record`, `encode` and `decode` come from the `syrup`
  contract.
- `P` stands for `record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false])`.
- "deep-equals" is `assert.deepStrictEqual`. A `LocatorError` column gives
  the expected `code`.
- In JS string literals, `\uXXXX` and `\u{X}` escapes mean exactly the code
  points written.

Every Syrup hex string below was produced by encoding the value with
`ocapn-test-suite/contrib/syrup.py` (Python 3). Every URI result and error code
was checked against a direct Python transcription of LOC-VAL-*, LOC-URIF-*
and LOC-URIP-*. Every vector is self-contained.

### U — valid triples

For each row, all four hold:

- (a) `parseUri(uri)` deep-equals `locator`;
- (b) `formatUri(locator) === uri`;
- (c) `toHex(encode(locatorToSyrup(locator))) === syrup`;
- (d) `locatorFromSyrup(decode(hex(syrup)))` deep-equals `locator`.

| # | uri (canonical) | locator | syrup (hex) |
|---|---|---|---|
| U1 | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` | `3c3130276f6361706e2d7065657235276f6e696f6e3322616263663e` |
| U2 | `ocapn://vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion` | `peerLocator('onion', 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd')` | `3c3130276f6361706e2d7065657235276f6e696f6e353622767777367962616c34626437737a6d676e6379727575637067666b7161687a64646933376b7463656f336168376e676d636f706e70797964663e` |
| U3 | `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=127.0.0.1&port=22045` | `peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']])` | `3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7933322261326566363964646435663834383430393730363132666636363066353035387b3422686f737439223132372e302e302e313422706f7274352232323034357d3e` |
| U4 | `ocapn://a.b.c.tcp` | `peerLocator('tcp', 'a.b.c')` | `3c3130276f6361706e2d7065657233277463703522612e622e63663e` |
| U5 | `ocapn://x..tcp` | `peerLocator('tcp', 'x.')` | `3c3130276f6361706e2d7065657233277463703222782e663e` |
| U6 | `ocapn://.x.tcp` | `peerLocator('tcp', '.x')` | `3c3130276f6361706e2d70656572332774637032222e78663e` |
| U7 | `ocapn://..tcp` | `peerLocator('tcp', '.')` | `3c3130276f6361706e2d70656572332774637031222e663e` |
| U8 | `ocapn://QmYyQSo1c1Ym7orWxLYvCrM2EmxFTANf8wXmmE7DWjhx4N.libp2p` | `peerLocator('libp2p', 'QmYyQSo1c1Ym7orWxLYvCrM2EmxFTANf8wXmmE7DWjhx4N')` | `3c3130276f6361706e2d7065657236276c6962703270343622516d597951536f316331596d376f7257784c597643724d32456d784654414e663877586d6d453744576a6878344e663e` |
| U9 | `ocapn://a%20b.tcp` | `peerLocator('tcp', 'a b')` | `3c3130276f6361706e2d7065657233277463703322612062663e` |
| U10 | `ocapn://a%2Fb%3Fc%23d.tcp` | `peerLocator('tcp', 'a/b?c#d')` | `3c3130276f6361706e2d7065657233277463703722612f623f632364663e` |
| U11 | `ocapn://bj%C3%B6rn.tcp` | `peerLocator('tcp', 'bj\u00F6rn')` | `3c3130276f6361706e2d7065657233277463703622626ac3b6726e663e` |
| U12 | `ocapn://100%25.tcp` | `peerLocator('tcp', '100%')` | `3c3130276f6361706e2d706565723327746370342231303025663e` |
| U13 | `ocapn://A-Z_a~z.0-9.tcp` | `peerLocator('tcp', 'A-Z_a~z.0-9')` | `3c3130276f6361706e2d706565723327746370313122412d5a5f617e7a2e302d39663e` |
| U14 | `ocapn://%00.tcp` | `peerLocator('tcp', '\u0000')` | `3c3130276f6361706e2d706565723327746370312200663e` |
| U15 | `ocapn://%F0%9F%98%80.tcp` | `peerLocator('tcp', '\u{1F600}')` | `3c3130276f6361706e2d7065657233277463703422f09f9880663e` |
| U16 | `ocapn://%EF%BB%BFx.tcp` | `peerLocator('tcp', '\uFEFFx')` | `3c3130276f6361706e2d7065657233277463703422efbbbf78663e` |
| U17 | `ocapn://k.p2p_v2-x9` | `peerLocator('p2p_v2-x9', 'k')` | `3c3130276f6361706e2d7065657239277032705f76322d783931226b663e` |
| U18 | `ocapn://d.tcp?flag=` | `peerLocator('tcp', 'd', [['flag', '']])` | `3c3130276f6361706e2d7065657233277463703122647b3422666c616730227d3e` |
| U19 | `ocapn://d.tcp?k=a%20b%2Bc` | `peerLocator('tcp', 'd', [['k', 'a b+c']])` | `3c3130276f6361706e2d7065657233277463703122647b31226b35226120622b637d3e` |
| U20 | `ocapn://d.tcp?a%3Db%26c=x%3Dy%26z` | `peerLocator('tcp', 'd', [['a=b&c', 'x=y&z']])` | `3c3130276f6361706e2d7065657233277463703122647b3522613d6226633522783d79267a7d3e` |
| U21 | `ocapn://d.tcp?%EF%BD%A1=1&%F0%9F%98%80=2` | `peerLocator('tcp', 'd', [['\uFF61', '1'], ['\u{1F600}', '2']])` | `3c3130276f6361706e2d7065657233277463703122647b3322efbda13122313422f09f98803122327d3e` |
| U22 | `ocapn://d.tcp?aa=2&b=1` | `peerLocator('tcp', 'd', [['aa', '2'], ['b', '1']])` | `3c3130276f6361706e2d7065657233277463703122647b312262312231322261613122327d3e` |
| U23 | `ocapn://d.tcp?k=%E7%86%8A` | `peerLocator('tcp', 'd', [['k', '\u718A']])` | `3c3130276f6361706e2d7065657233277463703122647b31226b3322e7868a7d3e` |
| U24 | `ocapn://abc.onion/s/my-object` | `sturdyRef(peerLocator('onion', 'abc'), hex('6d792d6f626a656374'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e3322616263663e393a6d792d6f626a6563743e` |
| U25 | `ocapn://vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion/s/JadQ0%2B%2BRzsD4M%2B40uLxTWVaVqM10DcBJ` | `sturdyRef(peerLocator('onion', 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd'), hex('4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e353622767777367962616c34626437737a6d676e6379727575637067666b7161687a64646933376b7463656f336168376e676d636f706e70797964663e33323a4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a3e` |
| U26 | `ocapn://d.tcp/s/%00%FF%2F` | `sturdyRef(peerLocator('tcp', 'd'), hex('00ff2f'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e333a00ff2f3e` |
| U27 | `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only/s/gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB?host=127.0.0.1&port=22045` | `sturdyRef(peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]), hex('676930324931716768497750694b474b6c654351414f687079335a7459527042'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7933322261326566363964646435663834383430393730363132666636363066353035387b3422686f737439223132372e302e302e313422706f7274352232323034357d3e33323a676930324931716768497750694b474b6c654351414f687079335a74595270423e` |
| U28 | `ocapn://d.tcp/s/a.b~c_d-e` | `sturdyRef(peerLocator('tcp', 'd'), hex('612e627e635f642d65'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e393a612e627e635f642d653e` |
| U29 | `ocapn://d.tcp/s/%80%81%82%83` | `sturdyRef(peerLocator('tcp', 'd'), hex('80818283'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e343a808182833e` |
| U30 | `ocapn://d.e.tcp/s/%25` | `sturdyRef(peerLocator('tcp', 'd.e'), hex('25'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703322642e65663e313a253e` |

Notes:

- U22: the URI lists `aa` before `b` (key order), but Syrup's canonical
  struct order puts `1"b` before `2"aa`, because the length prefix is
  compared first.
- U21: key order is UTF-8 byte order, so U+FF61 (`ef bd a1`) comes before
  U+1F600 (`f0 9f 98 80`), although JS `<` orders them the other way.
- U25 and U27: the swiss numbers are the test suite's ASCII swiss numbers as
  bytes. U25's raw-`+` spelling is accepted on input (table N, N17).

### N — accepted non-canonical URIs

For each row, `parseUri(input)` deep-equals `locator`, and
`formatUri(parseUri(input)) === canonical`.

| # | input | canonical | locator |
|---|---|---|---|
| N1 | `OCAPN://abc.onion` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N2 | `OcApN://abc.onion` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N3 | `ocapn://abc.onion?` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N4 | `ocapn://bj%c3%b6rn.tcp` | `ocapn://bj%C3%B6rn.tcp` | `peerLocator('tcp', 'bj\u00F6rn')` |
| N5 | `ocapn://%61bc.onion` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N6 | `ocapn://a%2Eb.tcp` | `ocapn://a.b.tcp` | `peerLocator('tcp', 'a.b')` |
| N7 | `ocapn://a%2eb.tcp` | `ocapn://a.b.tcp` | `peerLocator('tcp', 'a.b')` |
| N8 | `ocapn://a!$&'()*+,;=b.tcp` | `ocapn://a%21%24%26%27%28%29%2A%2B%2C%3B%3Db.tcp` | `peerLocator('tcp', 'a!$&\'()*+,;=b')` |
| N9 | `ocapn://d.tcp?port=1&host=x` | `ocapn://d.tcp?host=x&port=1` | `peerLocator('tcp', 'd', [['host', 'x'], ['port', '1']])` |
| N10 | `ocapn://d.tcp?k=a+b` | `ocapn://d.tcp?k=a%20b` | `peerLocator('tcp', 'd', [['k', 'a b']])` |
| N11 | `ocapn://d.tcp?k=a%2Bb` | `ocapn://d.tcp?k=a%2Bb` | `peerLocator('tcp', 'd', [['k', 'a+b']])` |
| N12 | `ocapn://d.tcp?k=a=b` | `ocapn://d.tcp?k=a%3Db` | `peerLocator('tcp', 'd', [['k', 'a=b']])` |
| N13 | `ocapn://d.tcp?%6B=%7E` | `ocapn://d.tcp?k=~` | `peerLocator('tcp', 'd', [['k', '~']])` |
| N14 | `ocapn://d.tcp?k=a/b?c` | `ocapn://d.tcp?k=a%2Fb%3Fc` | `peerLocator('tcp', 'd', [['k', 'a/b?c']])` |
| N15 | `ocapn://d.tcp?k=!$'()*,;:@` | `ocapn://d.tcp?k=%21%24%27%28%29%2A%2C%3B%3A%40` | `peerLocator('tcp', 'd', [['k', '!$\'()*,;:@']])` |
| N16 | `ocapn://d.tcp?k+1=v` | `ocapn://d.tcp?k%201=v` | `peerLocator('tcp', 'd', [['k 1', 'v']])` |
| N17 | `ocapn://abc.onion/s/JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ` | `ocapn://abc.onion/s/JadQ0%2B%2BRzsD4M%2B40uLxTWVaVqM10DcBJ` | `sturdyRef(peerLocator('onion', 'abc'), hex('4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a'))` |
| N18 | `ocapn://d.tcp/s/a:b@c` | `ocapn://d.tcp/s/a%3Ab%40c` | `sturdyRef(peerLocator('tcp', 'd'), hex('613a624063'))` |
| N19 | `ocapn://d.tcp/s/!$&'()*+,;=` | `ocapn://d.tcp/s/%21%24%26%27%28%29%2A%2B%2C%3B%3D` | `sturdyRef(peerLocator('tcp', 'd'), hex('2124262728292a2b2c3b3d'))` |
| N20 | `ocapn://d.tcp/s/%7e%2d` | `ocapn://d.tcp/s/~-` | `sturdyRef(peerLocator('tcp', 'd'), hex('7e2d'))` |
| N21 | `ocapn://d.tcp/s/x?` | `ocapn://d.tcp/s/x` | `sturdyRef(peerLocator('tcp', 'd'), hex('78'))` |
| N22 | `ocapn://d.tcp/s/x?b=2&a=1` | `ocapn://d.tcp/s/x?a=1&b=2` | `sturdyRef(peerLocator('tcp', 'd', [['a', '1'], ['b', '2']]), hex('78'))` |

### S — Syrup-only behaviour (`{}` hints, caller-built structs)

| # | call | expected |
|---|---|---|
| S1 | `locatorFromSyrup(decode(hex('3c3130276f6361706e2d7065657233277463703122647b7d3e')))` (`<10'ocapn-peer3'tcp1"d{}>`) | deep-equals `peerLocator('tcp', 'd', [])`; re-encoding with `encode(locatorToSyrup(…))` gives the same hex; `formatUri` gives `ocapn://d.tcp`; `parseUri('ocapn://d.tcp')` gives `peerLocator('tcp', 'd')` (hints `false`, LOC-RT-3) |
| S2 | `toHex(encode(sturdyRefToSyrup(sturdyRef(peerLocator('onion', 'abc', []), hex('6d792d6f626a656374')))))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e33226162637b7d3e393a6d792d6f626a6563743e`; `formatUri` of the same sturdyref is `ocapn://abc.onion/s/my-object` |
| S3 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['b', '1'], ['aa', '2']])]))` | deep-equals `peerLocator('tcp', 'd', [['aa', '2'], ['b', '1']])`; its encoding is `3c3130276f6361706e2d7065657233277463703122647b312262312231322261613122327d3e` |
| S4 | `peerToSyrup(peerLocator('tcp', 'd', [['b', '1'], ['aa', '2']]))` | deep-equals `record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['aa', '2'], ['b', '1']])])` (entries in key order, LOC-SYR-1) |
| S5 | `peerToSyrup(peerLocator('tcp', 'd'))` | deep-equals `P` |
| S6 | `sturdyRefToSyrup(sturdyRef(peerLocator('tcp', 'd'), hex('00')))` | deep-equals `record(symbol('ocapn-sturdyref'), [P, hex('00')])` |
| S7 | `samePeer(peerFromSyrup(decode(hex('3c3130276f6361706e2d7065657233277463703122647b7d3e'))), peerLocator('tcp', 'd'))` | `true` |

### C — construction and validation of typed arguments

| # | call | expected |
|---|---|---|
| C1 | `peerLocator('t'.repeat(64), 'd')` | succeeds |
| C2 | `peerLocator('t'.repeat(65), 'd')` | `BAD_TRANSPORT` |
| C3 | `peerLocator('', 'd')` | `BAD_TRANSPORT` |
| C4 | `peerLocator('a.b', 'd')` | `BAD_TRANSPORT` |
| C5 | `peerLocator('TCP', 'd')` | `BAD_TRANSPORT` |
| C6 | `peerLocator('tcp ', 'd')` | `BAD_TRANSPORT` |
| C7 | `peerLocator('t\u00E9', 'd')` | `BAD_TRANSPORT` |
| C8 | `peerLocator('tcp', '')` | `BAD_DESIGNATOR` |
| C9 | `peerLocator('tcp', '\uD800')` | `BAD_DESIGNATOR` |
| C10 | `peerLocator('tcp', 'a'.repeat(1024))` | succeeds |
| C11 | `peerLocator('tcp', 'a'.repeat(1025))` | `BAD_DESIGNATOR` |
| C12 | `peerLocator('tcp', '\u00F6'.repeat(512))` (1024 UTF-8 bytes) | succeeds |
| C13 | `peerLocator('tcp', '\u00F6'.repeat(512) + 'a')` (1025 UTF-8 bytes) | `BAD_DESIGNATOR` |
| C14 | `peerLocator('tcp', 'd', [['', 'v']])` | `BAD_HINT` |
| C15 | `peerLocator('tcp', 'd', [['k', '\uDC00']])` | `BAD_HINT` |
| C16 | `peerLocator('tcp', 'd', [['k'.repeat(65), 'v']])` | `BAD_HINT` |
| C17 | `peerLocator('tcp', 'd', [['k'.repeat(64), 'v'.repeat(1024)]])` | succeeds |
| C18 | `peerLocator('tcp', 'd', [['k', 'v'.repeat(1025)]])` | `BAD_HINT` |
| C19 | `peerLocator('tcp', 'd', [['a', '1'], ['a', '2']])` | `DUPLICATE_HINT` |
| C20 | `peerLocator('tcp', 'd', Array.from({ length: 33 }, (_, i) => ['k' + i, 'v']))` | `TOO_MANY_HINTS` |
| C21 | `peerLocator('tcp', 'd', Array.from({ length: 32 }, (_, i) => ['k' + i, 'v']))` | succeeds |
| C22 | `peerLocator('tcp', 'd', [['', 'x'], ...Array.from({ length: 32 }, (_, i) => ['k' + i, 'v'])])` | `TOO_MANY_HINTS` (count before entries) |
| C23 | `peerLocator('tcp', 'd', [['a', '1'], ['', 'x'], ['a', '2']])` | `BAD_HINT` (first fault in entry order) |
| C24 | `peerLocator('A', '', [['', '']])` | `BAD_TRANSPORT` |
| C25 | `peerLocator('tcp', '', [['', '']])` | `BAD_DESIGNATOR` |
| C26 | `peerLocator('tcp', 'd', undefined)` | deep-equals `peerLocator('tcp', 'd', false)` |
| C27 | `peerLocator('tcp', 'd', [])` | hints deep-equal `[]` (not `false`) |
| C28 | `peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]).hints` | deep-equals `[['a', '2'], ['b', '1']]` |
| C29 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(0))` | `BAD_SWISS` |
| C30 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1025))` | `BAD_SWISS` |
| C31 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1024))` | succeeds |
| C32 | `sturdyRef({ kind: 'peer', transport: 'a.b', designator: 'd', hints: false }, new Uint8Array(0))` | `BAD_TRANSPORT` (peer before swiss) |
| C33 | `sturdyRef(peerLocator('tcp', 'd'), hex('00112233').subarray(1, 3)).swissNum` | deep-equals `hex('1122')`; `byteOffset === 0`, `buffer.byteLength === 2` |
| C34 | `formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['b', '1'], ['a', '2']] })` | `ocapn://d.tcp?a=2&b=1` |
| C35 | `formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['a', '1'], ['a', '2']] })` | `DUPLICATE_HINT` |
| C36 | `peerToSyrup({ kind: 'peer', transport: 'Tcp', designator: 'd', hints: false })` | `BAD_TRANSPORT` |
| C37 | `formatUri({ kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'd', hints: false }, swissNum: new Uint8Array(0) })` | `BAD_SWISS` |
| C38 | `peerKey({ kind: 'peer', transport: 'tcp', designator: '\uD800', hints: false })` | `BAD_DESIGNATOR` |
| C39 | `formatUri(peerLocator('tcp', 'd', []))` | `ocapn://d.tcp` |
| C40 | `new LocatorError('BAD_PATH', 'x')` | `.code === 'BAD_PATH'`, `.message === 'x'`, `.name === 'LocatorError'`, `instanceof Error` |

### F — malformed Syrup values

Each call throws a `LocatorError` with the given code.

| # | call | code |
|---|---|---|
| F1 | `peerFromSyrup('ocapn://d.tcp')` | `NOT_RECORD` |
| F2 | `peerFromSyrup(false)` | `NOT_RECORD` |
| F3 | `peerFromSyrup([symbol('ocapn-peer'), symbol('tcp'), 'd', false])` | `NOT_RECORD` |
| F4 | `peerFromSyrup(record('ocapn-peer', [symbol('tcp'), 'd', false]))` | `WRONG_LABEL` |
| F5 | `peerFromSyrup(record(symbol('ocapn-sturdyref'), [symbol('tcp'), 'd', false]))` | `WRONG_LABEL` |
| F6 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd']))` | `WRONG_ARITY` |
| F7 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false, false]))` | `WRONG_ARITY` |
| F8 | `peerFromSyrup(record(symbol('ocapn-peer')))` | `WRONG_ARITY` |
| F9 | `peerFromSyrup(record(symbol('ocapn-peer'), [5n]))` | `WRONG_ARITY` |
| F10 | `peerFromSyrup(record(symbol('ocapn-peer'), ['tcp', 'd', false]))` | `BAD_FIELD_TYPE` |
| F11 | `peerFromSyrup(record(symbol('ocapn-peer'), ['d', symbol('onion'), false]))` (designator-first order) | `BAD_FIELD_TYPE` |
| F12 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), symbol('d'), false]))` | `BAD_FIELD_TYPE` |
| F13 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), hex('64'), false]))` | `BAD_FIELD_TYPE` |
| F14 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', true]))` | `BAD_FIELD_TYPE` |
| F15 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', []]))` | `BAD_FIELD_TYPE` |
| F16 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', record(symbol('x'))]))` | `BAD_FIELD_TYPE` |
| F17 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', 'host=x']))` | `BAD_FIELD_TYPE` |
| F18 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]))` | `BAD_TRANSPORT` |
| F19 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol(''), 'd', false]))` | `BAD_TRANSPORT` |
| F20 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('TCP'), 'd', false]))` | `BAD_TRANSPORT` |
| F21 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), '', false]))` | `BAD_DESIGNATOR` |
| F22 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), '\uD800', false]))` | `BAD_DESIGNATOR` |
| F23 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([[symbol('port'), '1']])]))` | `BAD_HINT` |
| F24 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['port', 1n]])]))` | `BAD_HINT` |
| F25 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['', 'x']])]))` | `BAD_HINT` |
| F26 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['a', '1'], ['a', '2']])]))` | `DUPLICATE_HINT` |
| F27 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct(Array.from({ length: 33 }, (_, i) => [i === 0 ? 1n : 'k' + i, 'v']))]))` | `TOO_MANY_HINTS` |
| F28 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('a.b'), 5n, true]))` | `BAD_TRANSPORT` |
| F29 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, 'my-object']))` | `BAD_FIELD_TYPE` |
| F30 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, symbol('x')]))` | `BAD_FIELD_TYPE` |
| F31 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, hex('')]))` | `BAD_SWISS` |
| F32 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, new Uint8Array(1025)]))` | `BAD_SWISS` |
| F33 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P]))` | `WRONG_ARITY` |
| F34 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, hex('00'), false]))` | `WRONG_ARITY` |
| F35 | `sturdyRefFromSyrup(P)` | `WRONG_LABEL` |
| F36 | `sturdyRefFromSyrup(hex('00'))` | `NOT_RECORD` |
| F37 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), ['ocapn://d.tcp', hex('00')]))` | `NOT_RECORD` |
| F38 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]), hex('')]))` | `BAD_TRANSPORT` (peer before swiss) |
| F39 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-sturdyref'), [P, hex('00')]), hex('00')]))` | `WRONG_LABEL` |
| F40 | `locatorFromSyrup(record(symbol('my-location'), [P]))` | `WRONG_LABEL` |
| F41 | `locatorFromSyrup(5n)` | `NOT_RECORD` |
| F42 | `locatorFromSyrup(record(symbol('ocapn-peer'), []))` | `WRONG_ARITY` |
| F43 | `locatorFromSyrup(record(symbol('ocapn-sturdyref'), [P, 'x']))` | `BAD_FIELD_TYPE` |

### M — malformed URIs

Each `parseUri(input)` throws a `LocatorError` with the given code. Inputs
are literal text with no escapes, except in rows marked JS, whose input is
the JS string literal shown. `·` marks a vector chosen to pin check order
(LOC-URIP-14).

| # | input | code |
|---|---|---|
| M1 | (the empty string) | `BAD_SCHEME` |
| M2 | `http://abc.onion` | `BAD_SCHEME` |
| M3 | `ocapn:abc.onion` | `BAD_SCHEME` |
| M4 | `ocapn:/abc.onion` | `BAD_SCHEME` |
| M5 | ` ocapn://abc.onion` (leading space) | `BAD_SCHEME` |
| M6 | `ocapn ://abc.onion` | `BAD_SCHEME` |
| M7 | `ocapn` | `BAD_SCHEME` |
| M8 | `ocapn://abc.onion#frag` | `FRAGMENT` |
| M9 | `ocapn://abc.onion/s/x#` | `FRAGMENT` |
| M10 | `ocapn://abc.onion?a=1#x` | `FRAGMENT` |
| M11 | `ocapn://abconion` | `MISSING_SEPARATOR` |
| M12 | `ocapn://` | `MISSING_SEPARATOR` |
| M13 | `ocapn:///s/x` | `MISSING_SEPARATOR` |
| M14 | `ocapn://?a=b` | `MISSING_SEPARATOR` |
| M15 | `ocapn://.onion` | `BAD_DESIGNATOR` |
| M16 | `ocapn://abc.` | `BAD_TRANSPORT` |
| M17 | `ocapn://abc.ONION` | `BAD_TRANSPORT` |
| M18 | `ocapn://abc.Onion` | `BAD_TRANSPORT` |
| M19 | `ocapn://abc.on%69on` | `BAD_TRANSPORT` |
| M20 | `ocapn://abc.tcp+x` | `BAD_TRANSPORT` |
| M21 | `ocapn://abc.tcp~x` | `BAD_TRANSPORT` |
| M22 | `ocapn://abc.onion:9045` | `BAD_CHAR` |
| M23 | `ocapn://user@abc.onion` | `BAD_CHAR` |
| M24 | `ocapn://[::1].tcp` | `BAD_CHAR` |
| M25 | `ocapn://ab c.onion` | `BAD_CHAR` |
| M26 | JS `'ocapn://bj\u00F6rn.onion'` | `BAD_CHAR` |
| M27 | JS `'ocapn://a\\b.onion'` (one backslash) | `BAD_CHAR` |
| M28 | `ocapn://ab%2.onion` | `BAD_PERCENT` |
| M29 | `ocapn://ab%zz.onion` | `BAD_PERCENT` |
| M30 | `ocapn://ab%.onion` | `BAD_PERCENT` |
| M31 | `ocapn://%FF.onion` | `BAD_UTF8` |
| M32 | `ocapn://%ED%A0%80.onion` (encoded surrogate) | `BAD_UTF8` |
| M33 | `ocapn://%C0%AF.onion` (overlong) | `BAD_UTF8` |
| M34 | `ocapn://%C3.onion` (truncated) | `BAD_UTF8` |
| M35 | `ocapn://%F4%90%80%80.onion` (above U+10FFFF) | `BAD_UTF8` |
| M36 | `ocapn://abc.onion/` | `BAD_PATH` |
| M37 | `ocapn://abc.onion/s` | `BAD_PATH` |
| M38 | `ocapn://abc.onion/s/` | `BAD_SWISS` |
| M39 | `ocapn://abc.onion/S/x` | `BAD_PATH` |
| M40 | `ocapn://abc.onion/s/x/` | `BAD_PATH` |
| M41 | `ocapn://abc.onion/s/a/b` | `BAD_PATH` |
| M42 | `ocapn://abc.onion/x/abc` | `BAD_PATH` |
| M43 | `ocapn://abc.onion//s/x` | `BAD_PATH` |
| M44 | `ocapn://abc.onion/?a=b` | `BAD_PATH` |
| M45 | `ocapn://abc.onion/s/a%2` | `BAD_PERCENT` |
| M46 | `ocapn://abc.onion/s/%2` | `BAD_PERCENT` |
| M47 | `ocapn://abc.onion/s/a[b` | `BAD_CHAR` |
| M48 | `ocapn://abc.onion/s/a b` | `BAD_CHAR` |
| M49 | `ocapn://abc.onion?host` | `BAD_QUERY` |
| M50 | `ocapn://abc.onion?a=1&&b=2` | `BAD_QUERY` |
| M51 | `ocapn://abc.onion?a=1&` | `BAD_QUERY` |
| M52 | `ocapn://abc.onion?&` | `BAD_QUERY` |
| M53 | `ocapn://abc.onion?=v` | `BAD_HINT` |
| M54 | `ocapn://abc.onion?a=1&a=2` | `DUPLICATE_HINT` |
| M55 | `ocapn://abc.onion?a=1&%61=2` | `DUPLICATE_HINT` |
| M56 | `ocapn://abc.onion?a+b=1&a%20b=2` | `DUPLICATE_HINT` |
| M57 | `ocapn://abc.onion?a=%FF` | `BAD_UTF8` |
| M58 | `ocapn://abc.onion?%FF=a` | `BAD_UTF8` |
| M59 | `ocapn://abc.onion?a=%G0` | `BAD_PERCENT` |
| M60 | `ocapn://abc.onion?a=b c` | `BAD_CHAR` |
| M61 | `ocapn://abc.onion?a=[x]` | `BAD_CHAR` |
| M62 | JS `'ocapn://abc.onion?a=\u00E9'` | `BAD_CHAR` |
| M63 · | `http://x#y` | `BAD_SCHEME` |
| M64 · | `ocapn://a b/s/#` | `FRAGMENT` |
| M65 · | `ocapn://a:b/x` | `BAD_CHAR` |
| M66 · | `ocapn://ab.ONION/x` | `BAD_TRANSPORT` |
| M67 · | `ocapn://%FF.tcp/x` | `BAD_UTF8` |
| M68 · | `ocapn://%FF.tcp?x` | `BAD_UTF8` |
| M69 · | `ocapn://.tcp/x` | `BAD_DESIGNATOR` |
| M70 · | `ocapn://a.tcp/x?a` | `BAD_PATH` |
| M71 · | `ocapn://a.tcp/s/a b?x` | `BAD_CHAR` |
| M72 · | `ocapn://a.tcp/s/?x` | `BAD_SWISS` |
| M73 · | `ocapn://a.tcp?x&=1` | `BAD_QUERY` |
| M74 · | `ocapn://a.tcp?=1&x` | `BAD_HINT` |
| M75 · | `ocapn://a.tcp?a=%FF&a=1` | `BAD_UTF8` |
| M76 · | `ocapn://a.tcp?a=1&a=%FF` | `BAD_UTF8` |
| M77 · | `ocapn://a.tcp?a b&x` | `BAD_CHAR` |
| M78 · | `ocapn://ab.tcp%` | `BAD_TRANSPORT` |
| M79 · | `ocapn://a.b%zz` | `BAD_TRANSPORT` |

### L — URI limits (inputs built by the expression shown)

| # | input expression | expected |
|---|---|---|
| L1 | `'ocapn://a.tcp?k=' + 'x'.repeat(131057)` (length 131073) | `URI_TOO_LONG` |
| L2 | `'ocapn://a.tcp?k=' + 'x'.repeat(131056)` (length 131072) | `BAD_HINT` (not too long; the value is too long) |
| L3 | `'ocapn://' + 'a'.repeat(1024) + '.tcp'` | succeeds |
| L4 | `'ocapn://' + 'a'.repeat(1025) + '.tcp'` | `BAD_DESIGNATOR` |
| L5 | `'ocapn://' + '%C3%B6'.repeat(512) + 'a.tcp'` (1025 bytes decoded) | `BAD_DESIGNATOR` |
| L6 | `'ocapn://a.' + 'a'.repeat(64)` | succeeds |
| L7 | `'ocapn://a.' + 'a'.repeat(65)` | `BAD_TRANSPORT` |
| L8 | `'ocapn://a.tcp/s/' + 'x'.repeat(1024)` | succeeds |
| L9 | `'ocapn://a.tcp/s/' + 'x'.repeat(1025)` | `BAD_SWISS` |
| L10 | `'ocapn://a.tcp?' + 'k'.repeat(64) + '=v'` | succeeds |
| L11 | `'ocapn://a.tcp?' + 'k'.repeat(65) + '=v'` | `BAD_HINT` |
| L12 | `'ocapn://a.tcp?k=' + 'v'.repeat(1024)` | succeeds |
| L13 | `'ocapn://a.tcp?k=' + 'v'.repeat(1025)` | `BAD_HINT` |
| L14 | `'ocapn://a.tcp?' + Array.from({ length: 32 }, (_, i) => 'k' + i + '=v').join('&')` | succeeds |
| L15 | `'ocapn://a.tcp?' + Array.from({ length: 33 }, (_, i) => 'k' + i + '=v').join('&')` | `TOO_MANY_HINTS` |
| L16 | `'ocapn://a.tcp?' + '&'.repeat(32)` (33 empty pairs) | `TOO_MANY_HINTS` (count before pair syntax) |
| L17 | `formatUri(sturdyRef(peerLocator('t'.repeat(64), '\u0000'.repeat(1024), Array.from({ length: 32 }, (_, i) => ['\u0000'.repeat(62) + String(i).padStart(2, '0'), '\u0000'.repeat(1024)])), new Uint8Array(1024))).length` | `110604`, and `parseUri` of that string returns the normal form of the same sturdyref (largest valid locator) |

### K — peer identity

| # | call | expected |
|---|---|---|
| K1 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', [['host', 'x']]))` | `true` |
| K2 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', []))` | `true` |
| K3 | `samePeer(peerLocator('tcp', 'd', [['a', '1']]), peerLocator('tcp', 'd', [['a', '2']]))` | `true` |
| K4 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'D'))` | `false` |
| K5 | `samePeer(peerLocator('tcp', 'd'), peerLocator('onion', 'd'))` | `false` |
| K6 | `samePeer(peerLocator('tcp', '\u00E9'), peerLocator('tcp', 'e\u0301'))` | `false` |
| K7 | `samePeer({ kind: 'peer', transport: 'TCP', designator: '', hints: false }, { kind: 'peer', transport: 'tcp', designator: '', hints: false })` | `BAD_TRANSPORT` (`a` first) |
| K8 | `samePeer(peerLocator('tcp', 'd'), { kind: 'peer', transport: 'tcp', designator: '', hints: false })` | `BAD_DESIGNATOR` |
| K9 | `peerKey(peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]))` | `'ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only'` |
| K10 | `peerKey(peerLocator('tcp', 'a b/c'))` | `'ocapn://a%20b%2Fc.tcp'` |
| K11 | `peerKey(peerLocator('tcp', 'x.'))` | `'ocapn://x..tcp'` |
| K12 | `peerKey(peerLocator('tcp', 'd', []))` | `'ocapn://d.tcp'` |
| K13 | `peerKey(parseUri('ocapn://a%2Eb.tcp?x=1'))` | `'ocapn://a.b.tcp'` |

## Decisions

- **D1: The drafts win; there is no test-suite compatibility profile.** Where
  Locators.md, Netlayers.md or CapTP Specification.md speak, we follow them.
  Every in-band shape the test suite (31f0b80) sends is accepted: TCP hints
  with String keys and values, `f` hints for onion, ByteArray swiss numbers in
  `ocapn-sturdyref`. The test suite's `to_uri` drops the transport, so its
  output is not a valid input (upstream-divergences item 46).
- **D2: The field order is `<ocapn-peer transport designator hints>`.**
  This follows Locators.md §Syrup Serialization and the test suite. The
  Implementation Guide's designator-first examples are stale, and they are
  rejected with `BAD_FIELD_TYPE` (vector F11; item 44).
- **D3: `false` and `{}` hints are distinct values that mean the same peer.**
  `fromSyrup` and `toSyrup` keep each one (LOC-RT-1, LOC-RT-2), because a
  locator is signed inside `my-location` and `desc:handoff-give`, and changing
  it would break the signature. Identity ignores hints (Locators.md "the
  designator and transport are the only pieces of information which need to
  match"; Netlayers.md). The constructor and `parseUri` emit `false` when
  there are no hints (Locators.md "Without hints (i.e. hints are set to
  false)"; item 45).
- **D4: The URI form cannot express `{}`.** `formatUri` writes `false` and
  `[]` the same way, with no `?`. A bare `?` parses as `false`. A trailing `?`
  to mark `{}` would be an invisible distinction that no other implementation
  makes. URIs are not signed, so nothing breaks (LOC-RT-3).
- **D5: Hints are String→String, and keys are non-empty and unique.** This
  follows the 2025-12 minutes (#220) and the test suite's TCP hints. An empty
  key has no use, and it would make `?=v` meaningful. Duplicates are
  rejected in every form, because a struct cannot hold them and silently
  keeping the last value (Python `dict(parse_qsl(…))`) would let two parsers
  disagree.
- **D6: Hints are held as a sorted entry array, not as an object or `Map`.**
  A JS object has `__proto__` and key-order hazards, and a `Map` leaks
  insertion order (DET-1). Sorting by UTF-8 bytes makes deep equality and URI
  output deterministic. UTF-8 byte order rather than Syrup's canonical order
  (which compares the length prefix first) gives the natural lexicographic
  order in URIs. The Syrup encoding still sorts canonically, through
  `syrup`'s `encode`.
- **D7: The swiss number is a ByteArray, and in a URI it is the
  percent-encoding of its bytes.** This is a spec-owner decision, following
  CapTP's `fetch` ("Binary Data") and the test suite. Locators.md's "String"
  is read as "byte string". A String swiss in-band is `BAD_FIELD_TYPE`
  (F29).
  - For the URI segment we chose RFC 3986 percent-encoding: unreserved bytes
    are written raw and every other byte as `%XX`. We rejected base64url and
    raw-only. The test suite's README gives swiss numbers "in ASCII", such as
    `JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ`, and its `to_uri` writes those bytes
    raw. Percent-encoding keeps such URIs readable and parseable (N17) while
    still carrying any byte string. Base64url would make the same object have
    an unrelated-looking URI, and it would make the test suite's raw form
    parse to different bytes.
  - The parser accepts every RFC 3986 `pchar` raw (sub-delims, `:`, `@`), and
    each stands for its own byte, so a raw `+` is 0x2B and never a space.
  - This rule is unconfirmed against Goblins, so it is open (Q1).
- **D8: The transport is `[a-z0-9_-]{1,64}`, case-sensitive, with no
  folding.** The drafts say only "cannot contain `.`". Every known netlayer
  name (`onion`, `tcp-testing-only`, `libp2p`, `prelay`) fits. Restricting the
  transport to characters that never need escaping makes its URI position
  unambiguous. Rejecting upper case, rather than folding it, avoids two
  spellings of one peer identity. This rule rejects some in-band symbols that
  the drafts allow (Q2).
- **D9: The designator is any non-empty, well-formed string of at most 1024
  UTF-8 bytes.** It is percent-encoded in the URI, and it is case-sensitive,
  although RFC 3986 makes reg-name hosts case-insensitive. Designators are
  netlayer-defined. libp2p's base58 IDs are case-sensitive, and the netlayer,
  not this unit, validates its own format. So the in-band form rejects
  nothing that a netlayer might use, and the URI form can carry it.
- **D10: The URI grammar is defined here, not inherited from a URL library.**
  - The scheme is matched case-insensitively (RFC 3986 §3.1).
  - Userinfo, ports, IP literals and fragments are rejected, because none has
    a meaning for an OCapN locator.
  - The authority is split at the last raw `.` before percent-decoding
    (Locators.md: "the final `.` should designate the separator"). So `%2E`
    is data inside the designator (N6).
  - Only `/s/<segment>` is a valid path. A trailing `/` is an error, not
    ignored, so that one locator has one canonical spelling.
- **D11: The query uses the `application/x-www-form-urlencoded` convention.**
  Raw `+` is a space on input; we emit `%20` and `%2B` and never `+`.
  Splitting is at `&` and at the first `=`. This matches the test suite's
  `parse_qsl` and the WHATWG convention for query strings, which is what
  hand-written or tool-generated hint strings use (Q3). `+` keeps its literal
  meaning in the designator and the swiss segment, where no form convention
  applies.
- **D12: Strict, ordered errors.** Every check has a fixed position (LOC-VAL-7,
  LOC-SYR-4, LOC-SYR-6, LOC-URIP-14), so two implementations report the same
  code for a multi-fault input. Errors carry codes, not positions. Unlike
  Syrup, a URI error position would add no value to an out-of-band string a
  person pasted.
- **D13: The limits are fixed constants, not options.**
  - The limits are 64, 1024, 32, 64, 1024, 1024 and 131072. Each is generous
    for every known netlayer: onion IDs are 56 characters, the TCP test hints
    have 2 keys, and swiss numbers are 32 bytes.
  - With them, the largest valid locator formats to 110604 characters, below
    `maxUriLength`. So `formatUri` never produces a string that `parseUri`
    rejects (L17).
  - Upstream sets no limits (Q5).
- **D14: An empty swiss number is invalid.** `/s/` with nothing after it is
  far more likely a truncated URI than a real zero-byte secret, and the
  in-band rule matches the URI rule so that the two forms convert both ways
  (LOC-VAL-6).
- **D15: `peerKey` is the hint-free canonical URI.** It is injective because
  percent-encoding is injective and the transport contains no `.`. It is
  readable in logs, and it needs no second encoding scheme. Later layers (the
  session table, crossed-hellos detection) key on it.
- **D16: Every typed entry point validates.** Callers may build locators as
  literals, so `toSyrup` and `formatUri` re-check them (LOC-VAL-8). This
  unit therefore never emits a value it would refuse to read. Ill-typed
  arguments are outside the contract, as in `syrup`.
- **D17: A sturdyref's inner peer error propagates unchanged.** This gives one
  rule rather than a translation table, so `sturdyRefFromSyrup` reports
  exactly what `peerFromSyrup` would (F37–F39).
- **D18: `locatorFromSyrup` exists for the passable-value extension.**
  upstream-divergences item 48 allows `ocapn-peer` and `ocapn-sturdyref`
  records in passable positions, because the test suite's Sturdyref Enlivener
  sends one as an `op:deliver` argument. The later layer dispatches on the
  label through this function.

## Open questions

- **Q1: Swiss number URI encoding.** Is percent-encoding of the raw bytes
  (D7) what Goblins and other implementations emit and accept? If upstream
  instead picks base64url, or "raw ASCII only", then:
  - LOC-URIF-1 (as applied in LOC-URIF-3) and LOC-URIP-11 change;
  - vectors U24–U30, N17–N22, M38, M45–M48, M71, M72, L8 and L9 change.

  Also, should canonical output leave sub-delims such as `+` raw in the path
  (RFC 3986 allows it, and the test suite does it)? That would change
  LOC-URIF-1, LOC-URIF-4, U25 and N17–N19.
- **Q2: Transport characters and case.** Should the in-band transport accept
  any symbol without `.`, as Locators.md literally says, with
  percent-encoding in the URI? Should upper case be folded instead of
  rejected? Either would change LOC-VAL-1, LOC-URIP-7, LOC-URIF-2 and
  LOC-ID-2, and vectors C2–C7, F18–F20, M16–M21, M66, M78, M79.
- **Q3: `+` in the query.** Is a raw `+` in a hint a space (D11, as in form
  encoding and the test suite) or a literal `+` (as in plain RFC 3986)?
  Answering "literal" would change LOC-URIP-13 and vectors N10, N16 and M56.
- **Q4: `{}` in the URI form.** Should `[]` hints format with a trailing `?`
  so that the URI form is lossless (D4)? That would change LOC-URIF-2,
  LOC-URIF-4, LOC-URIP-12, LOC-RT-3, and vectors N3, N21, S1, S2, C39 and
  K12.
- **Q5: Limit values.** Are 64 / 1024 / 32 / 64 / 1024 / 1024 / 131072
  acceptable for interop (D13)? Prelay hints may hold several introducer keys,
  so the hint count and value sizes are the likeliest to need raising. This
  affects LOC-VAL-1 to LOC-VAL-6, LOC-URIP-1, LOC-LIM-1, and vectors C1, C2,
  C10–C13, C16–C22, C29–C31, F27, F32 and L1–L17.
- **Q6: Empty hint keys, empty swiss numbers, empty designators.** The drafts
  are silent, and we reject all three (D5, D14, LOC-VAL-2). If any must be
  allowed in-band, LOC-VAL-2, LOC-VAL-3 and LOC-VAL-6 change, along with
  vectors C8, C14, C29, F21, F25, F31, M15, M38, M53, M69, M72 and M74.
- **Q7: Non-hint query parameters.** The 2025-02 minutes float query
  parameters that are not hints (application "intents"). Today every query
  parameter is a hint (LOC-URIP-13). A separate namespace would change
  LOC-URIP-13 and LOC-URIF-2.

### Pending corrections (found by generation 1; apply at the next revision)

Defects in this node, not owner decisions. Parked here so the locked unit
stays fresh.

- **LOC-ERR-1/2:** unpinned whether `name` and `code` are own enumerable
  properties. (Same gap in `syrup` and `crypto`; settle once for all nodes.)
- **LOC-VAL-8:** the properties read are listed as one set for both kinds; say
  whether a top-level `transport` on a sturdyref object is ignored.
- **LOC-SYR-2:** says "new plain Uint8Array" for the Syrup swiss field but,
  unlike LOC-TYPE-2, not `byteOffset === 0` / owns its buffer.
- **LOC-TYPE-3:** the prototype of each `[key, value]` hint entry is unstated.
- **LOC-TYPE-2:** freshness of byte arrays inside returned Syrup values relies
  on the syrup `record` helper keeping the object it is given, which syrup's
  contract implies but does not state.
- **Syrup contract vs vectors:** syrup's type comment says strings "must be
  well-formed Unicode", but F22 and C9 pass lone surrogates. State that
  ill-formed strings inside a SyrupValue are inside this node's contract.
- **Vector formatting:** K7's expected cell holds several code spans and M1's
  input is prose ("the empty string"); make every cell one literal.
- **LOC-LIM-2:** "TOO_MANY_HINTS without reading any struct entry" is only
  observable by timing; restate in observable terms.
- **NQ-2 stand-in:** add a requirement that a value nested 100,000 deep yields
  `WRONG_LABEL`/`NOT_RECORD`, not a stack overflow (the checks already do this).
