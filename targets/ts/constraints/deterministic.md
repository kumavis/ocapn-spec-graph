---
id: deterministic
kind: constraint
scope: all
targets: [ts]
check: source-scan
---
# Determinism

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.

- **DET-1** The same inputs produce the same outputs and the same sequence of
  observable effects. Generated code does not reference `Math.random`,
  `Date`, `performance`, or `process.hrtime`, and does not let object-key or
  `Map`/`Set` insertion order of *caller-supplied* data leak into output unless
  the node's contract says order is significant.
- **DET-2** Randomness and time, where a node needs them, arrive through the
  contract as injected parameters. Only a node whose contract names it as a
  source of randomness, and whose frontmatter says `randomness: true`, may call
  `node:crypto` (or global `crypto`) random or key-generation functions.

Scope note: files under `check/` are exempt from DET-1 and DET-2 so scaling
tests can read a clock; they must still be reproducible (fixed seeds).
The insertion-order clause of DET-1 is not mechanically checked.

A choice, not the method: it makes every unit reproducible from its inputs,
which suits code that computes values. A unit that reads files or the
network through `node:` built-ins passes the source scan but does not meet
DET-1's first sentence; narrow `scope` for such units, or have the contract
take the I/O as a parameter so that tests can substitute it.
