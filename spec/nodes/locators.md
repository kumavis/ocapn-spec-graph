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
(through the `syrup` contract) and URI strings, validates all three, and
defines peer identity. Every valid value round-trips through both forms. It
does no I/O and knows nothing about netlayers beyond the field shapes.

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
  readonly maxTransportBytes: 64;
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

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract (decision `closed-world-contracts`). Arguments are
  assumed to be genuine values of their declared types. Every `SyrupValue`
  is inside the contract, including one of the wrong Syrup type and one
  holding ill-formed strings or symbol names, unregistered symbols or
  duplicate struct keys (the `syrup` contract's Helpers bullet); the
  requirements say which code each gets.
- **Throws.** Every function here either returns or throws a `LocatorError`
  (`instanceof LocatorError` and `instanceof Error`) whose `code` identifies
  the failure; its `message` is not part of the contract. Nothing else is
  thrown: no `SyrupError`, `TypeError`, `RangeError` or `URIError`, and no
  stack overflow. When an input has several faults, the code reported is the
  first in the check order the requirements fix (LOC-VAL-7, LOC-SYR-4,
  LOC-SYR-6, LOC-URIP-14).
- **Validation everywhere.** Every function that takes a `PeerLocator`,
  `SturdyRef` or `Locator` validates it by the same rules (LOC-VAL-8),
  including objects this unit did not create (literals, unfrozen objects,
  hints in any order). So no function produces a Syrup value or URI that this
  unit would reject on the way back in.
- **Immutability and aliasing.** No function mutates its arguments. Every
  `PeerLocator`, `SturdyRef`, hints array and hint entry returned is new and
  frozen (LOC-TYPE-1 to LOC-TYPE-3), never `===` to an argument or part of
  one. Every `swissNum` returned, and every byte array inside a returned Syrup
  value, is a fresh plain `Uint8Array` that owns its buffer and shares no
  memory with any argument. Mutating one changes only that value, which stays
  valid.
- **No library URI semantics.** The URI grammar is defined here in full
  (LOC-URIF-*, LOC-URIP-*). The WHATWG `URL` and `URLSearchParams` classes,
  `encodeURIComponent`, `decodeURIComponent`, `atob` and `Buffer`'s base64
  decoders all differ from it in places (for example `encodeURIComponent`
  leaves `!'()*` raw, `decodeURIComponent` throws `URIError`, and `Buffer`
  ignores invalid base64 characters). An implementation may use them only
  where the result is identical to the rules here.
- **Resources.** These are the bounds NQ-1 is measured against. `parseUri`
  costs O(`uri.length`) time and memory, and O(1) for a `uri` longer than
  `maxUriLength` (LOC-URIP-1). `peerFromSyrup` and `sturdyRefFromSyrup` cost
  O(the total UTF-16 length of the strings and symbol names, plus the byte
  length of the byte array, that LOC-SYR-4 and LOC-SYR-6 read), and a struct
  with more than `maxHints` entries is rejected in time that does not depend
  on its entries (LOC-LIM-2). Every other function costs O(n log n) in the
  total size of its argument's strings and bytes. Recursion depth never
  depends on input (LOC-LIM-3), so NQ-2 needs no configurable limit.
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
  the hint keys. This is not JS `<` on strings: `'｡'` sorts before
  `'\u{1F600}'` (vector U21).
- **LOC-DEF-2** The *normal form* of a valid peer locator `p` is
  `{ kind: 'peer', transport: p.transport, designator: p.designator, hints }`.
  Here `hints` is `false` if `p.hints` is `false`; otherwise it is a new array
  of new `[key, value]` pairs, one for each entry of `p.hints`, in key order.
  The strings are copied unchanged, with no Unicode normalisation, no case
  folding and no trimming. The normal form of a valid sturdyref `r` is
  `{ kind: 'sturdyref', peer: <normal form of r.peer>, swissNum: <copy of the bytes of r.swissNum> }`.
  In this node, "deep-equals" means `node:assert`'s `deepStrictEqual`, and
  "returns the normal form" means the result deep-equals the normal form and
  meets LOC-TYPE-1 to LOC-TYPE-3.

### Returned values

- **LOC-TYPE-1** Every `PeerLocator` that a function of this unit returns,
  including one nested in a returned `SturdyRef`, is a new frozen object.
- **LOC-TYPE-2** Every returned `SturdyRef` is a new frozen object. Its
  `swissNum` is a plain `Uint8Array` (never a `Buffer`) with
  `byteOffset === 0` and `byteLength === buffer.byteLength`, shares no memory
  with any argument, and is not frozen.
- **LOC-TYPE-3** A returned `hints` is either `false` or a frozen array whose
  elements are frozen 2-element arrays `[key, value]` of strings, in key
  order, no two keys equal.

### Field validation (applies at every entry point)

- **LOC-VAL-1** A transport is valid iff it is well-formed, contains no `.`
  (U+002E), and has a UTF-8 length of at most 64 (`maxTransportBytes`).
  Otherwise the failure is `BAD_TRANSPORT`. The empty string is valid. Every
  other code point is allowed, including upper-case letters, space, `/`,
  `%`, `+` and U+0000. Case is significant; nothing is folded or trimmed.
- **LOC-VAL-2** A designator is valid iff it is well-formed and has a UTF-8
  length of at most 1024 (`maxDesignatorBytes`). Otherwise the failure is
  `BAD_DESIGNATOR`. The empty string is valid, and every code point is
  allowed, including `.`, `/`, `%`, space, U+0000 and U+FEFF, in any position
  (vectors U5–U7, U14, U16, U32). Case is significant.
- **LOC-VAL-3** A hint key is valid iff it is well-formed and has a UTF-8
  length of at most 64 (`maxHintKeyBytes`). The empty string is valid.
  Otherwise the failure is `BAD_HINT`.
- **LOC-VAL-4** A hint value is valid iff it is well-formed and has a UTF-8
  length of at most 1024 (`maxHintValueBytes`). The empty string is valid.
  Otherwise the failure is `BAD_HINT`.
- **LOC-VAL-5** A hints value `h` is checked as follows. `false` is valid.
  For an array: if `h.length > 32` (`maxHints`), the failure is
  `TOO_MANY_HINTS`, decided before any entry is read. Otherwise the entries
  are checked in the order given. For each entry: the key (LOC-VAL-3), then
  the value (LOC-VAL-4), then the duplicate check. If the key is `===` to the
  key of an earlier entry, the failure is `DUPLICATE_HINT`. `[]` is valid.
- **LOC-VAL-6** A swiss number is valid iff its `byteLength` is at most 1024
  (`maxSwissBytes`). Otherwise the failure is `BAD_SWISS`. The empty swiss
  number is valid, and any byte values are allowed.
- **LOC-VAL-7** Peer locator fields are checked in the order transport
  (LOC-VAL-1), designator (LOC-VAL-2), hints (LOC-VAL-5), and the first
  failure is thrown. For a sturdyref, its peer is checked first, then its
  swiss number (LOC-VAL-6).
- **LOC-VAL-8** `sturdyRef`, `peerToSyrup`, `sturdyRefToSyrup`,
  `locatorToSyrup`, `formatUri`, `samePeer` and `peerKey` validate each
  locator argument by LOC-VAL-7 before doing anything else, and throw the
  first failure. `samePeer` validates `a` fully before `b`. They accept any
  object of the right TypeScript type, frozen or not, with hints in any
  order, and compute their result from its normal form. A `Locator` is a
  peer when its `kind` is `'peer'` and a sturdyref when it is `'sturdyref'`.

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
  `symbol` and `struct` helpers, so the transport is the registered symbol
  `Symbol.for(n.transport)`. `false` hints encode as `f` (0x66), `[]`
  encodes as `{}` (0x7b 0x7d), and the struct's wire order is Syrup's
  canonical order, which can differ from key order (vector U22).
- **LOC-SYR-2** `sturdyRefToSyrup(r)` returns
  `record(symbol('ocapn-sturdyref'), [peerToSyrup(r.peer), S])`, where `S` is
  a new plain `Uint8Array` holding a copy of the bytes of `r.swissNum`, with
  `byteOffset === 0` and `byteLength === S.buffer.byteLength`, sharing no
  memory with the argument (vector C45; `record` keeps its fields by
  identity). `locatorToSyrup(x)` returns `peerToSyrup(x)` when
  `x.kind === 'peer'`, and `sturdyRefToSyrup(x)` when `x.kind === 'sturdyref'`.
- **LOC-SYR-3** For every valid locator `x`, the bytes `encode(locatorToSyrup(x))`
  are those given by the Syrup encoding of LOC-SYR-1 and LOC-SYR-2. In
  particular a peer is `<` `10'ocapn-peer` transport-symbol designator-string
  hints `>`, and a sturdyref is `<` `15'ocapn-sturdyref` peer-record
  swiss-bytearray `>` (vectors U1–U46, S2).
- **LOC-SYR-4** `peerFromSyrup(v)` returns the normal form of the peer locator
  that `v` encodes. It applies these checks in order and throws the first
  failure:
  1. `v` is not a record (`!isRecord(v)`) → `NOT_RECORD`;
  2. `!isSymbol(v.label, 'ocapn-peer')`, which includes a String label
     `"ocapn-peer"` and an unregistered `Symbol('ocapn-peer')` →
     `WRONG_LABEL`;
  3. `v.fields.length !== 3` → `WRONG_ARITY`;
  4. `fields[0]` is not a registered symbol (`typeof fields[0] !== 'symbol'`
     or `Symbol.keyFor(fields[0]) === undefined`) → `BAD_FIELD_TYPE`; its
     name `Symbol.keyFor(fields[0])` fails LOC-VAL-1 → `BAD_TRANSPORT`;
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
  string in place of a peer record are both rejected (vectors F1, F29, F37).
- **LOC-SYR-6** `sturdyRefFromSyrup(v)` applies these checks in order:
  1. not a record → `NOT_RECORD`;
  2. `!isSymbol(v.label, 'ocapn-sturdyref')` → `WRONG_LABEL`;
  3. `v.fields.length !== 2` → `WRONG_ARITY`;
  4. `fields[0]` is processed exactly as `peerFromSyrup(fields[0])`, and any
     error it throws propagates unchanged (so a non-record peer field is
     `NOT_RECORD`);
  5. `fields[1]` is not a `Uint8Array` → `BAD_FIELD_TYPE`; it fails LOC-VAL-6
     → `BAD_SWISS`.
  It returns the normal form. Its `swissNum` is a copy that shares no memory
  with `v`.
- **LOC-SYR-7** Withdrawn: `locatorFromSyrup` is removed (decision
  `locator-passable-extension`). Every caller knows which record it expects.

### URI form: formatting

- **LOC-URIF-1** *Percent-encoding* `PE(bytes)` maps each byte to text. A byte
  that is an RFC 3986 *unreserved* character (`A`–`Z`, `a`–`z`, `0`–`9`, `-`,
  `.`, `_`, `~`) becomes that character. Every other byte becomes `%`
  followed by two **upper-case** hex digits. A string is percent-encoded as
  `PE` of its UTF-8 encoding.
- **LOC-URIF-2** For a peer locator with normal form `n`, `formatUri` returns
  `'ocapn://' + PE(n.designator) + '.' + PE(n.transport) + Q(n.hints)`.
  `Q(false)` is `''`, and `Q([])` is `'?'`. For a non-empty array, `Q(h)` is
  `'?'` followed by the entries in key order, each written as
  `PE(key) + '=' + PE(value)` and joined with `'&'`.
- **LOC-URIF-3** For a sturdyref with normal form `r`, `formatUri` returns
  `'ocapn://' + PE(r.peer.designator) + '.' + PE(r.peer.transport) + '/s/' + B64U(r.swissNum) + Q(r.peer.hints)`.
- **LOC-URIF-4** So `formatUri`'s output consists only of unreserved
  characters and `:`, `/`, `?`, `=`, `&` and `%`. Its scheme is lower-case,
  every hex digit is upper-case, and it never contains `+` or `#`. It ends in
  `?` iff the hints are `[]`, and its path is `/s/` with nothing after it iff
  the swiss number is empty. Its `length` is at most 109154 for every valid
  locator, below `maxUriLength` (LOC-LIM-1, vector L17).
- **LOC-URIF-5** `B64U(bytes)` is the unpadded base64url encoding (RFC 4648
  §5) of the bytes. The alphabet is `A`–`Z`, `a`–`z`, `0`–`9`, `-`, `_`, for
  the 6-bit values 0 to 63 in that order. Each group of 3 bytes gives 4
  characters, most significant bits first. A final group of 1 byte gives 2
  characters and of 2 bytes gives 3 characters, with the unused low bits of
  the last character zero. No `=` is written. `B64U` of no bytes is `''`.

### URI form: parsing

In this section, *U* is the RFC 3986 unreserved set `A`–`Z` `a`–`z` `0`–`9`
`-` `.` `_` `~`, and *SD* is the RFC 3986 sub-delims set `!` `$` `&` `'` `(`
`)` `*` `+` `,` `;` `=`. Characters are UTF-16 code units of `uri`.
"Contains" and "split" work on raw characters, before any decoding.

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
  the part before it and `Traw` the part after it. Either may be empty.
- **LOC-URIP-7** The transport is `UD(PD(Traw, false))`, validated by
  LOC-VAL-1 (`BAD_TRANSPORT`). So a `%2E` in `Traw` decodes to `.` and is
  `BAD_TRANSPORT`, a raw `+` stands for itself, and nothing is case-folded.
- **LOC-URIP-8** *Percent-decoding* `PD(s, plusIsSpace)` scans `s` from left
  to right and produces bytes:
  - `%` followed by two hex digits (`0`–`9`, `A`–`F`, `a`–`f`) gives that
    byte;
  - `%` not followed by two hex digits, including at the end of `s`, throws
    `BAD_PERCENT`;
  - when `plusIsSpace` is true, `+` gives byte 0x20;
  - every other character gives its ASCII code. After LOC-URIP-5 and
    LOC-URIP-13, all such characters are ASCII.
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
  rest of `T`. If `G` contains `/`, the result is `BAD_PATH`. The swiss number
  is `B64D(G)` (LOC-URIP-16); `G` is not percent-decoded. It is validated by
  LOC-VAL-6 (`BAD_SWISS`). An empty `G` gives the empty swiss number. The
  result is a sturdyref.
- **LOC-URIP-12** If there is no query, the hints are `false`. If `Q` is
  empty (the URI's first `?` is its last character), the hints are `[]`.
- **LOC-URIP-13** For a non-empty `Q`:
  1. every character of `Q` must be in *U*, *SD*, `:`, `@`, `/`, `?` or `%`,
     else `BAD_CHAR`;
  2. `Q` is split at every `&` into pairs, so k `&` characters give k + 1
     pairs. More than 32 pairs is `TOO_MANY_HINTS`;
  3. each pair is processed from left to right:
     - a pair with no `=`, including an empty pair, is `BAD_QUERY`;
     - otherwise it is split at its **first** `=`; the part before it may be
       empty (an empty key);
     - the key is `UD(PD(keyRaw, true))`, and then the value is
       `UD(PD(valueRaw, true))`. Either can throw `BAD_PERCENT` or
       `BAD_UTF8`;
     - the key is checked by LOC-VAL-3, then the value by LOC-VAL-4
       (`BAD_HINT`);
     - a decoded key `===` to an earlier pair's decoded key is
       `DUPLICATE_HINT`.

  The hints are the decoded pairs in key order.
- **LOC-URIP-14** The checks run in this order, and the first failure is
  thrown: LOC-URIP-1, 2, 3, 5, 6; then LOC-URIP-7 (`PD`, then `UD`, then
  LOC-VAL-1); then LOC-URIP-10 (`PD`, then `UD`, then LOC-VAL-2); then
  LOC-URIP-11 (in the order written); then LOC-URIP-13 (in the order
  written). So the authority is fully checked before the path, and the path
  before the query.
- **LOC-URIP-15** On success, `parseUri` returns the normal form of the
  locator it parsed: a `PeerLocator` when `T` is empty, otherwise a
  `SturdyRef`. No other input is accepted. In particular `parseUri` does not
  trim, does not accept IRIs (raw non-ASCII), and accepts no path other than
  `/s/<segment>`, so a trailing `/` after the authority or after the segment
  is `BAD_PATH`.
- **LOC-URIP-16** *Base64url decoding* `B64D(G)` throws `BAD_SWISS` if any
  character of `G` is outside the LOC-URIF-5 alphabet (so `=` padding, `%`,
  `+`, space and non-ASCII are rejected), if `G.length % 4 === 1`, or if the
  unused low bits of the last character (4 bits when `G.length % 4 === 2`,
  2 bits when it is 3) are not all zero. Otherwise it returns the bytes `B`
  with `B64U(B) === G`. So `B64D` and `B64U` are inverse bijections between
  byte strings and the accepted segments.

### Peer identity

- **LOC-ID-1** `samePeer(a, b)` validates `a`, then `b` (LOC-VAL-8). It
  returns `true` iff `a.transport === b.transport` and
  `a.designator === b.designator`. Hints are ignored entirely, so `false`,
  `[]` and any two different hint sets all compare equal. There is no Unicode
  normalisation and no case folding.
- **LOC-ID-2** `peerKey(p)` validates `p` and returns
  `'ocapn://' + PE(p.designator) + '.' + PE(p.transport)`, which equals
  `formatUri(peerLocator(p.transport, p.designator))`.
- **LOC-ID-3** For all valid `a` and `b`, `peerKey(a) === peerKey(b)` iff
  `samePeer(a, b)`.

### Round trips

- **LOC-RT-1** For every valid peer locator `p`, `peerFromSyrup(peerToSyrup(p))`
  returns the normal form of `p`. For every valid sturdyref `r`,
  `sturdyRefFromSyrup(sturdyRefToSyrup(r))` returns the normal form of `r`.
  Hints `[]` and `false` are each preserved.
- **LOC-RT-2** For every byte string `b` such that `decode(b)` succeeds and
  `peerFromSyrup(decode(b))` succeeds, `encode(peerToSyrup(peerFromSyrup(decode(b))))`
  is byte-identical to `b`. The same holds through `sturdyRefFromSyrup` with
  `sturdyRefToSyrup`.
- **LOC-RT-3** For every valid locator `x`, `parseUri(formatUri(x))` returns
  the normal form of `x`. Hints `[]` and `false`, empty strings and the empty
  swiss number are each preserved.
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
- **LOC-ERR-3** No function throws anything other than a `LocatorError`
  (see "Throws").
- **LOC-LIM-1** `LOCATOR_LIMITS` is a frozen object that deep-equals
  `{ maxTransportBytes: 64, maxDesignatorBytes: 1024, maxHints: 32, maxHintKeyBytes: 64, maxHintValueBytes: 1024, maxSwissBytes: 1024, maxUriLength: 131072 }`.
  The limits are fixed and cannot be configured. The longest valid locator
  formats to 109154 characters (vector L17), below `maxUriLength`, so
  LOC-RT-3 has no exceptions.
- **LOC-LIM-2** `parseUri` runs in time linear in `uri.length` for every
  input, including inputs with many `%`, `&`, `=` or `.` characters, and in
  O(1) for inputs longer than `maxUriLength`. `peerFromSyrup` and
  `sturdyRefFromSyrup` run in time linear in the size of the fields they
  read, and throw `TOO_MANY_HINTS` for a struct of 33 entries in time that
  does not grow with the size of those entries. The NQ-1 scaling tests apply
  to `parseUri` on inputs of length n and 8n, both at most `maxUriLength`; to
  `peerFromSyrup` on designators and hint values of growing size; and to
  `peerFromSyrup` on 33-entry structs whose keys and values have n and 8n
  bytes.
- **LOC-LIM-3** No function's recursion depth depends on its input. A
  `SyrupValue` nested 100,000 containers deep (built iteratively) given to
  `peerFromSyrup` or `sturdyRefFromSyrup` gives `WRONG_LABEL` when the
  nesting is in the record label and `NOT_RECORD` when it is a nested list
  (vectors F48–F50).

## Vectors

Notation:

- `hex('…')` is a test-side helper that returns a plain `Uint8Array` from hex
  digits. `toHex(bytes)` is its inverse, using lower-case digits.
- `symbol`, `struct`, `record`, `encode` and `decode` come from the `syrup`
  contract. `Symbol(…)` and `Symbol.for(…)` are the JS built-ins.
- `P` stands for `record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false])`.
- Cells are JS. A test adds whatever TypeScript narrowing a cell needs (for
  example on `fields[1]`, or an object built in a variable to avoid the
  excess-property check); that changes no value.
- In an expected cell, a bare error code means the call throws a
  `LocatorError` with that `code`; `succeeds` means it returns; any other
  cell is a JS expression that the result deep-equals.
- In JS string literals, `\uXXXX` and `\u{X}` escapes mean exactly the code
  points written.

Every Syrup hex string below was produced by encoding the value with
`ocapn-test-suite/contrib/syrup.py` (Python 3). Every URI result and error code
was checked against a direct transcription of LOC-VAL-*, LOC-URIF-* and
LOC-URIP-*. Every vector is self-contained.

### U — valid triples

For each row, all four hold:

- (a) `parseUri(uri)` deep-equals `locator`;
- (b) `formatUri(locator) === uri`;
- (c) `toHex(encode(locatorToSyrup(locator))) === syrup`;
- (d) `peerFromSyrup(decode(hex(syrup)))` for a peer row, and
  `sturdyRefFromSyrup(decode(hex(syrup)))` for a sturdyref row, deep-equals
  `locator`.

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
| U11 | `ocapn://bj%C3%B6rn.tcp` | `peerLocator('tcp', 'björn')` | `3c3130276f6361706e2d7065657233277463703622626ac3b6726e663e` |
| U12 | `ocapn://100%25.tcp` | `peerLocator('tcp', '100%')` | `3c3130276f6361706e2d706565723327746370342231303025663e` |
| U13 | `ocapn://A-Z_a~z.0-9.tcp` | `peerLocator('tcp', 'A-Z_a~z.0-9')` | `3c3130276f6361706e2d706565723327746370313122412d5a5f617e7a2e302d39663e` |
| U14 | `ocapn://%00.tcp` | `peerLocator('tcp', '\u0000')` | `3c3130276f6361706e2d706565723327746370312200663e` |
| U15 | `ocapn://%F0%9F%98%80.tcp` | `peerLocator('tcp', '\u{1F600}')` | `3c3130276f6361706e2d7065657233277463703422f09f9880663e` |
| U16 | `ocapn://%EF%BB%BFx.tcp` | `peerLocator('tcp', '﻿x')` | `3c3130276f6361706e2d7065657233277463703422efbbbf78663e` |
| U17 | `ocapn://k.p2p_v2-x9` | `peerLocator('p2p_v2-x9', 'k')` | `3c3130276f6361706e2d7065657239277032705f76322d783931226b663e` |
| U18 | `ocapn://d.tcp?flag=` | `peerLocator('tcp', 'd', [['flag', '']])` | `3c3130276f6361706e2d7065657233277463703122647b3422666c616730227d3e` |
| U19 | `ocapn://d.tcp?k=a%20b%2Bc` | `peerLocator('tcp', 'd', [['k', 'a b+c']])` | `3c3130276f6361706e2d7065657233277463703122647b31226b35226120622b637d3e` |
| U20 | `ocapn://d.tcp?a%3Db%26c=x%3Dy%26z` | `peerLocator('tcp', 'd', [['a=b&c', 'x=y&z']])` | `3c3130276f6361706e2d7065657233277463703122647b3522613d6226633522783d79267a7d3e` |
| U21 | `ocapn://d.tcp?%EF%BD%A1=1&%F0%9F%98%80=2` | `peerLocator('tcp', 'd', [['｡', '1'], ['\u{1F600}', '2']])` | `3c3130276f6361706e2d7065657233277463703122647b3322efbda13122313422f09f98803122327d3e` |
| U22 | `ocapn://d.tcp?aa=2&b=1` | `peerLocator('tcp', 'd', [['aa', '2'], ['b', '1']])` | `3c3130276f6361706e2d7065657233277463703122647b312262312231322261613122327d3e` |
| U23 | `ocapn://d.tcp?k=%E7%86%8A` | `peerLocator('tcp', 'd', [['k', '熊']])` | `3c3130276f6361706e2d7065657233277463703122647b31226b3322e7868a7d3e` |
| U24 | `ocapn://abc.onion/s/bXktb2JqZWN0` | `sturdyRef(peerLocator('onion', 'abc'), hex('6d792d6f626a656374'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e3322616263663e393a6d792d6f626a6563743e` |
| U25 | `ocapn://vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion/s/SmFkUTArK1J6c0Q0TSs0MHVMeFRXVmFWcU0xMERjQko` | `sturdyRef(peerLocator('onion', 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd'), hex('4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e353622767777367962616c34626437737a6d676e6379727575637067666b7161687a64646933376b7463656f336168376e676d636f706e70797964663e33323a4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a3e` |
| U26 | `ocapn://d.tcp/s/AP8v` | `sturdyRef(peerLocator('tcp', 'd'), hex('00ff2f'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e333a00ff2f3e` |
| U27 | `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only/s/Z2kwMkkxcWdoSXdQaUtHS2xlQ1FBT2hweTNadFlScEI?host=127.0.0.1&port=22045` | `sturdyRef(peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]), hex('676930324931716768497750694b474b6c654351414f687079335a7459527042'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7933322261326566363964646435663834383430393730363132666636363066353035387b3422686f737439223132372e302e302e313422706f7274352232323034357d3e33323a676930324931716768497750694b474b6c654351414f687079335a74595270423e` |
| U28 | `ocapn://d.tcp/s/YS5ifmNfZC1l` | `sturdyRef(peerLocator('tcp', 'd'), hex('612e627e635f642d65'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e393a612e627e635f642d653e` |
| U29 | `ocapn://d.tcp/s/gIGCgw` | `sturdyRef(peerLocator('tcp', 'd'), hex('80818283'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e343a808182833e` |
| U30 | `ocapn://d.e.tcp/s/JQ` | `sturdyRef(peerLocator('tcp', 'd.e'), hex('25'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703322642e65663e313a253e` |
| U31 | `ocapn://abc.onion?` | `peerLocator('onion', 'abc', [])` | `3c3130276f6361706e2d7065657235276f6e696f6e33226162637b7d3e` |
| U32 | `ocapn://.tcp` | `peerLocator('tcp', '')` | `3c3130276f6361706e2d7065657233277463703022663e` |
| U33 | `ocapn://d.` | `peerLocator('', 'd')` | `3c3130276f6361706e2d706565723027312264663e` |
| U34 | `ocapn://d.tcp?=v` | `peerLocator('tcp', 'd', [['', 'v']])` | `3c3130276f6361706e2d7065657233277463703122647b30223122767d3e` |
| U35 | `ocapn://d.tcp/s/` | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(0))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e303a3e` |
| U36 | `ocapn://d.tcp/s/AP8` | `sturdyRef(peerLocator('tcp', 'd'), hex('00ff'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e323a00ff3e` |
| U37 | `ocapn://d.TCP` | `peerLocator('TCP', 'd')` | `3c3130276f6361706e2d706565723327544350312264663e` |
| U38 | `ocapn://d.tcp%2Btls` | `peerLocator('tcp+tls', 'd')` | `3c3130276f6361706e2d7065657237277463702b746c73312264663e` |
| U39 | `ocapn://d.t%C3%A9` | `peerLocator('té', 'd')` | `3c3130276f6361706e2d70656572332774c3a9312264663e` |
| U40 | `ocapn://d.tcp/s/?` | `sturdyRef(peerLocator('tcp', 'd', []), new Uint8Array(0))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703122647b7d3e303a3e` |
| U41 | `ocapn://.` | `peerLocator('', '')` | `3c3130276f6361706e2d7065657230273022663e` |
| U42 | `ocapn://d.tcp?=` | `peerLocator('tcp', 'd', [['', '']])` | `3c3130276f6361706e2d7065657233277463703122647b302230227d3e` |
| U43 | `ocapn://x.a%2Fb%3Fc%23d` | `peerLocator('a/b?c#d', 'x')` | `3c3130276f6361706e2d706565723727612f623f632364312278663e` |
| U44 | `ocapn://d.tcp/s/-_-_` | `sturdyRef(peerLocator('tcp', 'd'), hex('fbffbf'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e333afbffbf3e` |
| U45 | `ocapn://d.tcp/s/AQ` | `sturdyRef(peerLocator('tcp', 'd'), hex('01'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e313a013e` |
| U46 | `ocapn://d.a%2Fb/s/AA?k=v` | `sturdyRef(peerLocator('a/b', 'd', [['k', 'v']]), hex('00'))` | `3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327612f623122647b31226b3122767d3e313a003e` |

Notes:

- U22: the URI lists `aa` before `b` (key order), but Syrup's canonical
  struct order puts `1"b` before `2"aa`, because the length prefix is
  compared first.
- U21: key order is UTF-8 byte order, so U+FF61 (`ef bd a1`) comes before
  U+1F600 (`f0 9f 98 80`), although JS `<` orders them the other way.
- U25 and U27: the swiss numbers are the test suite's ASCII swiss numbers as
  bytes. Their raw ASCII spelling in a URI is `BAD_SWISS` (M88).
- U33 and U41: an empty transport leaves the URI ending in the separator `.`;
  U43 and U46: a transport's `/`, `?` and `#` are percent-encoded, so they
  never end the authority.

### N — accepted non-canonical URIs

For each row, `parseUri(input)` deep-equals `locator`, and
`formatUri(parseUri(input)) === canonical`.

| # | input | canonical | locator |
|---|---|---|---|
| N1 | `OCAPN://abc.onion` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N2 | `OcApN://abc.onion` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N4 | `ocapn://bj%c3%b6rn.tcp` | `ocapn://bj%C3%B6rn.tcp` | `peerLocator('tcp', 'björn')` |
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
| N22 | `ocapn://d.tcp/s/eA?b=2&a=1` | `ocapn://d.tcp/s/eA?a=1&b=2` | `sturdyRef(peerLocator('tcp', 'd', [['a', '1'], ['b', '2']]), hex('78'))` |
| N23 | `ocapn://abc.on%69on` | `ocapn://abc.onion` | `peerLocator('onion', 'abc')` |
| N24 | `ocapn://abc.tcp+x` | `ocapn://abc.tcp%2Bx` | `peerLocator('tcp+x', 'abc')` |
| N25 | `ocapn://d.tcp?=+` | `ocapn://d.tcp?=%20` | `peerLocator('tcp', 'd', [['', ' ']])` |
| N26 | `OCAPN://d.tcp/s/?` | `ocapn://d.tcp/s/?` | `sturdyRef(peerLocator('tcp', 'd', []), new Uint8Array(0))` |

### S — Syrup-only behaviour (caller-built structs and records)

| # | call | expected |
|---|---|---|
| S1 | `peerFromSyrup(decode(hex('3c3130276f6361706e2d7065657233277463703122647b7d3e')))` | `peerLocator('tcp', 'd', [])` |
| S2 | `toHex(encode(sturdyRefToSyrup(sturdyRef(peerLocator('onion', 'abc', []), hex('6d792d6f626a656374')))))` | `'3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e33226162637b7d3e393a6d792d6f626a6563743e'` |
| S3 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['b', '1'], ['aa', '2']])]))` | `peerLocator('tcp', 'd', [['aa', '2'], ['b', '1']])` |
| S4 | `peerToSyrup(peerLocator('tcp', 'd', [['b', '1'], ['aa', '2']]))` | `record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['aa', '2'], ['b', '1']])])` |
| S5 | `peerToSyrup(peerLocator('tcp', 'd'))` | `P` |
| S6 | `sturdyRefToSyrup(sturdyRef(peerLocator('tcp', 'd'), hex('00')))` | `record(symbol('ocapn-sturdyref'), [P, hex('00')])` |
| S7 | `samePeer(peerFromSyrup(decode(hex('3c3130276f6361706e2d7065657233277463703122647b7d3e'))), peerLocator('tcp', 'd'))` | `true` |

### C — construction and validation of typed arguments

| # | call | expected |
|---|---|---|
| C1 | `peerLocator('t'.repeat(64), 'd')` | succeeds |
| C2 | `peerLocator('t'.repeat(65), 'd')` | `BAD_TRANSPORT` |
| C3 | `peerLocator('', 'd')` | succeeds |
| C4 | `peerLocator('a.b', 'd')` | `BAD_TRANSPORT` |
| C5 | `peerLocator('TCP', 'd').transport` | `'TCP'` |
| C6 | `peerLocator('tcp ', 'd').transport` | `'tcp '` |
| C7 | `peerLocator('té', 'd')` | succeeds |
| C8 | `peerLocator('tcp', '')` | succeeds |
| C9 | `peerLocator('tcp', '\uD800')` | `BAD_DESIGNATOR` |
| C10 | `peerLocator('tcp', 'a'.repeat(1024))` | succeeds |
| C11 | `peerLocator('tcp', 'a'.repeat(1025))` | `BAD_DESIGNATOR` |
| C12 | `peerLocator('tcp', 'ö'.repeat(512))` | succeeds |
| C13 | `peerLocator('tcp', 'ö'.repeat(512) + 'a')` | `BAD_DESIGNATOR` |
| C14 | `peerLocator('tcp', 'd', [['', 'v']])` | succeeds |
| C15 | `peerLocator('tcp', 'd', [['k', '\uDC00']])` | `BAD_HINT` |
| C16 | `peerLocator('tcp', 'd', [['k'.repeat(65), 'v']])` | `BAD_HINT` |
| C17 | `peerLocator('tcp', 'd', [['k'.repeat(64), 'v'.repeat(1024)]])` | succeeds |
| C18 | `peerLocator('tcp', 'd', [['k', 'v'.repeat(1025)]])` | `BAD_HINT` |
| C19 | `peerLocator('tcp', 'd', [['a', '1'], ['a', '2']])` | `DUPLICATE_HINT` |
| C20 | `peerLocator('tcp', 'd', Array.from({ length: 33 }, (_, i) => ['k' + i, 'v']))` | `TOO_MANY_HINTS` |
| C21 | `peerLocator('tcp', 'd', Array.from({ length: 32 }, (_, i) => ['k' + i, 'v']))` | succeeds |
| C22 | `peerLocator('tcp', 'd', [['k'.repeat(65), 'x'], ...Array.from({ length: 32 }, (_, i) => ['k' + i, 'v'])])` | `TOO_MANY_HINTS` |
| C23 | `peerLocator('tcp', 'd', [['a', '1'], ['k'.repeat(65), 'x'], ['a', '2']])` | `BAD_HINT` |
| C24 | `peerLocator('a.b', '\uD800', [['k'.repeat(65), '']])` | `BAD_TRANSPORT` |
| C25 | `peerLocator('tcp', '\uD800', [['k'.repeat(65), '']])` | `BAD_DESIGNATOR` |
| C26 | `peerLocator('tcp', 'd', undefined)` | `peerLocator('tcp', 'd', false)` |
| C27 | `peerLocator('tcp', 'd', []).hints` | `[]` |
| C28 | `peerLocator('tcp', 'd', [['b', '1'], ['a', '2']]).hints` | `[['a', '2'], ['b', '1']]` |
| C29 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(0))` | succeeds |
| C30 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1025))` | `BAD_SWISS` |
| C31 | `sturdyRef(peerLocator('tcp', 'd'), new Uint8Array(1024))` | succeeds |
| C32 | `sturdyRef({ kind: 'peer', transport: 'a.b', designator: 'd', hints: false }, new Uint8Array(1025))` | `BAD_TRANSPORT` |
| C33 | `((s) => [toHex(s), s.byteOffset, s.buffer.byteLength])(sturdyRef(peerLocator('tcp', 'd'), hex('00112233').subarray(1, 3)).swissNum)` | `['1122', 0, 2]` |
| C34 | `formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['b', '1'], ['a', '2']] })` | `'ocapn://d.tcp?a=2&b=1'` |
| C35 | `formatUri({ kind: 'peer', transport: 'tcp', designator: 'd', hints: [['a', '1'], ['a', '2']] })` | `DUPLICATE_HINT` |
| C36 | `peerToSyrup({ kind: 'peer', transport: 'a.b', designator: 'd', hints: false })` | `BAD_TRANSPORT` |
| C37 | `formatUri({ kind: 'sturdyref', peer: { kind: 'peer', transport: 'tcp', designator: 'd', hints: false }, swissNum: new Uint8Array(1025) })` | `BAD_SWISS` |
| C38 | `peerKey({ kind: 'peer', transport: 'tcp', designator: '\uD800', hints: false })` | `BAD_DESIGNATOR` |
| C39 | `formatUri(peerLocator('tcp', 'd', []))` | `'ocapn://d.tcp?'` |
| C40 | `((e) => [e.code, e.message, e.name, e instanceof Error])(new LocatorError('BAD_PATH', 'x'))` | `['BAD_PATH', 'x', 'LocatorError', true]` |
| C41 | `peerLocator('é'.repeat(32), 'd')` | succeeds |
| C42 | `peerLocator('é'.repeat(32) + 'a', 'd')` | `BAD_TRANSPORT` |
| C43 | `peerLocator('\uD800', 'd')` | `BAD_TRANSPORT` |
| C44 | `peerLocator('.', 'd')` | `BAD_TRANSPORT` |
| C45 | `((s) => [toHex(s), s.byteOffset, s.buffer.byteLength])(sturdyRefToSyrup({ kind: 'sturdyref', peer: peerLocator('tcp', 'd'), swissNum: hex('00112233').subarray(1, 3) }).fields[1])` | `['1122', 0, 2]` |

Notes: C12 and C41 are exactly at the byte limit (1024 and 64 UTF-8 bytes);
C13 and C42 are one byte over, although C42 has only 33 code units. C22: the
count is checked before any entry. C23, C24, C25 and C32 pin the check order.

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
| F11 | `peerFromSyrup(record(symbol('ocapn-peer'), ['d', symbol('onion'), false]))` | `BAD_FIELD_TYPE` |
| F12 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), symbol('d'), false]))` | `BAD_FIELD_TYPE` |
| F13 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), hex('64'), false]))` | `BAD_FIELD_TYPE` |
| F14 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', true]))` | `BAD_FIELD_TYPE` |
| F15 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', []]))` | `BAD_FIELD_TYPE` |
| F16 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', record(symbol('x'))]))` | `BAD_FIELD_TYPE` |
| F17 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', 'host=x']))` | `BAD_FIELD_TYPE` |
| F18 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]))` | `BAD_TRANSPORT` |
| F22 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), '\uD800', false]))` | `BAD_DESIGNATOR` |
| F23 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([[symbol('port'), '1']])]))` | `BAD_HINT` |
| F24 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['port', 1n]])]))` | `BAD_HINT` |
| F26 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['a', '1'], ['a', '2']])]))` | `DUPLICATE_HINT` |
| F27 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct(Array.from({ length: 33 }, (_, i) => [i === 0 ? 1n : 'k' + i, 'v']))]))` | `TOO_MANY_HINTS` |
| F28 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('a.b'), 5n, true]))` | `BAD_TRANSPORT` |
| F29 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, 'my-object']))` | `BAD_FIELD_TYPE` |
| F30 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, symbol('x')]))` | `BAD_FIELD_TYPE` |
| F32 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, new Uint8Array(1025)]))` | `BAD_SWISS` |
| F33 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P]))` | `WRONG_ARITY` |
| F34 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [P, hex('00'), false]))` | `WRONG_ARITY` |
| F35 | `sturdyRefFromSyrup(P)` | `WRONG_LABEL` |
| F36 | `sturdyRefFromSyrup(hex('00'))` | `NOT_RECORD` |
| F37 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), ['ocapn://d.tcp', hex('00')]))` | `NOT_RECORD` |
| F38 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]), new Uint8Array(1025)]))` | `BAD_TRANSPORT` |
| F39 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-sturdyref'), [P, hex('00')]), hex('00')]))` | `WRONG_LABEL` |
| F44 | `peerFromSyrup(record(symbol('ocapn-peer'), [Symbol('tcp'), 'd', false]))` | `BAD_FIELD_TYPE` |
| F45 | `peerFromSyrup(record(Symbol('ocapn-peer'), [symbol('tcp'), 'd', false]))` | `WRONG_LABEL` |
| F46 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('\uD800'), 'd', false]))` | `BAD_TRANSPORT` |
| F47 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('t'.repeat(65)), 'd', false]))` | `BAD_TRANSPORT` |
| F48 | `peerFromSyrup(Array.from({ length: 100000 }).reduce((v) => record(v), 1n))` | `WRONG_LABEL` |
| F49 | `peerFromSyrup(Array.from({ length: 100000 }).reduce((v) => [v], 1n))` | `NOT_RECORD` |
| F50 | `sturdyRefFromSyrup(record(symbol('ocapn-sturdyref'), [Array.from({ length: 100000 }).reduce((v) => record(v), 1n), hex('00')]))` | `WRONG_LABEL` |
| F51 | `peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['', '1'], ['', '2']])]))` | `DUPLICATE_HINT` |

