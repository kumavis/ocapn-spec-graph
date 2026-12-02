---
id: syrup-value-representation
kind: decision
status: convention
affects: [SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-ENC-3, SYRUP-ENC-13, SYRUP-DEC-5, SYRUP-DEC-7, SYRUP-HELP-3, SYRUP-HELP-4, SYRUP-HELP-5]
sources: [upstream:model-symbol, upstream:model-integer, upstream:model-bytearray]
---
# A Syrup integer is always a bigint, a float64 a number, a byte array a Uint8Array, a list an array; structs and records are frozen objects tagged by kind, a struct holding an entry array

## Decision

Each Syrup type has one JS representation, and the JS type alone identifies
the Syrup type (SYRUP-TYPE-1, SYRUP-ENC-13):

- boolean is `boolean`; string is `string`;
- integer is `bigint`, always, even for small values (SYRUP-DEC-5), so a
  `number` always means float64 (SYRUP-ENC-3): `1n` encodes as `1+` and `1`
  as `D 3f f0 00 00 00 00 00 00` (V4, V10);
- byte array is `Uint8Array`;
- list is a JS array;
- struct is `{ kind: 'struct', entries }`, `entries` an array of
  `[key, value]` pairs, and record is `{ kind: 'record', label, fields }`
  (SYRUP-TYPE-2), built by `struct` and `record` (SYRUP-HELP-3,
  SYRUP-HELP-4) and recognised by `isStruct` and `isRecord` (SYRUP-HELP-5).

The representation of symbols is decided in `native-js-symbols`.

Reason: with `bigint` for every integer, `-0` and `NaN` stay native `number`s
and no value is ambiguous between integer and float64; Model.md (upstream
`model-integer`) gives `-1n`, `0n`, `1n` as JavaScript's Integer. An entry
array can hold keys of every type (`syrup-any-struct-key`) and carries no
insertion-order semantics: `encode` sorts entries by encoded key
(SYRUP-ENC-11) and decoded entries are in wire order (SYRUP-TYPE-5). The
`kind` tag lets one test tell structs and records from lists and byte
arrays. The representation is local to the JS API: it changes no byte on the
wire. It departs from Model.md (upstream `model-bytearray`), which says "The
JavaScript representation of a ByteArray is an `ArrayBuffer`"; with a
`Uint8Array`, a `Buffer` or a view into a larger buffer can be passed without
a copy (SYRUP-ENC-8).

## Alternatives

- **`number` for integers that fit**: SYRUP-TYPE-1, SYRUP-DEC-5 and SYRUP-ENC-3
  change and V3 to V5 decode to `number`s; float64 then needs a wrapper
  object, since a `number` no longer identifies its Syrup type.
- **Structs as JS objects or `Map`s**: SYRUP-TYPE-2, SYRUP-ENC-13 and
  SYRUP-HELP-3 change. Object keys are strings, so V42 to V44 have no
  representation; a `Map` keeps insertion order, which callers could observe
  where order carries no meaning (DET-1).
- **`ArrayBuffer` for byte arrays**: SYRUP-TYPE-1 and every requirement that
  takes or returns bytes, in every node, change (SYRUP-ENC-8, CRYPTO-OUT-1,
  LOC-TYPE-2, MSG-TYPE-1 among them); a caller holding a `Buffer` or a
  subarray would copy it first.
