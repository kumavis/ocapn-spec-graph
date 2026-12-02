# Addendum for target `ts`: COORDINATOR

> Read together with the general brief `coordinator.md` (the workflow's
> `briefs/`), before generating a unit built for target `ts` (a TypeScript
> unit). The playbook stands as written; this addendum says how its
> target-dependent parts are done for such a unit.

Briefs of this target (in this directory): an addendum for every general
brief, each with the general brief's name. Paste each into the general
brief's `<target-addendum>`; no general brief is replaced.

Evidence: both mutation (`mutate`) and comparison (`compare`) are supported,
so every step of the playbook that runs them applies. The comparison cases
are `gen/<unit>/check/compare.ts`; ported adversary tests are
`gen/<unit>/check/adv-*.test.ts` files.

Errored checks in a red-first run: a test that throws anything but an
assertion error (`node:assert`), times out, or whose file does not load.
