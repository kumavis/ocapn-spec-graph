---
id: follow-nov-2026-drafts
kind: decision
status: decided
affects: [MSG-REC-1, MSG-REC-2, MSG-DEC-1, MSG-DEC-3, MSG-CONST-1, CRYPTO-CONST-1, CRYPTO-SIGN-1, CRYPTO-ID-1, CRYPTO-SID-1, LOC-SYR-1, LOC-SYR-2, SYRUP-TYPE-1, SYRUP-DEC-10]
sources: [upstream:captp-op-start-session, upstream:captp-public-key, upstream:captp-signature, upstream:locators-peer-syrup, upstream:notation-value, crypto#D1, locators#D1, messages#D1, divergences#13, divergences#58]
---
# Follow the Nov 2026 draft specifications

## Decision

The owner chose the November 2026 drafts in `ocapn/draft-specifications/`
(pinned at 5b68f2c) as the starting point. Where a draft speaks, its wire
shapes win over the older test suite, the Implementation Guide and the minutes:
5-field `op:start-session`, `op:deliver-only`, raw 32-byte keys and 64-byte
signatures, `<ocapn-peer transport designator hints>`, and the Notation.md
value subset.

Each deviation from the drafts where they are silent or self-contradictory is
its own `default` record.

## Alternatives

- **Follow the ocapn-test-suite (31f0b80) dialect**: every message row in
  MSG-REC-1 changes (4-field start-session and deliver, Boolean wants-partial,
  gcrypt keys and signatures), as do the crypto ID constructions. Not chosen:
  the suite is older than the drafts and diverges from them (divergences,
  headline).
- **Follow the Implementation Guide or minutes where they are newer**:
  designator-first `ocapn-peer` (LOC-SYR-1), `op:resolve`/`op:break` resolver
  ops. Not chosen: non-normative or not yet merged.

Ruling (2026-11-26, owner): superseded by `target-pre-september-drafts` (CapTP draft pinned at d05fd19). The November drafts are no longer the target.
