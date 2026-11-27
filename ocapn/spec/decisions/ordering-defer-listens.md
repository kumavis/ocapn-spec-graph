---
id: ordering-defer-listens
kind: decision
status: convention
affects: [ORD-LSN-3, ORD-RES-2, ORD-LSN-2, ORD-DONE-3]
sources: [upstream:captp-d05-op-listen]
---
# A listener deferred onto a remote promise makes the vat listen in the same step

## Decision

When a vat registers a listener on a cell that is a remote promise it has
not listened on (a deferral of ORD-RES-2, or an `op:listen` received for
such a cell, ORD-LSN-2), it sends `op:listen` on that promise in the same
step (ORD-LSN-3). CapTP:690-692: "a mechanism MUST be setup to fulfill or
break the provided resolver when a resolution is available"; for a promise
hosted elsewhere, the vat's own listen is that mechanism, and the draft sets
it up on receipt of the request, so in the same step.

Why this formulation: the step stays one event of one vat that appends to
sessions, as every step does (decision `ordering-atomic-steps`), and `Done`
keeps its meaning (quiescence). The alternative of an obligatory later
`Listen` step would need `Done` to exclude unlistened deferrals and would
add only behaviours in which the listen is sent behind later messages of the
same vat, which the deferring vat has no reason to delay. Without either,
the previous generation reached `Done` with a listener that is never
notified (hole `ordering-0011`).

Triage: convention — the timing follows the draft's MUST; no compatibility
effect.

## Alternatives

- **`Listen` obligatory before `Done`**: `Done` gains a conjunct; more
  behaviours (a delayed listen); no change to what ORD-E2E-1 shows.
