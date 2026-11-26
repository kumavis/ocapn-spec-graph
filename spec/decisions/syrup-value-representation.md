---
id: syrup-value-representation
kind: decision
status: convention
affects: [SYRUP-TYPE-1, SYRUP-TYPE-2, SYRUP-ENC-3, SYRUP-ENC-13, SYRUP-DEC-5, SYRUP-DEC-7, SYRUP-HELP-2, SYRUP-HELP-3, SYRUP-HELP-4, SYRUP-HELP-5]
sources: [upstream:model-symbol, upstream:model-integer, upstream:model-bytearray, syrup#D1]
---
# Syrup values are JS primitives plus tagged frozen objects

## Decision

Integer is always `bigint` (so `number` can only be float64), byte array is
`Uint8Array`, list is a plain array, and symbol/struct/record are frozen
objects with a `kind` discriminant; a struct is an entry array, not an object
or `Map`; symbols are not JS `Symbol.for()` (registry stuffing). Chosen by the
syrup author (D1). Note: Model.md names `ArrayBuffer` as the JS ByteArray
representation.

Triage: convention — JS value representation only (including the ArrayBuffer note); no wire effect.

## Alternatives

- **`number` for small integers**: SYRUP-TYPE-1, SYRUP-DEC-5 and SYRUP-ENC-3
  change; float64 would need a wrapper. Not chosen.
- **Structs as JS objects or Maps**: SYRUP-TYPE-2, SYRUP-ENC-13, SYRUP-HELP-3
  change; non-String keys become impossible. Not chosen.
- **`ArrayBuffer` per Model.md**: SYRUP-TYPE-1 and every byte-array requirement
  in every node change. Not chosen.

Note (2026-11-26): the symbol part of this record is superseded by the owner's
decision `native-js-symbols`. The rest stands.

Note (2026-11-26): the node now follows `native-js-symbols`; the sentence above about symbols not being `Symbol.for` no longer holds.
