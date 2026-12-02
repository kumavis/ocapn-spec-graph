---
id: location-sig-my-location
kind: decision
status: decided
affects: [MSG-SIG-1, MSG-SIG-2, MSG-SIG-3]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions, upstream:ts-op-start-session]
---
# The `op:start-session` location signature covers `<my-location LOCATOR>`, not the bare locator

## Decision

The bytes the `acceptable-location-sig` signs are the canonical Syrup encoding
of a record with the Symbol label `my-location` and one field, the
`ocapn-peer` record of the location: `myLocationRecord(location)` returns
`record(symbol('my-location'), [peerToSyrup(location)])` (MSG-SIG-1, O33).
`buildStartSession` signs that record with the session key (MSG-SIG-2; SG1
and SG2 give the signed bytes `3c3131276d792d6c6f636174696f6e{LOC_T}3e`), and
`verifyStartSession` verifies the signature over it (MSG-SIG-3, SV1 to SV5).

Reason: this departs from the literal text of the pinned CapTP draft, which
says "The `acceptable-location-sig` is the signature of the serialized
`acceptable-location`" (section `op:start-session`, upstream record
`captp-op-start-session`). The Implementation Guide at the same pinned
commit wraps it: "She uses the private key she just generated to
sign her `acceptable-location` wrapped within a `my-location` record", and
gives the reason, "to provide sufficient context to prevent context confusion
vulnerabilities" (upstream record `ig-starting-sessions`). The wrapper makes a
location signature unusable as a signature over any other value that happens
to encode as the bare locator. The ocapn-test-suite (31f0b80) verifies over
`syrup.Record(syrup.Symbol("my-location"), [self.location.to_syrup_record()])`
(upstream record `ts-op-start-session`), and Endo at 04974c8 signs and
verifies the same record. Every peer that starts a session observes the
choice: a start-session this unit builds verifies at both, and theirs verify
here.

## Alternatives

- **Sign the bare `ocapn-peer` record, as the CapTP text reads**: MSG-SIG-1 is
  withdrawn and `myLocationRecord` leaves the Contract, MSG-SIG-2 and
  MSG-SIG-3 sign and verify `peerToSyrup(location)`, and SG1, SG2, OP3 and
  SV1 to SV5 change. Every start-session from the test suite and from Endo
  would fail verification here, and every one built here would fail there,
  so no session could start with either; the context separation the Guide
  asks for is lost.
