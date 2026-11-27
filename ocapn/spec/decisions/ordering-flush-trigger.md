---
id: ordering-flush-trigger
kind: decision
status: decided
affects: [ORD-FL-1, ORD-FLG-2]
sources: [upstream:captp-pr277-shortening-roles, upstream:captp-pr277-shortening-shortener]
---
# A vat flushes whenever its notification would give the listener a reference it reaches by another path, objects included

## Decision

Decided by the owner (relayed by the coordinator, 2026-11-27). Asked whether
to flush whenever a reference becomes reachable by a different path,
including resolutions to the Holder's own objects, the owner answered: "yes
- interesting 277 doesnt cover that… 2 vat coverage is essential. the other
part of this where flush is important is promise shortening".

Coordinator's fact check: PR #277 does say that the Holder and the
Terminator may be the same peer ("It is possible for the Holder and the
Terminator to be the same peer"); what it does not cover is resolution to an
object, since its trigger is a promise "fulfilled with a promise on another
peer". This decision extends the trigger to objects.

So, when `Flush` is `TRUE` (decision `ordering-flush-gating`), ORD-FL-1 takes
the place of ORD-RES-3 and ORD-RES-4: every notification whose value ends at
a remote cell of the notifying vat, which the listener would reach over a
session other than the one to the notifying vat. That is a third vat's
object or promise (handoff), and the listener's own object, promise or
answer. Notifications that keep the listener's path through the notifying
vat do not flush: ORD-RES-1 (its own object), ORD-RES-2's first case (its own
pending promise), ORD-RES-6 (its own listener) and every defer.

## Alternatives

- **PR #277's trigger only (a promise on another peer)**: Scenario B to an
  object (`bounce`, `bounce3`) and Scenario A to an object (`handoff`) keep
  the pinned draft's reordering. Not chosen by the owner.
