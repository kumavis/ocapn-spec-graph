---
id: peer-gifter-handoff
kind: decision
status: convention
affects: [PEER-GIVE-1, PEER-GIVE-2]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-depositing-the-gift, upstream:captp-d05-deposit-gift, upstream:captp-d05-handoff-give, upstream:captp-sending-handoff-give]
---
# The Gifter deposits inside the export hook, with a delivery that asks no answer, before the give is written, and never declines a handoff

## Decision

Whenever the session engine asks the export hook what to write on session
S for a Ref r of session T, the peer draws a gift id, sends
`[deposit-gift giftId r]` to T's bootstrap object with no answer and no
resolver, and returns `desc:sig-envelope` of `desc:handoff-give
receiverKey exporterLocation session gifterSide giftId`, signed with its own
key of T, with `receiverKey` S's peer key, `exporterLocation` T's peer
location, `session` T's Session ID and `gifterSide` its own Public
Identifier on T (PEER-GIVE-1). The deposit leaves on T during the hook, so
on T it follows what was sent there before and it precedes, in time, the
operation that carries the give on S (PEER-GIVE-2). A question of T is
deposited as the engine writes it on T, `desc:answer` (decision
`ordering-answers-as-gifts`).

Reason: these are the draft's steps and fields (records
`captp-d05-handoff-gifter`, `captp-depositing-the-gift`,
`captp-d05-deposit-gift`, `captp-d05-handoff-give`): the deposit is "an
`op:deliver` ... with no answer promise desired", and the signed give "is
used in any place that takes a Passable value" (record
`captp-sending-handoff-give`). The draft lets the Exporter's two events, the deposit and the withdrawal,
"happen *in any order*" (CapTP:390-391); sending the deposit before the
give is this unit's choice, so that the Exporter is told of the gift no
later than the Gifter's later messages on that session. The draft says a
handoff "MUST occur" when such a reference is sent, so the hook never
declines.

## Alternatives

- **Deposit with an answer, and give only once it is acknowledged**: one
  round trip more per handoff and a pending state in the Gifter; the
  Exporter's either-order rule already covers a withdrawal that arrives
  first.
- **Decline (the engine then treats the value as unpassable)**: a handoff
  never happens; the conformance suite's Gifter test fails.
