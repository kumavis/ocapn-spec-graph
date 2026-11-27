---
id: ordering-0026
kind: hole
about: [ORD-FL-1, ORD-FL-2, ORD-FL-3, ORD-FL-4, ORD-REF-6]
found-by: spec-author
class: clarification
status: resolved
evidence: []
---
# Where PR #277's promise-shortening text leaves the node to choose a reading

PR #277 (054a400) leaves these open (research note `flush-design.md` §1.2,
items 1 to 12). Each needs a reading before it can be modelled:

1. When a Shortener "becomes aware" of the resolution: at the resolution, at
   a later `op:listen`, at the turn that ends a hold (ORD-PROM-5), or when a
   deferred notification comes due.
2. Which resolver "the listener's resolver" is when a promise has several
   listeners, and what happens when it has none (tsyesika's point 1).
3. Whether the Holder handles `op:flush` when it receives it or as a turn.
4. What value the Holder sends to `confirm-desc`, and what the Shortener
   sends to the new resolver when the Holder is the Terminator.
5. Where the Holder's messages received during a single flush go ("to the
   promise being shortened").
6. How an answer-requesting message that reaches the promise is forwarded
   (hole `ordering-0023`).
7. The concurrent rule (hole `ordering-0025`).

## Resolution

Readings taken in the node, none of which changes what goes on the wire
beyond decision `op-flush-pr277`:

1. At the step that notifies the listener with a value that ends at a remote
   cell (ORD-FL-1): ORD-PROM-1, ORD-PROM-3, ORD-LSN-2, or ORD-RES-6's turn.
   A host that holds or defers has not notified, so it has not flushed.
2. One flush per listener, to that listener's resolver. A listener-less
   promise is never notified, so it never flushes and never shortens; order
   is then kept by plain forwarding.
3. A run-queue turn (ORD-FL-2; decision `ordering-flush-mechanics`, O5).
4. `desc:import-object` of the new resolver (O8). The final value is passed
   as ORD-FL-4 says: the Holder's own cell or answer when it is the
   Terminator, a handoff otherwise.
5. Routed at receipt to `End` of the target, as the pinned draft routes
   every received message (ORD-RECV-1). While the flush is outstanding that
   `End` is the committed target, unless it has resolved further (ORD-FL-4).
6. Decision `ordering-forward-answer-requests` (ORD-REF-6).
7. Decision `ordering-flush-concurrent-shortening` (ORD-FL-5).

Each reading is witnessed or checked: ORD-SCN-22 to ORD-SCN-31, ORD-FLG-1 to
ORD-FLG-3, and ORD-E2E-1 with `Flush = TRUE`.
