# The `tla` target

*About this document: it is written for the agents, and the people directing them, who use the spec-graph method. Its instructions are the method's own, addressed to a reader who has chosen to follow it; it is published with the method, not inserted into other content.*

This is a reference target for the spec-graph protocol in
`workflow/README.md`: a unit of target `tla` is a TLA+ model of behaviour,
generated from its node like any unit and checked exhaustively by the TLC
model checker within the bounds its configurations set; a guarantee the node
lists in `proved` is also proved, for all values of the model's constants,
with the TLA+ proof system (TLAPS, executable `tlapm`). It names no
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
report states the bounds. A **proof** ("Proofs", below) covers what the
bounds leave out, for the guarantees the node lists in `proved`.

## Project files and tools

A project with `tla` units also needs a Java runtime (11 or later) and runs
`fetch-tools` once, which downloads the pinned TLA+ tools into `.tools/`
(not committed); when a node lists guarantees in `proved`, it also installs
the proof system there ("Proofs"). Without them, `check` and `lock` of a `tla` unit fail with a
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
once, TLC and tlapm alike) and `timeoutSeconds` (per TLC run, default 600);
for proofs, `tlapmSha256` (the sha256 of the tlapm archive the project
accepts; default: the tool's default for the pre-release address, which goes
stale whenever upstream republishes), `tlapmUrl` (the `https://` address
`fetch-tools` downloads that archive from, a `.tar.gz` whose top directory
is `tlapm/`; it needs `tlapmSha256`, a graph error without it), `tlapm` (the
path, relative to the project root, of a `tlapm` executable the project
installed itself; it wins over both: nothing is fetched; see **The prover**
below), `proverThreads` (tlapm `--threads` per proof
module, default 1), `proofTimeoutSeconds` (per proof module, default 3600)
and `proofStretch` (tlapm `--stretch`, a number > 0 that multiplies every
backend's time limit, default 1). An unknown key or a bad value is a graph
error.

## Layout of a unit

```
gen/<id>/<Module>.tla           the model: constants, variables, Init, Next, the actions
gen/<id>/check/<Props>.tla      property modules: EXTEND or INSTANCE the model, define the properties
gen/<id>/check/<Props>[.<variant>].cfg
                                TLC configurations: constants, SPECIFICATION (or INIT and NEXT),
                                the INVARIANTs and PROPERTYs to check; each runs module <Props>,
                                the cfg's name up to its first dot
gen/<id>/proofs/<Module>.tla
                                proof modules (only with proofs): theorems about the properties,
                                checked by tlapm
gen/<id>/traces/<cfg>.<Property>.json and .svg
                                written by the tool: every counterexample TLC found, and its diagram
```

The implementation is the model, `*.tla` at the top level, and the proof
modules, `proofs/*.tla`; the checks are `check/*.tla` and `check/*.cfg`.
Proof modules are on the implementation side for the tool's core (which
reads everything outside `check/` as implementation): when a proved
guarantee changes, the property writer changes its property, red-first
captures the failing checks (TLC's and the proof's), and the model author
and the proof writer patch the model and the proofs, so a selective lock
works as for code. The model never depends on the proofs, and its `\* req:`
citations are the only ones that count for its rules. The unit has the protocol's `lock.json`,
`redfirst.json` and `recheck.json`, and `traces/` (this target's evidence
directory) instead of `mutation.json` and `compare.json`.

## Node keys and contract

A `tla` node may also say:

- `models: [<unit>...]`: the units of another target whose behaviour the
  model abstracts; informational, shown by `status` ("modelled by …") and
  `trace`;
- `checked-only: [<REQ-ID>...]`: the guarantees its checks verify and the
  model does not cite;
- `proved: [<REQ-ID>...]`: the guarantees that must also be proved, not
  only model-checked; each is in `checked-only` (so each keeps a bounded TLC
  check), shown by `status` ("proves …"), `status --json` and `trace`
  ("Proofs");
- `restrictions: [<REQ-ID>...]`: the requirements of the node that narrow
  where its `proved` guarantees hold, each signed off in a decision record;
  only with `proved` ("Restrictions and sign-off");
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
  and never by the model;
- `\* proves: <ID>, <ID>` on the comment line directly above
  `THEOREM <Name> ==` (or `LEMMA`, `PROPOSITION`, `COROLLARY`) in a proof
  module: the guarantees the theorem proves; a theorem without it is a
  lemma;
