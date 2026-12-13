# The `tla` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

This is a reference target for the spec-graph protocol in
`workflow/README.md`: a unit of target `tla` is a TLA+ model of behaviour,
generated from its node like any unit and checked exhaustively by the TLC
model checker within the bounds its configurations set. It names no
particular project. With it, one spec graph drives code (units of another
target) and a model of the same behaviour, linked only through the spec.
Everything the protocol leaves to "the unit's target" is stated here: the
layout of a unit, citation forms, how checks run and what their outcomes
mean, the evidence it keeps (counterexample traces and their diagrams), its
constraint, its node keys, the briefs it replaces, its commands and its
limits. Setting it up in a project is `targets/tla/ADOPTING.md`. What a
target is in general: `workflow/WRITING-TARGETS.md`.

A project uses the target by naming it in `spec/config.json` under
`"targets"`. A node chooses it with `target: tla`, or by omitting `target:`
in a project whose `"defaultTarget"` is `tla`.

## What a model checks, and what it does not

Some behaviour is pinned better by a model than by tests: concurrency,
message ordering, protocols with several parties. A `tla` unit is checked
exhaustively by TLC — **within the bounds its configurations set, and only
there**. A passing check means that TLC found no counterexample among the
states those bounds allow; it says nothing about larger instances. Every
report states the bounds.

## Project files and tools

A project with `tla` units also needs a Java runtime (11 or later) and runs
`fetch-tools` once, which downloads the pinned TLA+ tools into `.tools/`
(not committed). Without them, `check` and `lock` of a `tla` unit fail with a
message naming `fetch-tools`, and units of other targets are unaffected. It
needs no npm package at run time.

```
spec/config.json        "targets": { "tla": "<path of targets/tla/target.ts, relative to the spec root>" }
.tools/                 not committed: the pinned TLA+ tools, written by fetch-tools
```

**Configuration.** `fetch-tools` downloads the pinned `tla2tools.jar`
(release v1.7.4, TLC 2.19, checked by its sha256) into
`.tools/tla2tools-v1.7.4.jar`. A project may override, in `spec/config.json`
under `"tla"`: `jar` (a path, relative to the project root), `java` (the
executable), `javaOptions` (default `["-XX:+UseParallelGC"]`), `workers`
(TLC `-workers`, default 1), `jobs` (how many TLC or SANY processes run at
once) and `timeoutSeconds` (per TLC run, default 600). An unknown key or a
bad value is a graph error.

## Layout of a unit

```
gen/<id>/<Module>.tla           the model: constants, variables, Init, Next, the actions
gen/<id>/check/<Props>.tla      property modules: EXTEND or INSTANCE the model, define the properties
gen/<id>/check/<Props>[.<variant>].cfg
                                TLC configurations: constants, SPECIFICATION (or INIT and NEXT),
                                the INVARIANTs and PROPERTYs to check; each runs module <Props>,
                                the cfg's name up to its first dot
gen/<id>/traces/<cfg>.<Property>.json and .svg
                                written by the tool: every counterexample TLC found, and its diagram
```

The implementation is the model, `*.tla` outside `check/`; the checks are
`check/*.tla` and `check/*.cfg`. The unit has the protocol's `lock.json`,
`redfirst.json` and `recheck.json`, and `traces/` (this target's evidence
directory) instead of `mutation.json` and `compare.json`.

## Node keys and contract

A `tla` node may also say:

- `models: [<unit>...]`: the units of another target whose behaviour the
  model abstracts; informational, shown by `status` ("modelled by …") and
  `trace`;
- `checked-only: [<REQ-ID>...]`: the guarantees its checks verify and the
  model does not cite;
- `diagram: { history: <variable>, processes: [<p>...], flowFromLabel: "<regex>" }`:
  the history variable diagrams are drawn from (default `history`), the order
  of the lifelines, and a quoted regular expression with exactly one capture
  group that takes a history record's flow from its label, checked when the
  graph loads ("Diagrams").

