---
id: ordering-omitted-mechanisms
kind: decision
status: convention
affects: [ORD-OMIT-1, ORD-E2E-1, ORD-FL-3]
sources: [upstream:captp-d05-ending-session, upstream:captp-d05-op-abort, upstream:captp-d05-op-get, upstream:captp-d05-op-gc-exports, upstream:captp-d05-op-gc-answers, upstream:captp-d05-promise-resolver-objects, upstream:captp-d05-bootstrap]
---
# What the ordering model leaves out, and why each cannot change the order of deliveries

## Decision

Left out of the `ordering` model (ORD-OMIT-1), each with the reason it
cannot hide or create a reordering of messages on one reference:

- **Encodings, signatures, keys, session ids, locators**: they decide whether
  a message is accepted, never where or when it goes. A rejected message is
  an abort, below.
- **Session setup and `op:start-session`**: decision `ordering-sessions-fifo`.
- **`op:abort`, broken promises (`break`), network partition**: they only
  prevent deliveries. The guarantee allows a message that can never be
  delivered (decision `e2e-reference-fifo`); a break or abort routes nothing
  anywhere new, so it cannot make a later message overtake an earlier one
  that is still deliverable. Omitting them removes only behaviours in which
  fewer messages are delivered.
- **GC (`op:gc-exports`, `op:gc-answers`) and position reuse**: GC frees an
  entry only after it is no longer used, so it changes no route; each
  workload allocates fresh positions (decision `ordering-positions`), so
  reuse cannot arise within the bounds.
- **`op:get`, `op:index`, `op:untag`, `fetch`**: requests on a reference that
  create an answer position, routed exactly as an `op:deliver` with an
  answer position is; they add no routing mechanism.
- **References in message arguments** (other than resolutions): passing a
  reference creates a new reference at the receiver (a fork, outside the
  guarantee); the handoff it may cause adds deposit messages on sessions,
  which the model already has through resolutions.
- **`wants-partial`** (implementations' third `op:listen` field; decision
  `op-listen-third-field-optional`): its effect is when a listener is
  notified, which the model already leaves open (ORD-RES-2).
- **More than one vat per peer, and anything after an object receives a
  message other than what the workload states**: outside the protocol.
- **`op:flush` gone wrong** (added with the `op:flush` revision; the
  coordinator's rulings O9, O10, O14): an `op:flush` whose `to-desc` names
  no resolver of the receiver, or one already notified, and a `confirm-desc`
  that is not a resolver (the Holder's response is for the session runtime
  to define); a Shortener's promise broken, or a session aborted, while a
  flush is outstanding; `op:flush` as an implicit release of the flushed
  resolver or of an answer position. Every `op:flush` the model sends is
  well formed, and nothing breaks; a failure only prevents deliveries, as
  for breaks and aborts above. GC is left out as above, and `op:flush`
  frees nothing.

Triage: convention — follows from decision `tla-model-relevant-parts`.

## Alternatives

- **Model breaks and aborts**: the guarantee's "can never be delivered"
  clause would become non-vacuous; more states. A candidate for a later
  generation if the owner wants it (node, Open questions).
