---
id: ordering-0016
kind: hole
about: [ORD-RES-3, ORD-DLV-1, ORD-DLV-2, ORD-SEND-3, ORD-HIST-1, ORD-REF-3]
found-by: implementer
class: clarification
status: resolved
evidence: []
---
# Cases the model author had to guess

Reported by the model author of generation 1: the order of deposit and give
within one notification; the order of several messages sent by one turn;
how wire ids are made unique; the history record of a locally routed send;
a second fulfill of a resolver; ORD-SEND-3 ending at a pending promise or a
question, and a notification whose end cell is a resolver (left disabled).

## Resolution

ORD-RES-3: the two sends are on different sessions, so their order within
the step is unobservable. ORD-WL-1 and ORD-DLV-1: every `<<"turn", m>>` is
the `after` of at most one message. ORD-HIST-1: wire messages carry no id;
a history record's `msg` is `<<u, v, M>>`, unique in every behaviour (the
node says why; checked with TLC in seven of the nine workloads); routing to a
local queue appends a `"route"` record. ORD-DLV-2, ORD-SEND-3, ORD-REF-3:
the remaining cases do not arise, and the Requirements preamble says a model
may leave them disabled (ORD-DONE-2 reports it if one arises).