Notes: F11 is the Implementation Guide's designator-first order. F28 and F38
pin the check order. F48 to F50 build the nesting iteratively (the
`reduce` callback ignores its second argument).

### M — malformed URIs

Each `parseUri(input)` throws a `LocatorError` with the given code. Inputs
are literal text with no escapes, except in rows marked JS, whose input is
the JS string literal shown. `·` marks a vector chosen to pin check order
(LOC-URIP-14).

| # | input | code |
|---|---|---|
| M1 | JS `''` | `BAD_SCHEME` |
| M2 | `http://abc.onion` | `BAD_SCHEME` |
| M3 | `ocapn:abc.onion` | `BAD_SCHEME` |
| M4 | `ocapn:/abc.onion` | `BAD_SCHEME` |
| M5 | JS `' ocapn://abc.onion'` | `BAD_SCHEME` |
| M6 | `ocapn ://abc.onion` | `BAD_SCHEME` |
| M7 | `ocapn` | `BAD_SCHEME` |
| M8 | `ocapn://abc.onion#frag` | `FRAGMENT` |
| M9 | `ocapn://abc.onion/s/x#` | `FRAGMENT` |
| M10 | `ocapn://abc.onion?a=1#x` | `FRAGMENT` |
| M11 | `ocapn://abconion` | `MISSING_SEPARATOR` |
| M12 | `ocapn://` | `MISSING_SEPARATOR` |
| M13 | `ocapn:///s/x` | `MISSING_SEPARATOR` |
| M14 | `ocapn://?a=b` | `MISSING_SEPARATOR` |
| M22 | `ocapn://abc.onion:9045` | `BAD_CHAR` |
| M23 | `ocapn://user@abc.onion` | `BAD_CHAR` |
| M24 | `ocapn://[::1].tcp` | `BAD_CHAR` |
| M25 | `ocapn://ab c.onion` | `BAD_CHAR` |
| M26 | JS `'ocapn://björn.onion'` | `BAD_CHAR` |
| M27 | JS `'ocapn://a\\b.onion'` | `BAD_CHAR` |
| M28 | `ocapn://ab%2.onion` | `BAD_PERCENT` |
| M29 | `ocapn://ab%zz.onion` | `BAD_PERCENT` |
| M30 | `ocapn://ab%.onion` | `BAD_PERCENT` |
| M31 | `ocapn://%FF.onion` | `BAD_UTF8` |
| M32 | `ocapn://%ED%A0%80.onion` | `BAD_UTF8` |
| M33 | `ocapn://%C0%AF.onion` | `BAD_UTF8` |
| M34 | `ocapn://%C3.onion` | `BAD_UTF8` |
| M35 | `ocapn://%F4%90%80%80.onion` | `BAD_UTF8` |
| M36 | `ocapn://abc.onion/` | `BAD_PATH` |
| M37 | `ocapn://abc.onion/s` | `BAD_PATH` |
| M39 | `ocapn://abc.onion/S/x` | `BAD_PATH` |
| M40 | `ocapn://abc.onion/s/x/` | `BAD_PATH` |
| M41 | `ocapn://abc.onion/s/a/b` | `BAD_PATH` |
| M42 | `ocapn://abc.onion/x/abc` | `BAD_PATH` |
| M43 | `ocapn://abc.onion//s/x` | `BAD_PATH` |
| M44 | `ocapn://abc.onion/?a=b` | `BAD_PATH` |
| M45 | `ocapn://abc.onion/s/AP%38` | `BAD_SWISS` |
| M46 | `ocapn://abc.onion/s/AP8=` | `BAD_SWISS` |
| M47 | `ocapn://abc.onion/s/AP+A` | `BAD_SWISS` |
| M48 | `ocapn://abc.onion/s/a b` | `BAD_SWISS` |
| M49 | `ocapn://abc.onion?host` | `BAD_QUERY` |
| M50 | `ocapn://abc.onion?a=1&&b=2` | `BAD_QUERY` |
| M51 | `ocapn://abc.onion?a=1&` | `BAD_QUERY` |
| M52 | `ocapn://abc.onion?&` | `BAD_QUERY` |
| M54 | `ocapn://abc.onion?a=1&a=2` | `DUPLICATE_HINT` |
| M55 | `ocapn://abc.onion?a=1&%61=2` | `DUPLICATE_HINT` |
| M56 | `ocapn://abc.onion?a+b=1&a%20b=2` | `DUPLICATE_HINT` |
| M57 | `ocapn://abc.onion?a=%FF` | `BAD_UTF8` |
| M58 | `ocapn://abc.onion?%FF=a` | `BAD_UTF8` |
| M59 | `ocapn://abc.onion?a=%G0` | `BAD_PERCENT` |
| M60 | `ocapn://abc.onion?a=b c` | `BAD_CHAR` |
| M61 | `ocapn://abc.onion?a=[x]` | `BAD_CHAR` |
| M62 | JS `'ocapn://abc.onion?a=é'` | `BAD_CHAR` |
| M63 · | `http://x#y` | `BAD_SCHEME` |
| M64 · | `ocapn://a b/s/#` | `FRAGMENT` |
| M65 · | `ocapn://a:b/x` | `BAD_CHAR` |
| M66 · | `ocapn://ab.a%2Eb/x` | `BAD_TRANSPORT` |
| M67 · | `ocapn://%FF.tcp/x` | `BAD_UTF8` |
| M68 · | `ocapn://%FF.tcp?x` | `BAD_UTF8` |
| M69 · | `ocapn://%.tcp/x` | `BAD_PERCENT` |
| M70 · | `ocapn://a.tcp/x?a` | `BAD_PATH` |
| M71 · | `ocapn://a.tcp/s/a b?x` | `BAD_SWISS` |
| M72 · | `ocapn://a.tcp/s/A?x` | `BAD_SWISS` |
| M73 · | `ocapn://a.tcp?x&=1` | `BAD_QUERY` |
| M75 · | `ocapn://a.tcp?a=%FF&a=1` | `BAD_UTF8` |
| M76 · | `ocapn://a.tcp?a=1&a=%FF` | `BAD_UTF8` |
| M77 · | `ocapn://a.tcp?a b&x` | `BAD_CHAR` |
| M78 · | `ocapn://%FF.tcp%` | `BAD_PERCENT` |
| M79 · | `ocapn://%ZZ.a%2Eb` | `BAD_TRANSPORT` |
| M80 | `ocapn://d.a%2Eb` | `BAD_TRANSPORT` |
| M81 | `ocapn://d.%FF` | `BAD_UTF8` |
| M82 | `ocapn://d.tcp%zz` | `BAD_PERCENT` |
| M83 | `ocapn://abc.onion/s/A` | `BAD_SWISS` |
| M84 | `ocapn://abc.onion/s/AAAAA` | `BAD_SWISS` |
| M85 | `ocapn://abc.onion/s/AP9` | `BAD_SWISS` |
| M86 | `ocapn://abc.onion/s/AB` | `BAD_SWISS` |
| M87 | `ocapn://abc.onion/s/JQ==` | `BAD_SWISS` |
| M88 | `ocapn://abc.onion/s/JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ` | `BAD_SWISS` |
| M89 | `ocapn://abc.onion/s/a:b@c` | `BAD_SWISS` |
| M90 | `ocapn://abc.onion/s/%7e%2d` | `BAD_SWISS` |
| M91 | `ocapn://d.tcp?=1&=2` | `DUPLICATE_HINT` |
| M92 | JS `'ocapn://abc.onion/s/APé'` | `BAD_SWISS` |
| M93 | `ocapn://d.tcp/s/x?` | `BAD_SWISS` |

