# Brief: revise one behaviour node to apply decided changes

Project: spec-driven TypeScript implementation of OCapN at /home/user/empty. Read
/home/user/empty/spec/README.md fully (method, node format, "Closed world" paragraph, "Authored
nodes", "Holes") and /home/user/empty/spec/constraints/*.md. Code and checks are regenerated from
your node by two independent agents who see only the node, the `## Contract` sections of its
dependencies and the constraints. Every behaviour the node PROMISES must be pinned; under the
closed-world rule (decision `closed-world-contracts`) anything not stated is outside the
contract, arguments are assumed to be genuine values of their declared TypeScript types, and
incidental shape (where an error's name/code live, prototypes and key order of results beyond
what a caller needs, receivers, imitation objects, inherited or array options objects) is NOT
pinned and has no vectors. The aim is a correct and SHORTER node.

You may edit: your one node file under spec/nodes/, and hole records under spec/holes/ that you
resolve (set `status: resolved`, fill `## Resolution` with requirement and vector IDs; for a
`shared-*` hole that other nodes also touch, append `## Applied in <node>` and leave it open
unless your node is the last one it lists). Do NOT edit other nodes, decisions, tools or gen/.
Never renumber or reuse requirement IDs or vector IDs: rewrite in place, add new IDs at the end
of a topic, and replace a void requirement with a one-line "Withdrawn: …" bullet. Retired vector
IDs are simply not reused.

Inputs to apply:
1. The NEW contract of `syrup` (spec/nodes/syrup.md, `## Contract`; it has just been revised).
   The changes that affect dependants:
   - A Syrup symbol is the JS registered symbol `Symbol.for(name)`; `symbol(name)` returns it;
     `isSymbol(v, name?)` is `typeof v === 'symbol'` plus `Symbol.keyFor(v) === name`. The
     `SyrupSymbol` interface and the `{ kind: 'symbol', name }` object form are gone (encode
     rejects that object with INVALID_VALUE). Rewrite every vector, type and requirement that
     used the object form.
   - `createStreamDecoder(onValue, options?)`; `push(chunk): void`; values are delivered through
     the callback; a failing push delivers everything completed before the fault and then
     throws in the same call.
   - `EncodeOptions.maxOutputBytes` (default 268435456) → `LIMIT_SIZE`; `maxValueBytes` default
     is 268435456 and its range is capped at 2^52.
   - Facts now stated in syrup's Contract prose that you may rely on: `struct()` keeps entry
     order and identity and does not sort or reject duplicates; `record()` keeps the label by
     identity and copies `fields` into a new frozen array; decoded and helper-built containers
     are frozen; ill-formed strings inside a SyrupValue are only rejected by `encode`.
2. Every decision record in spec/decisions/ whose `affects` lists a requirement of your node,
   INCLUDING its `Ruling` lines at the end (a Ruling overrides the Decision text above it).
   Decisions with status `decided` or `convention` are settled. Each D-item in your node's
   `## Decisions` should name the decision record id and its status; fix any "(owner)" label
   that the record does not support.
3. Every OPEN hole in spec/holes/ whose `about` touches your node (your node id or one of its
   requirement IDs), following its `## Resolution` proposal and any `Ruling` / `## Endo` notes,
   unless that conflicts with a decision or the closed-world rule (then the decision wins, and
   holes that only ask to pin incidental shape are resolved as "outside the contract (closed
   world)"). Remove the "### Pending corrections" list from `## Open questions` once applied.
4. The node-specific changes listed in your task message.

Verification: every hex string, signature, error code and count in a new or changed vector must
be produced or checked by code you ran. The generated units under /home/user/empty/gen/ are
STALE (they implement the previous spec, and gen/syrup has been removed); do not rely on them.
Use python3 (/home/user/ocapn/ocapn-test-suite/contrib/syrup.py encodes Syrup; `cryptography`
is installed for Ed25519/SHA-256) and node:crypto in scratch scripts under the scratch
directory named in your task message. After writing, extract the vector tables back out of the
finished markdown with a script and re-verify every row against your own transcription of the
node's rules. Run `node /home/user/empty/tools/specgraph.ts status`: no errors.

Then do a full self-review as an implementer and as a test writer with no other context; fix
anything either would have to guess.

Report: the new `## Contract` ts block verbatim; each contract change as a bullet; requirement
IDs changed / added / withdrawn; vector IDs added / retired; holes resolved and annotated; line
count before and after; anything unresolved or needing the owner.
