---
id: closed-world-contracts
kind: decision
status: decided
affects: [syrup, crypto, locators, messages]
sources: []
---
# Closed world: what a contract does not state is outside the contract

## Decision

Decided by the owner (2026-11-26). A behaviour that a node's Contract and
Requirements do not state is outside the contract: callers must not depend on
it and checks must not assert it. This covers the incidental shape of what a
unit returns (whether an error's `name` is an own property, prototypes of inner
arrays, reflective detail) and how a unit reads its arguments (which properties
of an input typed array or options object are read and how, overridden methods,
objects that only imitate a typed array, the receiver of a method).

The owner's reason for the second half: these units are called by our own
layers (netlayer, session), never by guest code, so hardening them against
hostile argument objects is superfluous. Arguments are assumed to be genuine
values of their declared TypeScript types.

To revisit when a node's surface IS reachable by guest code (the runtime's
object and promise API): there, how arguments are read becomes a real property
and needs its own requirements.

An adversary's "unpinned behaviour" finding now counts only when a caller could
reasonably depend on the behaviour; the owner then chooses to pin it or leave
it outside. Contradictions, code faults and check gaps are unaffected.

## Alternatives

- **Open world** (the previous rule in spec/README.md: "anything a caller could
  depend on that is not stated is a spec gap"): every incidental detail is a
  hole, and each node grows an incomplete list of exclusions. Rejected.
- **Closed world for returned shapes, plus a constraint on how inputs are
  read** (intrinsics only, no method calls on arguments): the PM's proposal.
  Rejected by the owner as superfluous for units no guest code can call.
