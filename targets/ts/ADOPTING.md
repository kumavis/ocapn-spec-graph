# Adopting the `ts` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

The setup and specifics of the `ts` reference target, for a repository
following `workflow/ADOPTING.md` (`{{SITE_URL}}ADOPTING.md`, "the adopting
guide"); it applies to any project and names none. It holds only what
differs for this target. The adopting guide's section 4 sends a project that
chose this target to section 3 below, which begins with the packages of
section 2; the guide's sections 5 to 9 point here where this target adds a
step. The target's reference (layout, in-place units, citations, checks,
comparison cases, mutation operators) is `targets/ts/README.md`
(`{{SITE_URL}}targets/ts/README.md`, "the target's README"); "the README"
below is the protocol's, `workflow/README.md`.

## 1. What a `ts` unit is

TypeScript ES modules that Node runs directly by type stripping, with tests
written with `node:test` and `node:assert` and run with `node --test`. A
unit is generated or in place:

- **generated**: `gen/<id>/index.ts` exports exactly the names the node's
  `## Contract` declares, internal modules beside it, tests in
  `gen/<id>/check/*.test.ts`, and the cases `compare` runs in
  `check/compare.ts`;
- **in place**: the `.ts` files the node's `code:` names, wherever they are
  in the repository, and the `*.test.ts` files its `checks:` names.

Either way the node's `## Contract` is a ```` ```ts ```` block of
declarations, the code cites requirements with `// req: <ID>` on the code
that exists because of them (`// req-none: <ID> — <why>` for a requirement
that needs no code of its own), and every test name starts with the IDs it
checks (`test('PRICE-TAX-1: ...')`). The target offers in-place units,
mutation testing and comparison; `mutate` and `compare` refuse in-place
units. A node without `target:` is a `ts` unit when the project's
`spec/config.json` says `"defaultTarget": "ts"` (section 3).

## 2. Packages

The target needs the `typescript` package and `@types/node`, installed
where Node finds them from `targets/ts/` and from the spec root, that is,
in the repository root: the target imports `typescript` as it loads, and
its typecheck needs both. The tool's core loads no package, so only a
project that uses this target installs them. From the repository root:

```sh
npm init -y   # only if there is no package.json yet
npm install --save-dev typescript@~6.0.3 @types/node@~22.20.5
```

Done when `node_modules/typescript` and `node_modules/@types/node` exist.

## 3. Setup

Install the packages of section 2 first: `init` loads the target, and the
target imports `typescript` as it loads, so without them `init` refuses it
(`failed to load: Cannot find package 'typescript'`). Then, in the adopting
guide's section 4, name the target to `init` as
`--target ts=targets/ts/target.ts`, with `--default ts` if a node without
`target:` is to be a `ts` unit:

```sh
node workflow/tools/specgraph.ts --root $ROOT init --target ts=targets/ts/target.ts --default ts
```

**What `init` does for this target**, besides its entry in
`$ROOT/spec/config.json` and copying its constraint library
(`targets/ts/constraints/*.md`) into `$ROOT/spec/constraints/`:

- writes `$ROOT/tsconfig.json`, the strict configuration `TS-1` and `TS-2`
  rest on (`targets/ts/tsconfig.template.json`; it covers `gen/`);
- makes generated code ES modules: it sets `"type": "module"` in
  `$ROOT/package.json` if there is one (in a new repository, `ROOT=.`, that
  is the root `package.json`, as `npm pkg set type=module` would), and
  otherwise writes `$ROOT/package.json` as `{ "private": true, "type": "module" }`
  (with `ROOT=specgraph` the root `package.json` keeps its meaning for
  existing `.js` files);
- prints a note to **ask the owner** about three of the constraints (below).

A `tsconfig.json` that exists and differs, or a `"type"` already set to
something else, is kept and reported, never overwritten: make it agree by
hand. Some versions of npm write `"type": "commonjs"` with `npm init -y`; in
a new repository, run `npm pkg set type=module` then. `doctor` then checks, for this target, that `typescript` and
`@types/node` resolve from `targets/ts/` and from the spec root, that the
spec root's `tsconfig.json` exists (a `note` if it differs from the
template), and that `gen/` is ES modules.

**Still by hand:** the packages (section 2), and the owner's choice of
constraints.

