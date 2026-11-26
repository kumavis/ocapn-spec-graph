---
id: positions-allow-zero
kind: decision
status: needs-owner
affects: [MSG-TYPE-2, MSG-DEC-3]
sources: [upstream:captp-desc-import-object, upstream:captp-bootstrap-withdraw-gift, upstream:captp-establishing-connection, messages#D5, messages#D6, divergences#31]
---
# Positions are non-negative; 0 is valid in every position field

## Decision

CapTP calls positions "positive integers" but reserves 0 for bootstrap and uses
answer-pos 0; the codec accepts 0 everywhere. Chosen by the PM (item 31:
rejecting 0 breaks every test-suite `fetch`) and the messages author.

Triage: needs-owner — departs from CapTP's literal "positive integers" to accept 0 in every position.

## Alternatives

- **Positive positions only (minimum 1) except desc:export 0**: MSG-TYPE-2
  minimum and MSG-DEC-3 change. Not chosen.
