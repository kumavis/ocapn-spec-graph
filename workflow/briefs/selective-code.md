# Brief: SELECTIVE IMPLEMENTER — regenerate the files citing failing requirements

> **Spawned by** the coordinator, for steps 3–4 of "Changing a requirement" in
> the method, after `selective-checks.md` reported failing tests on the
> existing code.
> **Fill in** `<workflow>`, `<project-root>`, `<unit>`, `<node-file>`,
> `<dependencies>`, `<scratch-dir>` (a fresh directory outside the project,
> used by this agent only), `<req-ids>` (the requirement IDs whose new checks
> fail), `<files>` (the implementation files carrying `// req:` comments for
> them, from `specgraph impact <req-ids>`) and `<old-text>` (the previous text
> of each changed requirement).
> **May read** the method, the node, the `## Contract` sections of
> `<dependencies>`, the constraints, and the implementation files of
> `gen/<unit>/` (not only `<files>`, since they must keep working together).
> **May not read** anything under `gen/<unit>/check/` — not the failing
> tests, not their output beyond the summary line — nor any other unit's
> source, git history or other agents' scratch directories.

Project: a spec-driven TypeScript project at `<project-root>` built with the
spec-graph workflow. Read `<workflow>/README.md` ("Changing a requirement",
"Closed world", "Traceability") and the rules of `implementer.md`, which all
apply here except that you rewrite only part of an existing unit.

Task: the requirements `<req-ids>` of `<node-file>` changed (the old text is
in `<old-text>`) and the existing code follows the old text. Rewrite `<files>`
so the unit satisfies the node as it now stands:

- You are responsible for the whole of each file you rewrite, not only the
  lines that cite `<req-ids>`: every requirement cited in it must still hold,
  and its `// req:` comments must stay accurate.
- Do not touch implementation files outside `<files>` unless the change cannot
  be made without it; if so, say which and why.
- Do not change the unit's exported surface: a contract change is outside this
  path.
- Scratch tests only in `<scratch-dir>`, derived from the node (its vectors for
  `<req-ids>` in particular).

Then run the whole unit's suite, with a timeout:
`node <workflow>/tools/specgraph.ts --root <project-root> check <unit> --allow-unlocked-changes`
and `npx tsc --noEmit -p <project-root>`. You may see test names and pass/fail
counts from that output but must not open the test files.

Report: files rewritten with line counts; the suite result (all green, or
each failing test name with its requirement ID — do not try to infer the test
from its name and patch around it); any requirement you could not satisfy and
why; anything ambiguous in the new text.
