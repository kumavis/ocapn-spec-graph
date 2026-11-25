---
id: deterministic
kind: constraint
scope: all
check: source-scan
---
# Determinism

- **DET-1** The same inputs produce the same outputs and the same sequence of
  observable effects. Generated code does not reference `Math.random`,
  `Date`, `performance`, or `process.hrtime`, and does not let object-key or
  `Map`/`Set` insertion order of *caller-supplied* data leak into output unless
  the node's contract says order is significant.
- **DET-2** Randomness and time, where a node needs them, arrive through the
  contract as injected parameters. Only a node whose contract names it as a
  source of randomness may call `node:crypto` random functions.