**By hand, for a layout `init` does not cover.** The target's entry in
`$ROOT/spec/config.json` names the module `targets/ts/target.ts` by its path
relative to the spec root, and makes `ts` the default target (a node
without `target:` is then a `ts` unit):

```sh
M=targets/ts/target.ts   # with ROOT=specgraph: M=../targets/ts/target.ts
printf '{\n  "targets": { "ts": "%s" },\n  "defaultTarget": "ts"\n}\n' "$M" > $ROOT/spec/config.json
```

If another target's setup has written that file already, add
`"ts": "<the path above>"` to its `"targets"` instead, and set
`"defaultTarget"` to `"ts"` if this target's nodes are to omit `target:`.

The project's `tsconfig.json` at the spec root covers `gen/` and must be
strict (`TS-1`, `TS-2`): write it exactly so (it is also
`targets/ts/tsconfig.template.json`).

```sh
cp targets/ts/constraints/*.md $ROOT/spec/constraints/
cat > $ROOT/tsconfig.json <<'EOF'
{
  "compilerOptions": {
    "target": "es2023",
    "lib": [
      "es2023"
    ],
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "types": [
      "node"
    ],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": [
    "gen"
  ]
}
EOF
```

Generated code is ES modules. In a new repository, run
`npm pkg set type=module`. In an existing one, leave the root `package.json`
alone (existing `.js` files keep their meaning) and run
`printf '{ "private": true, "type": "module" }\n' > specgraph/package.json`.

**Constraints** (read each in `targets/ts/constraints/`): `typescript`,
`boundaries`, `no-deps`, `deterministic`, `non-quadratic`. They apply to
generated `ts` units, and to an in-place unit only when their `scope` names
it (section 4). `typescript` and `boundaries`, with the protocol's
`traceability`, are what the target rests on. `no-deps`, `deterministic`
and `non-quadratic` were chosen for a library that reads untrusted input,
and they are not the method: **ask the owner** which units each should
cover, after reading what each costs (its file says). Narrowing one
(`scope:`) or deleting it is the owner's call; keep the requirement IDs.
Deleting `no-deps` alone does not allow npm packages: `BOUND-1` refuses them
too.

Return to the adopting guide, section 4: the `status` that ends `init`
prints `constraints: 6` with this target alone, and `npm run spec -- doctor`
then ends `doctor: all checks passed`.


## 4. In place

With the adopting guide's steps 5.2 and 5.3, and its section 7 (the
target's README, "In-place units", is the reference):

- **Code.** `code:` names files or directories; the TypeScript and
  JavaScript files among them are read (`.ts`, `.mts`, `.cts`, `.tsx`, `.js`,
  `.mjs`, `.cjs`, `.jsx`). Citations are comments, so they read the same in
  both. JavaScript is not type checked.
- **Contract.** Write the declarations callers use from the module's
  exports. Nothing holds an in-place unit's exports to them (`BOUND-2` does
  not apply to it), but its dependants are built against them.
- **Citations.** `// req: <ID>` on the code; `// req-none: <ID> — <why>` in
  any of its code files.
- **Checks.** The test files among those `checks:` names that Node runs
  (`*.test.ts`, `*.test.mts`, `*.test.cts`, `*.test.js`, `*.test.mjs`,
  `*.test.cjs`) run with `node --test` from the spec root; other files there
  are helpers, read for citations.
  Each test name starts with the IDs it checks. Tests written for another
  runner (Jest, Mocha, Vitest) do not run under `node --test`: leave them
  out of `checks:` (a unit may have none) and keep running them as the
  project does.
- **Constraints.** No constraint of the library applies to an in-place unit
  unless its `scope` names the unit. Naming it in `typescript`'s scope
  typechecks its files against the spec root's `tsconfig.json`, in a program
  of their own, and holds them to `TS-3`.
- **Dependencies.** An in-place unit may import its own files, an in-place
  dependency's code and a generated dependency's `gen/<dep>/index.ts`. A
  generated unit cannot import an in-place unit's code while `boundaries`
  covers it (`BOUND-1`), and `mutate` and `compare` copy only `gen/`: to
  generate a unit against an in-place dependency, narrow `boundaries`'
  `scope` to leave that unit out, which is the owner's call.

## 5. Generating and changing a unit

