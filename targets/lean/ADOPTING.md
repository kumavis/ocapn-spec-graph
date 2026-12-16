# Adopting the `lean` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

The setup and specifics of the `lean` reference target, for a repository
following `workflow/ADOPTING.md` (`{{SITE_URL}}ADOPTING.md`, "the adopting
guide"); it applies to any project and names none. It holds only what
differs for this target. The guide's section 4 sends a project that chose
this target to section 2 below; the rest is read with the guide's sections
5 to 12. The target's reference (the layout of a unit, its citations,
checks, restrictions and limits) is `targets/lean/README.md`
(`{{SITE_URL}}targets/lean/README.md`); "the README" below is the
protocol's, `workflow/README.md`.

## 1. What a `lean` unit is

A unit is a Lean 4 development: a model of behaviour (the state, the
transition relation, what is reachable), statements of what must hold of it,
and proofs of those statements that Lean's kernel checks. Its node says
`target: lean`. The model is `gen/<id>/*.lean`; its checks are the
statements in `check/*.lean`, each a named proposition; the proofs are
`proofs/*.lean`. A statement passes when a theorem has exactly it as its
type and rests on Lean's three standard axioms only. A proof holds **for
every size** the statement quantifies over, not within a bound — but it
holds of the model, and of the statement as written. The model cites
requirements with `-- req: <ID>`, statements name what they state with
`-- check: <ID>`, and proofs with `-- proves: <ID>`
(`targets/lean/README.md`). A model produces no executable code.

## 2. Setup

Needed besides the tool: a Lean 4 toolchain, which the target fetches (Linux
x86_64), and `tar`. No npm package and no Lean package is needed. In the
adopting guide's section 4, name the target to `init` as
`--target lean=targets/lean/target.ts`. With `lean` alone, it is the default
target too (a project needs one); with a code target too, make the code
target the default and give every `lean` node `target: lean`:

```sh
node workflow/tools/specgraph.ts --root $ROOT init --target lean=targets/lean/target.ts --default lean
# with ts and tla too:
node workflow/tools/specgraph.ts --root $ROOT init --target ts=targets/ts/target.ts --target tla=targets/tla/target.ts --target lean=targets/lean/target.ts --default ts
```

**What `init` does for this target**, besides its entry in
`$ROOT/spec/config.json` and copying `targets/lean/constraints/lean.md` into
`$ROOT/spec/constraints/`: it adds `.tools/` to the repository's
`.gitignore`, and, while no toolchain is there, prints a note to run
`fetch-lean`. It writes nothing else at the spec root. `doctor` then checks,
for this target, that the toolchain is there (the pinned one, by the sha256
recorded when it was fetched, or the one the settings name), that `lean`
runs and that it has `leanchecker`.

**Still by hand:** fetching the toolchain once per checkout, after `init`:

```sh
npm run spec -- fetch-lean
```

`fetch-lean` downloads the pinned Lean 4.37.0 release archive (about
660 MB, checked by its sha256) and unpacks it into
`$ROOT/.tools/lean-4.37.0-linux/` (about 3.6 GB), which is git-ignored.
Without it, `check` and `lock` of a `lean` unit fail with a message naming
`fetch-lean`, and units of other targets are unaffected. Done when it prints
`fetched Lean 4.37.0 …` (or `… already present`). On another platform, or to
share one toolchain between checkouts, install Lean 4 yourself (a toolchain
directory with `bin/lean` and `bin/leanchecker`, such as one `elan`
installs) and name it as `"toolchain"` under `"lean"` in
`$ROOT/spec/config.json`. The settings also take the timeout per Lean
process and how many run at once (`targets/lean/README.md`). Until the
config names the target, the tool does not know its commands
(`unknown command 'fetch-lean'`).

**By hand, for a layout `init` does not cover.** The target's entry in
`$ROOT/spec/config.json` names the module `targets/lean/target.ts` by its
path relative to the spec root:

```sh
M=targets/lean/target.ts   # with ROOT=specgraph: M=../targets/lean/target.ts
node -e 'const fs = require("fs"), [f, m] = process.argv.slice(1), c = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : { targets: {}, defaultTarget: "lean" }; c.targets.lean = m; fs.writeFileSync(f, JSON.stringify(c, null, 2) + "\n")' $ROOT/spec/config.json "$M"
cp targets/lean/constraints/lean.md $ROOT/spec/constraints/
printf '.tools/\n' >> .gitignore
```

**Constraint**: `lean` (`LEAN-1` to `LEAN-9`), read it in
`targets/lean/constraints/lean.md`. It applies to `lean` units only and is
what the target rests on, with its own traceability (`LEAN-8`) and the
sign-off of restrictions (`LEAN-9`); keep its requirement IDs.

## 3. Generating and changing a unit

Every `lean` unit is generated: the target has no in-place units, so a
`lean` node with `code:` is a graph error. The adopting guide's sections
5.4, 6 and 9 apply, with these differences.

- **Briefs.** This target's briefs replace three general ones and add one:
  `targets/lean/briefs/model-author.md` replaces `implementer.md` (and,
  narrowed, `selective-code.md`); `statement-writer.md` replaces
  `check-writer.md` (and, narrowed, `selective-checks.md`);
  `adversary-model.md` replaces both `adversary-code.md` and
  `adversary-checks.md`; `proof-writer.md` is a role of its own. The
  coordinator's, the spec author's and the spec reviser's briefs are the
  general ones with this target's addenda (`coordinator.md`,
  `spec-author.md`, `spec-reviser.md`).
- **Code and checks** (the guide's section 5.4, and step 1 of its section
  9). The model author and the statement writer work in parallel, blind to
  each other; the statement writer reads the model only as far as the
  node's `## Contract` fixes it. Then the proof writer, who reads both,
  writes the proofs, iterating with `npm run spec -- prove-lean <id>`.
  Adjudicate a statement that will not be proved from the node: the
  statement misreads it, the model deviates, or the guarantee is false (a
  hole, with the counterexample the proof writer found).
- **Attack and findings** (steps 2 to 4 of the guide's section 9). One
  adversary, `adversary-model.md`, in place of the code and check
  adversaries; its findings (weak or vacuous statements, missing
  reachability, a transition relation too narrow or empty, unlisted
  restrictions) become holes.
- **`mutate` and `compare` refuse a `lean` unit** (exit 2). So `lock` does
  not warn about missing mutation or comparison evidence, and
  `lock --selective` of a `lean` unit rests on the red-first evidence, the
  full check and the narrow adversarial pass.
- **Dependencies.** A `lean` unit depends on `lean` units only (its files
  import their models), and no unit of another target may depend on one. A
  `lean` node may name the units of another target whose behaviour it
  abstracts in `models: [<unit>...]`; that is informational.
- **Processes.** Checks run `lean` and `leanchecker`, each in a process
  group of its own. After each agent, look for leftover `lean` processes
  the agent started and stop them.
- **Restrictions.** Never report a guarantee as proved without naming its
  restrictions and their sign-off state; ask the owner to sign each
  (`holes --owner` lists the `needs-owner` decision records). An unsigned
  restriction is warned at `check` and `lock` and noted by `status`, never
  refused.

## 4. An existing project

Read with the adopting guide's sections 5 and 7. A proved model is derived
like any node, by the writing guide, section 5: from the existing code and
documents as evidence, the rules and the guarantees sorted out, and then
generated (section 3). The existing code stays where it is; the model's
node may list its units in `models:`. The adopting guide's section 8 does
not apply: there is no code to regenerate and nothing to compare with.

## 5. Limits

- **About the model.** A proof holds of the model and of the statement as
  written; the behaviour holds in code only as far as that code's own node
  states the same rules and its own checks test them.
- **No counterexamples.** A false guarantee shows as a proof that will not
  go through. To find the small counterexample, pair the `lean` unit with a
  `tla` unit of the same behaviour, linked through the spec.
- **Lean's own libraries only** (`Init`, `Std`); no Mathlib
  (`targets/lean/README.md`, "Limits").
- **No mutation, no comparison**, no in-place units (section 3).
