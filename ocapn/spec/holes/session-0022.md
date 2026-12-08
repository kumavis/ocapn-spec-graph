---
id: session-0022
kind: hole
about: [SES-HS-6, SES-IMP-3, SES-FL-5, SES-NOT-1, SES-RTE-1, SES-SND-2, SES-VAL-1, SES-DLV-1, SES-REL-2, SES-HOOK-1, SES-TURN-1]
found-by: checker
class: clarification
status: open
evidence: []
---
# Points the node leaves unstated, reported by the implementer and the check writer at the fourth generation

The fourth generation's code and checks agreed: 257 of 257 checks passed
when they first met. Both agents reported points where the node is silent
or where two requirements meet. None changed the outcome of a check.

The one that matters:

- SES-HS-6 alone does not keep a session that one side has seen established
  from being aborted as crossed hellos. It does for two connections between
  two vats when both accepting ends are opened with `accepted: true` and
  every session is opened before any start arrives (asserted; the
  implementer saw it hold in 40,000 runs). With three connections between
  two vats, or when a vat dials a peer it already has an established
  session with, the check writer's sampled schedules contain a
  counterexample, and a check asserts that one exists. The `peer` unit
  closes those cases above the engine: one dial per peer, and a dialled
  connection that opens after its dial was served opens no session
  (PEER-DIAL-2, PEER-DIAL-7). The node does not say that the property needs
  those rules of the layer above.

Where two requirements meet, reported by both agents independently:

- SES-IMP-3 against SES-FL-5 and row FS5: SES-IMP-3 says an occurrence in
  `args`, and no other, marks the entry held by the application; the import
  in a flush response is in `args`, yet SES-FL-5 counts it with one
  obligation and FS5 shows it collected after its notification. Both
  agents took the flush response's import as not held.

The others:

- SES-NOT-1: a listener on a flushing session is flushed also when End is a
  remote target that is no longer live or belongs to an ended session; the
  response then carries a break, one round trip later than without
  flushing. No row covers it.
- SES-RTE-1 against SES-SND-2: passability is checked on routing and again
  "exactly as send does"; the implementation checks once and reuses the
  export hook's descriptors, since SES-HOOK-1 calls the hook once per
  occurrence.
- SES-VAL-1 against SES-DLV-1: whether a descriptor record counts as a
  container in the depth of received arguments is the messages unit's
  traversal rule, which this node does not restate.
- SES-REL-2: whether an answer position stops being live when its question
  is released while the session is not established. Not observable.
- SES-HOOK-1: "before any export position is allocated" cannot be observed
  through the Contract.
- SES-TURN-1 states the order of messages across vats as a condition, not
  as a promise of this unit; with three or more vats it also needs a
  handoff layer, which is outside the unit. The checks assert the order for
  two vats and report it for three and four. The promise is the `peer`
  unit's (PEER-ORD-1).
- A `verifyStartSession` that throws is treated as `BAD_SIGNATURE`.
- Facts the `peer` unit relies on beyond the Contract's words (reported at
  the peer's third generation, hole `peer-0010`): `peerLocation` and
  `peerPublicKey` are set by the time `onEstablished` runs (the Contract
  says so only for `sessionId`); `onEnd` is called for a session that ends
  before it is established; `receiveInvalid` ends an established session.

## Resolution

Open. For the node's next revision: say in SES-HS-6 which cases the
property covers and that the rest is the embedder's (as the peer does);
say in SES-IMP-3 that a flush response's import is not held.
