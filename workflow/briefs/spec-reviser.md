# Brief: SPEC REVISER — revise one behaviour node to apply decided changes

> **Spawned by** the coordinator, when a node must absorb owner rulings,
> settled decisions, open holes or a dependency's changed contract (step 1 of
> "Full generation of a unit" for an existing node). For a new node use
> `spec-author.md`.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<contract-changes>` (for each dependency whose
> `## Contract` changed: what changed that affects dependants, or "none"),
> `<node-changes>` (the node-specific changes to make, quoting the owner where
> the owner ruled), and `<reference-tools>` (any scripts or libraries that may
> be used to compute vectors independently, or "none").
> **May read** the method, the project's whole `spec/` (nodes, constraints,
> decisions, upstream records and the pinned upstream sources, holes). **May
> not read** `gen/` (it implements the previous spec) or other agents' scratch
> directories. **May edit** only `<node-file>` and the hole records it
> resolves.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow. Read `<workflow>/README.md` fully (method, node format,
"Closed world", "Authored nodes", "Holes") and
`<project-root>/spec/constraints/*.md`. Code and checks are regenerated from
your node by two independent agents who see only the node, the `## Contract`
sections of its dependencies and the constraints. Every behaviour the node
PROMISES must be pinned; under the closed-world rule anything not stated is
outside the contract, arguments are assumed to be genuine values of their
declared TypeScript types, and incidental shape (where an error's name/code
live, prototypes and key order of results beyond what a caller needs,
receivers, imitation objects, inherited or array options objects) is NOT
pinned and has no vectors. The aim is a correct and SHORTER node.

You may edit: `<node-file>`, and hole records under `spec/holes/` that you
resolve (set `status: resolved`, fill `## Resolution` with requirement and
vector IDs; for a shared hole that other nodes also touch, append
`## Applied in <unit>` and leave it open unless your node is the last one it
lists). Do NOT edit other nodes, decisions, upstream records, the tools or
`gen/`. Never renumber or reuse requirement IDs or vector IDs: rewrite in
place, add new IDs at the end of a topic, and replace a void requirement with a
one-line "Withdrawn: …" bullet. Retired vector IDs are simply not reused.

Inputs to apply:
1. `<contract-changes>`: the new `## Contract` of each changed dependency in
   `<dependencies>`. Rewrite every vector, type and requirement of your node
   that used a form the dependency no longer has, and rely only on facts the
   dependency's Contract now states.
2. Every decision record in `spec/decisions/` whose `affects` lists a
   requirement of your node or your node id, INCLUDING its `Ruling` lines at
   the end (a Ruling overrides the Decision text above it). Decisions with
   status `decided` or `convention` are settled; `needs-owner` ones stand as
   working defaults. Each item in your node's `## Decisions` names the
   decision record id and its status; fix any label that attributes a choice to
   the owner when the record does not support it.
3. Every OPEN hole in `spec/holes/` whose `about` touches your node (your node
   id or one of its requirement IDs), following its `## Resolution` proposal
   and any ruling notes, unless that conflicts with a decision or the
   closed-world rule (then the decision wins, and holes that only ask to pin
   incidental shape are resolved as "outside the contract (closed world)").
   Remove any list of pending corrections from `## Open questions` once
   applied.
4. `<node-changes>`.

Verification: every literal in a new or changed vector (encoded bytes, hashes,
signatures, error codes, counts) must be produced or checked by code you ran,
in scratch scripts under `<scratch-dir>`, using `<reference-tools>` and Node's
built-ins. Do not rely on `gen/`. After writing, extract the vector tables back
out of the finished markdown with a script and re-verify every row against your
own transcription of the node's rules. Write invisible or ambiguous characters
as escapes. Run `node <workflow>/tools/specgraph.ts --root <project-root> status`:
no errors.

Then do a full self-review, once as an implementer and once as a test writer,
each with no other context than what that role may read; fix anything either
would have to guess. Replace every absolute claim in prose ("never", "nothing
else is thrown", "does not depend on") by the cases it covers, or back it with
a requirement a property check can test.

Report: the new `## Contract` ts block verbatim; each contract change as a
bullet; requirement IDs changed / added / withdrawn; vector IDs added /
retired; holes resolved and annotated; line count before and after; anything
unresolved or needing the owner.
