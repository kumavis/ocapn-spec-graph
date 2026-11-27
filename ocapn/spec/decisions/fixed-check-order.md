---
id: fixed-check-order
kind: decision
status: convention
affects: [SYRUP-ERR-2, SYRUP-ENC-15, SYRUP-DEC-15, CRYPTO-ERR-2, LOC-VAL-5, LOC-VAL-7, LOC-SYR-4, LOC-SYR-6, LOC-URIP-14, MSG-REC-2, MSG-DEC-1, MSG-ENC-1, MSG-WALK-3]
sources: [syrup#D11, syrup#D15, locators#D12]
---
# Every check has a fixed position; the first failure is reported

## Decision

For an input with several faults, every unit reports the first failure in a
check order its requirements fix (syrup: one left-to-right pass, and for
`encode` shape before depth before children; crypto: parameter order; locators
and messages: field order). Chosen by the node authors so that two
implementations report the same code (and, for syrup, offset) and
`decodePrefix` is monotone.

Triage: convention — only which local error code is reported for a multi-fault input; acceptance is unchanged.

## Alternatives

- **Unspecified choice among the faults**: all listed requirements drop their
  ordering clauses; checks could then only assert "some error". Not chosen:
  error codes would become implementation-dependent.
- **Syrup `encode`: depth before shape (D15)**: SYRUP-ENC-15 changes. Not
  chosen: a malformed object is a caller bug whatever its depth.
