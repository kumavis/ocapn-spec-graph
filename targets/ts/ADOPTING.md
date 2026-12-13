# Adopting the `ts` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

The setup and specifics of the `ts` reference target, for a repository
following `workflow/ADOPTING.md` (`{{SITE_URL}}ADOPTING.md`, "the adopting
guide"); it applies to any project and names none. Read it when the adopting
guide sends you here: its section 4 sends a project that chose this target
to section 3, which begins with the packages of section 2. The rest is read with the
adopting guide's sections 5 to 10. The target's reference (layout,
citations, checks, comparison cases, mutation operators) is
`targets/ts/README.md` (`{{SITE_URL}}targets/ts/README.md`); "the README"
below is the protocol's, `workflow/README.md`.

## 1. What a `ts` unit is

A unit is TypeScript ES modules in `gen/<id>/`: `index.ts` exports exactly
the names the node's `## Contract` declares in its `ts` code block, and
internal modules sit beside it. Its checks are `gen/<id>/check/*.test.ts`,
written with `node:test` and `node:assert` and run with `node --test`; the
check writer also writes `check/compare.ts`, the cases `compare` runs
against two generations (cross-check A; `targets/ts/README.md`). The
implementation cites requirements with `// req: <ID>` on the code that
exists because of them (`// req-none: <ID> — <why>` in `index.ts` for a
requirement that needs no code of its own), and every test name starts with
the IDs it checks (`test('SLUG-LEN-1: ...')`). Node runs the files directly
by type stripping; nothing is compiled. The target supports both optional
capabilities: `mutate` (mutation testing) and `compare` (comparison of
generations). A node without `target:` is a `ts` unit when the project's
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
`ts` units only. `typescript` and `boundaries`, with the protocol's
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

## 4. Generating and changing a unit

The adopting guide's sections 5 and 6 apply as written; every step of the
full generation and every tier runs for a `ts` unit, `mutate` and `compare`
included.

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

## 5. An existing project

Read with the adopting guide's section 7; the numbers below are its steps.

**7.1, what the target allows.**
- Code outside the spec root may import generated units:
  `import { f } from '../specgraph/gen/<id>/index.ts'`. This works from
  JavaScript (ESM and `require`) under Node 22.18 or later. It also works
  from TypeScript with `allowImportingTsExtensions`, or, to emit JavaScript,
  with `rewriteRelativeImportExtensions`.
- Generated code may **not** import anything outside `gen/`: no file of the
  repository, no npm package, not even type-only imports, and in tests
  neither (`BOUND-1`, `NODEPS-1`). Anything a unit needs from the rest of
  the program must come in through its contract, as a parameter or callback
  typed in the contract.

**7.2, the first unit**: it imports no npm package, and, if `deterministic`
covers it, can take time and randomness as parameters.

**7.6, generation 0.** On the side branch the adopting guide creates, the
old code goes in as `legacy.js` (old TypeScript as `legacy.ts`) behind an
`index.ts` that re-exports the contract's names, and the old tests go in
`check/`, importing `../index.ts`:

```sh
git switch -c specgraph-gen0-<id>
mkdir -p specgraph/gen/<id>/check
cp specgraph/.upstream/legacy/src/<file>.js specgraph/gen/<id>/legacy.js
printf "export { <names> } from './legacy.js';\n" > specgraph/gen/<id>/index.ts
sed "s#'../src/<file>.js'#'../index.ts'#" specgraph/.upstream/legacy/test/<file>.test.js > specgraph/gen/<id>/check/legacy.test.ts
git add specgraph/gen/<id> && git commit -m "<id>: generation 0 (old code and tests), for compare only"
git switch -
```

Adapt the paths: the old tests must import `../index.ts`. `compare` runs the
old tests with `node --test`: tests written for another runner (Jest, Mocha,
Vitest) do not run there, so leave them out of generation 0 and rely on
cross-checks A and C.

**7.8, switch callers.** Make the old module a re-export of the unit
(`export { <names> } from '../specgraph/gen/<id>/index.ts';`).

**7.9, retire.** Point imports at `gen/<id>/index.ts`.

## 6. Limits

- **What a unit can be.** TypeScript ES modules behind a declared contract,
  tested with `node --test` and `node:assert`. Neither the code nor its
  tests may import an npm package (`BOUND-1`, `NODEPS-1`): no test
  framework, web framework or database driver. A unit may use `node:`
  built-ins (files, sockets, child processes); the entry point, the `bin`
  script, configuration loading and anything that needs a package stay
  hand-written outside the spec root (the adopting guide, section 10).
- **The evidence assumes code that computes values.** `compare` compares
  what each case returns or throws, so a unit's effects count only where
  its cases return them (the calls made to injected callbacks, say). The
  mutation operators change comparisons, arithmetic, conditions, error
  paths, freezing and copies of byte arrays; none changes an `await`, the
  order of effects or an I/O call, so for code that is mostly effects the
  semantic mutants (`adversary-checks.md`) carry the weight.
- **A gap in this target's checks** (`fresh` is not proof; the adopting
  guide, section 10, lists the protocol's): a declared test whose name is a
  template literal is matched against what the run reports by its text
  before the first substitution only: a test in a loop that reports once
  stands for its siblings, and one whose name starts with a substitution is
  not matched at all (the check warns that the name cannot be traced).
  Compare the test count `check` prints with the count the check writer
  reported, and start every test name with its requirement ID as literal
  text.
