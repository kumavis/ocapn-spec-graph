# Spec-driven development tools for AI coding agents (2025 – December 2026): mechanisms, evidence, criticism

Prepared 2026-12-02. Markers, following the first-pass survey's convention:
- **[read]**: read in the primary source. For Spec Kit, OpenSpec, BMAD Method, Agent OS and the Codeplain renderer this means the repository itself: shallow clones taken on 2026-12-02 (Spec Kit HEAD dated 2026-12-01, OpenSpec 2026-12-01, BMAD 2026-11-30, Agent OS 2026-10-07, plain2code_client 2026-11-19). File URLs are given as `github.com/.../blob/main/...`. Web pages were read through a fetch-and-summarise tool, so short quotes are as that tool returned them.
- **[read-secondary]**: from a secondary article or a search-result summary.
- **[recalled]**: from memory, not verified in this session.

Not loadable: `docs.tessl.io` spec-format pages (404, as in the first pass); `thenewstack.io` Codeplain article (not retried); Hacker News threads (only mirrors and aggregators came back); the private `Codeplain-ai/plainlang-docs` and `plain2code` repositories (clone asked for credentials). The GitHub API was blocked for this session, so star counts come from fetched GitHub pages.

Out of scope here, because other researchers cover them: Grabowski's Spec Growth Engine, oco-adam's Spec Graph, Outcome Engineering's Spec Tree, Jouaid's selective-regeneration essay, and traceSDD.

---

## 1. Unit of specification, its structure, IDs and links

### Takeaway
Every tool's spec is Markdown (or Markdown-like) prose organised per feature or per change. Most have **local requirement IDs**: Spec Kit `FR-###`/`SC-###`/`T###`; Kiro numbered requirements and tasks; OpenSpec `### Requirement: <name>` headers; BMAD v7 `E0X-FR-xx` and `INV-N`; Codeplain functional-spec headings as "FRIDs". None has a **typed graph of linked items** spanning requirements, decisions, upstream sources and findings. Links into code exist only in the strongest forms:
- Codeplain: per-FRID git commits and hashes;
- the community Tessl/OpenSpec `spec-as-source` plugin: `targets:` and `[@test]`;
- Tessl's 2025 Framework: one spec file to one code file.

Codeplain is the only one whose requirement IDs drive mechanical change detection.

### Cited Findings

**Böckeler's taxonomy** (15 Oct 2025):
- **Spec-first:** a spec is written before the AI-assisted coding for a task.
- **Spec-anchored:** the spec is kept after the task and used to evolve the feature.
- **Spec-as-source:** "Humans edit only the spec and never touch the code."
- She notes that "the spec maintenance strategy is often left vague." — [martinfowler.com, Understanding SDD: Kiro, spec-kit, Tessl](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read]