These keys on a node of another target are graph errors. A `tla` unit depends
on `tla` units only, and no unit of another target depends on a `tla` unit:
code and a model of it are linked through the spec, never through each other.

Its `## Contract` is prose (with a ```` ```tla ```` block if useful) and
needs no declarations block of another target. It must fix the model's
interface, because the **blind split** works as for code: the model author
writes the model from the node; the property writer writes the property
modules and the cfgs from the node alone, without reading the model. So the
Contract names the module, the constants with their types, the variables
with their types or shapes, and every operator and action a property may name
(`Spec`, `Init`, `Next`, the actions, helper predicates). Its requirements
are of two kinds. **Rules** say what the model does (what an action may do,
when it is enabled); the model cites them with `\* req:`. **Guarantees** say
what must hold of every behaviour (an order is kept, a value never exceeds
another); the node lists them in `checked-only`, the model does not cite them
(a guarantee built into the model's guards would be checked against itself),
and the checks verify them. The node also names the scenarios that must be
**reachable** (a reordering, a retry), each witnessed by a cfg that expects a
counterexample, and the **bounds** under which every check and witness is
meaningful. This section is the spec author's checklist for such a node.

## Citations

Traceability uses TLA+ comments:

- `\* req: <ID>, <ID>` on a definition of the model (the line above it, or at
  its end); `\* req-none: <ID> — <why>` in the model for a rule that needs no
  definition of its own;
- every property a cfg names is a definition in `check/` whose comment line
  right above it is `\* check: <ID>, <ID>`, the IDs it verifies;
- every requirement of the node is cited by the model or listed in
  `checked-only`; a checked-only requirement is cited by at least one check,
  and never by the model.

## Checks

Each property a cfg names is one check, named `<cfg>: <Property>` (in an
illustrative model of a channel, `ChanProps.reorder: InOrder`), citing the
IDs of its `\* check:` line. A cfg's comment lines may say:

```
\* bound: N = 3 messages, 2 processes     required: the bounds, echoed in every report
\* expect: violation <Property>           TLC is expected to find a counterexample to <Property>
\* expect: deadlock                       TLC is expected to reach a deadlock
\* check: <ID>, <ID>                      the IDs the cfg's deadlock check verifies
```

An expected violation is a **reachability witness**: it passes if and only if
TLC finds the counterexample (the state the property denies is reachable),
and fails if TLC finds none. Deadlock is checked only when the cfg asks for
it, with `\* expect: deadlock` (passes if and only if one is reached) or
`CHECK_DEADLOCK TRUE` (fails if one is reached); otherwise the tool runs TLC
with deadlock checking off, unlike TLC's own default, since a bounded model
that stops at its bound deadlocks by design. Either way the cfg has a check
named `<cfg>: deadlock`.

**Running.** SANY parses every module of the unit first; a module that does
not parse makes the checks that need it errored, as a check file that does
not load would. Then TLC runs each cfg, each run in a process group of its
own, killed whole on exit or timeout, in a temporary directory outside the
project (with the unit's modules and the models of the units it depends on),
with `-workers 1` by default so that the counterexamples found are the same
from run to run. TLC stops at the first violation, so a violated property is
settled and the cfg runs again without it until every property is settled;
when TLC refutes a temporal property without saying which, those properties
run one at a time. Each check comes out as:

| Outcome | When | Counts as |
|---|---|---|
| pass | the property holds within the bound; or an expected violation or deadlock was found | — |
| violated | a counterexample to a property that should hold, an unexpected deadlock, or an expected violation or deadlock that TLC did not find | an assertion failure |
| errored | a module does not parse, TLC reports an error (an undefined name, an evaluation error), TLC timed out, Java could not run | errored |

`check` lists each cfg with its bound and each property with its outcome,
states found, distinct states, depth and wall time, and the trace it saved;
it writes `traces/`.

## Evidence: traces

Every counterexample TLC finds, expected or not, is saved as
`traces/<cfg>.<Property>.json` (`<cfg>.deadlock.json` for a deadlock): an
array of states, each `{ "action": <the action that led to it, or null for
the initial state>, "vars": { <variable>: <value> } }`. Values are TLC's,
as JSON: integers and strings as themselves, `TRUE`/`FALSE` as booleans,
model values as strings, sequences and tuples as arrays, records and
functions as objects (a function's keys: strings and model values as
themselves, integers in decimal, anything else as its JSON), sets as
`{ "$set": [<elements, sorted>] }`. A behaviour that loops (a temporal
counterexample) ends with an element that repeats the state it returns to
and carries `"backTo": <its index>`. Next to each trace whose last state has
the node's history variable, the tool draws `traces/<cfg>.<Property>.svg`, a
space-time diagram. `traces/` is written by every run of the checks (stale
files are removed), is excluded from the lock's hashes and from hand-edit
detection, and is committed: it is the evidence a reviewer and the owner
read. A finding of the model adversary is a hole like any other, with the
cfg that shows it as evidence.

## Diagrams

By convention the node's Contract requires the model to keep a history
variable (`history` unless the node's `diagram:` names another): a sequence
of records `[type |-> "send" | "deliver" | "local", proc |-> <process>,
peer |-> <process> (optional), msg |-> <id>, label |-> <string>]`, appended to
by every action that sends, delivers or does something worth showing. A send
and a deliver with the same `msg` are one message. `diagram <id>` renders
traces (all of the unit's, or the ones named) as SVG: a lifeline per process
(in the order `diagram: { processes: [...] }` gives, then in order of
appearance), time running downward with one row per history event and, on
every row, the step and action that produced it in the margin, an arrow per
message from its send to its delivery (crossing arrows are reorderings),
labels near the sending end of each arrow (on a halo, moved up or down a
little where that keeps them off other labels and arrows), local events as
dots, a message still in flight at the end dashed, and a message overtaken by
a later one on the same sender-receiver pair in a colour of its own. The
title names the unit, the cfg and the property (and whether the
counterexample was expected); the bound is under it. The canvas is as wide
as the lifelines need: the title, the bound and the legend wrap to it. The
SVG is self-contained and deterministic, and readable on light and dark
backgrounds.

*Flows.* A reordering that matters end to end can involve messages on
different channels (one through an intermediary, one direct), which the
per-channel colour cannot show. A record may also carry `flow |-> <string>` (the
application-level stream it belongs to, one client's requests say), `seq |-> <integer>`
(its position in the flow) and, on a local event, `final |-> TRUE` (the
flow's delivery to its consumer). When the model does not emit `flow`, the
node's `diagram: { flowFromLabel: "<regex>" }` takes it from the label: the
regex's one capture group is the flow (a record that does not match has
none). The arrows and local events of a flow share a colour from a fixed
colour-blind-safe palette, with a legend entry per flow; messages and local
events outside every flow are drawn in grey, and an arrow of a flow that is
overtaken on its channel says so in its label. A flow's deliveries at a
process are its `deliver` records there, or its final local events there if
it has any. Each event's position in its flow is its `seq`; or, for a
delivery, its message's; or the order in which its label was first sent in
the flow (a relayed message keeps its label). A delivery whose position is
below that of an earlier delivery of the same flow at the same process is
out of order: both are ringed, joined by a bracket, and marked "delivered out
of order". With no flow anywhere the diagram is drawn as above.

## Constraint

The library is `targets/tla/constraints/tla.md` (`targets: [tla]`), with
`TLA-1` to `TLA-7`. `TLA-7` is this target's traceability; the protocol's
`traceability` constraint names no `targets` and so applies to the default
target only. A project's own constraint applies to `tla` units when its
`targets:` says `[tla]`, or `[ts, tla]` for both reference targets. What the
tool mechanises, by ID:

| ID | Requires | Mechanised by |
|---|---|---|
| `TLA-1` | only the model, `check/*.tla`, `check/*.cfg` and `traces/`; `MODULE` names equal file names, unique | unit layout and `MODULE` names |
| `TLA-2` | the model does not depend on its checks | model modules versus `check/`: imports, `\* check:` comments, properties named in cfgs |
| `TLA-3` | every cfg runs a property module, a `SPECIFICATION` or `INIT`+`NEXT`, at least one property; consistent expectations | cfg `SPECIFICATION` / `INIT`+`NEXT`, properties, expectations |
| `TLA-4` | every cfg states its bounds | cfg `\* bound:` lines |
| `TLA-5` | no side effects or run-time assertions in the model | a scan of the model for `Print`, `PrintT`, `Assert`, `TLCSet` |
| `TLA-6` | EXTENDS and INSTANCE only standard modules, the unit's and its dependencies' models, and, from `check/`, the unit's property modules | EXTENDS and INSTANCE targets |
| `TLA-7` | traceability in both directions, with `checked-only` | `\* req:`, `\* req-none:`, `\* check:` and `checked-only` |

## Roles and briefs

This target **replaces** three general roles with its own briefs in
`targets/tla/briefs/`, each keeping the same blindness, and adds an
**addendum** to four others:

| General role | This target's brief | Does |
|---|---|---|
| implementer (`implementer.md`, and `selective-code.md` narrowed) | **model author** (`model-author.md`) | writes the model `gen/<id>/*.tla` from the spec alone; never reads the property modules or cfgs |
| check writer (`check-writer.md`, and `selective-checks.md` narrowed) | **property writer** (`property-writer.md`) | writes the property modules and TLC configurations in `gen/<id>/check/` from the spec alone, with a bound for each and a reachability witness for each scenario the node says is reachable; reads the model only as far as the node's `## Contract` fixes it (it names the model's constants, variables and operators and runs it through the tool) |
| code adversary and check adversary (`adversary-code.md`, `adversary-checks.md`) | **model adversary** (`adversary-model.md`) | attacks the model and its properties: vacuity, reachability witnesses, bounds, and guards stronger than the rules |
| coordinator (`coordinator.md`) | addendum `coordinator.md` | which steps differ for a model, and which briefs to spawn |
| spec author (`spec-author.md`) | addendum `spec-author.md` | what a node for a model states |
| spec reviser (`spec-reviser.md`) | addendum `spec-reviser.md` | the Contract form of a model node, and `checked-only` kept true |
| port adversary tests (`port-tests.md`) | addendum `port-tests.md` | ports a finding, a missing witness say, as a cfg in `check/`, not a test file |

The other general briefs apply as written; `adjudication-review.md` has no
addendum. The coordinator fills in
`<target-dir>`, the absolute path of this directory, in every brief of this
target.

**Full generation.** Step 2 is the model author and the property writer, in
parallel and blind to each other, the property writer reading the model only
as far as the node's Contract fixes it; a disagreement (a property violated,
a witness not found, a name the property modules use that the model lacks) is
adjudicated from the spec in the same way; there is no `compare`. Step 3 is
the model adversary. Its findings are holes like any other, with the cfg that
shows them as evidence. The model author narrowed to the changed IDs writes
the model of a blind reimplementation or of a selective patch; the property
writer narrowed to the changed IDs is step 2 of "Changing a requirement".

**Changing a requirement.** The tiers are the same, with two differences
while `mutate` and `compare` do not support models: a selective patch skips
step 6 (the lock says so), and its narrow adversarial pass is the model
adversary's, aimed at the changed requirements; a blind reimplementation or
a full regeneration has no comparison with the old generation, so the full
adversarial review carries that weight.

## What the target does not do yet

In-place units (`workflow/README.md`, "Behaviour node format"): the target
has no in-place capability, so a `tla` node with `code:` is a graph error
naming the target; a model is generated into `gen/<id>/`.

`mutate` and `compare` refuse a `tla` unit (exit 2): the target offers
neither mutation nor comparison, nor a tree to run checks in a copy. So
`lock` does not warn about missing mutation or comparison evidence for it,
and `lock --selective` of a `tla` unit rests on the red-first evidence, the
full check and the narrow adversarial pass, without the mutation of the
changed lines (it says so before writing the lock).

Planned: **mutation testing of models**. The mutants of a model would weaken
a guard, drop a conjunct of an action or of `Init`, or widen a set a variable
ranges over, and each should make some property be violated; a mutant every
property survives is a property gap, classified like a surviving code mutant.
Until then the model adversary's review carries that judgment, and
`lock --selective` of a `tla` unit has no mutation gate.

## Commands

`fetch-tools` and `diagram` are commands this target adds to the tool: they
exist only in a project whose `spec/config.json` names the target (elsewhere
the tool answers `unknown command`), and `npm run spec -- -h` lists them
there.

| Command | Does |
|---|---|
| `fetch-tools` | download the pinned TLA+ tools (`tla2tools.jar` v1.7.4, verified by sha256) into `.tools/`; nothing to do when they are there; nothing written when the hash does not match |
| `diagram <id> [<trace.json>...] [--out <dir>]` | render a `tla` unit's counterexample traces (default: all of `gen/<id>/traces/`) as SVG space-time diagrams, next to each trace or into `<dir>` |
| `check` (for a `tla` unit) | SANY and TLC; each cfg with its bound and each property with its outcome, states, distinct states, depth and wall time; writes `traces/` |

Package scripts for them, beside the protocol's:

```json
"spec:fetch-tools": "node workflow/tools/specgraph.ts --root . fetch-tools",
"spec:diagram":  "node workflow/tools/specgraph.ts --root . diagram"
```

## Status

What the tool enforces for `tla` units, besides the protocol's list
(`workflow/README.md`, "Status"):

- graph validity of `target`, `models`, `checked-only` and `diagram` values,
  the dependency rule above, and the `tla` settings of `spec/config.json`;
- `TLA-1` to `TLA-7` (layout and module names, a model independent of its
  checks, what each cfg runs, the stated bound, no side effects in the model,
  imports, traceability in both directions with `checked-only`), plus SANY
  and TLC, each property's outcome, expected violations and deadlocks, and the
  traces and diagrams;
- process hygiene: every TLC or SANY run runs in a process group of its own,
  killed when the run ends or times out, and TLC runs in temporary
  directories outside the project;
- **fetch-tools**: the pinned TLA+ tools, by URL and sha256.

What is convention, not enforced:

- that the model author never read the properties and the property writer
  read the model only as far as the Contract fixes it, and that a model
  author runs `check --no-tests`;
- that the bounds are large enough for the scenarios the node names, and that
  the properties are not vacuous (the model adversary's review; the tool
  checks that every bound is stated and every expected witness is found);
- that the model's guards are no stronger than the rules;
- that a model is right about the code it `models` (nothing compares the two:
  they agree through the spec).

## This directory

The target's code is here, beside its documents; the tool's core loads it
from the path `spec/config.json` gives and imports nothing else of it.

```
target.ts       the module spec/config.json names: its default export is the factory
                of workflow/tools/target-api.ts, and it adds fetch-tools and diagram
tla.ts          the target: layout, citations, TLA-n checks, SANY and TLC runs, traces
spacetime.ts    the space-time diagrams
host.ts         the services the core lends the target
check/          the target's own tests
```

Its tests: `npm test` in `targets/tla/` (`node --test "check/**/*.test.ts"`),
with `workflow/` and `targets/ts/` beside it (`../../workflow/`, `../ts/`:
its fixtures are graphs of both targets, so they also need `typescript` and
`@types/node` at the repository root), and Java for the TLC tests, which
are skipped with a message without it.

## Limits

- Results hold within the stated bounds only.
- No mutation testing of models and no comparison of generations (above).
- The tools need Java and the pinned jar; a project without them can still
  check and lock its units of other targets.
