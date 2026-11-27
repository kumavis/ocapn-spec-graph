---
id: ordering-pinned-draft-no-flush
kind: decision
status: decided
affects: [ordering]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-op-listen, upstream:captp-d05-promise-resolver-objects]
---
# The ordering model describes the pinned draft as it is, with no ordering fix

## Decision

Said by the owner (relayed by the coordinator, 2026-11-27): model the pinned
draft (ocapn/ocapn d05fd19) first, with no flush. The `ordering` node models
promise pipelining, resolution, shortening and third-party handoff exactly as
the pinned draft has them, and adds no `op:flush`, embargo, disembargo or
other mechanism that the draft lacks. An `op:flush` design is adopted later
as a change to the spec, and that change is what the model of this generation
is compared against.

Applied by the `op:flush` revision (2026-11-27) as the model's `Flush =
FALSE` configuration. Those checks keep demonstrating the draft's
reorderings, beside `Flush = TRUE`, which adds the fix (decisions
`op-flush-pr277`, `ordering-flush-gating`, `ordering-flush-mechanics`).

## Alternatives

- **Model a fix (PR #277's `op:flush`, Endo PR #3248, or another) now**: the
  end-to-end guarantee might then hold, but the generation would no longer
  show the draft's reordering, which is what the owner wants demonstrated
  first. Not chosen by the owner.
