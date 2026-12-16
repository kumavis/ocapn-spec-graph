# The `lean` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

This is a reference target for the spec-graph protocol in
`workflow/README.md`: a unit of target `lean` is a Lean 4 development — a
formal model of behaviour, statements of what must hold of it, and proofs of
those statements that Lean's kernel checks. It names no particular project.
With it, one spec graph drives code (units of another target) and a proved
model of the same behaviour, linked only through the spec. Everything the
protocol leaves to "the unit's target" is stated here: the layout of a unit,
citation forms, how checks run and what their outcomes mean, its constraint,
its node keys, restrictions and their sign-off, the briefs it replaces, its
commands and its limits. Setting it up in a project is
`targets/lean/ADOPTING.md`. What a target is in general:
`workflow/WRITING-TARGETS.md`.

A project uses the target by naming it in `spec/config.json` under
`"targets"`. A node chooses it with `target: lean`, or by omitting `target:`
in a project whose `"defaultTarget"` is `lean`.

## What a proof establishes, and what it does not

A model checker (the `tla` target) says that no counterexample exists within
the bounds it explored. A proof says the statement holds **for every size**:
every number of parties, messages or steps the statement quantifies over.

What it establishes is exact and narrow:

- **It is about the model, not about code.** A proved statement holds of the
  Lean definitions in `gen/<id>/`. Nothing compares the model with the code
  of another target; the two agree through the spec, by being written from
  the same nodes, and a model that misdescribes the system proves things
  about the wrong system.
- **It is about the statement as written.** The kernel checks that the proof
  proves the statement; it cannot check that the statement says what the
  requirement means. A statement with a hypothesis the requirement does not
  have, or a definition that makes it trivially true, is proved and still
  wrong. That is why the statements are written blind to the model, why
  `check` prints every statement's full source text, and why the model
  adversary reads them against the node.
- **The trusted base** is Lean's kernel (and its replay by `leanchecker`),
  the toolchain's `Init` and `Std` libraries, the three standard axioms
  (`propext`, `Classical.choice`, `Quot.sound`), and the statements as
  written. The model, the proofs and every tactic are untrusted: the kernel
  re-checks what they produce.

## Project files and tools

A project with `lean` units needs a Lean 4 toolchain. `fetch-lean` downloads
the pinned release (Lean 4.37.0 for Linux x86_64,
`lean-4.37.0-linux.tar.zst`, about 660 MB, checked by its sha256
`7b808df6098591a7f3ce1d473e7a6d55043683fc9fb35242db744ce871f25a43`) and
unpacks it into `.tools/lean-4.37.0-linux/` (about 3.6 GB, not committed).
It needs `tar`; the archive is decompressed by Node. On another platform,
install Lean yourself and name its directory in the settings. Without a
toolchain, `check` and `lock` of a `lean` unit fail with a message naming
`fetch-lean`, and units of other targets are unaffected. No npm package is
needed at run time, and **no Lean package**: the units use Lean's own `Init`
and `Std` only (see "Limits" for adding dependencies).

```
spec/config.json        "targets": { "lean": "<path of targets/lean/target.ts, relative to the spec root>" }
.tools/                 not committed: the pinned toolchain, written by fetch-lean
```

**Settings**, in `spec/config.json` under `"lean"`: `toolchain` (a Lean 4
toolchain directory the project installed itself, holding `bin/lean` and
`bin/leanchecker`, relative to the project root; it replaces the pinned
one), `timeoutSeconds` (per Lean process, default 600) and `jobs` (how many
Lean processes run at once, default 2). An unknown key or a bad value is a
graph error.

## Layout of a unit

```
gen/<id>/<Stem>.lean            the model: types, the state, the transition relation, helpers
gen/<id>/check/<Stem>.lean      statements: each guarantee as a named Prop, and reachability statements
gen/<id>/proofs/<Stem>.lean     proofs: theorems whose types are the statements
```

Module names follow the files: `<Root>.<Stem>`, `<Root>.check.<Stem>` and
`<Root>.proofs.<Stem>`, where `<Root>` is the unit id in UpperCamelCase
(`chan` is `Chan`, `two-party` is `TwoParty`). A statement file imports the
model (`import Chan.Model`); a proof file imports the statements
(`import Chan.check.Order`). An id whose root is a library of the toolchain
(`std`, `lean`, `init`, ...) is a graph error.

