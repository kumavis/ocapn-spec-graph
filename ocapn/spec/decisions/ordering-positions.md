---
id: ordering-positions
kind: decision
status: convention
affects: [ORD-REF-1, ORD-REF-2, ORD-REF-3, ORD-SEND-3, ORD-RES-3]
sources: [upstream:captp-d05-descriptors, upstream:captp-d05-op-deliver]
---
# Positions are chosen as the ids of the cells they name

## Decision

The draft lets the side that allocates a position choose any value unique in
its session (CapTP:604-607, 881-883, 893-896). The model allocates:

- the export position of a cell of vat `u`, on any session of `u`: the id of
  that cell;
- the answer position of a workload message `m`: `<<"m", m>>`; of the
  withdraw for gift `g`: `g`.

The importing side does not use the exporter's ids as its own references: a
vat `v` that receives position `k` from `u` holds the presence cell
`<<"imp", v, u, k>>`, one per (session, position), and an answer received
from `u` at position `n` is the cell `<<"ans", v, u, n>>`. A reference as an
application sees it is a cell of its own vat, so "the same reference"
(ORD-E2E-1) is a cell of the sending vat, never the object the messages end
at: two references of one vat to the same object are two cells.

Each workload allocates every position once, so position reuse after GC
cannot arise (decision `ordering-omitted-mechanisms`).

Triage: convention — an allocation the draft permits; no compatibility
effect in a model.

## Alternatives

- **Counters per session**: also permitted; adds counters to the state and
  makes the cell ids depend on the interleaving.
