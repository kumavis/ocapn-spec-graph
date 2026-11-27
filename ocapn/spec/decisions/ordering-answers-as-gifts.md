---
id: ordering-answers-as-gifts
kind: decision
status: decided
affects: [ORD-REF-2, ORD-RES-2, ORD-RES-3, ORD-RECV-3, ORD-RES-5, ORD-SCN-17]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-d05-deposit-gift, upstream:captp-d05-descriptors, upstream:captp-d05-op-listen]
---
# Promises and answers can be gifts of a handoff

## Decision

Said by the owner (relayed by the coordinator, 2026-11-27): "promises and
answers can be gifts. note that local answers, if ever exported, get
re-exported as a normal promise, its rare but the only way to handle this
correctly".

How the `ordering` node applies it. The reading of the second sentence is
**the coordinator's interpretation, pending the owner's confirmation**: an
answer is addressable by `desc:answer` only as the target of a message on
the session that created it; wherever a vat must refer to an answer or
question in a value (the value of a fulfill, the gift of a deposit-gift,
back to its own session peer in a value position), it does not send
`desc:answer` but exports the promise at a fresh export position and
describes it as `desc:import-promise`; from then on it is handled like any
exported promise (ORD-REF-2). So:

- a presence of an imported promise can be handed off (ORD-RES-3, as
  before): the deposit names the Exporter's own cell (`desc:export`);
- a question of the Gifter on its session with the Exporter can now be
  handed off too (ORD-RES-2, ORD-RES-3): the deposit carries the Gifter's
  fresh export of that question as `desc:import-promise`, and the Exporter's
  gift is its presence of the Gifter's promise (ORD-RECV-3, ORD-RES-5;
  vector V7, scenario ORD-SCN-17);
- a host's local answer or pending promise given as a value is exported as
  `import-promise` at its cell id, a position distinct from its answer
  position (ORD-RES-2, ORD-REF-2: unchanged from before).

The draft (CapTP:334) says "The gift is simply the imported Reference that
the Gifter holds", while its examples (CapTP:343-350, 455-462) give the gift
as `<desc:import-object ...>`, which by CapTP:872-889 is the Gifter's own
export (hole `ordering-0017`). The reading above agrees with the examples'
form for a question and with the text for a presence.

## Alternatives

- **The deposit names the Exporter's answer by `desc:answer`** (the deposit
  travels on the session that created the answer): the gift would be the
  Exporter's local answer itself, re-exported to the Receiver as a promise;
  messages the Receiver sends would not pass back through the Gifter. Not
  the coordinator's reading; the owner may choose it.
- **Answers cannot be gifts** (the previous generation): contradicts the
  owner's ruling.
