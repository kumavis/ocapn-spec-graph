---
id: regenerate-from-spec
kind: decision
status: decided
affects: [traceability, boundaries]
sources: []
---
# Code is thrown away and regenerated from the spec

## Decision

The owner chose that `gen/` is a build artifact: code is never fixed by hand; a
wrong behaviour is fixed by changing the spec and regenerating
(spec/README.md). The traceability constraint (requirement IDs in test names
and `// req:` comments) and BOUND-3 (checks import only the unit's `index.ts`,
so they survive regeneration) exist because of this.

## Alternatives

- **Hand-maintained code with the spec as documentation**: the traceability and
  boundaries constraints, locks and the adversarial loop would lose their
  purpose. Not chosen by the owner.
