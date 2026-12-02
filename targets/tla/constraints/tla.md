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
  `check/*.cfg`, and the tool's evidence under `traces/`. Every module's
  `MODULE` name equals its file name, and module names are unique in the unit.
- **TLA-2** The model does not depend on its checks: no model module EXTENDS or
  INSTANCEs a module of `check/`, the model carries no `\* check:` comment,
  and every INVARIANT and PROPERTY a cfg names is defined in `check/`, not in
  the model.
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
  `depends`, and, from `check/`, the unit's other property modules.
- **TLA-7** Traceability, in both directions: every requirement of the node
  is cited by a `\* req: <ID>` comment on a model definition (or a
  `\* req-none: <ID> — <why>` comment in the model), or is listed in the node's
  `checked-only`; a checked-only requirement is not cited by the model and is
  cited by at least one check; every property a cfg names carries a
  `\* check: <ID>, ...` comment line right above its definition; every cited ID
  exists in the spec; `\* req:` comments are in the model, not in `check/`.

Why: the model and its properties are written by different agents from the
node alone. TLA-2 and TLA-3 keep the properties out of the model, so a
property cannot pass by being built into the behaviour it checks; TLA-4 keeps
every result honest about the bounds it holds within; TLA-7 is the
traceability of the TypeScript constraint, in TLA+ comments.
