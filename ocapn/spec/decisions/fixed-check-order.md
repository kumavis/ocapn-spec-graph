---
id: fixed-check-order
kind: decision
status: convention
affects: [SYRUP-ERR-2, SYRUP-ENC-15, SYRUP-DEC-15, CRYPTO-ERR-2, LOC-VAL-5, LOC-VAL-7, LOC-SYR-4, LOC-SYR-6, LOC-URIP-14, MSG-REC-2, MSG-DEC-1, MSG-ENC-1, MSG-WALK-3]
sources: []
---
# Every unit checks its input in an order its requirements fix and reports the first failure

## Decision

When an input has several faults, each unit reports the first one met in a
fixed order:

- **syrup, decoding**: one left-to-right pass over the bytes; at a single
  byte, the checks run in the order the requirements list them
  (SYRUP-ERR-2). So a `decodePrefix` error has the same code and offset for
  every longer input with the same prefix (SYRUP-DEC-15).
- **syrup, encoding**: a depth-first, left-to-right walk of the value as
  given; at each value, its shape, then its depth, then string
  well-formedness, then the output count, then its children, and for a
  struct the duplicate-key check once its children are done (SYRUP-ENC-15;
  vectors E18, E26 to E29, E37 to E39, E68 to E73).
- **crypto**: arguments in parameter order, each completely (kind, then
  length) before the next (CRYPTO-ERR-2; T7, T9, T10, T16, SV-E3).
- **locators**: a peer's transport, then designator, then hints, and within
  hints the count before any entry, then each entry's key, value and
  duplicate check; a sturdyref's peer before its swiss number; a URI's
  authority before its path before its query (LOC-VAL-5, LOC-VAL-7,
  LOC-SYR-4, LOC-SYR-6, LOC-URIP-14).
- **messages**: record, label, arity, then each field in wire order by its
  kind (MSG-REC-2, MSG-DEC-1, MSG-ENC-1), and in a traversal the first
  failure in walk order (MSG-WALK-3).

Reason: two implementations of a unit report the same code, and for syrup
the same offset, for every input, so checks can assert exact codes and a
caller that branches on a code sees the same branch whatever implementation
it runs on. A stream decoder built on a monotone `decodePrefix` reports a
fault at the same index however the stream is split (SYRUP-STREAM-9). The
order chooses only which code is reported for an input with several faults;
the set of inputs accepted is the same.

## Alternatives

- **Leave the choice among several faults open**: every listed requirement
  drops its ordering clause, checks can assert only that some error is
  thrown, codes become implementation-dependent, and a stream decoder's
  error could depend on chunking.
- **Syrup `encode`: depth before shape**: SYRUP-ENC-15 swaps steps 1 and 2,
  and E27 throws `LIMIT_DEPTH` instead of `INVALID_VALUE`. A malformed value
  is a fault in the caller's code whatever its depth, and is then reported
  as a depth problem.
