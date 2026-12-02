---
id: ordering-answers-as-gifts
kind: decision
status: decided
affects: [ORD-REF-2, ORD-RES-2, ORD-RES-3, ORD-RES-4, ORD-RES-5, ORD-RECV-3, ORD-SCN-16, ORD-SCN-17]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-d05-deposit-gift, upstream:captp-d05-descriptors, upstream:captp-d05-op-listen]
---
# Promises and answers can be gifts: a question is deposited as the Exporter's `desc:answer`, and a vat's own answer is re-exported as an ordinary promise

## Decision

In a value (a fulfill or a deposit) that vat `v` sends on the session to
`u` (ORD-REF-2), `v` writes:

- its own object, and its own resolver, as `desc:import-object` at the
  cell's export position (its cell id);
- its own pending promise, and its own answer (an answer cell `<<"ans", v,
  w, n>>` it created for a message received from `w`), as
  `desc:import-promise` at the cell's export position, never at the answer
  position `n`: an answer is re-exported as an ordinary promise;
- a presence or question whose peer is `u` as `u`'s own cell
  (`desc:export`) or `u`'s own answer (`desc:answer` at the answer position
  `v` allocated) (ORD-RES-4);
- a presence or question whose peer is a third vat `w` by a handoff
  (ORD-RES-3): the deposit on the `v`–`w` session names the gift as `w`'s
  own cell (`export`, for a presence) or `w`'s own answer (`answer`, for a
  question), and `u` is fulfilled with the `give`.

On receipt (ORD-RES-5), `answer` with position `n` from `u` decodes to the
receiver's own answer cell `<<"ans", v, u, n>>`. So an Exporter takes a
deposited question as its own answer (ORD-RECV-3), and the withdraw answer
resolves to it once both deposit and withdraw have been processed
(ORD-GIFT-1, ORD-GIFT-2). When the Exporter then notifies the Receiver, it
names that answer as `import-promise` while it is pending (ORD-RES-2) or by
what it has resolved to, so the Receiver's messages go to the Exporter
directly. A promise may be handed off too: ORD-RES-2 lets a vat notify a
listener with a presence of a promise or a question, by ORD-RES-3 when its
peer is a third vat.

Witnesses: ORD-SCN-17 and vector V7 (`chain`: `deposits["C"]` holds `<<g,
<<"ans", "C", "B", <<"m", "y">>>>>>`); V8 and ORD-SCN-18 (`handoffp`: a
question handed off while it is pending, and the Receiver told of the
pending promise as `import-promise`); ORD-SCN-9 (`handoffp`: a presence of
a promise handed off); ORD-SCN-16 (`bouncep`: a question of B's toward A
returned to A as A's own `answer`, and a presence of A's promise returned as
`export`).

Reason. Descriptors are written from the receiver's side: `desc:answer`
"is used to refer to a promise which is being pipelined. The position MUST
be the positive integer provided in the `op:deliver` message" (CapTP:917-925,
record `captp-d05-descriptors`), so a `desc:answer` sent to `u` names an
answer that lives at `u`. A vat's own answer, sent to anyone, therefore has
no descriptor but a fresh export, `desc:import-promise`. Naming a deposited
question as the Exporter's own answer gives the Receiver the path Receiver to
Exporter; the deposit as the Gifter's re-exported promise would give
Receiver to Exporter to Gifter to Exporter (the first alternative).

The pinned draft does not forbid this and does not state it. It shows
`desc:answer` only as a message target. Of the gift it says "The gift is
simply the imported Reference that the Gifter holds" (CapTP:334, record
`captp-d05-handoff-gifter`) and that `deposit-gift` takes "A Reference which
has been exported within the given CapTP session" (CapTP:448-449, record
`captp-d05-deposit-gift`), which a question is only loosely; its deposit
examples (CapTP:343-350, 455-462) show a `desc:import-object`. It lists among
`op:listen` notifications "Eventually fulfilled with a promise on a third
peer" (CapTP:664, record `captp-d05-op-listen`), which a question to a third
vat is.

Consequences for Endo at commit 04974c80 (`packages/ocapn/src`, read from
source, not run). Its `ReferenceCodec` (`codecs/descriptors.js`) writes a
local answer and a local promise as `desc:import-promise`, a remote answer as
`desc:answer`, a remote promise or object as `desc:export`, and a
third-party reference by handoff; `deposit-gift` is an ordinary bootstrap
call whose gift goes through that codec (`client/ocapn.js`
`sendDepositGift`). So the deposits this choice sends are encoded as that
codec encodes them. Its Exporter rejects a deposited gift unless its pass
style is `remotable` and it is local (`client/ocapn.js` `deposit-gift`:
"Gift must be remotable", "Gift must be local"), so a deposit of a question
that is still unresolved, which this choice allows, fails against that
Exporter; its test "handoff of answer local to exporter succeeds"
(`test/handoffs.test.js`) awaits the answer before handing it off.

## Alternatives

- **The Gifter re-exports its question as its own promise and deposits
  that (`import-promise`)**: ORD-REF-2 and ORD-RES-3 change for a question;
  ORD-SCN-17 and V7 change to `deposits["C"]` holding a presence `<<"imp",
  "C", "B", …>>`. The Receiver's messages then go Receiver to Exporter to
  Gifter to Exporter, and a gift handed back and forth gains a hop each time
  without bound.
- **Answers cannot be gifts**: ORD-RES-3 applies only to presences, and a
  host whose promise resolves to its question to a third vat can only defer
  (ORD-RES-2) until that question resolves; ORD-SCN-17, V7 and V8's deposit
  are withdrawn. The listener is not told of the question, which the draft's
  case "Eventually fulfilled with a promise on a third peer" allows, and its
  path does not shorten until the question resolves.
