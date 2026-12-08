---
id: closed-world-contracts
kind: decision
status: decided
affects: [syrup, crypto, locators, messages, netlayer-tcp]
sources: []
---
# What a node's contract and requirements do not state is outside the contract, and arguments are assumed to be genuine values of their declared types

## Decision

For the syrup, crypto, locators and messages units, a behaviour that the
node's Contract and Requirements do not state is outside the contract:
callers must not depend on it and checks must not assert it. This covers:

- the incidental shape of what a unit returns: whether an error's `name` is
  an own property, the prototypes and key order of returned objects and
  inner arrays where no requirement states them, and other reflective
  detail;
- how a unit reads its arguments: which properties of an input typed array
  or options object are read and how, overridden methods, getters, `Proxy`
  objects, objects that only imitate a typed array, inherited properties,
  detached or shared buffers, and the receiver of a method.

Arguments are assumed to be genuine values of their declared TypeScript
types. The few argument faults a unit does detect, and the error each gets,
are listed in its node's Throws rule (`runtime-argument-checks`).

Reason: only this implementation's own layers (netlayers, sessions) call
these units; no guest code can reach them, so no caller can hand them a
hostile imitation of a declared type, and hardening against one would add
code and checks that no caller can observe. Without the rule, every detail
of a result's shape that no requirement mentions would be a gap, and each
node would carry a list of exclusions that could never be complete. The
rule assumes that guest code cannot call the unit: for a unit whose surface
guest code can reach, such as a runtime's object and promise API, how
arguments are read is observable and needs requirements of its own.

## Alternatives

- **Open world: anything a caller could depend on that is not stated is a
  gap**: every incidental detail of every node becomes a hole to resolve,
  and each node grows a list of exclusions.
- **Closed world for returned shapes, plus a constraint on how arguments are
  read (intrinsics only, no method calls on arguments)**: every unit gains
  code and checks guarding against hostile argument objects, which no
  caller of these units can supply.
