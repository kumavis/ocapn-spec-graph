---
id: equality-by-canonical-encoding
kind: decision
status: convention
affects: [SYRUP-DEC-17, SYRUP-HELP-1, CRYPTO-CMP-1, CRYPTO-SID-1]
sources: [upstream:model-pass-invariant-equality, upstream:syrup-sorting-algorithm]
---
# Two Syrup values are equal when their canonical encodings are byte-identical; compareBytes is exported and there is no equals

## Decision

The normative equality of Syrup values is re-encoding: `a` equals `b` if and
only if `compareBytes(encode(a), encode(b)) === 0` (SYRUP-DEC-17).
`compareBytes(a, b)` compares the bytes of two views as unsigned octets and
returns -1, 0 or 1, a proper prefix sorting first (SYRUP-HELP-1; vectors C1
to C8). The syrup unit exports `compareBytes` and no structural `equals`.
The crypto unit orders and compares Public Identifiers with it:
`comparePublicIds(a, b)` is `compareBytes(a, b)`, which for two 32-byte
arrays equals `compareBytes(encode(a), encode(b))` because both encodings
start with the same `32:` (CRYPTO-CMP-1; crypto C1 to C4), and `sessionId`
puts the lower ID first by `compareBytes` (CRYPTO-SID-1; crypto D1 to D8).

Reason: canonical encoding already gives the per-type equality Model.md
asks for (upstream `model-pass-invariant-equality`: Equality "for the
in-language representation of values is consistent with the Equality and
Pass Invariance of Equality for their corresponding OCapN model type"):
one NaN, -0 distinct from 0, integers by value, byte arrays and strings by
content, structs whatever their entry order, and values of different types
never equal. The struct key order and the crossed-hellos comparison use the
same byte order, Syrup's (upstream `syrup-sorting-algorithm`: two serialized
values are compared octet by octet, "from lowest to highest in value"), and
CapTP's crossed-hellos resolution (upstream `captp-op-start-session`) says
the two Public Identifiers "(in their
syrup serialization) should be compared bytewise to each other". Exporting
that one comparison lets later units use exactly the order the codec uses.
The choice is which helper the API exports; it changes no byte on the wire.

## Alternatives

- **Export a structural `equals`**: SYRUP-DEC-17's definition of equality
  changes and the contract gains a function; that second definition of
  equality could drift from the encoding the codec writes.
