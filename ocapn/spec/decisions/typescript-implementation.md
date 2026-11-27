---
id: typescript-implementation
kind: decision
status: decided
affects: [typescript, syrup, locators, crypto, messages]
sources: []
---
# The implementation is TypeScript

## Decision

The owner chose TypeScript (run directly by Node 22 with erasable syntax).
Every behaviour node's Contract is a block of TypeScript declarations and its
requirements are written against JS values (`bigint`, `Uint8Array`, frozen
objects, `instanceof`), so each whole node depends on this choice, as does the
`typescript` constraint.

## Alternatives

- **Another language**: every Contract and nearly every requirement would be
  rewritten. Not chosen by the owner.
