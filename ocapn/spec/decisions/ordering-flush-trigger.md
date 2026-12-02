---
id: ordering-flush-trigger
kind: decision
status: decided
affects: [ORD-FL-1, ORD-FLG-2]
sources: [upstream:captp-pr277-shortening-roles, upstream:captp-pr277-shortening-shortener]
---
# A vat flushes whenever its notification would give the listener a reference it reaches by another path, objects included

## Decision

When `Flush` is `TRUE` (decision `ordering-flush-gating`), ORD-FL-1 takes the
place of ORD-RES-3 and ORD-RES-4: a vat `v` that notifies a listener `<<u,
r>>` of another vat, other than at its confirmation turn (ORD-FL-4), with a
cell whose `End` is a remote cell of `v`, and does not defer, sends
`op:flush` to `u` instead of the notification. That is every notification
that would give `u` a reference it reaches over a session other than `u`–`v`:
a third vat's object or promise (which would be a handoff), and `u`'s own
object, promise or answer. A resolution to an object is included as well as
a resolution to a promise.

Notifications that keep the listener's path through `v` do not flush:
ORD-RES-1 (`v`'s own object), ORD-RES-2's `import-promise` option (`v`'s own
pending promise), ORD-RES-6 (a listener of `v`'s own), and every defer.
ORD-FLG-2 checks the consequence: in `local`, `localchain` and `twolisten`,
where every resolution stays on the host, no flush happens. ORD-SCN-22
requires a flush to happen in each of the other nine workloads.

Reason. A resolution to an object on another path reorders exactly as a
resolution to a promise does: under the pinned draft, ORD-E2E-1 is an
expected violation in `bounce` and `bounce3` (the answer resolves to an
object of the Holder's own vat, two vats; ORD-SCN-2, ORD-SCN-10, vector V1)
and in `handoff` (to an object on a third vat; ORD-SCN-1, V2). PR #277's trigger is narrower. Its Promise Shortening section
(record `captp-pr277-shortening-roles`) begins "When a promise is fulfilled
with a promise on another peer, a layer of indirection is removed", and the
Shortener sends `op:flush` when "a promise it is sharing to a Holder has been
fulfilled with a promise on another peer (which could be the Holder)"
(record `captp-pr277-shortening-shortener`). It covers the two-vat case for
promises ("It is possible for the Holder and the Terminator to be the same
peer"), but not a resolution to an object. This choice extends the trigger
to objects; a peer that implements PR #277 as written receives `op:flush`
in cases where it would receive a plain fulfill, and handles it by the same
Holder rule.

## Alternatives

- **PR #277's trigger only (a promise on another peer)**: ORD-FL-1 applies
  only when the notified value is a promise, and ORD-RES-3 and ORD-RES-4
  stay in force for objects. In `bounce`, `bounce3` and `handoff` no flush
  is sent, so with `Flush = TRUE` they behave as with `Flush = FALSE`:
  ORD-E2E-1 is an expected violation there (Scenario B with two vats,
  Scenario A to an object), and ORD-SCN-22, ORD-SCN-23 and ORD-SCN-24 lose
  those workloads.