Notes: M32 is an encoded surrogate, M33 an overlong form, M34 truncated and
M35 above U+10FFFF. M45 would be `AP8` if percent-decoded first. M46 and M87
are padded; M47 and M88 use the standard-base64 `+`; M83, M84 and M93 have a
length of 1 mod 4; M85 and M86 have non-zero unused bits (`AP8` and `AA` are
their canonical neighbours).

### L — URI limits (inputs built by the expression shown)

`MAX` stands for
`sturdyRef(peerLocator('\u0000'.repeat(64), '\u0000'.repeat(1024), Array.from({ length: 32 }, (_, i) => [String.fromCharCode(i + 1) + '\u0000'.repeat(63), '\u0000'.repeat(1024)])), new Uint8Array(1024))`,
a valid locator whose every field is at its limit and whose every
character is percent-encoded. Rows L1–L16, L18, L20 and L21 call
`parseUri` on the expression.

| # | input expression | expected |
|---|---|---|
| L1 | `'ocapn://a.tcp?k=' + 'x'.repeat(131057)` | `URI_TOO_LONG` |
| L2 | `'ocapn://a.tcp?k=' + 'x'.repeat(131056)` | `BAD_HINT` |
| L3 | `'ocapn://' + 'a'.repeat(1024) + '.tcp'` | succeeds |
| L4 | `'ocapn://' + 'a'.repeat(1025) + '.tcp'` | `BAD_DESIGNATOR` |
| L5 | `'ocapn://' + '%C3%B6'.repeat(512) + 'a.tcp'` | `BAD_DESIGNATOR` |
| L6 | `'ocapn://a.' + 'a'.repeat(64)` | succeeds |
| L7 | `'ocapn://a.' + 'a'.repeat(65)` | `BAD_TRANSPORT` |
| L8 | `'ocapn://a.tcp/s/' + 'A'.repeat(1366)` | succeeds |
| L9 | `'ocapn://a.tcp/s/' + 'A'.repeat(1367)` | `BAD_SWISS` |
| L10 | `'ocapn://a.tcp?' + 'k'.repeat(64) + '=v'` | succeeds |
| L11 | `'ocapn://a.tcp?' + 'k'.repeat(65) + '=v'` | `BAD_HINT` |
| L12 | `'ocapn://a.tcp?k=' + 'v'.repeat(1024)` | succeeds |
| L13 | `'ocapn://a.tcp?k=' + 'v'.repeat(1025)` | `BAD_HINT` |
| L14 | `'ocapn://a.tcp?' + Array.from({ length: 32 }, (_, i) => 'k' + i + '=v').join('&')` | succeeds |
| L15 | `'ocapn://a.tcp?' + Array.from({ length: 33 }, (_, i) => 'k' + i + '=v').join('&')` | `TOO_MANY_HINTS` |
| L16 | `'ocapn://a.tcp?' + '&'.repeat(32)` | `TOO_MANY_HINTS` |
| L17 | `formatUri(MAX).length` | `109154` |
| L18 | `'ocapn://a.tcp?' + 'k'.repeat(65) + '=1&x'` | `BAD_HINT` |
| L19 | `parseUri(formatUri(MAX))` | `MAX` |
| L20 | `'ocapn://a.' + '%C3%A9'.repeat(32)` | succeeds |
| L21 | `'ocapn://a.' + '%C3%A9'.repeat(32) + 'a'` | `BAD_TRANSPORT` |