- `\* without: <ID>, <ID>` in a cfg that expects a violation: the
  restrictions its run does not keep (its counterexample is their broader
  failure).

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

## Proofs

TLC says "no counterexample within these bounds". A proof says more: the
theorem holds **for all values of the constants that satisfy the model's
assumptions** (its module-level `ASSUME`s). The target checks proofs with the
TLA+ proof system, TLAPS: its proof manager `tlapm` splits a proof into
obligations and hands each to its backends (SMT, Zenon, LS4 for temporal
steps, Isabelle). A node lists the guarantees to prove in `proved`; TLC keeps
checking the same property at small sizes, where it finds counterexamples
fast, and the theorem names that very property.

**What it trusts.** tlapm and its backends are trusted, and so are the
theorems of the standard library it ships (`TLAPS`, `NaturalsInduction`,
`SequenceTheorems`, `FiniteSetTheorems`, ...); the tool does not re-check
proofs in Isabelle (`tlapm -C`). In practice the scope is **safety**: an
invariant `Spec => []P`, by the inductive-invariant pattern (`Init => Inv`,
`Inv /\ [Next]_vars => Inv'`, `Inv => P`, then `PTL`). Liveness proofs are
possible but much harder, and stay with TLC's bounded checks unless the node
says otherwise. Proof search runs under time limits: a slow or loaded
machine can fail a proof that a fast one finds; `proofStretch` multiplies
the limits. tlapm does not support `RECURSIVE` operators: a model whose
guarantees are to be proved uses recursive functions (`f[n \in Nat] == ...`)
or other definitions instead (`TLA-8`).

**Layout and citations.** Proof modules are `proofs/<Module>.tla`
(`MODULE` name = file name). They EXTEND the unit's model, its property
modules, its other proof modules, its dependencies' models, and the standard
and proof-library modules tlapm ships; they use no `INSTANCE` (an instance
`WITH` substitutions could change what the names in a statement mean). A
theorem that proves a guarantee carries `\* proves: <ID>` on the line right
above `THEOREM <Name> ==`. Auxiliary invariants and lemmas are defined in the
proof module, never in the model or `check/`.

**What is proved is exactly what TLC checks** (`TLA-9`). The statement of a
`\* proves:` theorem is exactly `S => []P` or `S => P` (blanks, and one pair
of parentheses around the whole or around either side, aside), with `S` and
`P` names: some cfg that is not a reachability witness for `P` has
`SPECIFICATION S` and lists `P` as an `INVARIANT` (stated `S => []P`) or as a
`PROPERTY` (stated `S => P`), and `P`'s `\* check:` line cites every ID the
theorem proves. No `ASSUME ... PROVE`, no extra hypothesis or conjunct, no
other operator. A cfg with `INIT` and `NEXT` cannot back a proved guarantee.
`S` and `P` are the unit's own: no proof module defines or declares either
name, and the proof module reaches their modules through EXTENDS. So the
proof writer cannot change what is proved: a hypothesis or restriction of a
guarantee is written by the property writer into the definition of `P` in
`check/` (`SmallWhenLimited == Max <= 5 => Small`, say), or into `S`, and
`check` prints both definitions in full under the statement. Lemmas
(theorems without `\* proves:`) are free-form, and are proved like the rest.

**Only the proof modules are proved; everything else is trusted, so it holds
no theorem** (`TLA-8`). tlapm takes a theorem of a module that a proof
module extends as a fact, without proving it. So in a unit with proofs, no
`THEOREM`, `LEMMA`, `PROPOSITION` or `COROLLARY` appears in a module a proof
module reaches outside `proofs/`: the model, the property modules, the
dependencies' models. The standard and proof-library modules tlapm ships
stay trusted. A unit's module (or a dependency's) may not take the name of
one of them (`Naturals`, `TLAPS`, `NaturalsInduction`, ...): tlapm reads a
module file in the working directory in place of its own library module of
the same name, even with `--prefer-stdlib` for the proof library.

**Checks.** Each `\* proves:` theorem is one check, `proof <Module>: <Theorem>`,
citing its IDs; for the core it sits at the definition of `P` in `check/`
(and the proof module's `\* proves:` line is an implementation citation of
the IDs, which `trace` and `plan` show). Every proof module is proved on its own, from scratch (no
fingerprint cache), in the same temporary directory as the TLC runs, each
tlapm run in a process group of its own, killed whole on exit or timeout, at
most `jobs` at once; tlapm does not prove the theorems of a module that
another EXTENDS, so the tool runs each module. Outcomes:

