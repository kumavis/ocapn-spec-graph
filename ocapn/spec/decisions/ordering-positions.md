---
id: ordering-positions
kind: decision
status: convention
affects: [ORD-REF-1, ORD-REF-2, ORD-REF-3, ORD-SEND-3, ORD-RES-3]
sources: [upstream:captp-d05-descriptors, upstream:captp-d05-op-deliver]
---
# A position is the id of the cell it names, and a reference is a cell of the vat that holds it

## Decision

The model allocates positions as follows (ORD-REF-2):

- the export position of a cell of vat `u`, on every session of `u`, is
  that cell's id;
- the answer position of workload message `m` is `<<"m", m>>`, on whichever
  session it crosses (ORD-SEND-3, ORD-REF-6), and that of the withdraw for
  gift `g` is `g` (ORD-RES-3).

The importing side does not use the exporter's ids as its own references
(ORD-REF-1): vat `v` that receives export position `k` from `u` holds the
presence cell `<<"imp", v, u, k>>`, one per session and position, and an
answer position `n` received from `u` is `v`'s cell `<<"ans", v, u, n>>`. A
reference as an application sees it is a cell of its own vat (`RefCell`),
so "the same reference" in ORD-E2E-1 is one cell of the sending vat, never
the object the messages end at: two references of one vat to the same
object are two cells, and ORD-REF-3 routes each by its own chain.

Each workload allocates every position once, so position reuse cannot arise
(decision `ordering-omitted-mechanisms`).

Reason. The draft lets the side that allocates a position choose any value
unique in its session: an answer position "must be unique within the CapTP
session ... provided the answer position is not in use, it is a valid
answer position" (CapTP:604-607, record `captp-d05-op-deliver`), and an
exported position "MUST be unique to this CapTP session" (CapTP:881-883,
893-896, record `captp-d05-descriptors`). Cell ids are unique in the whole
model, so they satisfy that on every session, add no state, and do not
depend on the interleaving; a counterexample's ids then name what they
refer to. No other program reads these values: the model is not on any
wire.

## Alternatives

- **A counter per session**: also permitted by the draft. It adds counters
  to the state, makes cell ids depend on the order of allocation, and so
  splits one protocol state into several.
