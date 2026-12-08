---
id: session-0003
kind: hole
about: [SES-HS-6, SES-RSV-1, SES-REL-2, SES-DLV-1, SES-VAL-1, SES-VAL-2, SES-HOOK-1, SES-HOOK-2, SES-RTE-2, SES-GC-5, SES-NQ-3]
found-by: implementer
class: clarification
status: open
evidence: []
---
# Points the revised node leaves unstated, reported at the second generation

The second generation's code and checks agreed: 249 of 249 checks passed
when they first met, about 1,150 random scenarios on one vat with two or
three sessions among them, each compared with the check writer's own model
in everything observable. Both agents reported points where the node is
silent or can be read two ways. None changed the outcome of a check; the
checks avoid each of them.

Two need a ruling, because a peer or an embedder could observe the
difference:

- SES-HS-6: "If one of them is established … Otherwise each one O in state
  handshaking …" can be read as two passes (look through every other session
  for an established duplicate first, and only then compare crossed
  connections) or as one pass in the order the sessions were opened. They
  differ when a handshaking session that would lose a crossed-connection
  comparison was opened before an established duplicate: under two passes
  only the new session is aborted (`DUPLICATE_SESSION`); under one pass the
  earlier handshaking session is aborted with `CROSSED_HELLOS` first. The
  implementation takes two passes. No vector row covers the case.
- SES-RSV-1: when a resolver receives `[fulfill, x]` or `[break, x]` in a
  message that has an answer, the node does not say whether the resolver's
  promise or the answer (fulfilled with `VOID`) is settled first. The order
  shows in the operations emitted and the turns enqueued.

The others:

- SES-REL-2: whether a question's answer position stops being live when the
  question is released in a state other than `'established'`. Not
  observable.
- SES-DLV-1, SES-VAL-1: the depth at which received `args` become
  `INVALID_MESSAGE` follows how `collectDescriptors` counts depth. Rows X15
  (999 levels accepted) and X16 (100,000 rejected) are checked; the boundary
  at 1000 is not.
- SES-DLV-1: an exception from `collectDescriptors` that is not a
  `MessageError` is treated as `INVALID_MESSAGE`; its Contract allows none.
- SES-VAL-2, SES-HOOK-2: whether a Value returned by `importHook` is copied.
  The implementation inserts a frozen copy.
- SES-HOOK-1, SES-RTE-2: for a received message forwarded with an answer,
  the routing check and the creation of the question share one hook call per
  occurrence. Both agents read it so.
- SES-GC-5, SES-GC-6: `exportPositions` and `wireDeltas` of unequal length
  are not handled; the decoder rejects them.
- The node's vector harness runs turns with `TURNS.shift()`, which is
  quadratic on long turn queues in V8. A scaling check that copies the
  harness as written measures the harness, not the engine. The implementer
  measured with an index instead.

## Resolution

Open. The first two are to be ruled at the node's next revision, with a
vector row each; the others stated or put outside the contract.
