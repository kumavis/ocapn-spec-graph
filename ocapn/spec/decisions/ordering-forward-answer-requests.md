---
id: ordering-forward-answer-requests
kind: decision
status: convention
affects: [ORD-REF-3, ORD-REF-6, ORD-SEND-3, ORD-RECV-1, ORD-PROM-1, ORD-WL-1]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-promise-pipelining]
---
# A host forwards an answer-requesting message that reaches a remote reference with an answer of its own

## Decision

The coordinator's ruling O7 (research note `flush-design.md` §2.3, ORD-REF-3A;
hole `ordering-0023`), a convention. The pinned draft says that messages sent
to a promise "MUST be delivered to the object when the promise resolves"
(CapTP:636-637) but not how a host forwards one that asks for an answer when
the promise resolves to a reference on another vat. The model:

- keeps the answer cell the host created for the message (ORD-RECV-1) and
  queues it with the message on a pending promise (`cells[e].q` holds `[msg,
  ans]`, ORD-REF-3), or hands it to the turn of a local object;
- on a remote reference, sends the message onward with an answer position of
  its own, at a question `<<"fq", v, <<"m", m>>>>`, choosing freely whether
  to give a resolve-me resolver (as ORD-SEND-3 does), and then resolves its
  answer cell to that question (ORD-PROM-1, which may hold, ORD-PROM-5). The
  sender's listener on the answer is then notified like any other, by a
  flush when `Flush` is `TRUE` (ORD-REF-6);
- lets a vat's own answer-requesting send on a pending promise of its own
  queue there with its new answer promise (ORD-SEND-3), which is how a Holder
  queues such a send during a flush.

With the nine earlier workloads every answer-requesting message is sent on a
reference to an object, so these rules change nothing there. Workload
`bounceq` exercises them.

## Alternatives

- **Queue the message with its answer and never forward it with an answer**
  (only by holding, ORD-PROM-5): pipelining on its answer would stop at the
  host.
- **Always hold** until the reference reaches an object: Endo-like; a subset
  of the behaviours allowed here (with ORD-PROM-5).
