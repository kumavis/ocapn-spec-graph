---
id: e2e-reference-fifo
kind: decision
status: decided
affects: [ORD-E2E-1, ORD-P2P-1, PEER-ORD-1, PEER-ORD-2]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties, upstream:captp-d05-op-deliver, upstream:captp-d05-promise-resolver-objects, upstream:model-d05-reference, upstream:ig-d05-pipelining-order]
---
# Messages one vat sends on one reference reach their object in the order sent, also when the reference's path changes

## Decision

The ordering guarantee is end-to-end reference FIFO, ORD-E2E-1: in every
reachable state, for every vat `v`, all `i < j` in `1..Len(sent[v])` with
`sent[v][i].ref = sent[v][j].ref`, and every object `o`, if
`sent[v][j].msg` occurs in `delivered[o]` then `sent[v][i].msg` occurs in
`delivered[o]` at a smaller index. A later message may therefore not be
delivered while an earlier one on the same reference is still in flight or
queued anywhere on its path.

- **Two layers.** Order on one session is a requirement of the protocol:
  each netlayer connection delivers operations in the order sent
  (ORD-SES-1, ORD-P2P-1). End-to-end reference FIFO is a guarantee above
  it, one per reference: messages sent to two different promises have no
  order with each other, also when both promises resolve to one object.
- **Per sending vat and reference.** A reference is a cell of the sending
  vat (ORD-REF-1; decision `ordering-positions`), so two references one vat
  holds to the same object are unordered with each other, messages of
  different senders are unordered, and a reference passed to another vat
  (a fork) gives the recipient no order relative to the sender's messages.
- **Every path counts.** The guarantee covers pipelining through a
  promise's host, forwarding after the host resolves the promise,
  shortening, `op:flush`, and third-party handoff.
- **Undeliverable messages.** The intended guarantee exempts a message that
  can never be delivered (a broken promise or an aborted session on its
  path). The model has neither (ORD-OMIT-1), so that exemption never
  applies there.

ORD-P2P-1 is the same property restricted to references whose path never
changes: `sent[v][i].ref = r` with `r[1] = "obj"`, or `r[1] = "imp"` and
`r[4][1] = "obj"`. It holds in every workload with either value of `Flush`.

Reason. The pinned draft promises order only per session: CapTP:59-61
(record `captp-d05-overview`) runs a session over "a reliable, in-order
OCapN Netlayer channel", and the netlayer text says only "Messages should
be received in the order in which they were sent" (Netlayers:32, record
`netlayers-d05-properties`). For a promise it says where messages go, not
in what order: "Messages sent to this promise MUST be delivered to the
object when the promise resolves (unless the promise breaks)" (CapTP:636-637,
record `captp-d05-op-deliver`; also records
`captp-d05-promise-resolver-objects` and `model-d05-reference`). The
non-normative Implementation Guide reports messages "arriving in a strange
order" after an implementation delayed its `resolve-me-desc` (IG:374-376,
record `ig-d05-pipelining-order`). So ORD-E2E-1 goes beyond the pinned
text. The wording corresponds to the text that upstream PR #281, which is open and
not pinned in `sources.json`, proposes to add: "Messages sent from one peer to a
particular object or promise on another peer MUST be received by the message
target in the order they were sent by the sending peer. This order MUST be
maintained even in the case of promise shortening."

Who observes the choice: every application that sends more than one message
on a promise, or on a reference that a resolution or a handoff later
redirects. Under the pinned draft's rules (`Flush = FALSE`) such an
application can see a later message delivered first: vector V1 ends with
`delivered["a"] = <<"w", "z">>` although A sent `z` before `w` on the same
reference. With `Flush = TRUE` the node claims ORD-E2E-1 in every workload
of ORD-WL-1; with `Flush = FALSE` it holds in `local`, `localchain` and
`twolisten` and is an expected violation in the other nine (ORD-SCN-1,
ORD-SCN-2, ORD-SCN-3, ORD-SCN-9, ORD-SCN-10, ORD-SCN-16). Each result holds
only for those fixed programs.

## Alternatives

- **Per-session FIFO only** (what the pinned draft states): ORD-E2E-1 is
  withdrawn. ORD-SES-1 makes every session FIFO by construction, so checking
  per-session FIFO would check that rule against itself; ORD-P2P-1 already
  checks its consequence at the application level. It says nothing about
  the reorderings of V1 and V2, which happen with every session FIFO.
- **Full E-order** (forks ordered too): ORD-E2E-1 gains a clause ordering a
  recipient's messages on a passed reference after the sender's earlier
  ones, and every workload needs references passed in message arguments,
  which ORD-OMIT-1 leaves out. Neither the pinned draft nor PR #277 has an
  operation that orders a recipient's messages behind the sender's, so no
  rule the node takes from them could meet it.
- **"In order if both are delivered"** (no claim while the earlier message
  is undelivered): ORD-E2E-1's premise requires both messages in
  `delivered[o]`. A state in which the later message has been delivered and
  the earlier is still in flight satisfies it, so an object that has already
  acted on the later message is not reported until the earlier one arrives;
  the shortest counterexamples of ORD-SCN-1 and ORD-SCN-2 become those in
  which the earlier message is delivered afterwards (V1 is reported at its
  last delivery, not its first).
