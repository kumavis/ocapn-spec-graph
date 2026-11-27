---
id: validate-at-every-entry-point
kind: decision
status: convention
affects: [LOC-VAL-8, LOC-CTOR-1, LOC-CTOR-3, MSG-ENC-1, MSG-ENC-3, MSG-RT-2, MSG-SIG-3, MSG-SIG-5, SYRUP-ENC-13, SYRUP-ENC-15]
sources: [locators#D16, messages#D18, syrup#D14, syrup#D16]
---
# Typed inputs are re-validated wherever they enter, so nothing emitted is rejected on the way back

## Decision

Every function that takes a typed value (a `PeerLocator`, an `Op`, a
`SyrupValue`) validates it with the same rules its decoder applies, including
value-level checks wider than the TS type (`listenMode: 2` on `op:deliver`, a
position of `-1`), and accepts object literals and unfrozen objects. Chosen by
the locators (D16) and messages (D18) authors; syrup centralises validation in
`encode` (D14).

Triage: convention — local validation of our own outputs; it only stops us emitting what we would reject.

## Alternatives

- **Trust typed inputs (validate only on decode)**: LOC-VAL-8, MSG-ENC-1 and
  SYRUP-ENC-13 shrink to type-level contracts, and the round-trip and
  normal-form requirements (MSG-ENC-3, MSG-RT-2) need a precondition. Not
  chosen: code built from untrusted inputs could emit messages our own decoder
  rejects.
