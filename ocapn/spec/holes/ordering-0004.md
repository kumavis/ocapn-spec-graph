---
id: ordering-0004
kind: hole
about: [ORD-SES-1]
found-by: spec-author
class: clarification
status: open
evidence: []
---
# In-order delivery is "reliable, in-order" in CapTP but only "should" in Netlayers

CapTP:59-61 says a session runs over "a reliable, in-order OCapN Netlayer
channel"; Netlayers:31-32 says a netlayer "should" deliver messages while the
session is active and "should" deliver them in order. Readings: (1) FIFO and
reliable are requirements on any netlayer CapTP runs over; (2) a netlayer may
reorder or drop, and CapTP must cope.

## Resolution

Proposed: reading (1), the intent of CapTP's overview, as ORD-SES-1 (decision
`ordering-sessions-fifo`). Under reading (2) ORD-P2P-1 would fail for every
workload with two messages on one session; no vector beyond that is needed.
