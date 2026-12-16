# Adopting the `tla` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

The setup and specifics of the `tla` reference target, for a repository
following `workflow/ADOPTING.md` (`{{SITE_URL}}ADOPTING.md`, "the adopting
guide"); it applies to any project and names none. It holds only what
differs for this target. The guide's section 4 sends a project that chose
this target to section 2 below; the rest is read with the guide's sections
5 to 12. The target's reference (the layout of a
model unit, its citations, checks, bounds, traces and diagrams) is
`targets/tla/README.md` (`{{SITE_URL}}targets/tla/README.md`); "the README"
below is the protocol's, `workflow/README.md`.

## 1. What a `tla` unit is

A unit is a TLA+ model of behaviour: concurrency, message ordering, a
protocol with several parties. Its node says `target: tla`. The model is
`gen/<id>/*.tla`; its checks are property modules `check/*.tla` and TLC
configurations `check/*.cfg`, each configuration stating the bound under
which its checks hold. SANY parses every module; TLC checks each
configuration exhaustively, **within its bounds, and only there**. Every
counterexample TLC finds is saved under `gen/<id>/traces/`, with a diagram,
and committed with the unit as evidence. The model cites requirements with
`\* req: <ID>` and properties name what they verify with `\* check: <ID>`
(`targets/tla/README.md`). A model produces no executable code. A node may
also list guarantees in `proved`: they are then proved, for all values of
the constants, with the TLA+ proof system (TLAPS), by theorems in
`proofs/` that name the very properties TLC checks; any restriction a
proof needs is a requirement listed in `restrictions` and signed off by the
owner in a decision record (the README's "Proofs" and "Restrictions and
sign-off").

## 2. Setup

Needed besides the tool: a Java runtime, 11 or later (`java -version`). No
npm package is needed at run time. In the adopting guide's section 4, name
the target to `init` as `--target tla=targets/tla/target.ts`. With `tla`
alone, it is the default target too (a project needs one: the protocol's
`traceability` names no `targets`); with the `ts` target too, make `ts` the
default and give every `tla` node `target: tla`:

```sh
node workflow/tools/specgraph.ts --root $ROOT init --target tla=targets/tla/target.ts --default tla
# with ts too:
node workflow/tools/specgraph.ts --root $ROOT init --target ts=targets/ts/target.ts --target tla=targets/tla/target.ts --default ts
```

**What `init` does for this target**, besides its entry in
`$ROOT/spec/config.json` and copying `targets/tla/constraints/tla.md` into
`$ROOT/spec/constraints/`: it adds `.tools/` to the repository's
`.gitignore`, and, while the TLA+ tools are not there, prints a note to run
`fetch-tools`. It writes nothing else at the spec root. `doctor` then
checks, for this target, that Java runs and is 11 or later, and that the
pinned tools are fetched (by their sha256).

**Still by hand:** installing Java, and fetching the tools once per
checkout, after `init`:

```sh
npm run spec -- fetch-tools
```

`fetch-tools` downloads the pinned TLA+ tools (`tla2tools.jar`, checked by
its sha256) into `$ROOT/.tools/`, which is git-ignored; run it once per
checkout, before the first check of a `tla` unit. Without them, `check` and
`lock` of a `tla` unit fail with a message naming `fetch-tools`, and units
of other targets are unaffected. **Proofs**: when a node lists guarantees in
`proved` (or with `fetch-tools --prover`), it also installs the proof system,
`tlapm`: an archive checked by its sha256 before anything is written and
unpacked with the system's `tar` into `$ROOT/.tools/` (about 160 MB). By
default that is the Linux x86_64 build at tlapm's `1.6.0-pre` address,
against a hash the tool carries; that address is a rolling pre-release, so
the default goes stale whenever upstream republishes, and `fetch-tools` then
writes nothing and prints the measured hash and the ways out. For proofs
that must be checkable again later, take the durable way from the start:
keep a copy of an archive you trust somewhere you control and set
`"tlapmUrl"` (its https address) and `"tlapmSha256"` (its sha256) under
`"tla"` in `$ROOT/spec/config.json`. `"tlapmSha256"` alone accepts the
build now at the default address (decide that you trust it first; it goes
stale again on the next upstream release). On another platform, or to
manage it yourself, install tlapm and give the path of its `tlapm`
executable as `"tlapm"` (it wins over both). `doctor` reports the prover,
its version and which of these names it, when a node has `proved`. Done when it prints
`fetched tla2tools.jar …` (or `… already present`) and no warning that Java
was not found. A project may override, in `$ROOT/spec/config.json`
under `"tla"`, the jar, the Java executable and its options, TLC's workers,
the number of processes run at once and the timeout per run
(`targets/tla/README.md`). Until the config names the target, the tool does
not know its commands (`unknown command 'fetch-tools'`).

**By hand, for a layout `init` does not cover.** The target's entry in
`$ROOT/spec/config.json` names the module `targets/tla/target.ts` by its
path relative to the spec root. With `tla` alone, write the file, making
`tla` the default target too:

```sh
M=targets/tla/target.ts   # with ROOT=specgraph: M=../targets/tla/target.ts
printf '{\n  "targets": { "tla": "%s" },\n  "defaultTarget": "tla"\n}\n' "$M" > $ROOT/spec/config.json
```

With the `ts` target too, follow its setup first; it writes the file with
`"defaultTarget": "ts"`. Then add the entry to its `"targets"`:

```sh
M=targets/tla/target.ts   # with ROOT=specgraph: M=../targets/tla/target.ts
node -e 'const fs = require("fs"), [f, m] = process.argv.slice(1), c = JSON.parse(fs.readFileSync(f, "utf8")); c.targets.tla = m; fs.writeFileSync(f, JSON.stringify(c, null, 2) + "\n")' $ROOT/spec/config.json "$M"
cp targets/tla/constraints/tla.md $ROOT/spec/constraints/
printf '.tools/\n' >> .gitignore
```

**Constraint**: `tla` (`TLA-1` to `TLA-10`; `TLA-8` to `TLA-10` concern
proofs), read it in
`targets/tla/constraints/tla.md`. It applies to `tla` units only and is what
the target rests on, with its own traceability (`TLA-7`); keep its
requirement IDs. Return to the adopting guide, section 4: the `status` that
ends `init` prints `constraints: 2` with this target alone (7 with `ts`
too), and `npm run spec -- doctor`, once the tools are fetched, ends
`doctor: all checks passed`.

## 3. Generating and changing a unit

Every `tla` unit is generated: the target has no in-place units, so a `tla`
node with `code:` is a graph error. The adopting guide's sections 5.4, 6 and
9 apply, with these differences.

- **Briefs.** Three roles are shaped differently for a model, and this
  target's briefs replace the general ones: `targets/tla/briefs/model-author.md`
  replaces `implementer.md` (and, narrowed, `selective-code.md`);
  `targets/tla/briefs/property-writer.md` replaces `check-writer.md` (and,
  narrowed, `selective-checks.md`); `targets/tla/briefs/adversary-model.md`
  replaces both `adversary-code.md` and `adversary-checks.md`. The other
  briefs are the general ones, the coordinator's, the spec author's, the
  spec reviser's and the porter's with this target's addenda
  (`targets/tla/briefs/coordinator.md`, `spec-author.md`, `spec-reviser.md`,
  `port-tests.md`); `port-tests.md` ports a missing witness as a
  configuration in `check/` instead of a test file. For a node with
  `proved`, `targets/tla/briefs/prover.md`, the proof writer, runs after the
  model and properties are adjudicated and before the model adversary; it
  iterates with `npm run spec -- prove <id>` and never narrows a statement on
  its own authority.
- **Code and checks** (the guide's section 5.4, and step 1 of its section
  9). The model author and the property writer work in parallel,
  blind to each other; the property writer reads the model only as far as
  the node's `## Contract` fixes it (module name, constants, variables, the
  operators and actions a property may name). Adjudicate a violated
  property, or a witness TLC does not find, from the node, with the trace
  the tool saved in `traces/` (and its diagram) as evidence.
