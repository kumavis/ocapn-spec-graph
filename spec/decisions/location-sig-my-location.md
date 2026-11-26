---
id: location-sig-my-location
kind: decision
status: needs-owner
affects: [MSG-SIG-1, MSG-SIG-2, MSG-SIG-3]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions, upstream:ts-op-start-session, messages#D4, messages#Q3, divergences#17]
---
# The location signature covers <my-location LOCATOR>

## Decision

`acceptable-location-sig` signs the canonical encoding of `<my-location
<ocapn-peer ...>>` (label Symbol `my-location`, one field). The Implementation
Guide and the test suite wrap it to prevent context confusion; CapTP says "the
serialized acceptable-location". Proposed by the PM (item 17, labelled "owner")
and adopted by the messages author (D4, labelled "owner"); never confirmed by
the owner.

Triage: needs-owner — departs from CapTP's literal text on what the location signature covers.

## Alternatives

- **Sign the bare locator record (CapTP:508-509 literally)**: MSG-SIG-1..3
  change (no `myLocationRecord`); vectors SG1, SG2, SV1-SV5, OP3 change. Not
  chosen: fails against the test suite and Goblins and loses the context
  separation.