Notes: L1 has length 131073 and L2 length 131072, so L2 is not too long and
fails on its value instead. L5 decodes to 1025 bytes. L8 decodes to 1024
bytes and L9 to 1025. L16 has 33 empty pairs and L18 a bad first pair, so
the count and then each pair's hint check come before the next pair's
syntax.

### K — peer identity

| # | call | expected |
|---|---|---|
| K1 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', [['host', 'x']]))` | `true` |
| K2 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'd', []))` | `true` |
| K3 | `samePeer(peerLocator('tcp', 'd', [['a', '1']]), peerLocator('tcp', 'd', [['a', '2']]))` | `true` |
| K4 | `samePeer(peerLocator('tcp', 'd'), peerLocator('tcp', 'D'))` | `false` |
| K5 | `samePeer(peerLocator('tcp', 'd'), peerLocator('onion', 'd'))` | `false` |
| K6 | `samePeer(peerLocator('tcp', 'é'), peerLocator('tcp', 'é'))` | `false` |
| K7 | `samePeer({ kind: 'peer', transport: 'tcp', designator: '\uD800', hints: false }, { kind: 'peer', transport: 'a.b', designator: 'd', hints: false })` | `BAD_DESIGNATOR` |
| K8 | `samePeer(peerLocator('tcp', 'd'), { kind: 'peer', transport: 'tcp', designator: '\uD800', hints: false })` | `BAD_DESIGNATOR` |
| K9 | `peerKey(peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]))` | `'ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only'` |
| K10 | `peerKey(peerLocator('tcp', 'a b/c'))` | `'ocapn://a%20b%2Fc.tcp'` |
| K11 | `peerKey(peerLocator('tcp', 'x.'))` | `'ocapn://x..tcp'` |
| K12 | `peerKey(peerLocator('tcp', 'd', []))` | `'ocapn://d.tcp'` |
| K13 | `peerKey(parseUri('ocapn://a%2Eb.tcp?x=1'))` | `'ocapn://a.b.tcp'` |
| K14 | `samePeer(peerLocator('tcp', 'd'), peerLocator('TCP', 'd'))` | `false` |
| K15 | `peerKey(peerLocator('', ''))` | `'ocapn://.'` |
| K16 | `peerKey(peerLocator('a/b', 'd'))` | `'ocapn://d.a%2Fb'` |
| K17 | `peerKey(peerLocator('b%2Ec', 'a'))` | `'ocapn://a.b%252Ec'` |
| K18 | `samePeer(peerLocator('tcp', ''), peerLocator('tcp', '', [['', '']]))` | `true` |

Notes: K7 fails on `a`'s designator although `b`'s transport is also
invalid, because `a` is validated fully first. K12: `peerKey` never carries
hints, so `[]` hints add no `?`. K17: compare `peerKey(peerLocator('c', 'a.b'))`,
which is `'ocapn://a.b.c'`.

## Decisions

- **D1: Sources** (`target-pre-september-drafts`, decided by the owner;
  `closed-world-contracts`, decided by the owner). Locators.md and
  Netlayers.md are identical at the superseded November pin and the pinned
  pre-September draft. Where they speak we follow them; where they are
  silent, the implementations are the reference, and for the URI form that
  is Goblins (`goblins/ocapn/ids.scm` at 2771da6), the only implementation
  found that reads or writes sturdyref URIs. Every in-band shape the test
  suite sends is accepted. The owner's principle for this node: no strictness
  the drafts do not ask for, and every value round-trips through both forms.
- **D2: The field order is `<ocapn-peer transport designator hints>`**
  (`ocapn-peer-field-order`, decided). This follows Locators.md and the test
  suite. The Implementation Guide's designator-first examples are stale and
  rejected with `BAD_FIELD_TYPE` (F11).
- **D3: `false` and `{}` hints are distinct values that mean the same peer**
  (`hints-false-and-empty-distinct`, decided). Both forms keep each one
  (LOC-RT-1 to LOC-RT-3), because a locator is signed inside `my-location`
  and `desc:handoff-give`. Peer identity is transport and designator only
  (Locators.md: "the designator and transport are the only pieces of
  information which need to match"). Endo's internal peer id also includes
  the hints; that is not followed. The constructor emits `false` when no
  hints are given.
- **D4: In a URI, `{}` hints are a trailing `?`** (`uri-empty-hints-form`,
  decided; the owner's ruling reverses the earlier collapse). No `?` means
  `false`, so both round-trip (U31, U40, C39).
- **D5: Hints are String→String with unique keys; the empty key is allowed**
  (`hints-string-to-string`, decided; `nonempty-hint-keys`, decided, the
  owner's ruling accepts the empty key). Duplicates are rejected in every
  form, because a struct cannot hold them and silently keeping the last
  value would let two parsers disagree. An empty key is written `?=value`
  (U34, U42).
- **D6: Hints are a sorted entry array** (`hints-sorted-entry-array`,
  convention). Not a JS object (`__proto__` and key-order hazards) or a
  `Map` (leaks insertion order, DET-1). UTF-8 byte order gives natural
  lexicographic URIs; the Syrup encoding still sorts canonically through
  `encode`.
- **D7: The swiss number is a ByteArray, and in a URI it is unpadded
  base64url** (`swiss-num-bytes`, decided; `swiss-uri-percent-encoding`,
  decided, the PM's final ruling after reading Goblins reverses
  percent-encoding). Goblins writes and reads the segment this way
  (`ids.scm` `base64-encode`/`base64-decode` with `base64-url-alphabet`,
  `#:padding? #f`); a percent-encoded or raw ASCII swiss number would decode
  in Goblins to different bytes. The segment is never percent-decoded.
  Non-canonical segments (padding, a length of 1 mod 4, non-zero unused
  bits) are `BAD_SWISS`, so `B64D` and `B64U` are inverses and both
  `parseUri∘formatUri` and `formatUri∘parseUri` are identities on swiss
  numbers. The test suite's raw ASCII spelling is rejected (M88).