The adopting guide's sections 5.4, 6 and 9 apply as written; every step of
the full generation and every tier runs for a generated `ts` unit, `mutate`
and `compare` included.

- **Briefs.** Each agent gets the general brief and, where one exists, this
  target's addition, `targets/ts/briefs/<role>.md`: the layout of
  `gen/<id>/`, `index.ts` and its exports, `// req:` and `// req-none:`,
  test names, `check/compare.ts`, how to typecheck and run. No role brief is
  replaced.
- **Checks run** with `node --test`, one supervised process per run. After
  each agent, look for leftover `node --test` processes (the agent's own
  runs, not the tool's) and stop them.
- **Comparison.** `compare` needs `check/compare.ts` in the new generation
  for cross-check A; cross-checks B and C run the old and new
  `check/*.test.ts`.

## 6. Regenerating existing code

With the adopting guide's section 8.

- **What may import a generated unit.** Code outside the spec root may:
  `import { f } from '../specgraph/gen/<id>/index.ts'`. This works from
  JavaScript (ESM and `require`) under Node 22.18 or later, and from
  TypeScript with `allowImportingTsExtensions`, or, to emit JavaScript,
  with `rewriteRelativeImportExtensions`.
- **What a generated unit may import.** Nothing outside `gen/`: no file of
  the repository, no npm package, not even type-only imports, and in tests
  neither (`BOUND-1`, `NODEPS-1`). Anything it needs from the rest of the
  program comes in through its contract, as a parameter or callback typed
  there. If `deterministic` covers it, it takes time and randomness as
  parameters.
- **8.1, generation 0.** On the side branch, the in-place code goes in as
  `gen/<id>/legacy.ts` (with its own imports adjusted) behind an `index.ts`
  that re-exports the contract's names, and the in-place tests go in
  `check/`, importing `../index.ts`:

  ```sh
  git switch -c specgraph-gen0-<id>
  mkdir -p specgraph/gen/<id>/check
  cp src/<file>.ts specgraph/gen/<id>/legacy.ts
  printf "export { <names> } from './legacy.ts';\n" > specgraph/gen/<id>/index.ts
  sed "s#'../src/<file>.ts'#'../index.ts'#" test/<file>.test.ts > specgraph/gen/<id>/check/legacy.test.ts
  git add specgraph/gen/<id> && git commit -m "<id>: generation 0 (in-place code and checks), for compare only"
  git switch -
  ```

  Adapt the paths: the old tests must import `../index.ts`. Tests for
  another runner do not run there; leave them out and rely on cross-checks
  A and C.
- **8.5, switch callers.** Make the old module a re-export of the unit
  (`export { <names> } from '../specgraph/gen/<id>/index.ts';`); then point
  imports at `gen/<id>/index.ts` and delete the old module.

## 7. Limits

- **What a generated unit can be.** TypeScript ES modules behind a declared
  contract, tested with `node --test` and `node:assert`. Neither the code
  nor its tests may import an npm package (`BOUND-1`, `NODEPS-1`): no test
  framework, web framework or database driver. A unit may use `node:`
  built-ins (files, sockets, child processes); the entry point, the `bin`
  script, configuration loading and anything that needs a package stay
  outside generated units, and can be in-place units.
- **In place**: TypeScript and JavaScript, tested with `node --test` where
  the unit has checks (section 4); a generated unit cannot import in-place
  code while `boundaries` covers it.
- **The evidence assumes code that computes values.** `compare` compares
  what each case returns or throws, so a unit's effects count only where
  its cases return them (the calls made to injected callbacks, say). The
  mutation operators change comparisons, arithmetic, conditions, error
  paths, freezing and copies of byte arrays; none changes an `await`, the
  order of effects or an I/O call, so for code that is mostly effects the
  semantic mutants (`adversary-checks.md`) carry the weight.
- **A gap in this target's checks** (`fresh` is not proof; the adopting
  guide, section 12, lists the protocol's): a declared test whose name is a
  template literal is matched against what the run reports by its text
  before the first substitution only: a test in a loop that reports once
  stands for its siblings, and one whose name starts with a substitution is
  not matched at all (the check warns that the name cannot be traced).
  Compare the test count `check` prints with the count the check writer
  reported, and start every test name with its requirement ID as literal
  text.
