---
id: ordering-pinned-draft-no-flush
kind: decision
status: decided
affects: [ordering]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-op-listen, upstream:captp-d05-promise-resolver-objects]
---
# With `Flush = FALSE` the ordering model is the pinned draft as it is, with no ordering fix

## Decision

The `ordering` node models promise pipelining, resolution, listening,
shortening and third-party handoff as the CapTP draft pinned at d05fd19 has
them. With `Flush = FALSE` no rule adds anything the draft lacks: no
`op:flush`, embargo, disembargo or other ordering mechanism; no cell, wire
message or run-queue item of kind `"flush"` and no cell `<<"fl", …>>` or
`<<"fp", …>>` ever exists, and every rule is the pinned draft's (ORD-FL-1 is
the only rule that depends on `Flush`). Where the draft leaves a choice, the
model allows every option (decision `ordering-silence-is-nondeterminism`).

So with `Flush = FALSE` the checks show what the pinned draft does:
ORD-E2E-1 holds in `local`, `localchain` and `twolisten` and is an expected
violation in `bounce`, `bounce3`, `handoff`, `chain`, `handoffp`, `bouncep`,
`pingpong`, `pingpong3` and `bounceq`, with the witnesses ORD-SCN-1 to
ORD-SCN-21 and vectors V1 to V9. The fix, PR #277's `op:flush`, is the
`Flush = TRUE` setting (decisions `op-flush-pr277`, `ordering-flush-gating`,
`ordering-flush-trigger`, `ordering-flush-mechanics`,
`ordering-flush-concurrent-shortening`).

Reason. The draft's reorderings are shown by the draft's own rules: a reader
can tell from the `Flush = FALSE` counterexamples (V1, V2) that an
implementation following the pinned draft exactly can deliver a later
message on a reference before an earlier one, and that the fix is needed.
Any mechanism added to those rules would make that claim one about a
modified draft. Keeping the draft as one setting of the same model also
shows that the properties detect the reordering the fix removes.

## Alternatives

- **Model only a fix** (PR #277's `op:flush`, an embargo, or another
  mechanism): the `Flush` constant goes, and the expected violations of
  ORD-E2E-1 with their witnesses (ORD-SCN-1, ORD-SCN-2, ORD-SCN-3,
  ORD-SCN-9, ORD-SCN-10, ORD-SCN-16; vectors V1, V2) are withdrawn.
  ORD-E2E-1 might then hold everywhere, but nothing would show that the
  pinned draft reorders, or that the checks would detect it.
