---
id: session-0006
kind: hole
about: [SES-TURN-1, SES-TURN-2, SES-FL-3, SES-FL-4, SES-FL-5, SES-HOOK-1, SES-NOT-1, SES-RTE-1, SES-IMP-3, SES-REL-2]
found-by: checker
class: clarification
status: open
evidence: []
---
# The order of messages across vats holds only if each vat runs its turns in the order they were queued, which the node leaves to the embedder; and other points reported at the third generation

The third generation's code and checks agreed: 247 of 247 checks passed
when they first met. Both agents reported points where the node is silent.
None changed the outcome of a check.

The one that matters:

- SES-TURN-1 lets the embedder run turns in any order ("each turn performs
  its own work whatever order turns are run in"). The purpose of the
  shortening rules, that messages sent on one reference are delivered in the
  order sent, is nowhere stated in the node; it follows from SES-FL-3 to
  SES-FL-6 and SES-RTE-3 only when each vat runs its turns first in, first
  out. The check writer's cross-vat checks and the implementer's
  interleaving runs both run turns in that order, and say so. An embedder
  that runs them in another order can deliver `w` before `z` with flush on.
  The model has one run queue per vat, taken in order. The node should
  either require the embedder to run turns in the order enqueued, or state
  the ordering guarantee as holding for such an embedder.

The others:

- SES-HOOK-1 against the Contract's summary of the export hook: the
  requirement calls the hook only when every Ref of the Value passes the
  basic check; the summary says it is called for each occurrence of a live
  Ref of another session, without that condition. The implementation
  follows the requirement. No vector row separates the two.
- SES-NOT-1, SES-RTE-1: "remote target" does not require the target to be
  live or its session open, so a listener is flushed for a released import
  or one of an ended session, and the response later tells it a break. Both
  agents took the text literally.
- SES-FL-3: a flush for a resolver whose promise is already resolved still
  creates the new promise and answers; nothing is ever routed to that
  promise.
- SES-TURN-2: a message received on S that waits at a promise and is routed
  after S ended is still "received on S", so its turn does nothing. The
  check writer asserts this reading.
- SES-IMP-3: whether the import in a flush response clears the
  application's released mark.
- SES-REL-2: whether an answer position stops being live when its question
  is released while the session is not established. Not observable.
- The cross-vat order also depends on the handoff layer: one that handed A
  a reference it already held to the target, instead of a gift withdrawn
  after its deposit, could lose the order with flush on.

## Resolution

Open. The first point is to be ruled at the node's next revision; it does
not block: the conformance harness and the replay harness run turns in the
order queued.

The peer node now states the first point for its embedder (PEER-TURN-1,
PEER-ORD-1; decision `peer-turn-order`). The session node is unchanged.
