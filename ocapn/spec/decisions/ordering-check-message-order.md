---
id: ordering-check-message-order
kind: decision
status: decided
affects: [ORD-E2E-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties]
---
# The message-ordering guarantee is checked by TLC over every interleaving of each workload, as a property the model does not build in

## Decision

The `ordering` unit checks its message-ordering guarantee, ORD-E2E-1
(wording: decision `e2e-reference-fifo`), with the TLC model checker. ORD-E2E-1
is a guarantee, listed in the node's `checked-only`: no rule of the model
cites it or uses it as a guard, and TLC verifies it as an invariant over
every interleaving the rules allow, for each workload of ORD-WL-1 and each
value of `Flush`. Where the pinned draft's rules are expected to violate it
(`Flush = FALSE` in `bounce`, `bounce3`, `handoff`, `chain`, `handoffp`,
`bouncep`, `pingpong`, `pingpong3`, `bounceq`), the check is a cfg marked
`\* expect: violation`, and TLC must find the counterexample; ORD-SCN-1
(Scenario A by handoff, `handoff`), ORD-SCN-2 (Scenario B, `bounce`) and
ORD-SCN-3 (Scenario A through a promise chain, `chain`) require the
reorderings themselves to be reachable (vectors V1, V2). Every result holds
only for those fixed programs.

Reason. The reorderings the guarantee is about need particular
interleavings across up to three sessions: in V2, C must run A's withdraw
and A's later message before a message B forwarded earlier arrives on B to
C. An example test fixes one interleaving and finds such an order only if
its author scheduled it; exhaustive exploration within a workload finds
every one the rules allow, and it is the only way to show that none remains
with `Flush = TRUE`. A property built into the rules would make the
reordering unreachable instead of showing it. The pinned draft states order
only per session ("a reliable, in-order OCapN Netlayer channel",
CapTP:59-61, record `captp-d05-overview`; "Messages should be received in
the order in which they were sent", Netlayers:32, record
`netlayers-d05-properties`), so nothing in it would detect the reorderings
of V1 and V2.

## Alternatives

- **Example tests in a TypeScript CapTP runtime only**: ORD-E2E-1 and
  ORD-SCN-1 to ORD-SCN-3 become tests of chosen interleavings, and the
  `ordering` unit is not needed. A reordering is found only where a test
  author scheduled it, and the absence of reorderings with `op:flush`
  cannot be shown.