| Outcome | When | Counts as |
|---|---|---|
| pass | tlapm proved every obligation of the theorem, the theorem has no missing or omitted step, every other theorem of the unit's proof modules is proved too, and the unit has no `TLA-8` or `TLA-9` finding (a proof those rules do not let count fails, "proved by tlapm, but not counted") | — |
| violated | an obligation failed, a step is missing or `OMITTED`, or another theorem (a lemma) of the unit's proof modules is not proved: which lemmas a theorem uses is not tracked, so this is deliberately conservative, and the message names the lemma | an assertion failure |
| errored | a module does not parse, tlapm crashed or timed out, or the prover is not installed (the message names `fetch-tools`) | errored |

An obligation is tried by several backends in turn; it counts as proved when
one of them proves it. `check` prints, under `proofs`, the tlapm version,
the model's module-level assumptions (or "none"), and for each proof check
its outcome, its obligations proved, trivial and failed, the wall time of
its module's run, the restrictions it holds under, its statement with the
definitions of `S` and `P` in full (file, line, source), and every
failed obligation in full (location, backends and why, the obligation text).
The run's message names the tlapm version beside TLC's
(`...; TLC 2.19; tlapm e82eb09`: what the installed `tlapm --version`
prints, never a constant of the tool), which is where the unit's records
keep the runners' versions. A unit with no `proofs/` and no `proved` is checked
exactly as before and needs no prover.

**Proving while writing.** `prove <id> [<Module>]` runs tlapm on the unit's
proof modules (or one) and prints each theorem's outcome and every failed
obligation in full, for the proof writer's loop. It keeps tlapm's
fingerprint cache under `.tools/tlapm-cache/<id>/` so a rerun is fast
(`--fresh` ignores it); `check` and `lock` never use that cache. It writes
nothing in `gen/` or `spec/`.

**The prover.** `fetch-tools` installs tlapm when some node has a non-empty
`proved`, or with `--prover`. It downloads an archive, checks its sha256
before anything is written, unpacks it with the system's `tar` into
`.tools/tlapm-<the first 12 hex digits of that sha256>/` (about 160 MB) and
removes the builds of other archives there. Which archive is the project's
to say, in `spec/config.json` under `"tla"`; there are three ways:

- **its own copy** (`tlapmUrl` and `tlapmSha256`): an archive the project
  trusts, kept somewhere it controls, and its sha256. This is the durable
  way, and the one to use for checks that must be reproducible later;
- **a hash for the default address** (`tlapmSha256` alone): the archive at
  `https://github.com/tlaplus/tlapm/releases/download/1.6.0-pre/tlapm-1.6.0-pre-x86_64-linux-gnu.tar.gz`,
  accepted only while it has that hash;
- **a tlapm installed by hand** (`tlapm`, the path of its executable): it
  wins over both; nothing is fetched. This is also the way on a platform
  other than Linux x86_64, unless the project's own copy is a build for it.

With none of them, the tool's **default** applies: the default address and
a hash the tool carries (measured on 2026-12-16; its tlapm printed
`e82eb09`). `1.6.0-pre` is a **rolling pre-release**: upstream replaces the
file at that address without notice, so the default, like any hash given
alone for that address, **goes stale whenever upstream republishes**. Then
the download's sha256 differs, `fetch-tools` writes nothing, and it prints
the measured hash and the ways out, in this order: (a) keep a copy of an
archive you trust somewhere you control and set `tlapmUrl` and
`tlapmSha256` (a hash alone will go stale again); (b) to accept the build
now at the default address, once you have decided to trust it, set
`tlapmSha256` to the measured hash; (c) install tlapm yourself and set
`tlapm`. Changing `tlapmSha256` changes the directory the build lives in:
the old build is not used, and `fetch-tools` installs the new one (and
removes the old). `doctor` reports the prover when a node has `proved`: its
path, what its `tlapm --version` prints, and which of the ways (or the
default) names it.

## Restrictions and sign-off

A proof should cover as wide an area as possible. When a guarantee can only
be proved for a narrower set of scenarios (a constant below some size, a
parameter of a given kind), that narrowing is a **restriction**: it is
stated as a requirement of the node, listed in `restrictions`, and signed
off by the owner in a decision record; and its **broader failure** is
committed, where one is known.