- **D8: The transport is any well-formed name without `.`, of at most 64
  UTF-8 bytes** (`transport-charset`, decided; the owner's ruling reverses
  the lower-case-only set). It is case-sensitive, never folded, and
  percent-encoded like the designator. The empty transport is allowed: it
  formats as `ocapn://d.` and parses back unambiguously, because the
  authority is split at its last raw `.` and a percent-encoded transport
  never contains one (U33, U41, U43).
- **D9: The designator is any well-formed string of at most 1024 UTF-8
  bytes, including the empty string** (`designator-any-nonempty-string`,
  decided; the owner's ruling accepts the empty designator;
  `strict-unicode-text`, decided). It is percent-encoded and case-sensitive,
  although RFC 3986 makes reg-name hosts case-insensitive; netlayers
  validate their own formats. The empty designator formats as
  `ocapn://.transport` (U32).
- **D10: The URI grammar is defined here, not inherited from a URL library**
  (`locator-uri-grammar`, decided). The scheme is case-insensitive; userinfo,
  ports, IP literals and fragments are rejected; the authority is split at
  its last raw `.` before decoding, so `%2E` is data (N6, M80); only
  `/s/<segment>` is a path, and a trailing `/` is an error.
- **D11: In the query, `+` is a space, in keys and values**
  (`query-plus-is-space`, decided; the PM's final ruling follows Goblins'
  `uri-decode` and the test suite's `parse_qsl`). The formatter writes
  `%20` and `%2B`, never `+`. It percent-encodes keys as well as values, so
  that every key, including one holding `=`, `&`, `+`, `%` or space,
  round-trips (U20, N16). Goblins at 2771da6 differs: it writes keys
  verbatim and does not decode them, and it splits each pair at every `=`.
  A key of unreserved characters only (such as `host` and `port`) is
  written identically by both.
- **D12: Strict, ordered errors with codes only** (`fixed-check-order`,
  convention; `error-classes-and-codes`, convention). Every check has a
  fixed position, so two implementations report the same code for a
  multi-fault input.
- **D13: The limits are fixed constants** (`locator-limits`, decided; the
  PM's ruling keeps them). 64 bytes for transport and hint key, 1024 for
  designator, hint value and swiss number, 32 hints, 131072 URI characters.
  Every percent-encoded byte takes 3 characters and base64url takes 4 per 3
  bytes, so the longest valid locator formats to 8 + 3072 + 1 + 192 + 3 +
  1366 + 1 + 32 × 3265 + 31 = 109154 characters (L17), and `formatUri` never
  produces a string `parseUri` rejects.
- **D14: The empty swiss number is allowed** (`nonempty-swiss-num`, decided;
  the owner's ruling reverses the rejection). It formats as a trailing `/s/`,
  distinct from a peer URI (U35, U40).
- **D15: `peerKey` is the hint-free canonical URI**
  (`peer-key-canonical-uri`, convention). It is injective because
  percent-encoding is injective and a percent-encoded transport contains no
  `.`, so the last `.` of the key is the separator (K17).
- **D16: Every typed entry point validates**
  (`validate-at-every-entry-point`, convention), so this unit never emits a
  value it would refuse to read.
- **D17: Record shapes are exact, and a sturdyref's inner peer error
  propagates unchanged** (`exact-record-shapes`, decided). A sturdyref
  reports exactly what `peerFromSyrup` would (F37–F39).
- **D18: There is no `locatorFromSyrup`** (`locator-passable-extension`,
  decided by the owner). Peer locators are not passable values. Sturdyrefs
  are, but that requirement belongs to the passable-value node, which decodes
  the record with `sturdyRefFromSyrup`.
- **D19: Every query parameter is a hint** (`all-query-params-are-hints`,
  decided).
- **D20: Returned values are new and frozen, and byte arrays are fresh**
  (`frozen-returned-values`, decided; `fresh-byte-arrays`, convention).

## Open questions

None. The earlier questions Q1 to Q7 are settled by the decision records
cited in D4, D5, D7, D8, D9, D11, D13, D14 and D19.