For the core, the checks are `check/` and the implementation is everything
else, **proofs included**. That is what the protocol's change tiers need: a
statement that is new or changed is not proved by the old proofs, so it
fails against the old implementation (the red-first evidence), and the proof
writer's new proof is the patch ("Changing a requirement"). The unit keeps the protocol's
`lock.json`, `redfirst.json` and `recheck.json`; the target writes no
evidence directory.

## Node keys and contract

A `lean` node may also say (the `tla` target reads the same three keys, with
the same meaning):

- `models: [<unit>...]`: the units of another target whose behaviour the
  model abstracts; informational, shown by `status` ("modelled by …") and
  `trace`;
- `checked-only: [<REQ-ID>...]`: the guarantees its statements state and its
  proofs prove, which the model does not cite;
- `restrictions: [<REQ-ID>...]`: the requirements that narrow where the
  proved guarantees hold ("Restrictions and sign-off").

These keys on a node of another target that does not define them are graph
errors. A `lean` unit depends on `lean` units only, and no unit of another
target depends on a `lean` unit.

Its `## Contract` is prose (with a ```` ```lean ```` block if useful). It
must fix the model's interface, because of the **blind split**: the model
author writes the model from the node; the statement writer writes the
statements from the node alone, reading the model only as far as the
Contract fixes it. So the Contract names the module and namespace, the types
of the state with their fields, the initial state, the transition relation
with its parameters, the reachability predicate, and every helper a
statement may name. Its requirements are of two kinds. **Rules** say what
the model does (what a step may do, when it is possible); the model cites
them with `-- req:`. **Guarantees** say what must hold of every reachable
state or every run; the node lists them in `checked-only`, the model does
not cite them, and statements state them. The node also names the
**scenarios that must be reachable** (a reordering, a retry), each stated as
an `∃` over runs and proved, so the model is shown not to be vacuous.

## Citations

Traceability uses Lean line comments, each on a line of its own:

- `-- req: <ID>, <ID>` above a definition of the model;
  `-- req-none: <ID> — <why>` in the model for a rule that needs no
  definition of its own;
- `-- check: <ID>, <ID>` in the comment block right above a statement of
  `check/`, `def <Name> : Prop := ...`: the IDs it states;
- `-- without: <ID>, <ID>` beside a `-- check:` line: the statement is the
  broader failure of those restrictions ("Restrictions and sign-off");
- `-- proves: <ID>, <ID>` in the comment block right above a theorem of
  `proofs/`, the same IDs as the statement it proves;
- every requirement of the node is cited by the model or listed in
  `checked-only`; a checked-only requirement is cited by a statement, and
  never by the model.

## Checks

Each statement is one check, named by its full Lean name
(`Chan.InOrder`), citing the IDs of its `-- check:` line. A statement is a
closed proposition: `def <Name> : Prop := ...` (or `abbrev`), with no
parameters. A theorem **proves** it when its type is exactly that statement
— `theorem inOrder : InOrder := ...` — so the proof writer cannot prove a
weaker statement in its place: the statement is the one the blind statement
writer wrote.

**Running.** The tool copies the unit's files, and the models of the units
it depends on, into a temporary directory outside the project and runs
`lean` on each file in import order (each process in a process group of its
own, killed whole on exit or timeout, with an empty environment but
`PATH` and `LEAN_PATH`), writing the compiled modules there. No network and
no `lake`: `lean` alone, given the files, is the simplest deterministic
build, and with no dependencies there is nothing for a package manager to
resolve. Then two more processes run side by side:

- **the audit**: a Lean file of the target's own imports the unit's modules
  and prints, for every declaration of `check/` and `proofs/`, its kind, the
  line of its name, whether its type is `Prop`, its type when that is a
  single constant, and its axioms (`Lean.collectAxioms`, the function
  `#print axioms` prints);
- **the kernel replay**: `leanchecker` (shipped with the toolchain) replays
  every declaration of the unit's modules, and its dependencies' models,
  through the kernel. A declaration that entered the environment without
  the kernel's check (which code run during elaboration could do) is found
  here; the axiom audit alone would not find it.

| Outcome | When | Counts as |
|---|---|---|
| pass | a theorem of `proofs/`, in a file that elaborates, has exactly the statement as its type; it and the statement depend on no axiom but `propext`, `Classical.choice` and `Quot.sound`; the model and statement files elaborate; and the kernel replay accepts the unit | — |
| not proved | no theorem has the statement as its type, or every one depends on another axiom (`sorryAx` for a `sorry`, an `axiom` the unit declares, the auxiliary axiom `native_decide` makes; the message names it), or the proof file meant to prove it does not elaborate (a proof that does not elaborate proves nothing; the message names the file and Lean's first error) | an assertion failure |
| errored | a model or statement file does not elaborate (every statement is then errored: the checks themselves are broken), the statement is not a `Prop`, Lean declares nothing where the statement is, the kernel replay rejects the unit, Lean timed out | errored |

A proof file that does not elaborate also fails the unit as a whole, even
when every statement is proved by other files: the whole unit must build.
Statements proved by files that do elaborate still pass, so **keep one proof
file per guarantee** (`proofs/<Guarantee>.lean`, with the lemmas it alone
uses; shared lemmas in a file of their own): a change to one statement then
leaves the others proved, which is what red-first needs.

A unit with code Lean would run (LEAN-5) is not run at all: its checks do
not report, and `check` fails with the finding. `check` lists each statement
with its outcome, the theorem that proves it, its axioms, and the
statement's full source text (its comment block included), so a reviewer
reads exactly what was proved; then the "Restrictions" block.

## Restrictions and sign-off

A proof should cover as wide an area as possible. When a
guarantee can be proved only for a narrower case — a hypothesis on a
statement, a bound on a parameter, a model narrower than the system — that
narrowing is a **restriction**: a requirement of its own, listed in the
node's `restrictions`, which the owner must understand and sign off, and
whose broader failure is committed beside it.

- **Sign-off (LEAN-9).** Every ID in `restrictions` must be in the `affects`
  of a decision record that stands (`spec/decisions/<id>.md`, not
  superseded or withdrawn) and names the ID itself (a record naming the
  whole node is not a sign-off of a restriction). None: a finding. A record
  with `status: decided` is the owner's sign-off; `needs-owner` or `open` is
  awaiting it. An unsigned restriction does not fail `check` or block
  `lock` — the owner signs, and the work does not stop on it — but it is
  never silent: `check` warns of it, `lock` warns of it, and `status` notes
  it on the unit.
- **The broader failure.** For each restriction, the statement writer
  writes a statement with `-- without: <ID>` beside its `-- check:` line:
  the guarantee without that restriction is false — usually an `∃` of a run
  that breaks it — proved like any other statement. It is a check: when it
  is not proved, `check` fails. A restriction with no such statement is not
  a failure (some have no known failure), but `check` and `lock` warn:
  "no broader failure recorded for <ID>: the restriction is not shown to be
  needed". Every ID a `-- without:` line names must be in `restrictions`.
- **The report.** `check` prints a "Restrictions" block: each restriction,
  the first sentence of its requirement, the decision records affecting it
  with their status ("signed off" when one is `decided`, "awaiting the
  owner's sign-off" otherwise), and the statement that refutes the broader
  guarantee with its theorem, or the "no broader failure recorded" line.

**What is not mechanised.** Lean cannot tell which hypotheses of a
statement are restrictions: `∀ n, n ≤ 3 → P n` and `∀ n, P n` are both
just propositions. The tool prints each statement's full source text so the
reader sees every hypothesis, and finding an unlisted restriction — a
hypothesis in a statement, a transition relation narrower than the rules, a
parameter typed over a small domain — is the model adversary's job; an
unlisted restriction is a finding.

## Constraint

The library is `targets/lean/constraints/lean.md` (`targets: [lean]`), with
`LEAN-1` to `LEAN-9`. `LEAN-8` is this target's traceability; the protocol's
`traceability` constraint names no `targets` and so applies to the default
target only (in a project whose default target is `lean`, its `TRACE-n` rows
show as manual). What the tool mechanises, by ID:

| ID | Requires | Mechanised by |
|---|---|---|
| `LEAN-1` | only the model, `check/*.lean`, `proofs/*.lean`; file names are Lean identifiers | unit layout and file names |
| `LEAN-2` | the model independent of statements and proofs, the statements of the proofs | imports; `-- check:`, `-- without:`, `-- proves:` in the model |
| `LEAN-3` | imports only `Init`, `Std`, the unit's modules, its dependencies' models | import lines |
| `LEAN-4` | no `axiom`, `sorry`, `admit`, `opaque`, `partial`, `prelude`, native evaluation, or `set_option` but limits, auto-implicit, linter and `pp` | a scan of the code, comments and strings blanked |
| `LEAN-5` | no code run during elaboration: `#eval`, `run_cmd`, `macro`, `syntax`, `elab`, `initialize`, `native_decide`, `implemented_by`, `extern`, `unsafe`, ..., or an import LEAN-3 refuses | a scan of the **raw** text, comments and strings included; a unit with one is not run |
| `LEAN-6` | no notation, no instance priority or attribute, no local or scoped instance | a scan of the code |
| `LEAN-7` | `-- check:` above `def <Name> : Prop`, `-- without:` beside it, `-- proves:` above a theorem whose type is a statement's name, with the same IDs | the comment blocks and declarations |
| `LEAN-8` | traceability in both directions, with `checked-only` | `-- req:`, `-- req-none:`, `-- check:` and `checked-only` |
| `LEAN-9` | restrictions signed off; `-- without:` names restrictions | `restrictions` against the standing decision records |

**Which is scanned and which is audited.** The authority on what a proof
rests on is Lean: the axiom audit and the kernel replay. `sorry`, `admit`,
a declared `axiom`, `native_decide` and `decide +native` all show there as a
non-standard axiom, and `set_option debug.skipKernelTC` as a declaration the
replay rejects. The LEAN-4 scan exists for a clear, early message (and for
the words Lean would accept silently: `opaque`, `partial`, `prelude`).
LEAN-5 is different: it is the only defence against code that runs while
Lean elaborates the unit (an `#eval` can write files, including the
compiled statements the audit reads), so it reads the raw text, where no
lexer trick can hide a word, and refuses to run the unit. A comment that
uses one of its words (`macro`, `syntax`, ...) is refused too; reword it.
LEAN-6 keeps a statement meaning what it reads as: new notation, or an
instance that takes precedence, could make `a < b` in a statement mean
something else. An *orphan* instance (a new instance of a library class for
a library type, such as `Add Nat`) is not scanned for; it is the model
adversary's to find.

## Roles and briefs

This target **replaces** three general roles with its own briefs in
`targets/lean/briefs/`, each keeping the same blindness, adds a role, and
adds an **addendum** to three others:

| General role | This target's brief | Does |
|---|---|---|
| implementer (`implementer.md`, and `selective-code.md` narrowed) | **model author** (`model-author.md`) | writes the model `gen/<id>/*.lean` from the spec alone; never reads `check/` or `proofs/` |
| check writer (`check-writer.md`, and `selective-checks.md` narrowed) | **statement writer** (`statement-writer.md`) | writes the statements in `gen/<id>/check/` from the spec alone, a reachability statement for each scenario the node says is reachable, and the broader failure of each restriction; reads the model only as far as the Contract fixes it |
| — | **proof writer** (`proof-writer.md`) | writes `gen/<id>/proofs/`, reading everything; never weakens a statement or adds an axiom; reports honestly what is unproved |
| code adversary and check adversary (`adversary-code.md`, `adversary-checks.md`) | **model adversary** (`adversary-model.md`) | attacks the statements and the model: weak or vacuous statements, missing reachability, a transition relation empty or too strong, unlisted restrictions |
| coordinator (`coordinator.md`) | addendum `coordinator.md` | which steps differ, and which briefs to spawn |
| spec author (`spec-author.md`) | addendum `spec-author.md` | what a node for a proved model states |
| spec reviser (`spec-reviser.md`) | addendum `spec-reviser.md` | the Contract form, `checked-only` and `restrictions` kept true |

The other general briefs apply as written. The coordinator fills in
`<target-dir>`, the absolute path of this directory, in every brief of this
target.

**Full generation.** Step 2 is the model author and the statement writer,
in parallel and blind to each other, then the proof writer, who reads both.
A statement that will not be proved is adjudicated from the spec like any
failing check: the statement misreads the node, the model deviates from it,
or the guarantee is false of the system as specified (a hole, with the
counterexample). There is no `compare`. Step 3 is the model adversary.

**Changing a requirement.** The tiers are the same. A changed guarantee
changes a statement: the old proof of it no longer elaborates against the
new statement, so that statement is not proved on the old code (an
assertion failure, the red-first evidence) while the statements of the
other proof files stay proved; the proof writer's new proof is the patch,
and `lock --selective` takes it. A changed rule changes the model, which is
implementation: the new statements run against the old model may still be
proved (nothing captured), and once the model changes, proofs that relied
on the old rule may no longer elaborate. Such a change is usually a full
regeneration of the model and the proofs.

## Commands

`fetch-lean` and `prove-lean` are commands this target adds to the tool:
they exist only in a project whose `spec/config.json` names the target.

| Command | Does |
|---|---|
| `fetch-lean` | download the pinned Lean release (4.37.0, Linux x86_64, verified by sha256) and unpack it into `.tools/`; nothing to do when it is there; nothing unpacked when the hash does not match |
| `prove-lean <id> [<file>...]` | elaborate the unit, or the named files and what they import, in a temporary directory, and print Lean's messages in full; for the whole unit, then the kernel replay, each statement's outcome and the restrictions. Writes nothing in `gen/` or `spec/`. The proof writer's iteration command; the model author runs it on the model files alone |
| `check` (for a `lean` unit) | the LEAN-n findings, then the run: each statement with its outcome, theorem, axioms and source text, and the restrictions |

Package scripts for them, beside the protocol's:

```json
"spec:fetch-lean": "node workflow/tools/specgraph.ts --root . fetch-lean",
"spec:prove-lean": "node workflow/tools/specgraph.ts --root . prove-lean"
```

## Status

What the tool enforces for `lean` units, besides the protocol's list
(`workflow/README.md`, "Status"):

- graph validity of `target`, `models`, `checked-only` and `restrictions`,
  the module root, the dependency rule, and the `lean` settings;
- `LEAN-1` to `LEAN-9`, and the run: every file elaborates, each statement
  is proved by a theorem of exactly its type on the standard axioms only,
  and the kernel replay accepts the unit;
- process hygiene: every Lean process runs in a process group of its own,
  killed when it ends or times out, in a temporary directory outside the
  project;
- **fetch-lean**: the pinned toolchain, by URL and sha256.

What is convention, not enforced:

- that the model author never read the statements, and the statement
  writer read the model only as far as the Contract fixes it;
- that a statement says what its requirement means, with no hypothesis the
  requirement lacks (the model adversary's review; the source text is in
  every report);
- that the model's transition relation is no narrower than the rules, and
  no wider;
- that a model is right about the code it `models` (nothing compares the
  two: they agree through the spec);
- that the restrictions listed are all of them.

## This directory

```
target.ts       the module spec/config.json names: its default export is the factory of
                workflow/tools/target-api.ts; it adds fetch-lean and prove-lean
lean.ts         layout, the lexer, node keys, settings, citations, the LEAN-n checks, restrictions
run.ts          running Lean: the build, the audit, the kernel replay, outcomes, prove-lean
tools.ts        the toolchain: the pin, fetch-lean, finding the toolchain to run
setup.ts        init and doctor
host.ts         the services the core lends the target
check/          the target's own tests
```

Its tests: `npm test` in `targets/lean/` (`node --test "check/**/*.test.ts"`),
with `workflow/` beside it. The tests that need Lean look for a toolchain in
`SPECGRAPH_LEAN_TOOLCHAIN` (a toolchain directory), or one `fetch-lean`
unpacked into `<tmpdir>/specgraph-lean-tools-cache/.tools/`, and are skipped
with a message without one (the download is too large for a test run).

## Limits

- **Proofs are about the model.** No comparison with code, no in-place
  units (a `lean` node with `code:` is a graph error), no `mutate` and no
  `compare` (both refuse a `lean` unit: there are no mutants of a model or
  generations to compare yet), so a selective lock rests on red-first, the
  full check and the narrow adversarial pass.
- **No bounded testing and no counterexample search.** A false guarantee
  shows up only as a proof that will not go through. A project that wants
  counterexamples pairs a `lean` unit with a `tla` unit of the same
  behaviour, linked through the spec: TLC finds the small counterexample, and
  the proof covers every size.
- **No libraries beyond Lean's own.** Units import `Init` and `Std` only;
  Mathlib and other packages are not available (the download is large and
  its cache host is often unreachable). A project that needs one would add
  it as a fetched, pinned dependency of the toolchain (its compiled modules
  on `LEAN_PATH`), allow its root in LEAN-3 and LEAN-5, and add its axioms,
  if any, to what the audit accepts; the target does not do this yet.
- **The scan is lexical.** LEAN-5 refuses words in comments too; LEAN-4 and
  LEAN-6 read code through an approximate lexer (an interpolated string
  that nests a string can fool it), which matters only for their early
  messages: Lean's audit and the kernel replay decide the outcome.
- **One toolchain.** The pinned download is Linux x86_64; elsewhere, the
  `toolchain` setting. A proof is checked by the toolchain it runs with: a
  newer Lean may break a proof (its tactics change), never make a false one
  pass.
