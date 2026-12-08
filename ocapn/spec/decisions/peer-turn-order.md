---
id: peer-turn-order
kind: decision
status: convention
affects: [PEER-TURN-1, PEER-ORD-1]
sources: []
---
# The embedder of a peer runs its turns in the order `enqueue` received them

## Decision

The embedder runs the turns `options.enqueue` received one at a time, each
once, in the order it received them. The order in which the messages a vat
sent on one reference reach their object is promised only for peers run
that way.

Reason: with flushing on, the order of two messages sent on one reference
is kept by the order of turns at each vat they pass through: the turn that
answers a flush, the turns that route the messages waiting at a promise,
and the turns that deliver them. The session contract leaves the order of
turns to its embedder, and a vat whose turns are run in another order can
deliver the later message first (hole `session-0006`). The `ordering` model
has one run queue per vat, taken in order. The peer is the layer an
application embeds, so the duty is stated here.

## Alternatives

- **The peer runs its own turns** (no `enqueue`): the embedder could not
  place its own work between turns, and a test could not choose an
  interleaving across peers.
- **Leave the order to the embedder and promise nothing about message
  order**: the guarantee that flushing exists for would not be a property of
  the runtime.
