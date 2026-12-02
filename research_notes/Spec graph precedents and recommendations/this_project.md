# This project: spec-graph driven development (`workflow/`) and its first project (`ocapn/`), state 2026-12-02

Provenance markers used throughout:
- **[read]**: read in the repository at the path given (HEAD `3dc9ed2`, 2026-12-01; no later commits).
- **[ran]**: a command run by this researcher on 2026-12-02 (read-only: `npm run spec:status`, `spec:holes`, greps, a TSV computation, `curl` of the public site).
- **[relayed: review finding 2026-12-01]**: from the review the coordinator relayed; not all of it is in the repo. Where it was cheaply confirmable, the confirmation is given next to it.
- **[owner, 2026-12-01/02, not in repo]**: owner statements relayed by the coordinator.

Repo paths are relative to `/home/user/ocapn-spec-graph/`. Public copy of `workflow/`: https://kumavis.github.io/ocapn-spec-graph/ (served version `3dc9ed23…`, the current HEAD) [ran].

Timeline from `git log` [ran]: 57 commits; 3 dated 2026-11-26, 47 dated 2026-11-27, 7 dated 2026-12-01. The history starts with syrup generation 3 ("Lock syrup generation 3 (547 checks)"), so the earlier generations are not in this repo's history. Workflow separated from the project at `08c4a98` (2026-11-27 00:31). The `ordering` (TLA+) node first committed `5915547` 2026-11-27 06:51. Last work commit on the project: 2026-11-27 (op:flush ordering revision, handoff). 2026-12-01: ADOPTING.md, WRITING-SPECS.md, site generator and Pages deploy, agnosticism guard test.

---

## Q1. The method's mechanisms, and which are enforced by the tool versus carried by briefs

### Takeaway
The tool mechanically enforces graph validity, hash-based staleness, hand-edit detection, constraint checks, lock refusal on failing checks or blocking holes, and the gates of the cheapest change tier (red-first evidence, thresholds, mutation of changed lines). Everything that makes the evidence *independent* — blindness between agents, choice of tier (beyond three closed cases), the adversarial loop, survivor classification, decision-status meanings, promotion of adversary tests — is convention carried by briefs and the coordinator, and the method's own documents say so. Several enforced gates have reproduced bypasses (Q4).

### Cited Findings

