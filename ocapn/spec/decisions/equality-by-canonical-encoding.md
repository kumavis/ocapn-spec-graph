---
id: equality-by-canonical-encoding
kind: decision
status: convention
affects: [SYRUP-DEC-17, SYRUP-HELP-1, CRYPTO-CMP-1, CRYPTO-SID-1]
sources: [upstream:model-pass-invariant-equality, upstream:syrup-sorting-algorithm, syrup#D13, crypto#D6]
---
# Equality and ordering are by canonical encoding; compareBytes is exported, equals is not

## Decision

Two Syrup values are equal iff their canonical encodings are byte-identical,
matching Model.md's pass-invariant equality for these types; `compareBytes` is
exported so later nodes (Session ID ordering, crossed hellos) use exactly the
canonical order. Chosen by the syrup author (D13); crypto builds on it (D6).

Triage: convention — matches Model.md's pass-invariant equality; only which helper is exported.

## Alternatives

- **Export a structural `equals`**: SYRUP-DEC-17's equality definition changes;
  a second specification that could drift. Not chosen.
