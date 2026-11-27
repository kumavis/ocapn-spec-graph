---
id: ordering-answers-as-gifts
kind: decision
status: decided
affects: [ORD-REF-2, ORD-RES-2, ORD-RES-3, ORD-RES-4, ORD-RES-5, ORD-RECV-3, ORD-SCN-16, ORD-SCN-17]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-d05-deposit-gift, upstream:captp-d05-descriptors, upstream:captp-d05-op-listen]
---
# Promises and answers can be gifts; an answer in a value is desc:answer toward its session peer

## Decision

Said by the owner (relayed by the coordinator, 2026-11-27): "promises and
answers can be gifts. note that local answers, if ever exported, get
re-exported as a normal promise, its rare but the only way to handle this
correctly". Shown two readings of the second sentence (hole
`ordering-0017`), the owner said: "\"The alternative\" is correct, verify
against endo".

So, in the `ordering` node (ORD-REF-2): in a value sent on the session to
`u`, a vat writes its own object as `import-object`, its own pending
promise or local answer as `import-promise` at a fresh export position (a
local answer is re-exported as an ordinary promise), a presence or question
whose peer is `u` as `export` or `answer` of `u`'s own cell or answer
(ORD-RES-4), and a reference whose peer is a third vat by a handoff
(ORD-RES-3), whose deposit, on the Gifter–Exporter session, names the gift
as `export` (the Exporter's exported object or promise) or `answer` (the
Exporter's own answer). The Exporter recognises its local answer as the
gift; when the withdraw answer notifies the Receiver, the Exporter refers to
it as `import-promise`, so the Receiver's messages go to the Exporter
directly.

Evidence (the coordinator's reading of Endo master 04974c80,
`packages/ocapn/src`, not executed): `codecs/descriptors.js` `ReferenceCodec`
writes `local:answer` and `local:promise` as `desc:import-promise`,
`remote:answer` as `desc:answer` (read back as "answer = local to us",
`getLocalAnswerValue`), `remote:promise` and `remote:object` as
`desc:export`, and third-party references by handoff; `deposit-gift` is an
ordinary bootstrap call whose gift argument goes through that codec
(`client/ocapn.js` `sendDepositGift`), so a gift that is the Gifter's
question at the Exporter is a `desc:answer` on the wire.

Divergence, recorded and not modelled: at that commit Endo's Exporter
rejects a deposited gift unless its pass style is `remotable` and it is
local (`client/ocapn.js` `deposit-gift`: "Gift must be remotable", "Gift
must be local"), so an unresolved promise is not accepted as a gift;
`test/handoffs.test.js` "handoff of answer local to exporter succeeds"
awaits the answer before handing it off. The owner's ruling stands for this
spec.

The pinned draft does not forbid this but does not state it: it defines
`desc:answer` as referring "to a promise which is being pipelined" and shows
it only as a message target (CapTP:917-925, 592, 672-682); CapTP:334 calls
the gift "the imported Reference that the Gifter holds" and CapTP:448-449 "a
Reference which has been exported within the given CapTP session", which a
question is only loosely; the deposit examples (CapTP:343-350, 455-462) show
`desc:import-object` (hole `ordering-0017`).

## Alternatives

- **The Gifter re-exports its question as its own promise and deposits that
  (`import-promise`)**: the Receiver's messages would route back through the
  Gifter, and gifts could be handed back and forth without bound. Rejected
  by the owner.
- **Answers cannot be gifts** (generation 1): contradicts the ruling.
