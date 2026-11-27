---
id: e2e-reference-fifo
kind: decision
status: needs-owner
affects: [ORD-E2E-1, ORD-P2P-1]
sources: [upstream:captp-d05-overview, upstream:netlayers-d05-properties, upstream:captp-d05-op-deliver, upstream:captp-d05-promise-resolver-objects, upstream:model-d05-reference, upstream:ig-d05-pipelining-order]
---
# The ordering guarantee checked is end-to-end reference FIFO

## Decision

The pinned draft states no ordering guarantee beyond a "reliable, in-order"
session (CapTP:59-61; the netlayer's in-order delivery is only a "should",
Netlayers:32), and no rule about forwarding pipelined messages relative to
resolution (hole `ordering-0001`). The guarantee the `ordering` node checks
is taken from the group's stated intent (research note `op-flush.md` §1.2,
§1.4: Mark Miller's "end to end reference FIFO", ocapn#40; the text of open PR
#281): messages that one vat's application sends on one reference are
delivered to the object they reach in the order sent, also when the path
changes through promise resolution or a handoff. A later message may be
delivered only after every earlier message on the same reference has been
delivered to that object. Scope: per (sending vat, reference); nothing is
claimed across different references, different senders, or references passed
to another vat (forks). The clause of the intended guarantee for a message
that can never be delivered (a break or an abort on its path) is vacuous in
the model, which has neither (ORD-OMIT-1).

Working choice of the spec author: this wording, as ORD-E2E-1. It goes beyond
the pinned draft, so it awaits the owner. The owner has asked for the
ordering guarantee to be checked (decision `ordering-check-message-order`).

## Alternatives

- **Per-session FIFO only** (what the draft states): already part of the
  model's rules (ORD-SES-1), so checking it would check the model against
  itself; ORD-P2P-1 checks its application-level consequence instead.
- **Full E-order** (forks ordered too): needs a wormhole op the group has
  retreated from (minutes 2026-05-12); ORD-E2E-1 would gain a fork clause and
  every workload would need a reference passed in arguments.
- **"Delivered in order if both are delivered"** (no claim while the earlier
  message is in flight): weaker; the shortest counterexamples of Scenarios A
  and B would then be the ones in which the earlier message arrives later,
  not the ones in which it is still in flight.
