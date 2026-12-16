---
id: tla
kind: constraint
scope: all
targets: [tla]
check: tla
---
# TLA+ models

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.
> It applies to units with `target: tla` only.

- **TLA-1** A unit holds only its model, as `*.tla` at the top level of
  `gen/<id>/`, its property modules `check/*.tla`, its TLC configurations
  `check/*.cfg`, its proof modules `proofs/*.tla` (if any), and the
  tool's evidence under `traces/`. Every module's `MODULE` name equals its
  file name, and module names are unique in the unit.
- **TLA-2** The model does not depend on its checks or its proofs: no model
  module EXTENDS or INSTANCEs a module of `check/` or `proofs/`, the
  model carries no `\* check:` or `\* proves:` comment, and every INVARIANT
  and PROPERTY a cfg names is defined in `check/`, not in the model.
- **TLA-3** Every cfg runs a property module of `check/` (the cfg's name up to
  its first dot), names a `SPECIFICATION`, or an `INIT` and a `NEXT`, that the
  model defines, and at least one INVARIANT or PROPERTY; every
  `\* expect: violation <P>` names a property the cfg lists, and
  `\* expect: deadlock` is not combined with `CHECK_DEADLOCK FALSE`.
- **TLA-4** Every cfg states the bounds it checks the model within in a
  `\* bound: <text>` line.
- **TLA-5** The model has no side effects or run-time assertions: it does not
  use `Print`, `PrintT`, `Assert` or `TLCSet`.
- **TLA-6** A module EXTENDS or INSTANCEs only the standard modules, the
  unit's own model modules, the model modules of the units in its node's
  `depends`, and, from `check/`, the unit's other property modules; a proof
  module EXTENDS also the unit's property modules, its other proof modules
  and the modules of the proof system's library (`TLAPS`,
  `NaturalsInduction`, `SequenceTheorems`, `FiniteSetTheorems`, ...). No
  property module imports a proof module.
- **TLA-7** Traceability, in both directions: every requirement of the node
  is cited by a `\* req: <ID>` comment on a model definition (or a
  `\* req-none: <ID> — <why>` comment in the model), or is listed in the node's
  `checked-only`; a checked-only requirement is not cited by the model and is
  cited by at least one check; every property a cfg names carries a
  `\* check: <ID>, ...` comment line right above its definition; every cited ID
  exists in the spec; `\* req:` comments are in the model, not in `check/` or
  `proofs/`.
- **TLA-8** Proof hygiene, in a unit that has proof modules: no module of
  `check/` or `proofs/` has a module-level `ASSUME`, `ASSUMPTION` or
  `AXIOM` (the model's own assumptions about its constants are the only
  hypotheses; `ASSUME ... PROVE` inside a theorem is not module-level); no
  proof module uses `OMITTED`; no module a proof module reaches, through
  EXTENDS and INSTANCE, declares a `RECURSIVE` operator, nor, outside
  `proofs/`, states a `THEOREM`, `LEMMA`, `PROPOSITION` or `COROLLARY` (the
  proof system would use it unproved); and no module of the unit or of its
  dependencies takes the name of a standard or proof-library module (the
  proof system would read it in that module's place). The modules the proof
  system ships are trusted.
- **TLA-9** Proved traceability: every ID in the node's `proved` is in its
  `checked-only` and is cited by a `\* proves: <ID>, ...` comment line right
  above `THEOREM <Name> ==` (or `LEMMA`, `PROPOSITION`, `COROLLARY`) in a
  proof module; every ID a `\* proves:` line cites is in `proved`; the
  statement of each such theorem is exactly `S => []P` or `S => P`, where a
  cfg that is not a reachability witness for `P` has `SPECIFICATION S` and
  lists `P` as an `INVARIANT` (for `[]P`) or a `PROPERTY` (for `P`), and
  `P`'s `\* check:` line cites every ID the theorem proves; no proof module
  defines or declares `S` or `P`, each proof module reaches the modules that
  define them through EXTENDS, and no proof module uses `INSTANCE`. A
  hypothesis of a guarantee is part of the definition of `P` (or `S`) in
  `check/`, never of the theorem.
- **TLA-10** Restrictions: in a unit with proofs (or a node with `proved`),
  every module-level `ASSUME` of the model cites, with `\* req:`, a
  requirement listed in the node's `restrictions`; every ID in
  `restrictions` is a requirement of the node and is in the `affects` of a
  decision record that stands (not superseded or withdrawn); and every
  `\* without: <ID>, ...` line of a cfg names IDs of `restrictions`, on a cfg
  that expects a violation.

Why: the model and its properties are written by different agents from the
node alone. TLA-2 and TLA-3 keep the properties out of the model, so a
property cannot pass by being built into the behaviour it checks; TLA-4 keeps
every result honest about the bounds it holds within; TLA-7 is the
protocol's `traceability` constraint, in TLA+ comments. TLA-8 keeps a proof
from resting on anything but the model's own assumptions, which TLC checks,
and on steps nobody proved; TLA-9 makes what is proved, for all values of
the constants, the very formula TLC checks within bounds; TLA-10 keeps every
narrowing of a proved guarantee explicit and in front of the owner.