- **Sign-off.** Every restriction is in the `affects` of a decision record
  that stands (not superseded or withdrawn); none is a `TLA-10` finding. The
  restriction is signed off when such a record is `decided` (the owner
  ruled); `needs-owner`, `open` or `convention` is awaiting the owner. An
  unsigned restriction never blocks `lock` (the sign-off is the owner's, and
  the work does not stop on it), but it is never silent: `check` and `lock`
  warn, and `status` notes it under the node.
- **Assumptions are restrictions.** In a unit with proofs, every
  module-level `ASSUME` of the model cites, with `\* req:`, a requirement
  listed in `restrictions` (`TLA-10`): an assumption about the constants
  narrows every proof.
- **Broader failure.** A cfg with `\* expect: violation <Property>` and
  `\* without: <ID>` is a run where the restriction does not hold and a
  guarantee is violated; its trace is saved in `traces/` like any other. A
  restriction with no such cfg is not a failure (some have no known broader
  failure), but `check` and `lock` say "no broader failure recorded for
  <ID>: the restriction is not shown to be needed".
- **How to model one.** TLC stops with an error when a module-level `ASSUME`
  is false, so a restriction that has a broader failure to show cannot be an
  `ASSUME`. Keep the model broad, and make the restriction a hypothesis in
  the definition of the property (`SmallWhenLimited == Max <= 5 => Small`,
  written by the property writer in `check/`; the theorem is then
  `Spec => []SmallWhenLimited`), or in `S`, and cite it in the model with
  `\* req-none: <ID> — a restriction of the proofs; the model stays broad`.
  TLC then shows the broad model violating the unrestricted property (the
  `\* without:` cfg), and the proof shows the restricted statement.
  `ASSUME`s are for facts with no broader case to run (a constant is a
  natural number, say).

`check` prints, for a unit with `proved`, a `restrictions` block: each
restriction with the first sentence of its requirement, the decision records
affecting it with their status ("signed off" when `decided`, "awaiting the
owner's sign-off" otherwise), and its broader-failure cfg and trace, or the
"no broader failure recorded" line. Each proof check's line names the
restrictions it holds under: all of the unit's, since which theorem uses
which is not tracked. A guarantee is never reported as proved without its
restrictions and their sign-off state.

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
`TLA-1` to `TLA-10` (`TLA-8` to `TLA-10` concern proofs, and pass trivially
for a unit without them). `TLA-7` is this target's traceability; the protocol's
`traceability` constraint names no `targets` and so applies to the default
target only. A project's own constraint applies to `tla` units when its
`targets:` says `[tla]`, or `[ts, tla]` for both reference targets. What the
tool mechanises, by ID:

| ID | Requires | Mechanised by |
|---|---|---|
| `TLA-1` | only the model, `check/*.tla`, `check/*.cfg`, `proofs/*.tla` and `traces/`; `MODULE` names equal file names, unique | unit layout and `MODULE` names |
| `TLA-2` | the model does not depend on its checks or proofs | model modules versus `check/` and `proofs/`: imports, `\* check:` and `\* proves:` comments, properties named in cfgs |
| `TLA-3` | every cfg runs a property module, a `SPECIFICATION` or `INIT`+`NEXT`, at least one property; consistent expectations | cfg `SPECIFICATION` / `INIT`+`NEXT`, properties, expectations |
| `TLA-4` | every cfg states its bounds | cfg `\* bound:` lines |
| `TLA-5` | no side effects or run-time assertions in the model | a scan of the model for `Print`, `PrintT`, `Assert`, `TLCSet` |
| `TLA-6` | EXTENDS and INSTANCE only standard modules, the unit's and its dependencies' models, and, from `check/`, the unit's property modules; from `proofs/` also its proof modules and the proof library | EXTENDS and INSTANCE targets |
| `TLA-7` | traceability in both directions, with `checked-only` | `\* req:`, `\* req-none:`, `\* check:` and `checked-only` |
| `TLA-8` | proof hygiene, in a unit with proof modules: no module-level `ASSUME`, `ASSUMPTION` or `AXIOM` outside the model; no `OMITTED`; no `RECURSIVE`, and no theorem, in a module a proof module reaches outside `proofs/`; no module named like a standard or proof-library module | a scan of `check/` and `proofs/`, of every module a proof module reaches through EXTENDS and INSTANCE, and of the unit's and its dependencies' module names |
| `TLA-9` | proved traceability: every `proved` ID cited by a `\* proves:` theorem, every cited ID in `proved`, each statement exactly `S => []P` or `S => P` of a cfg, with `S` and `P` the unit's own; no `INSTANCE` in proof modules | `\* proves:` against `proved`; each cited theorem's statement against the cfgs' `SPECIFICATION`, `INVARIANT` and `PROPERTY` lines and `P`'s `\* check:` line; the names proof modules bind; EXTENDS paths |
| `TLA-10` | restrictions: every model `ASSUME` cites a listed restriction; every restriction in a standing decision record; `\* without:` names restrictions, on a cfg that expects a violation | `\* req:` above or beside each module-level `ASSUME`, the decision records' `affects`, cfg `\* without:` lines |

**How `TLA-8` tells a module-level `ASSUME` from `ASSUME ... PROVE`.**
Top-level units start in column 0. A theorem extends from its keyword
(`THEOREM`, `LEMMA`, `PROPOSITION`, `COROLLARY`) to the line before the next
line that starts, in column 0, a definition, a declaration, another theorem,
`ASSUMPTION`, `AXIOM`, `USE`, `HIDE` or the module's end. Inside a theorem,
`ASSUME` and `PROVE` are paired like brackets; an `ASSUME` left without its
`PROVE`, and every `ASSUME` outside a theorem, is module-level, and so is
every `ASSUMPTION` and `AXIOM`. Comments and strings are ignored.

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
| (none: a role of this target) | **proof writer** (`prover.md`) | for a node with `proved`: writes the proof modules `proofs/`, reading the model and the property modules (the prover is the judge, so it is not blind); never narrows a statement on its own authority |

The other general briefs apply as written; `adjudication-review.md` has no
addendum. The model author's and property writer's briefs have a paragraph
for a node with `proved`. The coordinator fills in
`<target-dir>`, the absolute path of this directory, in every brief of this
target.

**Full generation.** Step 2 is the model author and the property writer, in
parallel and blind to each other, the property writer reading the model only
as far as the node's Contract fixes it; a disagreement (a property violated,
a witness not found, a name the property modules use that the model lacks) is
adjudicated from the spec in the same way; there is no `compare`. For a node
with `proved`, the **proof writer** runs next, once the model and properties
are adjudicated and before the model adversary: it writes `proofs/`;
a step it cannot prove is either a finding (TLC shows the invariant false at
a small size: a hole, with the cfg) or reported as unproved, and a proof
that needs a restriction stops there and becomes a hole for the spec
reviser ("Restrictions and sign-off"). Step 3 is the model adversary, which
also attacks the theorem statements and hunts for unlisted restrictions. Its findings are holes like any other, with the cfg that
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

