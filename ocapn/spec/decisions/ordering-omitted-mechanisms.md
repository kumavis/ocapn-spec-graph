---
id: ordering-omitted-mechanisms
kind: decision
status: convention
affects: [ORD-OMIT-1, ORD-E2E-1, ORD-FL-3]
sources: [upstream:captp-d05-ending-session, upstream:captp-d05-op-abort, upstream:captp-d05-op-get, upstream:captp-d05-op-gc-exports, upstream:captp-d05-op-gc-answers, upstream:captp-d05-promise-resolver-objects, upstream:captp-d05-bootstrap]
---
# The ordering model leaves out every mechanism that cannot change the order in which still-deliverable messages on one reference reach their object

## Decision

The `ordering` model leaves out the following (ORD-OMIT-1), each for the
reason given, which is why its absence cannot hide or create a reordering
of messages on one reference:

- **Encodings, signatures, keys, session ids, locators**: they decide
  whether a message is accepted, never where or when it goes. A rejected
  message ends in an abort, below.
- **Session setup and `op:start-session`**: every session exists from the
  start (decision `ordering-sessions-fifo`).
- **`op:abort`, broken promises (`break`), network partition**: they only
  prevent deliveries. The guarantee exempts a message that can never be
  delivered (decision `e2e-reference-fifo`); a break or an abort routes
  nothing anywhere new, so it cannot make a later message overtake an
  earlier one that is still deliverable. Leaving them out removes only
  behaviours in which fewer messages are delivered.
- **GC (`op:gc-exports`, `op:gc-answers`) and position reuse**: GC frees an
  entry only once it is no longer used, so it changes no route; each
  workload allocates every position once (decision `ordering-positions`),
  so reuse cannot arise.
- **`op:get`, `op:index`, `op:untag`, `fetch`**: requests on a reference
  that create an answer position, routed exactly as an `op:deliver` with an
  answer position is; they add no routing.
- **References in message arguments** other than resolution values:
  passing a reference creates a new reference at the receiver, a fork, to
  which the guarantee does not apply; the handoff it may cause adds deposit
  messages on sessions, which resolutions already exercise.
- **`wants-partial`**, an optional third `op:listen` field (decision
  `op-listen-third-field-optional`): its effect is when a listener is
  notified, which the model already leaves open (ORD-RES-2).
- **More than one vat per peer, and what an object does on receiving a
  message beyond what the workload states**: outside the protocol.
- **`op:flush` gone wrong**: an `op:flush` whose `to-desc` names no
  resolver of the receiver, or one already notified; a `confirm-desc` that
  is not a resolver; a Shortener's promise broken, or a session aborted,
  while a flush is outstanding; `op:flush` as a release of the flushed
  resolver or of an answer position. Every `op:flush` the model sends is
  well formed (ORD-FL-3 assumes it), nothing breaks, and `op:flush` frees
  nothing; a failure only prevents deliveries, as for breaks and aborts. What
  a Holder does with a malformed `op:flush` is outside this model's contract.

Reason. The model exists to check the order of deliveries (decision
`tla-model-relevant-parts`); each mechanism above would add states and
actions without adding a behaviour in which a still-deliverable message is
overtaken, so the checks keep their meaning at a smaller state space. The
cost: the guarantee's exemption for undeliverable messages is never
exercised, and no check covers what happens to ordering when a flush fails
partway.

## Alternatives

- **Model breaks and aborts** (and a Shortener's promise broken while a
  flush is outstanding): ORD-OMIT-1 loses those items, the Contract gains
  broken cells and an abort action, and ORD-E2E-1's exemption for
  undeliverable messages has cases to act on; every workload's state space
  grows by the failure points, for behaviours in which fewer messages are
  delivered.
- **Model GC and position reuse**: positions become allocated per session
  and freed (decision `ordering-positions` changes); more state, and no
  route changes while an entry is in use.
