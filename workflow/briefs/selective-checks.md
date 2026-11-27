# Brief: SELECTIVE CHECK WRITER — regenerate the checks for changed requirements

> **Spawned by** the coordinator, for steps 1–2 of "Changing a requirement" in
> the method, after the node edit has been made and declared a clarification
> or a behaviour change. Followed, if any new check fails, by
> `selective-code.md`.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<req-ids>` (the changed requirement IDs),
> `<declared-as>` (`clarification` or `behaviour change`), `<old-text>` (the
> previous text of each changed requirement and vector) and `<impact>` (the
> output of `specgraph impact <req-ids>`: the tests and check helpers citing
> them).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the constraints, and the existing `gen/<unit>/check/`.
> **May not read** any file in `gen/<unit>/` outside `check/` (it may only
> import `../index.ts` and run it), any other unit's source, git history or
> other agents' scratch directories.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow. Read `<workflow>/README.md` ("Changing a requirement",
"Closed world", "Traceability") and the rules of `check-writer.md`, which all
apply here except that you change only part of an existing suite.

Task: the requirements `<req-ids>` of `<node-file>` changed (declared as
`<declared-as>`; the old text is in `<old-text>`). Bring the checks into line
with the new text, touching only what cites `<req-ids>`:

1. Rewrite the tests whose names cite `<req-ids>` (listed in `<impact>`), and
   any rule in a reference model, generator or vector data module under
   `check/` that encodes the old text. Re-extract vector data by script from
   the node if a vector table changed. Leave every other test as it is.
2. For a behaviour change, make sure at least one test tells old from new: it
   passes only under the new text. Use the vector the edit came with.
3. Run the whole suite against the EXISTING implementation
   (`node --test "gen/<unit>/check/*.test.ts"` from `<project-root>`, with a
   timeout). Do not fix anything to make it pass: a failure is the expected
   red-first result for a behaviour change. Decide from the spec alone whether
   a failure is your test misreading the spec (fix it) or the code following
   the old text (leave it failing).
4. Typecheck (`npx tsc --noEmit -p <project-root>`; only errors in `check/`
   are yours).

Report, for the coordinator to choose the next step from the table in the
method:
- the tests and helpers changed, added or removed, with the requirement IDs
  they cite;
- which tests FAIL on the existing code, each with the requirement ID, the
  expected value per the new text and the actual value;
- for a behaviour change where nothing fails: why no test tells old from new
  on this code, and whether one could be written;
- anything in the new text that is ambiguous or contradicts other
  requirements.
