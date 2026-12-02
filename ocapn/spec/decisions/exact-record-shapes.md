---
id: exact-record-shapes
kind: decision
status: decided
affects: [LOC-SYR-4, LOC-SYR-5, LOC-SYR-6, MSG-DEC-1, MSG-DEC-3, MSG-REC-2]
sources: [upstream:locators-peer-syrup, upstream:ts-ocapn-peer]
---
# Locator and message records are accepted only with the exact Symbol label, arity and field kinds; nothing is defaulted, coerced or ignored

## Decision

`peerFromSyrup` accepts a value only if it is a record whose label is the
registered symbol `ocapn-peer` and which has exactly 3 fields of the kinds
LOC-SYR-4 lists. Otherwise it throws, in this order, `NOT_RECORD`,
`WRONG_LABEL` (a String label `"ocapn-peer"` and an unregistered
`Symbol('ocapn-peer')` included), `WRONG_ARITY` or `BAD_FIELD_TYPE` (vectors
F1 to F17, F44, F45). `sturdyRefFromSyrup` applies the same rule with label
`ocapn-sturdyref` and 2 fields, and processes its first field exactly as
`peerFromSyrup`, letting that error propagate unchanged, so a sturdyref with a
bad peer reports what the peer alone would report (LOC-SYR-6; F33 to F39). No
field is ignored, added or defaulted; a String swiss number and a URI string
in place of a peer record are rejected (LOC-SYR-5; F1, F29, F37).

`opFromSyrup` accepts a record only if its label is a symbol naming one of the
ten operations (a String label is `UNKNOWN_OP`) and its arity is that row's;
the one exception, a 2-field `op:listen`, is decision
`op-listen-third-field-optional` (MSG-DEC-1 steps 2 and 3). Each field is
checked by its kind, and a nested descriptor's error propagates unchanged
(MSG-REC-2). Nothing else is defaulted, coerced or tolerated (MSG-DEC-3). An
error raised by another unit is reported in this unit's terms: messages
reports a `LocatorError` as `BAD_LOCATOR` with the original as `cause`
(MSG-REC-2, kind peer).

Reason: the pinned Locators.md gives each locator one shape: "encoded as a
record with the label `ocapn-peer` (symbol) and three arguments" (upstream
`locators-peer-syrup`). Locator records are signed inside `my-location` and
`desc:handoff-give`, and a signature is checked over the re-encoding of the
decoded value (decision `sign-canonical-encoding`). With exact shapes, every
accepted record re-encodes to the bytes received (LOC-RT-2), so what is
verified is exactly what was decoded. A decoder that defaulted, coerced or
dropped fields would read a value whose encoding differs from the signed
bytes, and two such decoders could read different values from one signed
record. A peer that sends a String label, a missing field or an extra field
gets an error. The test suite at 31f0b80 writes `ocapn-peer` records with a
Symbol label and three fields and checks both on reading (upstream
`ts-ocapn-peer`), and Endo at 04974c8 (read from source, not run) requires a
Selector label, the fields in order with their kinds and nothing after them;
so records either writes are accepted here, and records written here are
accepted there.

## Alternatives

- **Tolerant parsing (String labels accepted, extra trailing fields ignored,
  missing fields defaulted)**: LOC-SYR-4 and LOC-SYR-6 steps 2 and 3,
  LOC-SYR-5, MSG-DEC-1 steps 2 and 3 and MSG-DEC-3 change; F4, F6 to F9, F33,
  F34 and F45 succeed. It lost because a tolerantly decoded signed record no
  longer re-encodes to the bytes that were signed (LOC-RT-2 fails), and two
  decoders that tolerate differently read different values from one signed
  record.
- **Translate an inner record's error into one sturdyref code**: LOC-SYR-6
  step 4 changes, and F37 to F39 give that code. It lost because the caller
  can no longer tell which field failed, and one peer record would give one
  code alone and another inside a sturdyref, a mapping every implementation
  would have to repeat.