`fetch-tools`, `diagram` and `prove` are commands this target adds to the tool: they
exist only in a project whose `spec/config.json` names the target (elsewhere
the tool answers `unknown command`), and `npm run spec -- -h` lists them
there.

| Command | Does |
|---|---|
| `fetch-tools [--prover]` | download the pinned TLA+ tools (`tla2tools.jar` v1.7.4, verified by sha256) into `.tools/`; nothing to do when they are there; nothing written when the hash does not match. When a node has `proved`, or with `--prover`, also the proof system: the tlapm archive `tla.tlapmUrl` names (else the default pre-release address), verified against `tla.tlapmSha256` (else the tool's default, which goes stale whenever upstream republishes), unpacked with `tar` into `.tools/tlapm-<sha256 prefix>/`; nothing written when the hash does not match, and the message gives the measured hash and the ways out; nothing fetched when `tla.tlapm` names a tlapm |
| `prove <id> [<Module>] [--fresh]` | run tlapm on a unit's proof modules (or one); each theorem's outcome and every failed obligation in full; a fingerprint cache in `.tools/tlapm-cache/<id>/` (`--fresh`: ignore it) that `check` and `lock` never use; writes nothing in `gen/` or `spec/` |
| `diagram <id> [<trace.json>...] [--out <dir>]` | render a `tla` unit's counterexample traces (default: all of `gen/<id>/traces/`) as SVG space-time diagrams, next to each trace or into `<dir>` |
| `check` (for a `tla` unit) | SANY and TLC; each cfg with its bound and each property with its outcome, states, distinct states, depth and wall time; writes `traces/`; then tlapm on every proof module, from scratch: each proof check with its outcome, obligations, time, restrictions and statement, and the `restrictions` block |

Package scripts for them, beside the protocol's:

```json
"spec:fetch-tools": "node workflow/tools/specgraph.ts --root . fetch-tools",
"spec:diagram":  "node workflow/tools/specgraph.ts --root . diagram",
"spec:prove":    "node workflow/tools/specgraph.ts --root . prove"
```

## Status

What the tool enforces for `tla` units, besides the protocol's list
(`workflow/README.md`, "Status"):

- graph validity of `target`, `models`, `checked-only`, `proved`,
  `restrictions` and `diagram` values,
  the dependency rule above, and the `tla` settings of `spec/config.json`;
- `TLA-1` to `TLA-10` (layout and module names, a model independent of its
  checks and proofs, what each cfg runs, the stated bound, no side effects in
  the model, imports, traceability in both directions with `checked-only`,
  proof hygiene, proved traceability, restrictions and their sign-off
  records), plus SANY and TLC, each property's outcome, expected violations
  and deadlocks, the traces and diagrams, and tlapm's verdict on every proof
  module;
- warnings (never refusals) at `check` and `lock`, and `status` notes, for a
  restriction not signed off or with no broader failure recorded;
- process hygiene: every TLC, SANY or tlapm run runs in a process group of
  its own, killed when the run ends or times out, in temporary directories
  outside the project;
- **fetch-tools**: the pinned TLA+ tools, by URL and sha256, and the
  prover, by the archive's sha256 (the project's `tla.tlapmSha256`, else the
  tool's default), never an unverified archive.

What is convention, not enforced:

- that the model author never read the properties and the property writer
  read the model only as far as the Contract fixes it, and that a model
  author runs `check --no-tests`;
- that the bounds are large enough for the scenarios the node names, and that
  the properties are not vacuous (the model adversary's review; the tool
  checks that every bound is stated and every expected witness is found);
- that the model's guards are no stronger than the rules;
- that a model is right about the code it `models` (nothing compares the two:
  they agree through the spec);
- that the property a theorem proves is as strong as its requirement (the
  tool checks that the theorem states exactly what TLC checks; whether the
  property's definition says what the requirement says is the model
  adversary's to judge),
  and that no restriction is left unlisted in the hypotheses a property's or
  a specification's definition carries.

## This directory

The target's code is here, beside its documents; the tool's core loads it
from the path `spec/config.json` gives and imports nothing else of it.

```
target.ts       the module spec/config.json names: its default export is the factory
                of workflow/tools/target-api.ts, and it adds fetch-tools, diagram and prove
tla.ts          the target: layout, citations, TLA-n checks, SANY and TLC runs, traces
proofs.ts       proofs: theorems and their citations, TLA-8 to TLA-10, restrictions,
                tlapm runs and their output, the prove command, the prover's fetch
spacetime.ts    the space-time diagrams
host.ts         the services the core lends the target
check/          the target's own tests
```

Its tests: `npm test` in `targets/tla/` (`node --test "check/**/*.test.ts"`),
with `workflow/` and `targets/ts/` beside it (`../../workflow/`, `../ts/`:
its fixtures are graphs of both targets, so they also need `typescript` and
`@types/node` at the repository root), and Java for the TLC tests, which
are skipped with a message without it. The tests that run the prover use the
`tlapm` executable that the environment variable `SPECGRAPH_TLAPM` names, or
else fetch the build of the tool's default archive once into a shared cache
with `fetch-tools --prover` (keyed by that archive's hash, so a new default
is fetched afresh); they print the tlapm version they run against, and
without either they are skipped with a message. When the default has gone
stale they are skipped too, until `SPECGRAPH_TLAPM` is set or the default is
updated.

## Limits

- Results of TLC hold within the stated bounds only; a proved theorem holds
  for all values of the constants that satisfy the model's assumptions,
  under the unit's restrictions, trusting tlapm, its backends and its
  library.
- Proofs: safety in practice; no `RECURSIVE` operators; time limits make a
  proof depend on the machine (`proofStretch`); which lemmas a theorem uses
  is not tracked, so one unproved theorem fails every proof check of the
  unit.
- The prover's default address is a rolling pre-release (Linux x86_64
  only): the tool's default hash, and any `tla.tlapmSha256` given alone, go
  stale whenever upstream republishes, and `fetch-tools` then refuses the
  download. Only `tla.tlapmUrl` with `tla.tlapmSha256` (the project's own
  copy) or `tla.tlapm` keeps a project's proofs reproducible later.
- No mutation testing of models and no comparison of generations (above).
- The tools need Java and the pinned jar; a project without them can still
  check and lock its units of other targets.
