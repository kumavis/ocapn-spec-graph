---
id: ordering-0027
kind: hole
about: [ORD-PROM-2, ORD-PROM-5, ORD-DLV-2, ORD-WL-1, ORD-SEND-3, ORD-RECV-1]
found-by: spec-author
class: clarification
status: resolved
evidence: []
---
# Statements of the node that the flush revision found untrue or too narrow

Found while revising the node for `op:flush`, checked in the spec reviser's
scratch prototype (which reproduces the nine earlier workloads' distinct-state
counts exactly):

- ORD-PROM-2 said that, in the nine workloads, every interleaving of
  routings and notifications reaches exactly the states that the two whole
  orders (all routings first, or all notifications first) reach, "so
  implementing those two is enough here". Not so in `bouncep`: the two
  whole orders reach 17 828 distinct states, every interleaving 17 904, the
  node's measured count (with `Flush = TRUE`: 23 996 against 24 102). A model
  built from that sentence would miss states.
- ORD-DLV-2 said that a second fulfill of a resolver "does not arise". With
  ORD-FL-3, the Holder's new resolver is fulfilled once by the Shortener and
  may also run again as the Holder's own listener (ORD-PROM-5, ORD-RES-6).
  ORD-PROM-5's "if that cell does not exist yet" did not say when it exists.
- ORD-WL-1's "every answer-requesting message is sent on a reference named
  `Obj(o)`", and ORD-SEND-3's and ORD-RECV-1's reliance on it, do not hold
  for workload `bounceq` or for a Holder's send during a flush.

## Resolution

ORD-PROM-2 now says that the model implements every interleaving and that
`bouncep` needs it. ORD-DLV-2 and ORD-PROM-5 name the new resolver's two
roles. ORD-WL-1's sentence is dropped. ORD-SEND-3 gains the case of a vat's
own pending promise, and ORD-RECV-1 routes with ORD-REF-3's answer argument
(ORD-REF-6). The nine earlier workloads' counts are unchanged.
