# Addendum for target `ts`: IMPLEMENTER

*About this document: it is a brief of the spec-graph method, which a coordinator hands to an agent working on a project that uses the method. Its instructions are the method's own, addressed to that agent; it is published with the method, not inserted into other content.*

> Read together with the general brief `implementer.md` (the workflow's
> `briefs/`), which the coordinator hands over with this text in place of
> its `<target-addendum>`. The general brief's inputs, blindness, outputs
> and report stand; this addendum says how they are done for a unit built
> for target `ts`.

Runtime: Node 22.18 or later; `.ts` files run directly via type stripping.

Files and layout:
- Write `gen/<unit>/index.ts` (it exports exactly the contract names) plus
  internal `gen/<unit>/*.ts`.
- Import a dependency solely as `../<dep>/index.ts`.
- Also read `<project-root>/tsconfig.json` (the project configuration file
  of this target). Do not modify `package.json` or `tsconfig.json`; ignore
  the type errors of other `gen/` units.

Constraints of this target, typically present in
`<project-root>/spec/constraints/`: boundaries, no-deps, typescript incl.
TS-3 — no `any`, no `as` except `as const` or a narrowing carrying a
`// narrow:` comment —, deterministic, non-quadratic.

Citations (traceability, TRACE-2): `// req: <ID>` on the code that exists
because of each requirement; `// req-none: <ID> — why` in `index.ts`
otherwise.

Scratch tests: import the unit by absolute path; measure time scaling in CPU
time with `process.cpuUsage`, n versus 8n.

Verification: `npx tsc --noEmit -p <project-root>` (only errors in your
unit's non-check files are yours), then the tool's
`check <unit> --no-tests --allow-unlocked-changes` as the general brief
says.
