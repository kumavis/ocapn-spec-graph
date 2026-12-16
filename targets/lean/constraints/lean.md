---
id: lean
kind: constraint
scope: all
targets: [lean]
check: lean
---
# Lean 4 developments

> Library entry. A project copies this file into its own `spec/constraints/`
> and may narrow `scope` (to a list of node ids) there. The workflow tool
> mechanises checks by the requirement IDs below, so keep them unchanged.
> It applies to units with `target: lean` only.

- **LEAN-1** A unit holds only its model, as `*.lean` at the top level of
  `gen/<id>/`, its statements `check/*.lean` and its proofs `proofs/*.lean`.
  Every file name is a Lean identifier; the file's module is
  `<Root>.<Stem>`, `<Root>.check.<Stem>` or `<Root>.proofs.<Stem>`, where
  `<Root>` is the unit id in UpperCamelCase.
- **LEAN-2** The model does not depend on its statements or proofs, and the
  statements do not depend on the proofs: no model file imports a module of
  `check/` or `proofs/`, no file of `check/` imports a module of `proofs/`,
  and the model carries no `-- check:`, `-- without:` or `-- proves:`
  comment.
- **LEAN-3** A file imports only the toolchain's `Init` and `Std`, the
  unit's own modules (as LEAN-2 allows), and the model modules of the units
  in its node's `depends`.
- **LEAN-4** Nothing is assumed or left out: no `axiom`, `sorry`, `admit`,
  `opaque`, `partial`, `prelude`, native evaluation (`decide +native`), and
  no `set_option` but time and recursion limits, auto-implicit, linter and
  `pp` options, anywhere in the unit.
- **LEAN-5** No code runs while Lean elaborates the unit: none of `#eval`,
  `#exec`, `run_cmd`, `run_elab`, `run_meta`, `run_tac`, `macro`,
  `macro_rules`, `syntax`, `elab`, `elab_rules`, `declare_syntax_cat`,
  `initialize`, `builtin_initialize`, `native_decide`, `implemented_by`,
  `extern`, `unsafe`, and no `import` of anything LEAN-3 does not allow,
  anywhere in the raw text of the unit's files, comments and strings
  included. A unit with one is not run.
- **LEAN-6** The meaning of text is Lean's own: no `notation`, `infix`,
  `infixl`, `infixr`, `prefix`, `postfix` or `binder_predicate`, no instance
  priority, no instance attribute added or erased, no `local` or `scoped`
  instance, anywhere in the unit.
- **LEAN-7** Statements and proofs have their form: a `-- check: <ID>, ...`
  line stands in the comment block right above a statement of `check/`,
  written `def <Name> : Prop := ...` (or `abbrev`); a `-- without: <ID>, ...`
  line stands only in such a block; a `-- proves: <ID>, ...` line stands in
  the comment block right above a theorem of `proofs/` whose type is written
  as exactly a statement's name, and names the same IDs as that statement's
  `-- check:` line.
- **LEAN-8** Traceability, in both directions: every requirement of the node
  is cited by a `-- req: <ID>` comment above a definition of the model (or a
  `-- req-none: <ID> — <why>` comment in the model), or is listed in the
  node's `checked-only`; a checked-only requirement is not cited by the model
  and is cited by at least one statement's `-- check:` line; every cited ID
  exists in the spec; `-- req:` comments are in the model, not in `check/`
  or `proofs/`.
- **LEAN-9** Restrictions are signed off: every ID in the node's
  `restrictions` is in the `affects` of a decision record that stands (not
  superseded or withdrawn); every ID a `-- without:` line names is in
  `restrictions`. A restriction whose record is not `decided`, or with no
  proved `-- without:` statement (its broader failure), is warned of at
  `check` and `lock`, and does not fail.

Why: the model and its statements are written by different agents from the
node alone, and the proofs by a third who may read both; the kernel judges
the proofs, but only of the statements as written. LEAN-2 keeps the
statements independent of what proves them; LEAN-4 keeps every proof from
resting on an assumption; LEAN-5 keeps the files the check reads from being
changed by code they run; LEAN-6 keeps a statement meaning what it reads as;
LEAN-7 ties each proof to the exact statement it proves; LEAN-8 is the
protocol's `traceability` constraint, in Lean comments; LEAN-9 makes every
narrowing of a guarantee the owner's decision, visible, with the failure it
avoids.
