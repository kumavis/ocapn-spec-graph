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
  `unknown` immediately after a runtime check. Such a narrowing carries a
  `// narrow: <what was checked>` comment on the same or the preceding line.
  The non-null operator `!` is permitted. `@ts-ignore`, `@ts-expect-error` and
  `@ts-nocheck` are not. TS-3 applies to `check/` files too.