**GitHub Spec Kit** [read]:
- Per-project constitution at `.specify/memory/constitution.md`.
- Per-feature directory `specs/<NNN-feature>/` containing `spec.md`, `plan.md`, `tasks.md`, plus optional `research.md`, `data-model.md`, `contracts/`, `quickstart.md` and `checklists/`. Böckeler counted "about 8 files" per spec.
- Requirement IDs in the spec template: `FR-001`… ("System MUST …"), success criteria `SC-###`, user stories with acceptance scenarios, and inline `[NEEDS CLARIFICATION: …]` markers.
- Tasks are `T001…` with `[P]` (parallelisable) and `[US1]` (user-story) tags, plus explicit "depends on T012, T013".
- There is no link from code back to an FR ID. `/speckit.analyze` maps tasks to requirements "by keyword / explicit reference patterns like IDs or key phrases".
- Sources: [spec-template.md](https://github.com/github/spec-kit/blob/main/templates/spec-template.md); [tasks-template.md](https://github.com/github/spec-kit/blob/main/templates/tasks-template.md); [analyze.md](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md); [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html).

**Spec Kit's constitution** [read]:
- "Nine Articles of Development".
- Article III, Test-First Imperative: "NON-NEGOTIABLE: All implementation MUST follow strict Test-Driven Development."
- Articles VII and VIII are Simplicity and Anti-Abstraction "gates" checked in the plan.
- Articles IV–VI are project-defined.
- Source: [spec-driven.md](https://github.com/github/spec-kit/blob/main/spec-driven.md).

**AWS Kiro:**
- Per-feature `.kiro/specs/<name>/requirements.md`, `design.md` and `tasks.md`.
- Bugfix specs use `bugfix.md`, with "current, expected, and unchanged behavior".
- Three variants: Requirements-First, Design-First (design written first, then requirements reverse-generated), and Quick Spec/Quick Plan with no approval gates.
- Acceptance criteria are written in EARS (WHEN/THEN/SHALL).
- Tasks are "traced to requirement numbers" and numbered, e.g. "task 7.1".
- Sources: [kiro.dev/docs/specs](https://kiro.dev/docs/specs/) [read]; [AWS builders.flash, 2 Jun 2026](https://aws.amazon.com/jp/builders-flash/202606/organize-kiro-sdd-evolution/) [read]; [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read]; [kiro best practices](https://kiro.dev/docs/specs/best-practices/) [read].

**Kiro steering:**
- Project-wide steering files in `.kiro/steering/`: `product.md`, `tech.md` and `structure.md` — [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read].
- Inclusion modes (always / fileMatch / manual) are [recalled].

**OpenSpec (Fission-AI)** [read]:
- Two areas. `openspec/specs/<domain>/spec.md` is the "source of truth — how your system currently behaves". `openspec/changes/<change-id>/` holds `proposal.md`, `design.md`, `tasks.md`, an optional `.openspec.yaml` and delta specs under `specs/<domain>/spec.md`.
- Spec grammar: `## Purpose`, `## Requirements`, `### Requirement: <name>` with SHALL/MUST text, and `#### Scenario:` in GIVEN/WHEN/THEN.
- Requirement identity is the header text.
- Deltas go under `## ADDED|MODIFIED|REMOVED|RENAMED Requirements`. RENAMED uses FROM:/TO: pairs, validated for duplicates and collisions.
- Sources: [docs/concepts.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md); [src/core/specs-apply.ts](https://github.com/Fission-AI/OpenSpec/blob/main/src/core/specs-apply.ts).

**BMAD Method v7** (29 Nov 2026) [read]:
- A "fractal ticket tree" with four altitudes: programs, initiatives, epics and stories. Each is "a markdown ticket — each the spec at its level".
- Breakdowns are in `tickets.toml`, ticket IDs are alphanumeric (`6a`), and links are `sources:` and `companions:`.
- John (PM) coaches `prd` (a thin initiative PRD with pass/fail `INV-N` invariants and tiered OKRs) and `prd-epic` (numbered `E0X-FR-xx` requirements).
- Winston (architect) has 12 templates, including `decision-record`.
- This replaces v6's `epics.md`, `sprint-status.yaml` and `stories.yaml`.
- Source: [CHANGELOG v7.0.0](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md).

**Agent OS v3** (20 Jan 2026) [read]:
- `agent-os/standards/` holds convention files indexed by `index.yml`.
- `agent-os/specs/{YYYY-MM-DD-HHMM-feature-slug}/` holds `plan.md` (from the agent's plan mode), `shape.md` ("Shaping decisions and context"), `standards.md` and `references.md`.
- v2 used `requirements.md`, then `spec.md`, then `tasks.md`.
- No requirement IDs.
- Sources: [commands/agent-os/shape-spec.md](https://github.com/buildermethods/agent-os/blob/main/commands/agent-os/shape-spec.md); [CHANGELOG](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md).

**Tessl Framework** (closed beta from Sept 2025):
- `*.spec.md` files with three parts: a description, capabilities each linked to a test, and an API block `{ .api }`.
- Tags: `[@generate] ./src/index.ts` (generate code), `@describe` (document existing code), `@test` (link a capability to a test file), `@use` (import other specs).
- A 1:1 mapping of spec to code file.
- Sources: [Tessl launch blog, 23 Sep 2025](https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry) [read]; [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read].

**Codeplain `***plain`** (renderer client v0.4.2) [read]:
- A `.plain` file has YAML frontmatter (`description`, `import:` templates, required modules) and fixed sections: `***definitions***`, `***implementation reqs***`, `***test reqs***` and `***functional specs***`. Each functional spec can carry `***acceptance tests***`.
- Concepts are written `:Name:` and must be defined before use.
- Each functional spec is a heading (e.g. `# display-hello-world`) whose ID, the "FRID", keys all change detection.
- Sources: [example .plain](https://github.com/Codeplain-ai/plain2code_client/tree/main/examples/example_hello_world_python); [starting_a_plain_project_from_scratch.md](https://github.com/Codeplain-ai/plain2code_client/blob/main/docs/starting_a_plain_project_from_scratch.md); [change_detection.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/change_detection.py).
- plainlang v0.4 guardrails: each kind of knowledge "belongs in exactly one" section, and either "the renderer rejects a specification that breaks it" or generated tests check the implementation — [plainlang.org/docs/guardrails](https://www.plainlang.org/docs/guardrails/) [read].

**Modules (Codeplain):**
- A spec can span several `.plain` modules rendered in dependency order.
- Each module has `plain_modules/<module>/{.codeplain/, .memory/, code/, tests/}` — [starting_a_plain_project_from_scratch.md](https://github.com/Codeplain-ai/plain2code_client/blob/main/docs/starting_a_plain_project_from_scratch.md) [read].

### Inferences
- Stable, per-item requirement IDs are now normal (FR-###, EARS numbers, `### Requirement:` names, FRIDs). Making them **load-bearing in tooling** is not. Only Codeplain computes change sets keyed by ID. OpenSpec merges by ID (the header name). Spec Kit and Kiro use IDs for traceability that an LLM interprets.
- OpenSpec's choice of the header text as identity is fragile: a rename needs an explicit RENAMED FROM/TO entry. Spec-graph IDs that are independent of the title avoid this.
- No tool records decisions, upstream pins or findings as linked nodes in the same validated structure as requirements. BMAD v7's `sources:`/`companions:` ticket links and `decision-record` template come closest.

### Gaps
- I could not read Tessl's current spec-format docs (404), so I could not tell whether any `[@generate]` Framework syntax is still documented.
- I did not verify Kiro's internal ID format for requirements (e.g. "1.2"), which the docs show only as hover links.

---

## 2. Generated code, spec changes, locks, staleness and drift

### Takeaway
- Only **Codeplain** has a real mechanical lock. It stores hashes per module in `module_metadata.json`, stores per-FRID markdown, and keeps a per-module git repository with one commit per rendered FRID. On a spec change it reverts the code to the commit before the earliest changed FRID and re-renders forward from there. Any change to non-functional sections forces a full render.
- **Tessl** (2025) had a `DO NOT EDIT` header but no recorded hash.
- **Spec Kit, Kiro, OpenSpec, BMAD and Agent OS** leave code hand-editable. They reconcile by asking an agent to compare code with the spec: Spec Kit `/speckit.converge`, Kiro "Sync Files", OpenSpec `/opsx:verify`.
- No tool keeps code by default under a divergence threshold. Codeplain's rule is "re-render everything from the earliest change onward".

### Cited Findings

**Codeplain change detection** [read]. All of the following is in [change_detection.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/change_detection.py), [partial_rendering.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/partial_rendering.py) and [plain_modules.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/plain_modules.py):
- `module_metadata.json` stores:
  - `source_hash`, a hash of the `.plain` source plus its resources;
  - `non_functional_source_hash`, the source with the functional specs stripped out;
  - `functionalities`, an ordered list of `{id, markdown}` for each FRID;
  - `required_modules_code_hash`, a content hash of the build folder of the module it depends on.
- `determine_partial_render_start` classifies each FRID as `added`, `removed`, `edited` or `moved` by comparing the stored and current lists.
- It returns the **earliest affected FRID**. Rendering "runs from this functionality to the end of the module", so it "can re-render unchanged trailing functionalities, but never skips a changed one".
- Removing only trailing FRIDs needs no render.
- If `non_functional_source_hash` changed, or is missing (an "older build"), it returns `None`, meaning **full render only**: "previously-rendered FRs were generated without that context".
- `code_change` is raised when a dependent module's stored `required_modules_code_hash` differs from the current code hash of the module it requires. Re-rendering then starts at the next module. This detects that upstream code moved, for example by hand edit or re-render.
- Each rendered FRID is committed in the module's git repository, with the FRID in the commit message (`RENDERED_FRID_MESSAGE`).
- `revert_to_commit_with_frid` rolls the code back to a FRID's commit, and `truncate_metadata_functionalities` keeps the metadata consistent with that rollback.
- Each render choice is flagged `is_destructive` and `wipe_later_modules`, so the TUI can warn before discarding later modules.

**Codeplain CLI** [read]:
- Flags include `--render-range`, `--render-from`, `--force-render` ("Force re-render of all the required modules"), `--dry-run` and `--full-plain` (preview the full assembled spec).
- Source: [plain2code_cli.md](https://github.com/Codeplain-ai/plain2code_client/blob/main/plain2code_cli.md).

**Codeplain positioning:**
- Calls itself "regenerative software" and has agents "write and maintain specifications instead of code" — [README](https://github.com/Codeplain-ai/plain2code_client/blob/main/README.md) [read]; [plainlang.org/docs](https://www.plainlang.org/docs/) [read].
- "Edit the spec, not the code" and "regenerates the implementation from scratch" — the first pass's secondary reading of [The New Stack](https://thenewstack.io/codeplain-spec-driven-regenerative-code/) [read-secondary]. The current client contradicts "from scratch" for FRID-only edits: it renders partially from the earliest changed FRID.

**Tessl Framework (2025):**
- `tessl build` generates the code file.
- `tessl document --code …js` reverse-engineers a spec from code.
- Generated files carry `// GENERATED FROM SPEC - DO NOT EDIT`.
- Böckeler: "I have seen the non-determinism in action though", when generating repeatedly from one spec.
- Source: [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read].

**Community `spec-as-source` plugin on the Tessl registry** (v4.0.0, author Giuseppe Di Canosa; built on OpenSpec) [read]:
- Each `openspec/specs/<capability>/spec.md` has frontmatter `targets:` listing the files it owns. Those files must begin with "GENERATED FROM SPEC".
- Each requirement has `**Verified by**: [@test] <path>`.
- `check-target-ownership.sh` "fails if a target changes without its spec being updated".
- `check-spec-links.sh` checks that linked tests exist.
- `check-plan-gate.sh` blocks changes that have no approved `openspec/PLAN.md` entry.
- `spec-verify` adds an agent "semantic drift review".
- No hashing or lock.
- Its 2.x line (published under the misspelled workspace `spec-driven-devlopment`) was archived on 2026-07-16. Pre-2.0 used `specs/<name>.spec.md` with `REQ-*` IDs.
- Source: [tessl.io/registry/spec-driven-development/spec-as-source](https://tessl.io/registry/spec-driven-development/spec-as-source).

**Spec Kit on spec change** [read]:
- Revise `spec.md`, rerun or revise `plan.md` and `tasks.md`, then run `/speckit.analyze`.
- "Core has no dedicated command that automatically reconciles differences among spec.md, plan.md, and tasks.md."
- Delivery is "specify -> plan -> tasks -> implement -> converge".
- Source: [docs/how-to/evolving-specs.md](https://github.com/github/spec-kit/blob/main/docs/how-to/evolving-specs.md).

**Spec Kit `/speckit.converge`** (added June 2026) [read]:
- Reads `spec.md`, `plan.md` and `tasks.md` "as the sole source of intent", with the constitution as governing constraints.
- Assesses the code and appends unmet work as a new `## Phase N: Convergence` section in `tasks.md`.
- It is "APPEND-ONLY, NEVER REWRITE", "not a diff tool and does not track changes … no git, no branch comparison, no history".
- When everything is satisfied it must leave `tasks.md` "byte-for-byte unchanged".
- `/speckit.implement` and `/speckit.converge` loop until it reports Converged.
- Sources: [templates/commands/converge.md](https://github.com/github/spec-kit/blob/main/templates/commands/converge.md); [docs/overview/history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md).

**Spec Kit persistence models** [read]:
- Four models, none of them the default:
  - **Flow-back**: all artifacts inform each other; the risk is "silent divergence".
  - **Flow-forward**: completed feature directories are immutable, and a change makes a new directory.
  - **Living spec**: `spec.md` is the contract, and plan and tasks are "disposable derivations".
  - **Constitution-only**: feature artifacts are retired after delivery.
- Spec Kit's own repository uses constitution-only: it tracks `.specify/memory/constitution.md`, while `specs/` is gitignored.
- The page cites Böckeler's three levels.
- Source: [docs/how-to/persisting-specs.md](https://github.com/github/spec-kit/blob/main/docs/how-to/persisting-specs.md).

**Spec Kit's rhetoric versus its mechanism:**
- Rhetoric: "implementation plans and code as the continuously regenerated output". "Change a core requirement in the PRD, and affected implementation plans update automatically. Modify a user story, and corresponding API endpoints regenerate."
- No mechanism implements per-story regeneration. Regeneration is an agent rerun.
- Source: [spec-driven.md](https://github.com/github/spec-kit/blob/main/spec-driven.md) [read].

**Kiro on spec change** [read]:
- Edit `requirements.md`, ask Kiro to update `design.md`, then click **Sync Files** on `tasks.md`.
- Sync "marks completed tasks automatically" by scanning the codebase, and "creates new tasks that map to new requirements".
- Design-First: edit `design.md`, then ask Kiro to "validate and regenerate requirements".
- No hash or lock is described.
- Sources: [kiro.dev/docs/specs/best-practices](https://kiro.dev/docs/specs/best-practices/); [builders.flash](https://aws.amazon.com/jp/builders-flash/202606/organize-kiro-sdd-evolution/), which says Kiro has no dedicated sync mechanism beyond these.
- Practitioners report drift as Kiro's main weakness, e.g. someone edits `tasks.md`, nobody re-syncs, and the spec describes a design the code no longer follows — [search summary of Verdent/Augment guides](https://www.augmentcode.com/guides/living-specs-vs-static-specs) [read-secondary; Augment is a competitor].

**OpenSpec on spec change** [read]:
- A change folder's deltas are merged into `openspec/specs/` on `openspec archive` (or `/opsx:sync`).
- ADDED is appended. MODIFIED "Replaces existing requirement". REMOVED is deleted, and removing the last requirement retires the capability when the change declares `retire_capabilities: true`.
- The change folder then moves to `changes/archive/` with a date prefix.
- "Two changes can touch the same spec file without conflicting, as long as they modify different requirements."
- `openspec validate --strict` checks structure. Since 2.1.1 it warns when a MODIFIED requirement grows past a 500-character limit relative to its baseline.
- Sources: [concepts.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md); [CHANGELOG 2.1.1](https://github.com/Fission-AI/OpenSpec/blob/main/CHANGELOG.md).

**OpenSpec `/opsx:verify`** [read]:
- Agent checks of "Completeness / Correctness / Coherence", reported as CRITICAL / WARNING / SUGGESTION.
- It "Does not block archive". It "Can reveal drift between artifacts and implementation".
- Source: [docs/commands.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/commands.md).

**BMAD v7 and Agent OS v3:** neither hashes anything or marks code as generated. BMAD reconciles through `bmad-code-review` and `bmad-correct-course`; in v6, `bmad-correct-course` became part of Sofia's skills. Agent OS defers to plan mode — [BMAD CHANGELOG](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read]; [Agent OS CHANGELOG](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md) [read].

**CodeSpeak** (Andrey Breslav):
- Alpha: `.cs.md` spec files; "the spec diff becomes a code diff" on rebuild; `codespeak change` for fixes that leave the spec unchanged; `codespeak takeover` to convert code to spec — [search summary of codespeak.dev docs](https://codespeak.dev/docs/programming-system/spec-driven-evolution) [read-secondary].
- 13 Jul 2026: the "`codespeak` CLI is being retired (at least for now)". The new version ships as agent plugins that extract "a set of interconnected requirements" from prompts. A "bidirectional connection between requirements and code" and per-requirement tests are listed as future work — [codespeak.dev, spec-driven evolution](https://codespeak.dev/docs/programming-system/spec-driven-evolution) [read].

### Inferences
- **Borrow from Codeplain:**
  - the split hash: functional items hashed individually, and everything else hashed as one "non-functional" hash whose change forces a full rebuild;
  - the upstream-code hash recorded by each dependent;
  - per-item commits, which give a cheap rollback point.

  The spec-graph lock already has per-requirement and section hashes, constraint hashes and dependency hashes. Codeplain shows the same design arrived at independently.
- **Avoid from Codeplain:** its rule is **order-based**: re-render from the earliest changed FRID to the end. That suits a sequential, append-style spec, but it regenerates unchanged later features. Spec-graph's per-requirement selective patch, with tiers and thresholds, is finer-grained.
- Codeplain also has no hand-edit check on a module's *own* code. Its code hash is compared only by dependents. Spec-graph's whole-file hash with `check` failing on hand edits is stricter.
- Agent-run reconciliation (Spec Kit converge, Kiro Sync Files, OpenSpec verify) is the industry default. All are non-blocking or append-only and have no record of what was checked.
- Converge's discipline is worth borrowing for a spec-graph coordinator step: append only, never rewrite intent, and leave the file byte-for-byte unchanged when clean.
- OpenSpec's delta-and-archive model is the most mature "change proposal" format. Spec-graph could accept change proposals in a similar ADDED/MODIFIED/REMOVED/RENAMED form keyed by stable IDs, and feed them to its per-requirement invalidation.
- The community spec-as-source plugin's `targets:` plus a "GENERATED FROM SPEC" header plus a CI ownership check is a cheap approximation of the spec-graph lock, without hashes. Spec-graph should cite it as the nearest one in an OpenSpec setting.

### Gaps
- Whether Codeplain's server-side renderer sees the previous code when re-rendering a FRID, i.e. whether it patches or rewrites, is not visible in the client.
- I found no tool besides Codeplain with a recorded "rendered-from" hash. I did not inspect the Kiro IDE's internal task-state storage.

---

## 3. Tests: who writes them, from what, independence, adversarial review, PBT and mutation

### Takeaway
- Tests are generally written by the **same agent session** that implements: Spec Kit TDD tasks, Kiro PBT in the design phase, Tessl `[@test]`.
- Codeplain is the exception in structure. It generates **unit tests and separate per-FRID conformance tests**, and reruns earlier FRIDs' conformance tests as a regression phase. Whether its conformance-test generator sees the code is not visible.
- **BMAD v7** has the clearest independence mechanism: code review lenses run as **context-free subagents**. The "Blind Hunter" sees only the diff, with a forced minimum number of findings.
- **Kiro** has property-based testing derived from EARS requirements.
- No tool does mutation testing.

### Cited Findings

**Spec Kit:**
- Article III makes TDD "NON-NEGOTIABLE" — [spec-driven.md](https://github.com/github/spec-kit/blob/main/spec-driven.md) [read].
- `/speckit.implement` tells the agent to "Execute test tasks before their corresponding implementation tasks" — [implement.md](https://github.com/github/spec-kit/blob/main/templates/commands/implement.md) [read].
- The tasks template puts contract and integration test tasks (e.g. `T010 [P] [US1] Contract test …`) before the model and service tasks of each story — [tasks-template.md](https://github.com/github/spec-kit/blob/main/templates/tasks-template.md) [read].
- The same agent writes both. There is no blindness.
- The bundled `bug` extension (v0.9.5, 5 Jun 2026) separates "assess → fix → test" — [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md) [read].

**Kiro property-based testing:**
- Kiro "extracts properties from EARS-formatted requirements" in the design phase. Hovering shows the link to the requirement and the task. It runs "hundreds or thousands of random cases", with shrinking.
- On failure you choose among "updating the implementation, adjusting the test, or refining the requirement".
- PBT is optional and IDE-only.
- Source: [kiro.dev/docs/specs/correctness](https://kiro.dev/docs/specs/correctness/) [read].
- Announced 17 Nov 2025 — [Kiro blog](https://kiro.dev/blog/property-based-testing/) [read-secondary in first pass].

**Kiro reviewer** (Preview, 1 Dec 2026, IDE 1.6.8 and CLI): `/review` reviews a branch before a PR, and a "Fix until clean" mode fixes findings and re-reviews "until nothing blocks" — [kiro.dev/changelog](https://kiro.dev/changelog/) [read].

**Codeplain** [read]:
- The render state machine has actions `render_functional_requirement`, `run_unit_tests`, `fix_unit_tests`, `refactor_code`, `render_conformance_tests`, `run_conformance_tests`, `fix_conformance_test`, `analyze_specification_ambiguity` and `distill_conformance_test_memory`.
- Conformance tests are stored per FRID in folders.
- A `RUNNING_REGRESSION` phase reruns the existing conformance tests.
- Archived modules without conformance tests are forced to re-render "since regression needs the tests".
- Sources: [render_machine/actions](https://github.com/Codeplain-ai/plain2code_client/tree/main/render_machine/actions); [render_conformance_tests.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/render_machine/actions/render_conformance_tests.py); [partial_rendering.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/partial_rendering.py).
- `***test reqs***` specify "Test construction and execution … not the test assertions". Each functionality's scenarios become "exactly those tests" — [plainlang guardrails](https://www.plainlang.org/docs/guardrails/) [read].

**Codeplain ambiguity analysis** [read]:
- After a conformance failure is fixed by changing code, `analyze_specification_ambiguity` diffs the fix against the previous FRID's commit.
- It asks the API to classify the cause as `reference_resource_ambiguity`, `definition_ambiguity`, `non_functional_requirement_ambiguity`, `functional_requirement_ambiguity` or `other`.
- This is a mechanised "finding" fed back to the spec author.
- Sources: [analyze_specification_ambiguity.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/render_machine/actions/analyze_specification_ambiguity.py); [plain2code_utils.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/plain2code_utils.py).

**BMAD v7 `bmad-code-review` lenses** (`customize.toml`) [read]:
- Each lens runs as "Launch a context-free subagent".
- **Blind Hunter** reads only the unified diff. It must find at least N = min(floor(√kB + 1), 10) issues: "If you have zero findings, re-check and keep thinking".
- **Edge Case Hunter** looks at diff hunks only.
- **Verification Gap Reviewer.**
- **Intent Alignment Auditor**: "You have no other context about how this change was produced". Given the verbatim intent, it enumerates "the defensible readings of the intent" and which reading the diff implements.
- All lenses are inspection-only: "Do not modify code, run builds or tests".
- v7 added "independent finding verification" and `no-code` handoff mode.
- Sources: [customize.toml](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/skills/method/bmad-code-review/customize.toml); [CHANGELOG v7.0.0](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md).

**BMAD Test Architect (TEA) module:** "Murat guides risk-based test strategy, framework setup, automation, test review, traceability, and release-gate decisions" — [README](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/README.md) [read].

**BMAD `bmad-advanced-elicitation`** critiques a document through "three independent fresh-reader pushes" — [CHANGELOG v7.0.0](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read].

**Agent OS:**
- v2.0 had `roles/implementers.yml` and `roles/verifiers.yml` (backend-verifier, frontend-verifier).
- v2.1.0 (21 Oct 2025) removed them as adding "no real benefit", and removed spec verification as "bloat", keeping a final verification step.
- v3 retired implementation and orchestration entirely.
- Source: [CHANGELOG](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md) [read].

**Tessl:** "Each capability links to a test"; tests "enforce guardrails" — [Tessl launch blog](https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry) [read].

### Inferences
- **BMAD's lens design** is the closest mainstream analogue to spec-graph's adversarial and adjudication reviewers. Three parts are directly borrowable for spec-graph's adversary prompts:
  - the context-free subagent per lens;
  - the forced finding floor;
  - the intent auditor that lists the alternative readings of the intent.
- **Codeplain's ambiguity classification** maps closely to spec-graph's hole classes. Its fix-diff-driven trigger is a cheap mechanical way to raise "spec ambiguous here" findings.
- Kiro's PBT, which offers "fix code / fix test / refine requirement" on a counterexample, is a three-way adjudication left to the user. Spec-graph's ruling records and adjudication reviewer formalise the same choice.
- **Agent OS is negative evidence.** Its separate verifier roles were removed as overhead within three weeks (Oct 2025). Role separation without a mechanical reason, such as blindness or gates, did not survive user feedback.

### Gaps
- Whether Codeplain's conformance tests are generated without sight of the implementation is server-side and unknown.
- I found no mutation testing in any of these tools.
- I did not read the BMAD TEA module repository.

---

## 4. Decisions, open questions, findings, and brownfield adoption

### Takeaway
- **Decisions** live in:
  - a constitution (Spec Kit; constitution conflicts are "automatically CRITICAL");
  - steering files (Kiro);
  - `design.md` "Decision:" sections and the archived change folders (OpenSpec);
  - `decision-record` templates and ADR drafting (BMAD);
  - `shape.md` and standards (Agent OS).
- **Open questions** are inline markers (Spec Kit `[NEEDS CLARIFICATION]`) or agent "clarify" and "requirements analysis" passes (Kiro).
- **Brownfield** advice is the same everywhere: do not specify the whole system; specify the next change. OpenSpec's delta model is explicitly built for this.

### Cited Findings

**Spec Kit:**
- `/speckit.clarify` resolves `[NEEDS CLARIFICATION]` markers.
- `/speckit.analyze` is "STRICTLY READ-ONLY" and assigns CRITICAL/HIGH/MEDIUM severities. CRITICAL covers a violated constitution MUST or a "requirement with zero coverage". There is a 50-finding limit.
- Source: [analyze.md](https://github.com/github/spec-kit/blob/main/templates/commands/analyze.md) [read].

**Spec Kit brownfield:**
- `specify init --here --force --integration <key>`. It "does not rewrite your application or infer specifications for existing behavior".
- Write the constitution from "README, architecture decisions, contribution guide, and CI configuration as evidence. Do not invent standards".
- Do not make "document the entire existing system" the first feature.
- Source: [existing-projects.md](https://github.com/github/spec-kit/blob/main/docs/how-to/existing-projects.md) [read].

**Spec Kit `assess` extension** (v0.13.0, 17 Jul 2026): intake → research → define → shape → decide, writing `.specify/assessments/<slug>/decision.md` — [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md); [README](https://github.com/github/spec-kit) [read].

**OpenSpec:**
- `design.md` holds "### Decision: …" sections with reasons.
- Archived changes keep "the proposal explaining why, the design explaining how, and the tasks showing the work done".
- Brownfield: "You do not document your whole codebase to start. You write specs only for what you're about to change."
- `/opsx:explore` has the agent read the area first, and `/opsx:onboard` walks through a real small change.
- Existing PRDs, SRSs and "even TLA+ models" are treated "as source material for exploration, not as specs to convert". A bulk conversion "tends to produce a large, stale spec nobody trusts".
- Sources: [concepts.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md); [existing-projects.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/existing-projects.md) [read].

**Kiro:**
- "Requirements Analysis" runs after a Feature Spec is created and flags "contradictions, ambiguities, and completeness gaps" as clarifying questions, whose answers update `requirements.md`.
- Design-First is recommended for existing systems and technical debt.
- Source: [builders.flash](https://aws.amazon.com/jp/builders-flash/202606/organize-kiro-sdd-evolution/) [read].

**BMAD v7:** `bmad-deep-recon` researches the repository and git history, "citing a file line or commit for every claim in `claims.md` and drafting ADRs on approval". "Builds re-check cited claims against live code and retrospectives propose ADRs from epic decisions" — [CHANGELOG v7.0.0](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read].

**Agent OS:**
- `/discover-standards` extracts conventions from the existing codebase into `agent-os/standards/`.
- `/inject-standards` injects the relevant ones using `index.yml`.
- Source: [CHANGELOG v3](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md) [read].

**Tessl:** `tessl document --code` and `@describe` reverse-engineer specs from existing code — [Böckeler](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html); [Tessl blog](https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry) [read].

**CodeSpeak:** `codespeak takeover` converts code to spec — [search summary](https://codespeak.dev/docs/programming-system/spec-driven-evolution) [read-secondary].

### Inferences
- Spec-graph's decision records with a who-may-change status (`decided`, `convention`, `needs-owner`, `open`) are richer than any of these. Spec Kit's "constitution is non-negotiable; amend it only in a separate, explicit update" is the nearest analogue to an owner-only status.
- BMAD's cited-claims file (`claims.md`, where every claim carries a file:line or commit, re-checked at build) is close to spec-graph's pinned upstream records. Its re-check against live code is a staleness check worth noting.
- The consensus brownfield pattern supports spec-graph's ADOPTING §6 approach: specify the slice being changed, not the whole system. OpenSpec's warning that bulk conversion makes a "large, stale spec nobody trusts" is a citable caution.

### Gaps
- I did not read Kiro's steering docs directly; the inclusion modes are recalled.
- BMAD v7's `bmad-correct-course` replacement and its handling of mid-sprint spec changes were not examined in detail.

---

## 5. Onboarding and how an agent learns the workflow

### Takeaway
Every tool now ships as **agent skills or slash commands installed by a CLI `init`**. By late 2026, OpenSpec, BMAD, Spec Kit (Copilot default) and CodeSpeak have all moved from per-agent command files to the open Agent Skills format, often via Vercel's `npx skills` installer. Kiro is an IDE and CLI with spec UI built in. Tessl is now a registry and package manager for skills.

### Cited Findings

**Spec Kit:**
- Install with `uv tool install specify-cli`, then `specify init <proj> --integration <key>`.
- Extensions are added with `specify extension add bug|assess|git`.
- Five primitives: integrations, extensions, presets, workflows and workflow steps. Bundles package them.
- At 1.0.0 there were "38 coding-agent integrations, 157 community extensions, 33 presets, and 270+ contributors".
- Copilot init switched to skills by default in Aug 2026.
- Sources: [README](https://github.com/github/spec-kit) [read]; [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md) [read].
- Agent-native runtime events (Jul 2026) "execute scripts directly rather than asking the agent to follow additional instructions". These are mechanical hooks, unlike prompt-level hooks — [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md) [read].

**OpenSpec:**
- `openspec init` and `openspec update`.
- 1.0 (25 Jan 2026, the "OPSX release") replaced the phase-locked `/openspec:proposal|apply|archive` with action-based `/opsx:*` commands. Instructions are "dynamically assembled" from `config.yaml` context, artifact rules and templates, and the agent "queries the CLI for real-time state".
- 1.0 stopped generating `CLAUDE.md`, `AGENTS.md` and `project.md`.
- 2.0 (11 Nov 2026) is "skills only, in one shared folder", `.agents/skills/`, linked into each tool's folder.
- 2.1 offers global installation through Vercel's `skills` installer.
- 2.2 (24 Nov 2026) adds an `/openspec` router skill, because "A model on its own doesn't know OpenSpec's folders, commands, or which workflow fits, so it guesses".
- Source: [CHANGELOG](https://github.com/Fission-AI/OpenSpec/blob/main/CHANGELOG.md) [read].

**BMAD v7:**
- `npx bmad-method` (a Skills CLI wrapper) or `npx skills add bmad-code-org/BMAD-METHOD/skills/method --skill '*'`.
- A `bmad` "Chief of Staff" skill handles setup, status, routing and the module catalog.
- Configuration is layered TOML (`~/.bmad/config.toml` → `_bmad/config.toml` → `_bmad/custom/…`).
- A strict Jinja2 renderer "halts on any key … not declared".
- Source: [CHANGELOG v7.0.0](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read].

**Agent OS v3:** a shell install script with base profiles synced back from projects. Commands: `/plan-product`, `/shape-spec` (must run in plan mode), `/discover-standards`, `/inject-standards`, `/index-standards` — [commands/agent-os](https://github.com/buildermethods/agent-os/tree/main/commands/agent-os) [read].

**Kiro:**
- A VS Code-based IDE plus the Kiro CLI.
- `#spec` in chat pulls a spec's three files into context — [best practices](https://kiro.dev/docs/specs/best-practices/) [read].
- Specs can be shared across teams via git submodules or a central specs repository — same source.

**Codeplain:**
- `curl -fsSL https://codeplain.ai/install.sh | bash` installs the `codeplain` CLI and sets `CODEPLAIN_API_KEY`.
- `npx plain-forge install` adds "skills, rules, and docs" so the agent works in specs.
- `plyn` is a VS Code extension for `***plain` syntax.
- Rendering runs through the hosted `api.codeplain.ai`, which needs an account and credits (`--status` shows "rendering credits").
- Source: [README](https://github.com/Codeplain-ai/plain2code_client/blob/main/README.md); [plain2code_cli.md](https://github.com/Codeplain-ai/plain2code_client/blob/main/plain2code_cli.md) [read].

**Tessl (Dec 2026):** docs describe "an open platform for managing agentic development": a registry and package manager for skills and plugins, governance with Snyk scoring, evals "with and without the context", observability, "Context and Findings" reporting drift and unmanaged copies of skills, and a Tessl Agent (open beta). The docs no longer mention the Framework, specs or `tessl build` — [docs.tessl.io](https://docs.tessl.io/) [read].

### Inferences
- The router skill (OpenSpec 2.2, BMAD `bmad`) answers a problem spec-graph also has. An agent new to the repository guesses commands. A single entry-point skill that inspects real state first (e.g. `plan` output) before choosing a workflow step is worth borrowing.
- Spec Kit's move to runtime events that "execute scripts directly" reflects a lesson: instruction-level hooks are followed unreliably. This supports spec-graph's preference for mechanical gates over conventions.

### Gaps
- No usage telemetry or install counts beyond GitHub stars were found for any tool.

---

## 6. Criticism, independent reports, measured results, and responses

### Takeaway
The criticism falls into four kinds:
- **review burden and verbosity** of generated Markdown (Böckeler; Scott Logic's measured 3.5 h of review for 689 LOC);
- **waterfall** (Scott Logic; Marmelab);
- **problem-size mismatch** (Kiro's 16 acceptance criteria for a small bug);
- **spec-as-source = "Inflexibility and non-determinism"** (Böckeler).

Academic mining (Agarwal et al., 2026) finds specs decay and checks happen only at completion. The projects responded by:
- adding lighter paths (Kiro Quick Spec, BMAD Fast Lane / `bmad-build` oneshot, OpenSpec "Lite spec");
- adding convergence and verify passes;
- making artifact retention a choice (Spec Kit's four persistence models);
- in Agent OS, dropping its own spec-writing and orchestration.

### Cited Findings

**Böckeler** (15 Oct 2025):
- Spec Kit "created a LOT of markdown files for me to review", and "I'd rather review code than all these markdown files".
- The agent ignored research notes about existing classes and regenerated them as duplicates, and went "way overboard" following a constitution article.
- Kiro turned a small bug into 4 user stories with 16 acceptance criteria: "a sledgehammer to crack a nut".
- On MDD: it "never took off for business applications". Spec-as-source and spec-anchoring "might end up with the downsides of both MDD and LLMs: Inflexibility and non-determinism".
- Source: [martinfowler.com](https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read].

**Böckeler's update** (birgitta.info, "last updated September 2026"):
- The three tools "are no longer as described, and one was sunset soon after". The tool evaluations were removed.
- The definition is "still not very well defined, 1 year in". The review-burden complaint stands.
- The Kiro problem-size result "still held when she retried about 10 months later".
- She adds the MDD nuance that parseable specs enabled validity and consistency tooling, which LLM specs lose.
- Closing word: "Verschlimmbesserung" (making something worse while trying to improve it).
- Source: [birgitta.info/posts/spec-driven.html](https://birgitta.info/posts/spec-driven.html) [read].
- Which tool was "sunset" is not named in the summary I received. Given the docs evidence in §7, it is probably the Tessl Framework. That is an inference.

**Scott Logic** (Colin Eberhardt, 26 Nov 2025), Spec Kit on a real app (KartLog PWA), circuits CRUD feature:
- 2,577 lines of Markdown, 689 LOC, about 33.5 min of agent time and about 3.5 h of review (the per-step numbers do not reconcile exactly).
- The same feature without SDD: about 8 min of agent time and 15 min of review, "around ten times faster".
- The first SDD implementation did not run. The bug could not be expressed as a spec change ("Copilot agreed it wasn't a spec issue").
- The plan produced a 444-line module contract, about 4× the module, and invented context (users "wearing gloves trackside").
- Verdict: "I don't consider it a viable process, at least not in its purest form."
- Source: [blog.scottlogic.com](https://blog.scottlogic.com/2025/11/26/putting-spec-kit-through-its-paces-radical-idea-or-reinvented-waterfall.html) [read].

**Marmelab:** "Spec-Driven Development: The Waterfall Strikes Back" (12 Nov 2025) — [marmelab.com](https://marmelab.com/blog/2025/11/12/spec-driven-development-waterfall-strikes-back) [read-secondary, title and thesis from a search summary].

**Agarwal, Singhal, Macvean, Vasilescu, Breaux**, "SDD as Prescribed and as Practiced" (arXiv 2608.25202, v1 25 Aug 2026, v5 16 Nov 2026):
- Methods: Reddit thematic analysis, 21 practitioner interviews (8 tool makers), and 266 repositories drawn from SpecMine (470,795 spec files across 73,030 repos).
- Findings:
  - implementation detail "may help agents while making specs prone to decay";
  - practitioners report "more reliable agent behavior along with higher planning and review costs";
  - spec-code checks happen "mainly at completion rather than over time".
- Source: [arXiv](https://arxiv.org/abs/2608.25202) [read].
- A search summary adds that OpenSpec and Spec Kit "account for 85% of repository adoptions" among 12 tools — [search result](https://arxiv.org/pdf/2608.25202) [read-secondary].

**Spec Kit Agents** (Taghavi & Bhavani, arXiv 2604.05278, 7 Apr 2026):
- Context-grounding and validation hooks added to Spec Kit's phases.
- Results: +0.15 judged quality on a 1–5 scale (p<0.05) over 128 runs, 32 features and 5 repos; test compatibility 99.7–100%; SWE-bench Lite 58.2% Pass@1 (+1.7%).
- LLM-as-judge.
- Source: [arXiv](https://arxiv.org/abs/2604.05278) [read].

**Process taxonomy paper** (arXiv 2606.04967): says Spec Kit had no independent academic evaluation at the time — [search summary](https://arxiv.org/html/2606.04967v1) [read-secondary].

**Hacker News:** I could load only mirrors. One negative comment calls the markdown "hard to reproduce or trust"; one positive comment says specs sharpen the tests that catch AI errors — [hn.svelte.dev mirror](https://hn.svelte.dev/item/45610996) [read-secondary].

**CodeMySpec review of Tessl** (3 Jun 2026; a competitor):
- The Framework had not reached GA "after roughly nine months in closed or private beta".
- No end-user testimonials.
- Quotes critics calling spec-as-source "fully dependent on a non-deterministic compiler".
- Source: [codemyspec.com/blog/tessl-review](https://codemyspec.com/blog/tessl-review) [read; one-sided].

**Responses on record:**
- **Spec Kit:**
  - four persistence models, including "constitution-only", which its own repo uses — [persisting-specs.md](https://github.com/github/spec-kit/blob/main/docs/how-to/persisting-specs.md);
  - `/speckit.converge`, which shifts "from generating an implementation to checking whether it satisfies the recorded intent" — [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md);
  - community extensions in the 1.4.x changelog for review load (a "specview — browser review", a "T-Shirt Sizing Gate", "Task Consolidation") — [CHANGELOG](https://github.com/github/spec-kit/blob/main/CHANGELOG.md) [read].
- **Kiro:** Quick Spec with no approval gates for small work; Requirements Analysis — [kiro docs](https://kiro.dev/docs/specs/) [read].
- **OpenSpec:**
  - "fluid not rigid — no phase gates";
  - "Lite spec (default)";
  - "If implementation can change without changing externally visible behavior, it likely does not belong in the spec";
  - the 500-character growth warning on MODIFIED requirements.
  - Sources: [concepts.md](https://github.com/Fission-AI/OpenSpec/blob/main/docs/concepts.md); [CHANGELOG](https://github.com/Fission-AI/OpenSpec/blob/main/CHANGELOG.md) [read].
- **BMAD v7:** "Small changes go straight to `bmad-build` in one step"; `workflow.route: oneshot|full|auto` — [README and CHANGELOG](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read].
- **Agent OS v3:** "Spec writing — Now best handled using Plan mode … Implementation/orchestration phases retired—frontier models handle this well on their own now" — [CHANGELOG](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md) [read].

### Inferences
- **The measured review cost is the main threat to spec-graph's adoption story.** Scott Logic's 2,577 lines of Markdown for 689 LOC is comparable to spec-graph's node growth (713 → 918 → 1,354 lines). Spec-graph should state its answer:
  - spec lines replace code review: code is not hand-reviewed, and is checked by blind tests, adversaries and mutation;
  - plan and task Markdown is not produced.

  Its credibility depends on showing the review load of a spec diff versus a code diff.
- **Böckeler's added nuance helps spec-graph.** Parseable MDD specs enabled consistency tooling. Spec-graph restores part of that with typed frontmatter links validated mechanically, and the lock. That is a direct answer to "inflexibility and non-determinism":
  - structure where tools need it;
  - non-determinism contained by keeping code unless the spec changed;
  - `compare` used when it regenerates.
- **"Checks happen mainly at completion"** (Agarwal) is precisely the gap a hash lock closes, because `check` makes staleness visible at any time.
- **Spec Kit's per-step verbosity** (plan.md and data-model.md duplicating code) supports spec-graph's rule that specs hold behaviour and contracts, not implementation plans. OpenSpec's quick test, "If implementation can change without changing externally visible behavior, it likely does not belong in the spec", is a crisp citable form of the same rule.

### Gaps
- I found no controlled benchmark comparing these tools on the same task set, other than traceSDD's determinism comparison of Spec Kit and OpenSpec, which is covered elsewhere.
- No first-hand Hacker News thread could be loaded directly.
- No independent user report of Codeplain or BMAD v7 on a real project was found. BMAD v7 is days old.

---

## 7. Status as of December 2026

### Takeaway
- **Spec Kit** (GitHub; 153k stars; v1.4.6, 1 Dec 2026) and **OpenSpec** (76k stars; v2.2.0, 24 Nov 2026) are the dominant open tools.
- **BMAD** (56k stars) just shipped a ground-up v7 (29 Nov 2026).
- **Kiro** is an active commercial AWS product, now adding review and multi-agent "Crew" features.
- **Agent OS** retreated to a standards tool (v3, Jan 2026).
- **Tessl** pivoted from a spec-as-source Framework to a skills registry and governance platform. Its Framework is absent from the current docs.
- **Codeplain** is active (client v0.4.2) with a hosted renderer.
- **CodeSpeak** retired its CLI in Jul 2026 in favour of agent plugins.

### Cited Findings

**Spec Kit:**
- 153.3k stars, 13.8k forks — [GitHub page](https://github.com/github/spec-kit) [read].
- v1.0.0 on 21 Aug 2026; v1.4.6 on 1 Dec 2026 — [CHANGELOG](https://github.com/github/spec-kit/blob/main/CHANGELOG.md) [read].
- First commit 21 Aug 2025 by Den Delimarsky. Founders Delimarsky and John Lam. Manfred Riem became lead maintainer on 22 Jan 2026 ("community stewardship") — [history.md](https://github.com/github/spec-kit/blob/main/docs/overview/history.md) [read].

**OpenSpec:**
- v0.1.0 on 7 Sep 2025, v1.0.0 on 25 Jan 2026, v2.0.0 on 11 Nov 2026, v2.2.0 on 24 Nov 2026 (git tag dates).
- 76.2k stars; "30+ tools"; no funder named.
- Sources: [CHANGELOG](https://github.com/Fission-AI/OpenSpec/blob/main/CHANGELOG.md) [read]; [GitHub page](https://github.com/Fission-AI/OpenSpec) [read].
- Amazon Q Developer support was retired in 2.0 ("can't load skills") — [CHANGELOG](https://github.com/Fission-AI/OpenSpec/blob/main/CHANGELOG.md) [read].

**BMAD:**
- v4.0.0 on 13 Jun 2025, v6.0.0 on 16 Feb 2026, v7.0.0 on 29 Nov 2026, v7.1.0 on 30 Nov 2026 (tag dates). v6.12 is maintained on a branch.
- 56k stars. MIT; "100% free … no paywalled workflows". Sponsorship by donation.
- Sources: [CHANGELOG](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CHANGELOG.md) [read]; [GitHub page](https://github.com/bmad-code-org/BMAD-METHOD) [read].
- Optional "BMad Loop", a "Deterministic loop orchestrator and TUI that drives unattended epic builds, reviews, verification, and commits" — [README](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/README.md) [read].

**Agent OS** (Brian Casel, Builder Methods): v2.0.0 on 7 Oct 2025, v3.0 on 20 Jan 2026; last commit 7 Oct 2026, with only install fixes "Unreleased" — [CHANGELOG](https://github.com/buildermethods/agent-os/blob/main/CHANGELOG.md) [read].

**Kiro** — [kiro.dev/changelog](https://kiro.dev/changelog/) [read]:
- IDE 1.6.8 and CLI 3.8.x as of 30 Nov–1 Dec 2026.
- Kiro reviewer (Preview), 1 Dec 2026.
- Shared Kiro Crew 0.14.0, 30 Nov 2026.
- Enterprise Management GA, 30 Nov 2026.
- Credit-based pricing with per-model multipliers.
- Kiro's general availability in Nov 2025 is [recalled].

**Tessl:**
- Spec Registry open beta and Framework closed beta in Sep 2025 — [Tessl blog](https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry) [read].
- Repositioned around skills on 29 Jan 2026 — [CodeMySpec](https://codemyspec.com/blog/tessl-review) [read; competitor].
- $125M raised: a $25M seed (Apr 2024) and a $100M Series A (14 Nov 2024) — same source [read-secondary for the original announcements].
- Current docs list only the registry, governance, evals, observability, findings and the Tessl Agent — [docs.tessl.io](https://docs.tessl.io/) [read].
- The spec-as-source idea survives only as third-party registry plugins — [registry page](https://tessl.io/registry/spec-driven-development/spec-as-source) [read].

**Codeplain:** client tags up to v0.4.2. The last 100 commits run from 28 Aug 2026 to 19 Nov 2026. The language is versioned as plainlang 0.4 — [plain2code_client](https://github.com/Codeplain-ai/plain2code_client) [read]; [plainlang.org](https://www.plainlang.org/docs/) [read].

**CodeSpeak:** alpha 0.0.1 with docs at `codespeak.dev/alpha_0.0.1` — [hello-codespeak](https://github.com/codespeak-dev/hello-codespeak) [read-secondary]. The CLI was retired on 13 Jul 2026 — [codespeak.dev](https://codespeak.dev/docs/programming-system/spec-driven-evolution) [read].

### Inferences
- **The spec-as-source position is thinly occupied in Dec 2026.** Tessl left it, and CodeSpeak paused its CLI. Codeplain is the only active product that renders code from specs and tracks what was rendered from what.
- Spec-graph should therefore position itself against Codeplain mechanically, and against Tessl historically.

### Gaps
- Spec Kit's GitHub Releases section appeared empty to the fetch tool, though the changelog is current.
- I found no named enterprise adopters with published results for any tool.
- I could not establish Codeplain's company backing from primary sources.

---

## 8. Newer tools and papers (2026) going beyond these

Excluding Grabowski, oco-adam Spec Graph, Outcome Engineering Spec Tree, Jouaid and traceSDD.

### Takeaway
2026 work moves toward:
- **agent reconciliation loops** (Spec Kit converge, Kiro "Fix until clean" reviewer);
- **requirement graphs extracted from prompts** (CodeSpeak);
- **CI ownership checks over specs** (the spec-as-source plugin);
- **empirical studies** of decay and determinism.

Only Codeplain does per-requirement change detection with a lock in a shipped tool. I found no shipped tool doing verified generation from these specs.

### Cited Findings
- **Codeplain client 0.4.x** (2026): per-FRID added/removed/edited/moved detection, a non-functional hash forcing a full render, and partial render from the earliest change — [change_detection.py](https://github.com/Codeplain-ai/plain2code_client/blob/main/change_detection.py) [read].
- **CodeSpeak "spec-driven evolution"** (13 Jul 2026): interconnected requirements extracted from prompts, with tracking of which requirements are "added, dropped, or refined with each prompt"; bidirectional code links promised — [codespeak.dev](https://codespeak.dev/docs/programming-system/spec-driven-evolution) [read].
- **spec-as-source plugin** v4.0.0 (on OpenSpec; Tessl registry): `targets:` ownership, `[@test]` links, CI scripts, and a `spec-rebuild` skill to "show that specs are enough to rebuild the code" — [tessl registry](https://tessl.io/registry/spec-driven-development/spec-as-source) [read].
- **Spec Kit `/speckit.converge`** (Jun 2026): append-only gap tasks — [converge.md](https://github.com/github/spec-kit/blob/main/templates/commands/converge.md) [read].
- **Kiro reviewer with "Fix until clean"** (1 Dec 2026) — [kiro.dev/changelog](https://kiro.dev/changelog/) [read].
- **BMad Loop**: a deterministic orchestrator for unattended epic builds, reviews and verification — [BMAD README](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/README.md) [read].
- **Spec Kit Agents** (arXiv 2604.05278, Apr 2026): grounding and validation hooks — [arXiv](https://arxiv.org/abs/2604.05278) [read].
- **Agarwal et al.** (arXiv 2608.25202, Aug–Nov 2026): SpecMine corpus; decay; checks at completion — [arXiv](https://arxiv.org/abs/2608.25202) [read].
- **"From Prompt to Process"** (arXiv 2606.04967, Jun 2026): a process taxonomy comparing six frameworks, including Spec Kit and OpenSpec — [arXiv](https://arxiv.org/html/2606.04967v1) [read-secondary].
- **"The Productivity-Reliability Paradox: Specification-Driven Governance"** (arXiv 2605.01160) — [arXiv](https://arxiv.org/pdf/2605.01160) [read-secondary, title only].
- Already in the first-pass survey (`00_first_pass_survey.md`), listed only:
  - SpecD (spec↔code impact and staleness graph, Apr 2026);
  - SpecGraph (seanb4t);
  - fiberplane `drift` (`drift.lock`, AST fingerprints);
  - Ron/Baudry/Monperrus, N-version with agents;
  - AfterVibe;
  - Abdo & Brom's gated workflow;
  - Maji, verification ≠ agreement;
  - Shukla et al., spec-driven PBT.

### Inferences
- What these tools leave open, and spec-graph addresses:
  - per-requirement invalidation that keeps unchanged code (Codeplain re-renders the tail);
  - hand-edit detection of a unit's own generated code;
  - mutation and red-first gates;
  - findings as first-class blocking records.
- Codeplain's ambiguity classifier and BMAD's blind lenses are the nearest shipped pieces.

### Gaps
- I did not search exhaustively for 2026 verified-generation tools (Dafny/Lean pipelines driven by SDD specs). The first-pass survey lists Clover and Maji only.