**Item kinds and links**
- Spec graph item kinds: behaviour nodes (`spec/nodes/<id>.md`, one per unit, each owning exactly one `gen/<id>/`), constraint nodes, decision records, upstream records, holes [read] — [workflow/README.md "Graph", "Authored nodes"](https://kumavis.github.io/ocapn-spec-graph/workflow/README.md).
- Typed links are frontmatter fields: `depends`, `affects`, `about`, `applied`, `sources`, `source`; prose mentions are not links (as corrected in the first-pass survey, §0.1) [read] — [00_first_pass_survey.md](research_notes/Spec%20graph%20precedents%20and%20recommendations/00_first_pass_survey.md).
- Requirement→code links: `// req: <ID>` comments; `// req-none: <ID> — <why>` in `index.ts`; requirement→test links: test names start with the ID(s). TLA+ uses `\* req:`, `\* req-none:`, `\* check:` [read] — [workflow/README.md "Traceability"](workflow/README.md). Constraint `traceability` (TRACE-1..3) checks both directions mechanically [read] — README "Status".
- Authored nodes (decisions, upstream records, holes) "are validated but never hashed into a lock: they are not normative for code" [read] — README "Authored nodes". Consequence: correcting a decision costs no regeneration (WRITING-SPECS §7) — and also a decision record can drift from the node it fed without the tool noticing.
- Contract-only dependencies: "A node may use other nodes only through their *contract*, and only those listed in `depends`"; a tla unit depends on tla units only and a ts unit never on a tla unit [read] — README "Graph".
- Decision statuses: `decided` (owner only changes), `convention` (agent may), `needs-owner` (agent's working default touching upstream departure, interop, security, or untrusted-input limits), `open` [read] — README "Authored nodes".
- Hole classes (from code): `contradiction`, `clarification`, `outside-contract`, `decision`, `upstream-gap`, `code-fault`, `check-gap` [read] — `workflow/tools/specgraph.ts` line 77. `contradiction` and `code-fault` block by default; `blocks:` + `blocks-reason` override (survey §0.5; README "Holes").

**Lock and staleness (enforced)**
- `lock.json` records node hash, per-requirement hashes, section hashes (`contract`, `vectors`, `other`), constraint hashes, each dependency's contract hash and node hash, and every file hash; keys present in all five locks: `id, nodeHash, requirements, sections, deps, constraints, files, generation` [ran] — `ocapn/gen/*/lock.json`.
- Statuses: `missing`, `stale-body`, `stale-dep`, `recheck`, `fresh`. Any edit to normative text marks the whole unit `stale-body` (the "coarse rule"); a contract change makes dependants `stale-dep`; a change behind an unchanged contract puts dependants in `recheck` [read] — README "Graph" invalidation table.
- `check` fails a locked unit whose files differ from `lock.json` (HAND-EDIT) [read] — README "Commands".

**Change tiers and thresholds**
- Three tiers: selective patch (only files citing changed IDs; only checks citing them; evidence red-first + mutation of changed lines; `lock --selective`), blind reimplementation (all code from spec alone; only changed checks; evidence `compare`), full regeneration (all code and checks; `compare`). Plus `lock --clarification` (no code change) and `recheck` [read] — README "Changing a requirement".
- Thresholds: `warnPatches` 3, `maxPatches` 5, `warnChanged` 0.25, `maxChanged` 0.40 (cumulative changed fraction since last full lock); overridable in `spec/config.json` [read] — README "Thresholds". "The thresholds … are guesses, not measurements" [read] — [ADOPTING.md §9](https://kumavis.github.io/ocapn-spec-graph/ADOPTING.md); "Thresholds are guesses so far" — `blog/notes.md`.
- Tool closes the selective path itself in three cases (contract changed; at `maxPatches`/above `maxChanged`; old lock without per-requirement hashes); the other "does not apply" cases (properties over all inputs, resource bounds, removals, past warn thresholds) are coordinator judgement [read] — README "When this path does not apply".
- Live example [ran] `npm run spec:status`: `ordering` is `stale-body`, "45 of 93 requirements changed since the last full lock, counting this change (48%) (warn at 25%, refused above 40%); regenerate it fully"; sections changed: contract, vectors, other.

**Red-first (enforced for `lock --selective` only)**
- `redfirst` runs regenerated checks on byte-identical old code, classifies each failure as assertion failure (`ERR_ASSERTION`) or errored; verdicts: errored checks / unrelated failures / captured / not captured; `lock --selective` requires a captured `redfirst.json` for the node as it stands [read] — README step 3 and "Status".
- `lock --clarification` does *not* require any red-first run: the code path checks only stale-body, per-requirement hashes available, contract unchanged, no implementation drift [ran: read of `workflow/tools/specgraph.ts` lines 3598–3604]. This confirms the review finding "`lock --clarification` needs no red-first run". The README's procedure says a not-captured redfirst precedes a clarification lock, but that is convention.

**Mutation gate**
- `mutate --changed` runs every mechanical mutant on changed implementation lines; `lock --selective` refuses unless `mutation.json` is current, the changed set was taken against the commit holding the locked generation, every mutant has an outcome, and no survivor is unclassified or `gap`. All other lock forms only warn [read] — README "Status". `mutate` and `compare` refuse tla units (exit 2); a tla selective lock has no mutation gate [read] — README "Targets", "Status".
- Operators change comparisons, arithmetic, conditions, error paths, freezing, byte-array copies; none changes an `await`, effect order or I/O call [read] — ADOPTING §9.
- Classification of survivors: tool sees that a class was given, not that it is right [read] — README "Status".

**Generation comparison (`compare`)**
- Old generation from git at `--ref`; A: cases from `check/compare.ts` (default 2000, seed 1) run on both, differences explained/unexplained by changed requirement IDs; B: old checks on new code; C: new checks on old code; bench note; exits 0 only when clean [read] — README "Comparing generations", "Commands". Full `lock` only *warns* when a committed generation is replaced with no `compare.json` [read] — README "Status".

**Blind implementer / check-writer split; adversarial review; adjudication**
- Roles: owner, coordinator, spec author/reviser, implementer, check writer, model author, property writer, adversarial reviewers (code, checks via `mutate`, model), adjudication reviewer; 14 briefs in `workflow/briefs/` [read] — README "Roles"; `ls workflow/briefs` [ran].
- "The lock is mechanical … Independence is required of **adjudication** instead" [read] — README "Roles".
- Convention, not enforced (README "Status" list, verbatim categories): the clarification/behaviour-change declaration and tier choice; that selective checks were written by an agent who did not read code; that only citing code was regenerated (`lock --selective` warns but accepts other changed files); that a blind reimplementer saw neither old code nor history; truth of `--accept-errored` reasons; survivor classification, semantic mutants, rulings on `compare` differences; the adversarial loop and "lock only after a round that finds nothing"; blindness between roles; recording every ruling as a hole and the adjudication review; promotion of `adv-` tests; meaning of decision statuses and `world` values; what the scaling test measures (tool checks only that an `NQ-1` test exists); for tla: model/property blindness, bound adequacy, non-vacuity beyond stated witnesses, and "that a model is right about the code it `models` (nothing compares the two: they agree through the spec)" [read] — [README "Status"](https://kumavis.github.io/ocapn-spec-graph/workflow/README.md).
- How blindness was enforced in practice: "Renaming finished agents' scratch directories … It is a convention, not a mechanism" [read] — `blog/notes.md`; ADOPTING §9: "Blindness between agents is by instruction only."
- The implementer brief instructs the implementer to run `specgraph.ts … check <unit> --allow-unlocked-changes`, noting "failures that concern only `check/` files are not yours" [read] — `workflow/briefs/implementer.md` lines 60–64. Since `check` runs the unit's tests, which the other blind agent wrote concurrently, this matches the review finding that the brief lets the implementer see the other agent's failing test names [relayed: review finding 2026-12-01; brief text confirmed, output behaviour not re-run].

**Holes and decisions**: lock refuses while a blocking hole is open for the unit (enforced); "rulings are holes too" (convention) [read] — README "Status".

**TLA+ as a second target**: `target: tla`; constraints TLA-1..TLA-7 checked mechanically; SANY and TLC run by `check`; expected violations and witnesses; traces and SVG space-time diagrams; needs Java 11+ and `fetch-tools` (tla2tools.jar v1.7.4 pinned by sha256) [read] — README "Targets", "Commands".

**Closed world**: default; `world: open` opt-out; tool "validates the value and reports it; what it means" is convention, as is backing `world: open` by a decision [read] — README "Closed world" (line ~585), "Status".

**Constraint library**: seven files — `typescript` (TS-1..3), `boundaries` (BOUND-1..3), `no-deps` (NODEPS-1), `deterministic` (DET-1..2), `non-quadratic` (NQ-1..2), `traceability` (TRACE-1..3), `tla` (TLA-1..7) [ran] — `spec:status` header. ADOPTING §3: `typescript`, `boundaries`, `traceability` "are what the method rests on"; `no-deps`, `deterministic`, `non-quadratic` "were chosen for a library that reads untrusted input, and they are not the method"; deleting `no-deps` alone does not allow npm packages because `BOUND-1` refuses them too [read] — ADOPTING §3.

### Inferences
- The enforced core is "suspect links on generated code" plus a gated cheapest tier. The parts that would distinguish it from other spec-as-source tools on evidence quality (blind split, adversaries, adjudication) are prompt-level only; nothing records which files an agent read.
- The mutation gate is the strongest mechanical evidence requirement, but it applies only to selective TypeScript patches; every full lock, and every TLA+ lock, can be written without mutation or comparison evidence (warnings only).

### Gaps
- I did not verify by running fixtures that each enforced gate behaves as documented; only the clarification-lock code path was read.

---

## Q2. What the tool consists of and what it requires of an adopter

### Takeaway
A single-language TypeScript CLI (~9,750 lines across 8 source files, plus ~6,900 lines of tests), run by Node's type stripping, copied into the repository rather than installed. It imposes a fixed layout, strict tsconfig, ES modules, `node --test`/`node:assert`, and forbids npm imports in generated code *and* tests. No `init` command.

### Cited Findings
- Tool files and line counts [ran `wc -l`]: `specgraph.ts` 4,119; `tla.ts` 1,488; `mutate.ts` 1,314; `compare.ts` 545; `spacetime.ts` 476; `specgraph-svg.ts` 326; `site.ts` 322; `targets.ts` 81; `specgraph-explorer.ts` 82. Tests: 26 files in `workflow/tools/check/` (24 `*.test.ts` + 2 fixtures), 6,913 lines; 268 literal `test(` calls [ran grep; parametrised tests may raise the run count].
- Test count: HANDOFF (2026-11-27) says 285 tests, "about two minutes" [read] — `HANDOFF.md` §2; review reports 293 pass on 2026-12-01 (after site and second agnosticism tests were added) [relayed: review finding 2026-12-01; not re-run per instructions]. `agnostic.test.ts` exists with 3 `test(` calls [ran].
- `specgraph.ts` structure: the `run()` command dispatcher spans lines 3425–4109 (≈685 lines by my count; the review reports a 694-line command function — consistent within counting method); `loadSpec` ≈518 lines [ran]. Review: "`workflow/tools/specgraph.ts` is 4,119 lines with a 694-line command function" [relayed: review finding 2026-12-01; file length confirmed exactly].
- Commands: `status`, `check`, `plan`, `redfirst`, `lock [--selective|--clarification]`, `recheck`, `mutate` (sample/changed/classify/show/materialize/list), `compare`, `trace`, `impact`, `holes`, `fetch-upstream`, `fetch-tools`, `diagram`, `upstream-hash`; plus `specgraph-svg.ts`, `specgraph-explorer.ts`, `site.ts` [read] — README "Commands".
- Requirements: Node 22.18+ (type stripping), npm, git, curl, sha256sum; `typescript@~6.0.3` and `@types/node@~22.20.5` installed in the repo root; Java 11+ only for TLA+ units. Node refuses type stripping under `node_modules`, so "it is not installed as a package: its directory is copied into the repository and committed" (tarball + sha256 from the site) [read] — ADOPTING §2.
- Layout fixed: `spec/{nodes,constraints,decisions,upstream,holes}`, `spec/sources.json`, optional `spec/config.json`, `gen/<id>/` with `index.ts`, `check/*.test.ts`, `check/compare.ts`, `lock.json`, `redfirst.json`, `mutation.json`, `compare.json`; `tsconfig.json` strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `erasableSyntaxOnly`; `"type": "module"`. In an existing repo, a subdirectory spec root (e.g. `specgraph/`) is advised so the strict tsconfig does not cover existing code [read] — README "Project layout"; ADOPTING §3.
- ADOPTING §9 "Limits today" (verbatim points) [read] — [ADOPTING.md §9](https://kumavis.github.io/ocapn-spec-graph/ADOPTING.md):
  - targets TypeScript and TLA+ only; `mutate`/`compare` refuse TLA+;
  - fixed layout; generated code may import only other units and `node:` built-ins;
  - no `init` or import command (sections 3 and 6 manual);
  - shape: one repo, one spec root, one owner who rules, a coordinator that can start fresh agents; blindness by instruction only;
  - units are TS ES modules tested with `node --test` and `node:assert`; neither code nor tests may import an npm package (BOUND-1, NODEPS-1): "no test framework, web framework or database driver"; entry points, config, anything needing a package stay hand-written outside the spec root with no spec, lock or traceability;
  - evidence assumes code that computes values: `compare` sees returns/throws only; mutation operators do not touch awaits, effect order or I/O; parallel mutation runs collide on fixed paths/ports;
  - blindness, tier choice, adversarial loop, survivor classification, decision statuses are convention;
  - thresholds are guesses;
  - "`fresh` is not proof": five reproduced gate gaps (Q4);
  - cost figures (Q3).
- "Not suited to" UI layout, prototypes, code that must import npm packages, other languages, teams that want to hand-edit generated code [read] — ADOPTING §1.
- Distribution: GitHub Pages site with `index.html`, `ADOPTING.md`, `llms.txt`, `llms-full.txt`, raw `workflow/` files, `specgraph-workflow.tgz` (reproducible, with `workflow/VERSION`) and `.sha256`; placeholders `SITE_URL`/`VERSION` substituted at build [read] — README "Commands" (site paragraph); live [ran `curl`]: landing page titled "Adopting spec-graph driven development", version `3dc9ed23a0f82861ff76e211a1d192200c2a6b1e`, `llms.txt` index lists ADOPTING, README, WRITING-SPECS, all briefs.
- Without subagents: mechanics still work; independence is lost; partial remedies listed (checks first and committed, full mutation, owner as adjudicator, note "no blind split" in lock commit) [read] — ADOPTING §8.

### Inferences
- The "no npm imports, even in tests" rule (enforced by BOUND-1 regardless of `no-deps`) is the largest practical barrier to adopting the method outside dependency-free libraries; it is a property of the tool's constraint checks, not of the method's idea.
- A 4,119-line single file with a ~685-line dispatcher is a maintenance risk for a tool whose correctness is the method's guarantee; 5 gate bypasses were found within a week of the gates being written.

### Gaps
- Exact number of tests the runner reports at HEAD not verified (not run, per constraint).

---

## Q3. Evidence from the first project (`ocapn/`), and measured costs

### Takeaway
One project, one owner, ~2 days of commits in this repo (earlier generations predate its history): four TypeScript units fresh with 2,282 checks, one TLA+ unit stale. Strongest evidence: blind agents agreeing on first contact (TLA+ 55/55 and 142/142, with predicted state counts matching), a clean middle-tier `compare` (2000 cases, 0 unexplained), and one selective patch with 9/9 changed-line mutants killed. Mutation evidence on disk exists for one unit only. Cost: 86 delegated runs, 19.9M tokens by plain sum (≈18.7M after removing double-reported rows), coordinator excluded.

### Cited Findings

**Units and checks** [read HANDOFF §3; ran `spec:status`; ran lock.json/file counts]

| Unit | Target | Status 2026-12-02 | Checks | Reqs in lock | Impl lines | Check lines | `adv-` files | Node lines | Generation |
|---|---|---|---|---|---|---|---|---|---|
| syrup | ts | fresh | 568 | 69 | 1,066 | 5,483 | 4 | 1,414 | 1 selective patch (SYRUP-DEC-7, -DEC-17, -PREFIX-4) |
| crypto | ts | fresh | 275 | 44 | 591 | 4,646 | 4 | 1,057 | 0 patches |
| locators | ts | fresh | 977 | 57 | 675 | 2,775 | 7 | 1,036 | 0 patches |
| messages | ts | fresh | 462 | 41 | 1,224 | 5,296 | 7 | 1,359 | 0 patches; blind reimplementation + compare |
| ordering | tla | **stale-body** | 196 (locked model) | 73 locked / 93 now | (`Ordering.tla`) | 852 | 0 | 1,354 | 1 selective patch, 15 IDs |

  Check counts from HANDOFF and the review [relayed: review finding 2026-12-01 gives the same four numbers]; others [ran]. Spec totals [ran]: 6,220 node lines; 98 decisions (63 decided, 33 convention, 2 needs-owner); 110 upstream records (25 "changed"); holes 10 open (1 contradiction, 3 clarification, 1 outside-contract, 1 decision, 4 upstream-gap), 0 blocking, 91 resolved. Spec text vs code: ~6,200 lines of node text for ~3,550 lines of TS implementation [ran].

**Generations and blind agreement** [read `blog/notes.md`, `HANDOFF.md` §4]
- TS units each went spec author → blind implementer + blind check writer → adversarial code and check review → holes → lock, "two to three generations each".
- TLA+ `ordering` generation 1: 55/55 checks passed on first contact between blind model and blind properties; adversarial review: 13 of 23 injected faults (mutants by hand) survived, one real spec defect (a listener never answered), four rule branches no workload reached.
- Generation 2: 142/142, "with state counts matching the spec reviser's independent predictions exactly"; review: 69 mutants, 49 killed, 6 equivalent, 14 gaps; no model fault; one coordinator ruling refuted by the reviewer.
- Selective patch on the model: 15 of 73 requirements (21%); red-first on old model 195/196, only the predicted hold witness failing; one file, ~40 lines; locked at 196 checks; no mutation gate (tla).
- Model results are "within bounds and for fixed workloads" — nine fixed workloads, end-to-end guarantee violated in six; "The four-vat scenario is still out of reach"; largest run ~412k states; all-promise chain 4.7M states left out [read] — HANDOFF §5, §9; notes.

**Adversarial review findings** [read notes]: final TS generations: "no code faults, 28 check gaps, several spec defects". Reviewer walked each reorder trace against the pinned draft and found each step licensed (the failure mode of the owner's earlier TLA+ attempt, `ocapn/research/prior-tla-attempt.md`).

**Mutation evidence on disk** [ran]: only `ocapn/gen/syrup/mutation.json` exists; it holds 9 mutants, all killed, from the `--changed` run of the string-cap patch. Notes say full runs take 30–60 min per unit and "only samples were run" for other units; HANDOFF §5E: run `spec:mutate` on `messages` (lock warned there were no results) and on others in full. Confirms review finding "mutation evidence exists for 9 mutants of one unit only". The README claim "mutation testing of fully green suites found real gaps every time it was run" [read] rests on sampled runs whose outputs are not in the repo.

**Selective-patch run** [read notes]: syrup string length cap — two-line patch, 13 new failing tests on old code, 9/9 changed-line mutants killed. Exposed two tool faults (crashed test counted as red; a dependant left "fresh" while its test failed), both fixed.

**Blind-reimplementation run (middle tier, first use of `compare`)** [read notes; ran read of `ocapn/gen/messages/compare.json`]: op:flush wire record in `messages`; 3 of 41 requirements (7%) changed but the exported `Op` union changed → Contract changed → selective path refused. Compare: 2000 cases, 1,535 same, 465 explained (by MSG-DEC-1, MSG-DEC-3, MSG-REC-1), 0 unexplained; old checks on new code 0 failures; new checks on old code 26 failures, all citing changed IDs. Bench: one walk 1.6× slower (under 2× threshold). New code has nine files, not seven. Implementer's first run failed 3 tests, all real faults in its own code (e.g. a stored error's stack trace retaining a 160 MiB payload), fixed from test names and expected-vs-actual only.

**Costs** — `blog/agent-usage.tsv`, 86 rows (task, state, subagent_tokens, tool_uses, minutes) [ran computation]:
- Plain sums: 19,913,172 tokens; 3,946 tool uses; 1,699 agent-minutes (≈28 h; runs overlapped). First 76 rows: 17,282,123 (the figure quoted in notes and ADOPTING §9).
- Double counting: rows 37 and 47 have state "is waiting on its own background work" and are interim reports of rows 40 and 49 (same task names); rows 63, 74, 85 are resumed agents reporting cumulatively over rows 61, 73, 83 (notes confirm "344k (cumulative)" and "289k (cumulative, incl. the fix)"). Removing the five superseded rows: **≈18.67M tokens across 81 effective runs**.
- By kind (deduplicated; my categorisation of task names):

| Kind | Runs | Tokens | Median per run | Range | Agent-minutes |
|---|---|---|---|---|---|
| Node author / revise | 15 | 4.27M | 266k | 102k–499k | ~342 |
| Checks / properties (full) | 11 | 2.72M | 249k (TS only: 261k; TLA+ property writers 121k, 142k) | 121k–390k | ~356 |
| Implementation / model (full) | 13 | 2.27M | 169k (TLA+ model authors 169k, 181k) | 117k–271k | ~116 |
| Adversarial review (code, checks, model) | 12 | 2.70M | 220k | 164k–286k | ~439 |
| Selective-tier checks/code and middle-tier checks | 6 | 0.95M | — | 87k–289k | — |
| Port adversary tests | 2 | 0.17M | 83k | 76k–90k | 5 |
| Tool / method building | 11 | 2.97M | 248k | 147k–468k | ~220 |
| Research, record migration, Endo comparisons | 11 | 2.62M | 212k | 110k–415k | ~121 |

- Per change (from notes, TSV rows confirm):
  - First full generation of a TS unit, node + implementation + checks only: syrup ≈580k, crypto ≈630k, locators ≈650k, messages ≈790k; each then had one or more adversarial rounds at ~160–290k each and later regenerations.
  - TLA+ generation 2 full regeneration: reviser 344k (cumulative) + property writer 142k + model author 181k ≈ 667k; versus the later selective model patch: reviser 249k + checks 151k + model patch 143k ≈ 543k (the selective tier saved ~20% here, mostly because the node revision dominates).
  - Middle tier for a 7% requirement change (messages op:flush): reviser 200k + check writer 289k + implementer 271k ≈ **760k**, "mostly because the whole unit's code is rewritten" [read notes].
  - Syrup string-cap selective path "about 370k in total, of which the code patch was 87k" [read notes]. TSV rows 61–63 give 172k + 87k + 177k (cumulative of 172k) → 264k deduplicated; 370k matches rows 61+62+64 (64 is "Selective checks for messages MSG-FRAME-4"), so the notes' 370k may include a dependant's checks — not resolvable from the TSV.
  - op:flush ordering revision, spec only (not regenerated): reviser 499k (largest single run), plus flush design document 264k.
  - TLA+ work (rows 66–81, 86): 4.59M plain (≈23% of total; notes: "roughly a quarter").
- Wall-clock: check-writing agents up to 137.5 min (syrup gen 3 checks, 390k tokens); adversarial check review of syrup 97.8 min; full mutation 30–60 min per unit [ran TSV; read notes].
- Caveats the notes state [read `blog/notes.md` "Usage data caveats", HANDOFF §8]: figure is "what the harness reports, not billed cost"; "what exactly the token figure counts is not documented"; resumed agents report cumulatively so a plain sum double-counts; coordinator usage not included, "no figure is available for it"; at handoff "86 runs, about 19.9 million subagent tokens by plain sum".

### Inferences
- The method's per-unit cost floor in this project is roughly 0.6–0.8M subagent tokens for one blind generation plus ~0.4–0.6M per adversarial round, excluding the coordinator, for units of 600–1,200 implementation lines.
- The node revision is usually the largest single cost of a change (200–500k), so tier choice changes total cost less than the tier table suggests; measured savings of the selective tier vs regeneration: one data point (~20%).
- Agreement evidence is strong for "the text is unambiguous to these readers" (same model family; see survey §2.6 on correlated errors) and is not evidence of correctness against upstream; the adversary and mutation counts are the correctness evidence, and those are sampled/partial.

### Gaps
- No controlled comparison (same project without the method). No measurement of the thresholds. No coordinator token figure. Earlier generations' commits are not in this repository's history, so per-generation diffs cannot be audited here.
- Whether the 14 "gaps" from the TLA+ gen-2 review and 28 TS check gaps were all closed is stated in notes only, not traced here.

---

## Q4. What went wrong or is unfinished

### Takeaway
The repo is not green: `ordering` is stale with an unreviewed revision carrying an unconfirmed claim against upstream PR #277; `npm run check` exits 1 [relayed]. Coordinator misreadings, tool bugs found only in use, node growth, partial mutation evidence, 21–22 unpromoted adversary tests, decision records that violate the project's own writing rules, and stale generated views are all present. Five gate bypasses were reproduced in fixtures and are now documented in ADOPTING §9 but not fixed.

### Cited Findings

**Coordinator misreadings** [read notes, HANDOFF §7]: four in the session — "accept three" for `op:listen`; "we'll likely throw all this away"; a triage instruction turned into a standing rule; the answers-as-gifts sentence ("the wrong reading made the state space infinite and needed an artificial bound"). The PR #277 two-vat claim was misstated from a research summary and corrected after reading the PR. A coordinator recommendation ("follow the PR's concurrent-shortening rule") was accepted by the owner and "contradicted by the model inside one revision cycle". ADOPTING §7 now mandates "Restate a terse instruction before acting on it" — convention.

**Tool bugs found in use** [read notes]: string constants blanked before reaching TLC; supervisor truncating large output by exiting before the write flushed; red-first counting a crashed test as capturing the change; a dependant staying "fresh" while its test failed (dependency contract unchanged). Also: old-format locks blocked the selective path until re-locked; orphaned test processes (→ process-group supervision); stop-hook forced WIP commits "about ten times", each needing a manual `--ref` for `mutate --changed`/`compare` ("A tool-recorded 'last locked commit' would remove that"). Additive Contract changes (a type gains a member) force the expensive tier — "worth a tool rule" (not built).

**Gate gaps reproduced in fixture projects** [relayed: review finding 2026-12-01; all five of the following are now stated in ADOPTING §9 "`fresh` is not proof", read]:
1. A test file that exits before its tests run counts as a pass.
2. A full `lock` accepts hand-edited code when the node is unchanged; `status` still says `fresh` "with only a note that files differ from the lock".
3. Red-first evidence is not tied to the test files that produced it; verdict is "captured" when only some changed requirements are.
4. A dependant stays fresh after its dependency's code is regenerated under an unchanged node; `recheck` finds nothing to do.
5. A symlink under `gen/` is neither hashed nor checked.
Additionally (review, not in ADOPTING §9): `lock --clarification` needs no red-first run — confirmed in code [ran read]; the implementer brief tells the agent to run `check`, which runs the other blind agent's tests and prints failing names — brief text confirmed [read]. Note the README "Status" section lists enforced gates without cross-referencing these bypasses [read].
- Owner position on gap 4: "i kinda feel like tests are sufficient here" [owner, 2026-12-01/02, not in repo] — i.e. the owner leans to accepting it with the "run `check` on all units after every lock" workaround ADOPTING §9 gives.

**Node growth** [read notes, HANDOFF §9]: ordering node 713 → 918 (one revision) → 1,051 → 1,354 lines; "a contract that is sufficient for two blind agents is close to a model itself"; HANDOFF suggests splitting (routing; handoff; flush). All five nodes are 1,036–1,414 lines [ran].

**Stale `ordering` and the op:flush revision** [read HANDOFF §3–5, notes; ran status]: locked model = pinned draft with no ordering fix (196 checks). The op:flush revision (commit "ordering node: op:flush revision (UNREVIEWED; model and checks not regenerated)") changed 45 of 93 requirements (48%), Contract changed → full regeneration required (not done). Review: "its locked model passes 196 TLC checks"; "`npm run check` exits 1 because of the stale unit" [relayed: review finding 2026-12-01; status confirmed, `check` not run].

**The PR #277 finding (hole `ordering-0025`, class `decision`)** [read hole, HANDOFF §5A, notes]: the reviser's scratch prototype found the end-to-end guarantee violated under PR #277's concurrent-shortening rule (as amended by `7db1e2f`) on a chain of three promise-to-promise shortenings between two vats; shortest traces 22–32 steps; 1 of 5 rule variants holds in all twelve workloads and is the node's working default; decision `ordering-flush-concurrent-shortening` is `needs-owner`. HANDOFF: "one agent's prototype and its own reading of the PR's sentences. Do not present it as established, and do not suggest reporting it upstream, until step C has confirmed it." The hole text says it was found "with resolve-me resolvers always given, and no holds, defers…" [read, `ocapn/spec/holes/ordering-0025.md` line 43]. `ocapn/research/flush-prototype/README.md`: "It is not the generated model and has not been reviewed."
- Review finding: reproduced with the reviser's own prototype, but it depends on vats forwarding queued messages at once — it does not arise when vats hold them, which is what the reference implementation (Endo) does; the prototype cannot be run as committed; the node is not ready for blind regeneration [relayed: review finding 2026-12-01; the "no holds" condition is consistent with the hole text and with the owner-decisions file noting "Endo holds"; runnability not checked].
- Owner's "follow the PR" / "no parking" decisions were committed before the impact was known, at the owner's request [read `ocapn/research/owner-decisions-flush.md`].

**Open holes** [ran `spec:holes`]: `syrup-0026` (contradiction, overridden non-blocking), `locators-0015`, `locators-0016`, `messages-0011`, `shared-0010` (CapTP upstream records pinned to the superseded November draft), `ordering-0001`, `-0003`, `-0005`, `-0022`, `-0025`. HANDOFF §5E also lists five unrecorded node silences reported by the messages implementer (not yet holes) and an `affects` fix pending.

**Unpromoted adversary tests**: 22 `adv-*` files across the four TS units (syrup 4, crypto 4, locators 7, messages 7) [ran]; review counts 21 adversary-written tests not promoted into nodes [relayed: review finding 2026-12-01]; HANDOFF §5E: "`adv-` tests in the TypeScript units still need promoting into their nodes". The method says pending promotion means the next change should be a full regeneration (README tier rules), so these block the cheap tiers in principle (convention).

**Spec audit of `ocapn/spec`** [relayed: review finding 2026-12-01, confirmations ran]:
- The writing guide's search (WRITING-SPECS §7) flags 196 files — **confirmed**: 196 files, 800 hit lines out of 324 `.md` files under `ocapn/spec/` (430 lines in decisions, 187 holes, 137 nodes, 44 `upstream-divergences.md`).
- ~30 of 63 `decided` records contain only attribution ("triaged against another implementation … it does the same", "PM judgment") — **partly confirmed**: 34 of 63 decided records match a crude grep for these phrases; sample lines: "Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request …): decided — Endo does the same; the working choice stands." and "Ruling (2026-11-26, PM judgment at the owner's direction): keep…". Whether each contains *only* attribution was not checked.
- 25 upstream records quote a newer source version than the pinned commit the nodes follow — `spec:status` shows 25 "upstream-changed" warnings against CapTP/Implementation Guide line ranges, tracked by hole `shared-0010` [ran].
- Generated views predate the fifth unit — **confirmed**: `ocapn/spec/explorer-data.json`, `graph.svg` and `ocapn/README.md` were last committed 2026-11-27 01:10, before the ordering node's first commit (06:51); `explorer-data.json` contains no `"ordering"` key; `ocapn/README.md` still says "all four units fresh … 77 decisions (56 decided, 21 …)" vs 98 now.
- Mutation evidence for 9 mutants of one unit only — **confirmed** (above).

**Agnosticism audit** [relayed: review finding 2026-12-01; each point is also stated in ADOPTING §1/§9, read]: generated units cannot import npm packages even in tests; `compare` and mutation see returned values, not effects; targets TS and TLA+ only; no `init`; blindness by instruction only.

**Other unfinished items** [read HANDOFF §5–6, notes]: no TypeScript runtime/session layer (`messages` only encodes/decodes), so the `ordering` model's `models:` target does not exist; no mutation or refinement comparison for TLA+; no link between model and code except through the spec; four-vat scenario out of reach; blog post not written (due "after op:flush lands all the way through", scope unconfirmed with owner); `e2e-reference-fifo` guarantee wording awaiting owner.

### Inferences
- The project demonstrates the method's failure-recovery loop (model contradicting a recommendation within one cycle), but the most consequential claim it produced (against PR #277) has not passed the method's own blind-regeneration and adversarial gates, and the review suggests it is conditional on an implementation choice Endo does not make.
- About half the `decided` records are written in the form the owner and WRITING-SPECS §1 now say is not spec text ("who chose", "pointer elsewhere"), so the first project does not yet meet the method's own writing standard; the guide was written after the corpus (2026-12-01) and revised against it.

### Gaps
- Fixture reproductions of the gate gaps are not in the repo; only their description (ADOPTING §9).
- Whether the ordering prototype runs as committed was not tested here.

---

## Q5. The owner's stated goals and positions

### Takeaway
The owner wants an "extreme" spec-as-source method in which the spec graph (including links to code) is the primary, exacting, self-contained product and code is a downstream build kept unless the spec diverges dramatically; adoptable in a new repo by pointing an agent at one document; with adversarial review and a hole-feedback protocol built in. The owner is pragmatic about some tool gaps ("tests are sufficient") and rules tersely, which the coordinator repeatedly misread.

### Cited Findings
- "The idea as it started" [read `blog/notes.md`]: "'Extreme' spec-driven development: the code is never wrong, only the spec is; generated code affected by a spec change is thrown away and regenerated." "The spec is a graph, so a change has a minimal blast radius, and each piece of code is linked to the spec parts it realises." Goals stated along the way: "no doc–code drift; not being stuck on the current implementation; spec iteration able to drive architectural change; an adversarial review loop as part of implementation; a protocol for flowing spec holes back into the spec; a graph of arbitrary depth." Reframing: "the workflow is the product; the OCapN spec graph and the OCapN implementation are one project that uses it and must stay separate."
- Statement (a) [owner, 2026-12-01/02, not in repo]: "the spec graph is meant to be a linked graph of spec items including links to code. the intention is to edit the spec and treat that as the primary product, and the code as a downstream build result, but with the negotiation that its inefficient to throw the code away unless the spec has diverged dramatically. the spec text should be exacting and contain all needed information. 'user said x' and 'same as endo' doesnt make sense here." This is reflected in the 2026-12-01 rewrite: README opening and WRITING-SPECS §1 ("Three kinds of sentence fail … *Who chose* … *A pointer elsewhere* … *History*") [read]. Note the shift from "thrown away and regenerated" (original idea) to "kept by default" (statement (a), README).
- Statement (b) [owner, not in repo]: wants to adopt the method in a new repository by pointing an agent at one document — realised as `ADOPTING.md` ("Written for an agent with a shell in that repository") published at https://kumavis.github.io/ocapn-spec-graph/ADOPTING.md with `llms-full.txt` [read; ran curl].
- Statement (c) [owner, not in repo], on the dependant-stays-fresh gap: "i kinda feel like tests are sufficient here."
- `ocapn/research/owner-decisions-flush.md` [read]: "our implementation should try to adopt TLA+ first, then add op:flush and see how the code rework plays out. commit incrementally"; "the TLA+ would not need a full implementation, just the relevant parts"; "the idea is the spec graph changing should update the TLA implementation as well"; on the earlier attempt: "i dont want our implementation to be too influenced by this approach, so separate the agents that touch this and work on the other"; "promises and answers can be gifts…"; "\"The alternative\" is correct, verify against endo"; on wire shape: "follow pr"; on trigger: "2 vat coverage is essential. the other part of this where flush is important is promise shortening". The file records questions beside one-word answers ("yes", "ok") because "several answers were one word and only make sense with the question" (notes).
- HANDOFF §7 owner rules [read]: writes short — restate readings first; only what the owner said is `decided`; never treat a subagent report as approval; "Wants incremental commits. No pull requests unless asked."; "'Thrown away' means the generated code affected by a spec change, not the whole build."
- HANDOFF §8 [read]: owner wants a blog post on the development experience — what went well, what did not, suggestions, token usage per kind of task; "The owner asked for what did not go well as much as what did"; owner found space-time diagrams the most useful artifact of the earlier attempt.

### Inferences
- Statement (a) and the WRITING-SPECS rules are in direct tension with ~half the existing `decided` records (Q4), which use exactly "same as endo"-style justification; bringing the first project up to the owner's standard is unfinished work.
- Statement (c) signals the owner accepts convention-level coverage for some mechanical gaps when tests catch the consequence; recommendations should distinguish gaps tests catch (dependant drift) from gaps they cannot (hand-edited code accepted by full lock, symlinks, early-exit test files).

### Gaps
- No stated owner position on: the TLA+ PR #277 finding's disposition, target audience for the method, multi-owner/team use, or npm-dependency support.

---

## Q6. Work done 2026-12-01/02 (review-period changes)

### Takeaway
All 2026-12-01 work was on documents and distribution, not on the project or the tool's gates.

### Cited Findings
- Commits 2026-12-01 [ran `git log`]: `7189abb` site generator and Pages deploy; `8997158` ADOPTING.md; `69e06e5` WRITING-SPECS.md and documents "reframed around the linked graph and keeping code by default"; `6d0344c` documents made project-agnostic "beyond the name check; second guard test"; `1a71243` WRITING-SPECS revised against the first project's corpus; `3dc9ed2` agnosticism review of the guide; `ca1b6b3` ignore agent worktrees.
- README running example is an invented `pricing`/`invoice` project ("Every id … is **illustrative**") [read README lines 33–37].
- Sizes: README 1,426 lines; ADOPTING 484; WRITING-SPECS 532 [ran].
- Relayed list of work done (ADOPTING, WRITING-SPECS, site and public Pages with docs and tarball, invented running example, second agnosticism guard test) [relayed: review finding 2026-12-01] — all confirmed by commits and files above.
- No tool gate fixes were committed after the review; the gaps are documented as limits (ADOPTING §9) instead [ran git log; read].

### Inferences
- The public-facing documentation is candid (limits, guesses, convention-vs-mechanism), which is unusual among comparable SDD tools; but the public entry point now invites adoption of a tool with five known, unfixed gate bypasses and a first project whose last unit is stale.

### Gaps
- Pages deploy run history and any adoption by others: not observable from the repo.
