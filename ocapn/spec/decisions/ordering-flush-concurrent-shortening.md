---
id: ordering-flush-concurrent-shortening
kind: decision
status: needs-owner
affects: [ORD-FL-4, ORD-FL-5, ORD-FLG-3, ORD-E2E-1, ORD-SCN-25, ORD-SCN-26, ORD-SCN-27]
sources: [upstream:captp-pr277-shortening-shortener, upstream:captp-pr277-shortening-holder]
---
# Concurrent shortening: answer a second `op:flush` at once, but do not keep forwarding the Holder's messages, and pass where they went

## Decision

What the owner said (relayed by the coordinator, 2026-11-27). The owner first
accepted "no further shortening while a flush is outstanding". Told that
this means parking a second `op:flush`, a wait that reintroduces the
deadlock upstream removed in commit 7db1e2f, and asked whether to use PR
#277's own rule instead ("the first Shortener answers the second flush
immediately and keeps forwarding the Holder's messages to the second
Shortener until its own confirmation arrives; it then passes on that
reference even if it has access to an even shorter promise"), the owner
answered "ok". So the owner chose PR #277's rule as amended by 7db1e2f, with
no parking.

**The node departs from that rule; this needs the owner.** PR #277's rule,
modelled as read in hole `ordering-0025`, violates ORD-E2E-1. The spec
reviser's scratch prototype found the violation in a two-vat workload with
three chained shortenings in which every shortening is a promise resolved to
a promise on another peer, within PR #277's own trigger (class (c) of the
coordinator's list: a genuine reordering under PR #277's rules for
promises), and in the node's workload `pingpong3`, where the last link is an
object. The cause: a first Shortener that has confirmed the second
Shortener's flush keeps sending its Holder's messages on the old path to the
second Shortener. The flush's ordering argument needs a Holder to send
nothing on the old path after it confirms. Those late messages can reach the
second Shortener after it has passed its shorter reference, while the first
Shortener's own diverted queue is released along the shorter path, ahead of
them.

Working default (the smallest change found that the prototype could not
break):

- **Kept from PR #277**: the first Shortener answers the second `op:flush`
  at once, as any Holder does (ORD-FL-3). Nothing is parked, and no step
  waits on another vat's flush.
- **Changed, ORD-FL-5**: after that turn, the first Shortener routes every
  message on the diverted reference, including those its own Holder sends,
  into the new promise's queue (ORD-REF-3). It has no rule that keeps
  forwarding the Holder's messages to the second Shortener. This departs
  from "MUST continue to forward any messages from the Holder to the second
  Shortener until the first Shortener receives the flush response from the
  Holder" and from "MUST still prevent any other messages" (which no longer
  needs saying: every message is held back the same way).
- **Changed, ORD-FL-4**: at the confirmation, the Shortener passes `End` of
  the committed target, taken at that moment. That is the reference its
  Holder's messages were actually routed to: the committed target itself;
  a cell on the same vat that the target has since resolved to; the
  Shortener's own new promise (as `import-promise`, so the Holder keeps
  pipelining through the Shortener); or what that promise has since resolved
  to, which may be shorter. This departs from "MUST pass the reference to
  the second Shortener, even if it has access to an even shorter promise".
  It is the coordinator's ruling O4 ("pass `End` of the committed target, no
  defer").

Evidence (scratch prototype, TLC 2.19, `VIEW View`): every guarantee holds
under the working default in all twelve workloads with `Flush = TRUE`, and
in the all-promise three-shortening workload (4 686 906 distinct states).
Each half alone fails: PR #277's forwarding with `End` passed violates
ORD-E2E-1 in `pingpong3`, and no forwarding with the committed target passed
violates it in `pingpong`. Forwarding that continues after the confirmation
as well also violates it in `pingpong3`. Hole `ordering-0025` has the traces.

Cost of the working default: a Holder whose Shortener was mid-flush when it
confirmed may be given the Shortener's own promise and keep pipelining
through the Shortener. It gets the shorter reference later, by another
flush, once the Shortener's promise resolves and the Holder listens or
holds. Shortening is delayed, not lost, and nothing deadlocks.

## Alternatives

- **PR #277's rule verbatim** (the owner's choice): ORD-E2E-1 is violated in
  `pingpong3` and in the all-promise three-shortening chain. The node would
  state ORD-E2E-1 as expected violated there, and ORD-FLG-3 would not hold.
- **Park the second `op:flush`** (the owner's first answer): reintroduces a
  wait, which deadlocks on a promise cycle (7db1e2f). Rejected by the owner
  in favour of PR #277's rule.
- **Wait to confirm the second flush until the first one's confirmation
  arrives**: the same deadlock (5baffee).
- **Report the counterexample upstream** (PR #277) and adopt whatever
  amendment results.
