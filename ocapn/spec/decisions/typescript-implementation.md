---
id: typescript-implementation
kind: decision
status: decided
affects: [typescript, syrup, locators, crypto, messages]
sources: []
---
# The implementation is TypeScript with erasable syntax only, run directly by Node 22

## Decision

Every unit is written in TypeScript that Node 22 runs directly: only
erasable syntax, relative imports with the `.ts` extension (TS-2), strict
type-checking under the repository's `tsconfig.json` (TS-1), and no `any`
or unchecked casts (TS-3). Each behaviour node's Contract is a block of
TypeScript declarations, and its requirements are stated against JS values
(`bigint`, `Uint8Array`, frozen objects, `instanceof`).

Reason: with erasable syntax, Node runs the sources directly, without a
build step (TS-2), and the generated code and its checks are type-checked
under strict settings (TS-1, TS-3). Every node depends on the choice: its
Contract and nearly every requirement name JS types.

## Alternatives

- **Another language**: every Contract and nearly every requirement is
  rewritten for that language's types, and the `typescript` constraint is
  replaced.
