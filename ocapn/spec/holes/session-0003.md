---
id: session-0003
kind: hole
about: [SES-HS-6, SES-RSV-1, SES-REL-2, SES-DLV-1, SES-VAL-1, SES-VAL-2, SES-HOOK-1, SES-HOOK-2, SES-RTE-2, SES-GC-5, SES-NQ-3]
found-by: implementer
class: clarification
status: resolved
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

Ruled and applied in the node:

- SES-HS-6: two passes. The requirement now says that the other sessions are
  examined in two passes, each in opening order: an established duplicate
  aborts the new session with `DUPLICATE_SESSION` before any crossed
  connection is compared. Vector CH6 tells this from comparing crossed
  connections first (an established duplicate and a handshaking session
  that would lose the comparison: the new session is aborted and the
  handshaking one is left as it is). The case the finding describes, a
  losing handshaking session opened before an established duplicate,
  cannot be reached: when the duplicate became established, SES-HS-6
  compared that handshaking session with it, and with `samePeer` an
  equivalence either the handshaking session or the duplicate was aborted
  then. So one pass in opening order and two passes give the same outcome
  in every reachable state; the ruling states the generated code's reading
  and CH6 pins it against the other order.
- SES-RSV-1: the resolver's promise is resolved first, then the message's
  answer is fulfilled with `VOID` ("and then"). Vector L14 shows the order:
  the listener's notification and its `op:gc-exports` come before the
  `VOID` answer.
- SES-REL-2 in a state other than `'established'`: not observable (no
  question exists before the handshake, and after the session ends nothing
  is received or emitted, SES-END-5); outside the contract, no change.
- SES-DLV-1, SES-VAL-1: the boundary is now pinned: X15 accepts `args`
  holding 999 nested lists (1000 containers), X17 rejects 1000 nested lists
  (1001 containers) with `INVALID_MESSAGE`.
- SES-DLV-1, an exception from `collectDescriptors` that is not a
  `MessageError`: outside the contract (closed world; the messages Contract
  allows none).
- SES-VAL-2, SES-HOOK-2, whether a Value the import hook returns is copied:
  outside the contract; the Contract's Values bullet now names "one a hook
  returned" among the objects of which it is not promised whether they are
  new. That handed-out Values are deeply frozen stays promised.
- SES-HOOK-1, SES-RTE-2: already stated by SES-HOOK-1's last sentence ("the
  check and the write use the same descriptors"); no change.
- SES-GC-5, SES-GC-6, lists of unequal length: outside the contract (closed
  world: the embedder passes only operations the messages decoders return,
  and they reject them).
- The vector harness's `run()` now runs turns by index and empties the list
  afterwards, so a check that copies it is linear in the number of turns.
