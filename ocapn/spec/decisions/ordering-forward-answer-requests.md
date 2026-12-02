---
id: ordering-forward-answer-requests
kind: decision
status: convention
affects: [ORD-REF-3, ORD-REF-6, ORD-SEND-3, ORD-RECV-1, ORD-PROM-1, ORD-WL-1]
sources: [upstream:captp-d05-op-deliver, upstream:captp-d05-promise-pipelining]
---
# A host forwards an answer-requesting message that reaches a remote reference with a question of its own, and resolves its answer to that question

## Decision

An answer-requesting message travels with the answer cell its host holds
for it:

- On receipt of a `deliver` with an answer position, the host creates its
  answer cell `a` (ORD-RECV-1) and routes the message with it (ORD-REF-3):
  to a local object's run queue as `[k |-> "app", …, ans |-> a]`, or onto a
  pending promise's queue as `[msg |-> m, ans |-> a]`; a promise that
  resolves routes each queue entry with its answer cell (ORD-PROM-1).
- When the route of message `m` with answer cell `a` ends at a remote
  reference `e` (ORD-REF-6), the host creates its own question `fq =
  <<"fq", v, <<"m", m>>>>` toward `cells[e].peer`, choosing freely whether
  to attach a resolve-me resolver for it (as ORD-SEND-3 does), sends `m`
  onward with answer position `<<"m", m>>`, and then resolves `a` to `fq` by
  ORD-PROM-1, which may hold (ORD-PROM-5). The sender's listener on `a` is
  then notified like any other listener, by a flush when `Flush` is `TRUE`.
- A vat's own answer-requesting send on a pending promise of its own (such
  as a Holder's new promise during a flush, ORD-FL-3) queues the message on
  it with the vat's new question cell (ORD-SEND-3).

In ORD-WL-1 the only answer-requesting message sent on a promise is `z` in
`bounceq`, so ORD-REF-6 and ORD-SEND-3's case of a vat's own pending promise
act only there: ORD-SCN-30 (`bounceq`: B creates `<<"fq", "B", <<"m", "z">>>>`, and
with `Flush = TRUE` flushes A's listener on `z`'s answer) and ORD-SCN-31
(an answer-requesting send queued at a Holder's new promise).

Reason. The pinned draft requires that messages sent to an answer promise
"MUST be delivered to the object when the promise resolves (unless the
promise breaks)" and that the answer promise "MUST resolve to the result the
object returns" (CapTP:636-637, record `captp-d05-op-deliver`); with an
answer position "the remote promise can be messaged by `desc:answer`"
(record `captp-d05-promise-pipelining`). It does not say how a host forwards
a message that asks for an answer when the promise resolves to a reference
on another vat. Forwarding with a question of the host's own, and resolving
the host's answer to it, keeps both requirements: the message reaches the
object, its answer resolves to the object's result through the host's
question, and messages pipelined on that answer can follow it onward without
waiting for the result. The resolve-me choice is left open as everywhere else
(decision `ordering-silence-is-nondeterminism`).

## Alternatives

- **Queue the message with its answer and forward it only by holding**
  (ORD-REF-6 withdrawn; ORD-PROM-5 obligatory when a queue entry has an
  answer cell): a message pipelined on the answer cannot move on until the
  reference reaches an object, so pipelining on an answer stops at the host;
  ORD-SCN-30 is no longer reachable.
- **Always hold until the reference reaches an object**: a subset of the
  behaviours allowed here (ORD-PROM-5's hold taken every time). The checks
  would then exclude implementations that forward at once, which
  CapTP:636-637 permits.
