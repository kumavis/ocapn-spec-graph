---
id: syrup-any-struct-key
kind: decision
status: decided
affects: [SYRUP-ENC-12, SYRUP-ENC-13, SYRUP-DEC-14]
sources: [upstream:notation-struct, upstream:model-struct, upstream:syrup-dictionaries]
---
# The Syrup codec encodes and decodes struct keys of every Syrup type

## Decision

A struct key may be any `SyrupValue`. `encode` accepts a struct whose
`entries` is an array of 2-element arrays and walks each key as a child,
whatever its type (SYRUP-ENC-13). Keys are duplicates when their encodings
are byte-identical: two `NaN` keys are duplicates, `0` and `-0` are distinct
keys (SYRUP-ENC-12; vectors E7, E9, E10, V44). The decoder reads any value
at a key position and orders and deduplicates keys by their input bytes
(SYRUP-DEC-14; V42, V43, V56, M34, M36). The rule that keys are Strings is
left to the layers that interpret a struct: locator hints, for example,
reject a key that is not a `string` with `BAD_HINT` (LOC-SYR-4).

Reason: Notation.md (upstream `notation-struct`) defines
`_concrete-key_: _concrete-value_` and says "The [Model](Model.md) limits
field names in structs to strings, but for purposes of
[CapTP](CapTP%20Specification.md) surrounding data, the notation and
representation allow any value"; Syrup's dictionaries section (upstream
`syrup-dictionaries`) says "Any valid syrup value can be used as a key or
value in a dictionary". Model.md (upstream `model-struct`) says "Each key
must be a [String](#string)", which governs passable values, a layer above
this unit. So every struct the pinned notation admits can be encoded and
decoded here, and the String rule is enforced where Model.md's types apply.
Endo's OCapN struct codec at endojs/endo 04974c8 (read from source) reads
every key as a String, so a struct with a non-String key that this unit
decodes or writes is rejected by Endo with an unexpected-type error; the
String-keyed structs Endo writes are accepted here.

## Alternatives

- **String keys only in the codec**: SYRUP-ENC-13 and SYRUP-DEC-14 gain a
  type check with an error for other keys, SYRUP-ENC-12 loses its NaN and
  0/-0 examples, and V42 to V44, V56, E7, E9, E10, M34 and M36 become errors.
  The codec would then reject structs that Notation.md admits for CapTP
  surrounding data.
