---
id: syrup-0012
kind: hole
about: [NQ-1, syrup]
found-by: adversary-checks
class: clarification
status: resolved
blocks: false
evidence: []
---
# NQ-1 timing checks fail on correct code under parallel load

The check reviewer saw the NQ-1 scaling tests in `gen/syrup/check/` fail on
the *unmodified* generation-2 code when three test suites ran at once. NQ-1
states the bound (O(n log n)) but not how a check measures it, so wall-clock
ratios under contention give false failures. This is not a check-gap in the
table's sense, because a correct implementation fails, not a faulty one
passing. It fits `clarification` (of the measurement) best.

## Resolution

Propose a shared measurement protocol for scaling checks, to go in
`non-quadratic.md` or in the tool. Scaling tests:
- run serially (`--test-concurrency=1`, or a separate pass);
- take the minimum of k ≥ 5 runs at each size;
- compare sizes n and 8n with a stated ratio threshold.

Where possible, count operations instead of timing them. The check that
confirms the fix is the unmodified control passing 10 out of 10 times while
two other suites run alongside it, while a known quadratic mutant (for
example S055, "stream compacts on every push") still fails.

Resolved (2026-11-26, syrup node revision 3): The Contract's Resources prose now states how scaling checks measure time robustly under concurrent suites: warm-up, minimum of ≥ 5 runs per size, n vs 8n against the NQ-1 ratio, at least 3 retries before failing, operation counts preferred where observable. The shared constraint file is unchanged.
