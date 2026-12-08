---
id: peer-receiver-handoff
kind: decision
status: needs-owner
affects: [PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4]
sources: [upstream:captp-d05-handoff-receiver, upstream:captp-d05-handoff-give, upstream:captp-d05-handoff-receive, upstream:captp-d05-withdraw-gift]
---
# The Receiver gives the application a local promise at once, checks only that the give names its key and another peer as Exporter, withdraws in a turn, and breaks the promise on any failure without aborting a session

## Decision

A received `desc:sig-envelope` of a `desc:handoff-give` becomes, in the
received arguments, a new local promise; one turn is queued for it
(PEER-RCV-1). In that turn the give is refused, the promise broken, when
`receiverKey` is not this peer's key on the session the give arrived on
(`err('not the receiver')`) or when `exporterLocation` names this peer
(`err('exporter is this peer')`); the give's signature is not checked
(PEER-RCV-2). Otherwise the peer finds or dials the Exporter and sends
`[withdraw-gift <signed desc:handoff-receive>]` with an answer, the receive
naming the Exporter session's Session ID, this peer's Public Identifier on
it and that session's next handoff count (from 0), signed with this peer's
key of the session the give arrived on; the promise is resolved with the
withdrawal's question (PEER-RCV-3), so messages the application sent to it
follow the withdrawal (PEER-RCV-4). Any arguments shape other than an
enveloped give (a bare give, an enveloped receive) is left to the
application as a typed descriptor. No failure aborts a session.

Reason: the draft has the Receiver validate the give, of which "the only
field that the Receiver can verify is the receiver-key", "Construct a
local promise ... [that] should eventually resolve to the remote
reference", connect to the Exporter if needed and send the
`desc:handoff-receive` to `withdraw-gift`, signed with the key "from the
Gifter-Receiver session (NOT the Exporter-Receiver session)" (records
`captp-d05-handoff-receiver`, `captp-d05-handoff-give`,
`captp-d05-handoff-receive`). It does not say what to do when the
receiver key is wrong; breaking the promise tells the application without
withdrawing someone else's gift and without ending a session the Gifter
may otherwise use correctly. An Exporter equal to this peer could only
come from a Gifter that sent this peer's own reference by handoff, which
the engine never does (it writes such a Ref as `desc:export`); dialling
oneself is refused. The work is a turn because the import hook may not
resolve promises or send on the session it is called for. Peers observe
the withdrawals and, through the Gifter's messages, the broken promises.

## Alternatives

- **Abort the Gifter-Receiver session on a wrong receiver key**: PEER-RCV-2
  changes; one bad give ends every reference of that session.
- **Leave a give with a wrong receiver key as a typed descriptor**: the
  application receives a certificate instead of a reference and must
  recognise it.
- **Withdraw inside the hook when a session with the Exporter is
  established**: the application gets the question itself; a withdrawal
  whose Exporter is the Gifter could not be sent from the hook, so the
  turn is still needed.