- **Attack and findings** (steps 2 to 4 of the guide's section 9). One
  adversary, `adversary-model.md`, in place of the
  code and check adversaries; its findings (vacuous properties, missing
  witnesses, bounds too small, guards stronger than the rules) become holes.
- **`mutate` and `compare` refuse a `tla` unit** (exit 2): they do nothing
  for it. So `lock` does not warn about missing mutation or comparison
  evidence, and `lock --selective` of a `tla` unit rests on the red-first
  evidence, the full check and the narrow adversarial pass, without the
  mutation of the changed lines (it says so before writing the lock): aim
  that pass at the changed requirements with particular care. A blind
  reimplementation or full regeneration of a model has no `compare` step.
- **Dependencies.** A `tla` unit depends on `tla` units only, and no unit of
  another target may depend on a `tla` unit: a model and code are linked
  through the spec. A `tla` node may name the units of another target whose
  behaviour it abstracts in `models: [<unit>...]`; that is informational
  (`status` and `trace` show it), and nothing compares the model with the
  code (`targets/tla/README.md`).
- **Processes.** Checks run SANY and TLC as `java` processes, each run in a
  process group of its own. After each agent, look for leftover `java`
  processes the agent started and stop them.
- **Commit `traces/`** with the unit: it is the evidence a reviewer and the
  owner read, the broader failures of restrictions included.
- **Restrictions.** Never report a guarantee as proved without its
  restrictions and their sign-off state; an unsigned restriction is warned
  at `check` and `lock` and noted by `status`, never refused.

## 4. An existing project

Read with the adopting guide's sections 5 and 7. A model is derived like any
node, by the writing guide, section 5: from the existing code and documents
as evidence, the behaviour sorted into pinned, accidental and outside the
contract, and then generated (section 3). The existing code stays where it
is; it can be linked in place as units of a code target that has in-place
units, and the model's node may list those units in `models:`. The
adopting guide's section 8 does not apply to a model: there is no code to
regenerate and nothing to compare with (`compare` refuses `tla` units), so
the model checker's counterexamples, the adversarial review and the owner's
reading of the `needs-owner` decisions carry the weight.

## 5. Limits

- **Bounds.** A passing check means TLC found no counterexample among the
  states the configuration's bounds allow; it says nothing about larger
  instances. Every report states the bounds; read them. A proof covers the
  guarantees in `proved` beyond the bounds, trusting tlapm and its library,
  under the restrictions it lists; safety properties are its practical
  scope, and its time limits make it depend on the machine.
- **No code.** A model is not an implementation: the behaviour it checks
  holds in code only as far as that code's own node states the same rules
  and its own checks test them.
- **No mutation, no comparison.** `mutate` and `compare` refuse `tla` units
  in this version; mutation of models is planned (`targets/tla/README.md`).
  A selective lock of a model has no mutation gate.
- **Dependencies** stay within the target (section 3).
- **No in-place units**: a model is always generated (section 3).
