---
id: typescript
kind: constraint
scope: all
check: typecheck
---
# TypeScript

- **TS-1** All generated code passes `tsc --noEmit` under the repo
  `tsconfig.json` (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`).
- **TS-2** Erasable syntax only (no `enum`, `namespace`, parameter properties),
  so Node runs the files directly. Relative imports carry the `.ts` extension.
- **TS-3** No `any`, and no `as` casts except `as const` and narrowing from
  `unknown` immediately after a runtime check.
