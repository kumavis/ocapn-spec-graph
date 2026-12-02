# Spec graphs and selective regeneration: mechanism-level profiles of the closest 2026 work

Prepared 2026-12-02. The compared method ("spec-graph driven development", SGDD below) has repository history from 2026-11-26. **Every item profiled here predates that date** (the latest is 4 Nov 2026 or earlier). Sources were read through a fetch-and-summarise tool, so quotes are as that tool returned them. Where a page was truncated or could not be loaded, this is stated.

Two corrections to the brief and the first-pass survey, both from the arXiv pages:
- The Spec Growth Engine author is **Hartwig Grabowski** (Hochschule Offenburg), not "Piotr Grabowski". See [arXiv 2606.27045](https://arxiv.org/abs/2606.27045v1) and [arXiv 2610.11725](https://arxiv.org/html/2610.11725).
- The Spine context assembler and the merge gate are described in the **first** paper. The implementation paper describes a commit-time "gate" CLI and does not describe the Spine (see section 1).

---

## 1. Spec Growth Engine (Grabowski): nodes, contract/design, Spine, ownership paths, drift gate, primacy, implementation and evidence

### Takeaway
SGE is a **spec-anchored, code-primary** method. One SPEC.md per C4 node separates an outward contract from an inward design. A deterministic engine compares an "Intent Graph" built from the specs with an "Evidence Graph" built from static analysis of the code (mainly imports). Structural drift blocks the merge or commit. Nothing is hashed, nothing is regenerated, and there is no behavioural drift check. The only evidence is one toy example in the second paper (a number-guessing game run in three modes). Code is Apache-2.0.

### Cited Findings

**Dates and identity**
- Paper 1: "The Spec Growth Engine: Spec-Anchored, Code-Coupled, Drift-Enforced Architecture for AI-Assisted Software Development", by Hartwig Grabowski. v1 25 Jun 2026 (21 KB), v2 9 Oct 2026 (23 KB) — [arXiv abs](https://arxiv.org/abs/2606.27045v1)
- Paper 2: "Implementing the Spec Growth Engine: Preventing Spec-Code Divergence, and Growing the Spec with Agents", v1 8 Oct 2026 — [arXiv 2610.11725](https://arxiv.org/html/2610.11725)

**Operational meaning of the slogan**
- "Spec-anchored": every node has a spec. "Code-coupled": code and spec change in the same commit. "Drift-enforced": divergence blocks merge — [paper 1 HTML](https://arxiv.org/html/2606.27045)

**Primacy**
- Code is primary. The spec is a "verified contract", not the generative source. The paper rejects spec-as-source because of nondeterminism. The agent updates the spec in the same commit, the engine checks it, and a human reviews contract-level changes — [paper 1](https://arxiv.org/html/2606.27045)

**Node**
- One architectural entity is one node, "materialised as one SPEC.md" with a `kind` field. Kinds sit at the C4 levels system, container, component and code.
- Source files "carry at most a short header" — [paper 1](https://arxiv.org/html/2606.27045)
- Paper 2's schema: `kind` (system/container/component), a contract (`provides`, invariants, error behaviour), acceptance criteria, `depends_on`, code globs, and a status (specd → implemented → verified). There is also a root ARCHITECTURE.md and a `.sge/` directory of records — [paper 2](https://arxiv.org/html/2610.11725)

**Contract/design separation**
- **Contract** is "outward": interfaces, invariants, types, error behaviour, acceptance criteria. **Design** is "inward": internal approach, children, implementation constraints. Neighbours may read only the contract. The paper frames this as Parnas information hiding — [paper 1](https://arxiv.org/html/2606.27045)

**Edges and ownership paths**
- Two edge types. **Ownership** edges form a tree ("consists of / realised by"). **Dependency** edges form a DAG.
- "N may use D's contract, never D's design or code."
- Context reaches one hop only — [paper 1](https://arxiv.org/html/2606.27045)

**Spine context assembler**
- The Spine is the ownership path from the root to N.
- `Context(N)` = root invariants (ARCHITECTURE.md) + the Spine's contracts + N's full spec + one-hop dependency contracts + N's own code.
- Excluded: siblings, dependency designs and code, transitive dependencies, grep results. "The agent does not search freely."
- The assembler is deterministic. When context is insufficient it emits a diagnostic instead of widening: "The default repair is to fix the spec graph, not to widen the context." — [paper 1](https://arxiv.org/html/2606.27045)

**Drift gate (paper 1)**
- The Intent Graph is built from contracts, invariants and acceptance criteria. The Evidence Graph is built from "static code analysis" of "imports/exports routes/events tests".
- **Hard errors (block merge):** orphan code; undeclared dependency; a dependency bypassing the contract (importing internals); a missing dependency contract.
- **Warnings:** a declared dependency without code evidence; a public export not in the contract; contract behaviour without test evidence.
- No hashing is described — [paper 1](https://arxiv.org/html/2606.27045)

**Floor checks and gates (paper 2)**
- Three deterministic "floor" checks:
  - `validate`: graph well-formedness.
  - `drift`: builds an import graph for Python, TS/JS, Java/Kotlin and Dart. A cross-node import that is not a declared dependency blocks. Unowned files and unmatched globs are reported.
  - `lifecycle`: "verified" requires recorded passing test evidence and no open waiver.
- Every change is classified HARD, SOFT, AUTO or NONE. "Breaking" changes fail safe, and any invariant change counts as one.
- Decision requests "grant nothing" and hold a node back from verified. Waivers come in four kinds, expire, and then block.
- Configuration switches: a draft gate (D0/D1/D2, with a 0.6 confidence threshold for D2 self-saves), a HARD-change delegation, and a run mode (off/on/unsupervised). With two floor styles this gives 18 configurations.
- Agents run on the Codex CLI in rounds, under a deterministic stop/resume rule. A reviewer-model "goal check" (H′) names gaps — [paper 2](https://arxiv.org/html/2610.11725)
- Core claim: "an autonomous run is worth only as much as the deterministic instance that measures it afterwards." — [paper 2](https://arxiv.org/html/2610.11725)

**Governance and capabilities**
- Four actors: Human Architect, Planner Agent, Coding Agent, and Engine ("authors no intent").
- "Authority follows blast radius and reversibility."
- A Capability Registry gives each `cap:<name>` one providing node and flags duplicates.
- Six growth rules (Behaviour, Decomposition, Dependency, Boundary, Internal design, C4 promotion) each name the artefacts to update together — [paper 1](https://arxiv.org/html/2606.27045)

**Maintenance cost and context limits**
- Overhead is one SPEC.md per component or above, plus ARCHITECTURE.md. The paper calls this "substantially less" than traditional documentation, without measurement.
- The "Dumb Zone" (about 40% context fill) is "a rule of thumb from coding-agent practice, not a proven threshold" — [paper 1](https://arxiv.org/html/2606.27045)
- Paper 2 gives no data on context limits or graph maintenance cost — [paper 2](https://arxiv.org/html/2610.11725)

**Evaluation**
- Paper 1 reports no empirical evaluation. It has only a worked checkout/discount example — [paper 1](https://arxiv.org/html/2606.27045)
- Paper 2 runs one number-guessing game in three modes, with the same goal and model each time:

  | Mode | Components | Tests | Outcome |
  |---|---|---|---|
  | By hand with help | 2 | 47 | done after 3 goal checks (43→46→47 tests) |
  | Supervised | 3 | 130 | "asking", 15 min |
  | Unsupervised | 4 | 229 | "unchecked", 32 min |

  — [paper 2](https://arxiv.org/html/2610.11725)
- **Node growth / rewording:** one revision compacted a 55-line spec to 50 lines. The engine flagged it HARD "because it cannot tell rewording from a change" — [paper 2](https://arxiv.org/html/2610.11725)

**Failure cases (paper 2)**
- A planner that could not delete a key wrote a pointer instead, changing a contract another node used.
- The goal check was cut off at a provider's output limit, so the run reported "unchecked".
- A decision made inside a round was missing from the closing line.
- A run reported "blocked" when it was really waiting for the human.
- The engine defects were fixed after the runs.
- All roles used one hosted model, so the reviewer reviewed its own model's output — [paper 2](https://arxiv.org/html/2610.11725)

**Stated limits**
- SGE needs a static dependency graph. Dynamic DI and plugin architectures need annotations.
- Governance overhead is "real for fast-moving teams" — [paper 1](https://arxiv.org/html/2606.27045)

**Code**
- https://github.com/grabow/spec-growth-engine, Apache-2.0, 27 commits, 5 stars, labelled a research prototype.
- The README documents `uv run python cli.py gate <project>` and `cli.py install-hook <project>` (runs the gate on each commit). Its example is a Pong game — [GitHub](https://github.com/grabow/spec-growth-engine)

### Inferences
- **SGE has and SGDD lacks:**
  - C4-level hierarchy with an ownership tree.
  - A deterministic context assembler that bounds what an agent sees, including the parent chain's contracts.
  - A capability registry against duplicate providers.
  - Graded human-approval gates (HARD/SOFT/AUTO) with expiring waivers.
  - Multi-language import-graph drift detection.
  - Applicability to existing hand-written code.
- **SGDD has and SGE lacks:**
  - Code as a generated, locked artefact (hash lock, hand-edit detection).
  - Per-requirement change detection and tiered regeneration.
  - Blind implementer/test-writer split, mutation and red-first gates.
  - Generation comparison.
  - Behavioural vectors.
  - Holes as records.
- SGE's drift gate is **structural** (imports versus declared dependencies). SGDD's lock is **textual/provenance** (hashes). Neither alone detects behavioural drift. SGDD relies on tests and `compare` for that.
- SGE's "cannot tell rewording from a change" is the problem SGDD addresses with a declared `clarification` lock. It is worth citing as a convergent observation.
- SGE's "one-hop contract-only" rule is the same as SGDD's contract-only `depends`. Both cite Parnas-style information hiding.

### Gaps
- Paper 1's exact SPEC.md grammar was not given in the fetched text.
- Repository commit dates and the cockpit command reference were not read; GitHub API access was refused in this session.
- I could not confirm whether the Spine assembler is implemented in code or only in paper 1.

---

## 2. Spec Graph (oco-adam): node and edge types, schema, manifestation, the equivalence claim, tooling, dates

### Takeaway
Spec Graph is a JSON graph format plus an MCP server, published Feb–Mar 2026. It defines "completeness" as: any two manifestations by a capable agent are equivalent. **No procedure tests that claim**: no two-agent experiment, no lock, no code traceability, no change or re-manifestation process. It predates SGDD by about nine months and shares the name and the "two agents agree" aim.

### Cited Findings
- **Nodes** are "atomic specification entries", each capturing "a single decision, behavior, concept, or constraint".
- **Grouping nodes** are `feature` and `layer`.
- **Edge kinds** are named as dependency, constraint, implementation and containment.
- The format is JSON, with JSON Schemas "for validating spec graph files".
- Agent tooling "typically via MCP" is the "primary interface to the graph" — [Introduction](https://oco-adam.github.io/specgraph/docs/introduction)
- **Node types** on other pages: behavior, decision, domain, constraint, policy — [Manifestation](https://oco-adam.github.io/specgraph/docs/manifestation/overview); [Completeness](https://oco-adam.github.io/specgraph/docs/theory/completeness)
- Commit history adds a `foundation` type (0.5.0, 4 Mar 2026) and a rename "invariant→constraints and constraint→policy" (19 Feb 2026) — [commits](https://github.com/oco-adam/specgraph/commits/main)
- **The claim:** a graph is "the minimal structure that, when processed by a capable implementing agent, will always produce logically equivalent manifestations". Two agents "should produce" systems "indistinguishable across every dimension the designer specified" — [Introduction](https://oco-adam.github.io/specgraph/docs/introduction)
- **Formal definition:** "A Spec Graph G is **complete** with respect to implementing agent A if" any two manifestations M₁ ≡ M₂.
- "Equivalence is **parameterized by the node types present in the graph**."
- "Determinism is the asymptote; predictability is the practical achievement."
- The page gives no procedure for assessing completeness — [Completeness](https://oco-adam.github.io/specgraph/docs/theory/completeness)
- **Manifestation** has six conceptual phases: parse `graph.json`, traverse, orient, scaffold (decision/domain nodes), implement (behavior nodes), verify ("run each node's verification criteria").
- No lock, no node-to-code mapping and no re-manifestation process is described — [Manifestation](https://oco-adam.github.io/specgraph/docs/manifestation/overview)
- **Tooling and dates:**
  - A "graph integrity checker" landed 8 Feb 2026.
  - The `@specgraph/mcp` package was added 23 Feb 2026, with typed query/write tools and "upstream context tools" (24 Feb).
  - The earliest visible commit is 8 Feb 2026 (older history exists). The latest visible commit is 4 Mar 2026 — [commits](https://github.com/oco-adam/specgraph/commits/main)
- npm `@specgraph/mcp`: first published 2026-02-23. Versions 0.1.0 → 0.5.0 (2026-03-04); latest 0.5.1, last modified 2026-03-04. MIT — [npm registry](https://registry.npmjs.org/@specgraph%2fmcp)

### Inferences
- Activity appears to stop in early March 2026 (npm modified 2026-03-04, last visible commit 4 Mar). It looks dormant from then until December 2026, but I did not verify this on the default branch beyond page 1.
- **Spec Graph has and SGDD lacks:** a machine-readable JSON graph with JSON Schema, an MCP query/write API, and a formal completeness definition parameterised by node types.
- **SGDD has and Spec Graph lacks:** everything downstream of the spec (lock, staleness, tiers, tests, blind split, `compare`). SGDD also *operationalises* the "two agents agree" claim through the blind implementer/check-writer split and generation comparison.

### Gaps
- The full edge schema and the Examples page were not read.
- I could not tell whether any worked example was ever manifested twice.

---

## 3. Outcome Engineering Spec Tree (`spx`): structure, lock files, staleness, decision records, regeneration, date and people

### Takeaway
A filesystem tree under `spx/`. Numerically prefixed `.enabler` / `.outcome` directories each co-locate a spec, `tests/` and `spx-lock.yaml`, which holds the git blob hashes of the spec and each test file. A changed hash makes the node stale, and staleness bubbles to the root. `spx lock` rewrites the lock only when the tests pass. The lock does **not** hash implementation files.

The tool is by Simon Heimlicher (npm maintainer). It was first published on npm 2026-03-16, and the site repository started 2026-02-23. When `spx-lock.yaml` was introduced is undated; an earlier SPX used `tests/DONE.md`.

### Cited Findings
- **Structure:**
  - `spx/` root with one `spx-cli.product.md`.
  - Node kinds: product file, ADRs (`.adr.md`), PDRs (`.pdr.md`), `.enabler` and `.outcome` directories.
  - "Numeric prefixes encode dependency order. Lower numbers are dependencies for higher ones."
- **Lock:** schema `spx-lock/v1`. It records a git blob hash for the node's spec and a list of test files with their blob hashes. "Every `blob` is a Git blob hash." The lock records agreement "at the time of writing".
- **States** are valid, stale and needs work (no lock means needs work). Parents inherit the worst child state.
- **Commands:**
  - `spx status` shows the changed file and its old and new hashes, without running tests.
  - `spx lock` runs the tests and rewrites only if all pass.
  - `spx verify` compares hashes only.
- **Decision records:** ADRs (architecture) and PDRs (product: pricing, compliance, retention) sit beside the specs they affect. Agents read the records on the root-to-node path.
- **Context injection:**
  - The CLI walks from the product node to the target and injects ancestor specs and lower-index siblings' specs.
  - It excludes test files and higher-index siblings. Example: `43-status-rollup.outcome`.
- **Change propagation:**
  - Editing a spec makes every lock in its subtree stale.
  - The human writes the outcome hypothesis and assertions; the agent writes the tests and the implementation.
  - "every agent starts from the spec — not the implementation"; on failure the agent steps back to the spec.

  — [outcome.engineering](https://www.outcome.engineering/)
- **spx repository:** "Fast, deterministic CLI tool for spec workflow management". MIT, 6,229 commits, README release 0.11.0, `methodology/4.0` directory.
  - It describes itself as supporting the "spec-as-source methodology, Outcome Engineering".
  - Commands include `spx verification run|compare|reconcile`, `spx orchestration lock`, `spx session handoff/pickup`, and `spx spec status|next|context`.
  - Authoring lives in a separate "product-tree" Claude Code plugin — [GitHub outcomeeng/spx](https://github.com/outcomeeng/spx)
- **npm `@outcomeeng/spx`:** first published 2026-03-16 (0.1.0); dist-tag latest 0.9.0; last modified 2026-10-09. Author "Outcome Engineering", MIT, maintainer `simonheimlicher` — [npm registry](https://registry.npmjs.org/@outcomeeng%2fspx)
- **Site repository:** earliest visible commit 23 Feb 2026 ("Outcome Engineering site with landing page and Mintlify docs"); a "Spec Tree" visualisation commit on 24 Feb 2026; latest visible 9 May 2026. No visible commit mentions spx-lock — [commits](https://github.com/outcomeeng/outcome.engineering/commits/main)
- **Earlier SPX:** described as a Spec-Driven Development framework by Simon Heimlicher, © 2025–2026, with a hierarchy of capabilities → features → stories and status "through filesystem conventions". No lock or hash mechanism is mentioned — [spx-sh about](https://spx-sh.pages.dev/about)
- A search summary says an earlier convention used `tests/DONE.md` as the done marker, and a rule to decompose a node with more than 7 assertions — [search result: spx-sh](https://spx-sh.pages.dev/cli) (read-secondary)

### Inferences
- **The lock is the nearest mechanical precedent to SGDD's lock**: per-node hashes, staleness, and a lock gated on passing tests. But it binds spec↔tests, not spec↔generated code, so it cannot detect hand edits to the implementation.
- It is a **tree with order-by-prefix**, not a graph with contract-only dependencies. Its context injection (ancestors plus lower-index siblings, full specs) is broader than SGE's one-hop contracts or SGDD's `depends` contracts.
- There are no per-requirement hashes, no tiers, no thresholds and no generation comparison. However, `spx verification compare/reconcile` exists, and I did not read what it compares.
- The Spec Tree concept is dated to at least 24 Feb 2026 and the tool to 16 Mar 2026. Both predate SGDD's 2026-11-26. **When `spx-lock.yaml` first appeared is not established**; it could be as late as autumn 2026, given the earlier DONE.md design.

### Gaps
- The Wayback Machine CDX API connection failed through the proxy (three attempts).
- GitHub API access to `outcomeeng/spx` was refused, so the commit that introduced `spx-lock.yaml` could not be found.
- What `spx verification compare` and `spx orchestration lock` do is not read.

---

## 4. Jouaid, "Selective Regeneration in LLM Workflows When Specifications Change" (24 Sep 2026)

### Takeaway
A deterministic planner over a dependency graph from source sections (stable logical IDs plus text) to generated artefacts (rules, tests). It classifies each section change and emits a Preserve / Review / Regenerate / Retire-after-review plan. There is a small dependency-free JS reference implementation with 16 tests. There is no evaluation and no lock ("This guard is not a lock"). It is the closest precedent for per-requirement invalidation, but uncertainty goes to human review rather than to evidence gates.

### Cited Findings
- **Author and date:** Adam Al Jouaid, 24 Sep 2026 — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Data model:**
  - Source sections: stable logical ID (e.g. `approval`), scope, position, text. Matching IDs across versions is "a separate problem".
  - Policy versions record the generation configuration.
  - Artifacts: ID, revision, `dependsOn`, `lineageComplete` flag, a check.
  - Fingerprints cover the target policy, the generation configuration and an artefact snapshot.
  - Content hashes detect differences but cannot show that two texts are revisions of the same requirement — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Classification:**

  | Change | Result |
  |---|---|
  | Same text, identity and scope | unchanged |
  | Same text, new position | moved (preserve, update reference) |
  | Threshold change in the one supported sentence form | changed |
  | Paraphrase, negation, exception, uncertain scope or identity | review |
  | Missing from a complete new version | deleted → review affected outputs |
  | Missing from an incomplete import | review, no inferred deletion |

  Review is also triggered by unknown lineage, a changed generation configuration, or a new clause ("a new exception may affect existing rules without recorded edges") — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Dependent tests:**
  - Found by reachability through `dependsOn`; shared descendants are returned once.
  - Reachability does not decide outcome change; domain logic does.
  - Example: a €600 test regenerates because its outcome changes. A €900 test goes to review (same outcome, references may need updating). A combined test regenerates conservatively — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Automated:** classification of one sentence form, traversal, plan production, rejection of stale plans.
- **Human:** uncertain cases, and approval of the exact revision ("approval should not transfer to generated replacement text").
- **Not implemented:** semantic matching (suggested as LLM or embedding proposals) — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **"This guard is not a lock":** the staleness check can race with writes. Applications need transactions or conditional writes — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Implementation:**
  - A JavaScript reference in a ZIP download, with no model calls and no dependencies. Run `node --test planner.test.mjs` and `node run.mjs` (Node ≥ 22.23.3).
  - 16 passing tests, covering cycles, duplicate IDs and stale plans.
  - No benchmark. The author recommends measuring classification work, generation calls, tokens, review effort and missed errors before claiming savings — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
- **Failure modes named:**
  - Missing or incorrect dependency declarations.
  - Ambiguous identity matches.
  - Small edits with large consequences ("require" → "do not require").
  - Scope change by moving a sentence.
  - New exceptions with no edges.
  - Stale plans and races.
  - Unreliable lineage favouring a full rerun; a full rerun can be simpler for small specs.

  — [essay](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)

### Inferences
- **Close to SGDD's `plan`:** both name the changed IDs and walk links to the tests and code that cite them.
- **Jouaid has and SGDD lacks:**
  - An explicit "moved" class (position change keeps the content).
  - Treating a changed generation configuration as a reason for review.
  - "Retire" as a first-class action for removed requirements.
  - Concern for plan staleness and races.
- **SGDD has and Jouaid lacks:**
  - Evidence gates (red-first, mutation of changed lines) in place of human review.
  - Tiers and drift thresholds.
  - Hashes of generated files.
  - A blind split and generation comparison.
- **On classifying the change:** SGDD's declared clarification/behaviour-change, plus a vector that tells old from new, does by authoring discipline what Jouaid attempts by text classification.

### Gaps
- The ZIP reference code was not downloaded or inspected.

---

## 5. traceSDD / "Citation Discipline in Spec-Driven Development" (Panda, 28 Jun 2026)

### Takeaway
Mandatory line-level `# [REQ-XXX.Y.Z]` citations in generated Python let a one-grep set-difference check detect injected out-of-spec code (true detection rate 86–88%, 0% false positives). They also **lower lexical similarity between repeated generations**, compared with the same REQ-format spec without citations: LSS 0.535 vs 0.745 for Claude Sonnet 4.6, d ≈ −0.73, p ≈ 0.004; 0.510 vs 0.644 for GLM-5-turbo, d = −0.72, p < 0.001. The penalty is concentrated in easy and small tasks. Functional correctness was unaffected.

### Cited Findings
- **Paper:** "Citation Discipline in Spec-Driven Development: A Cross-Model Empirical Study of Output Determinism and Automated Hallucination Detection in LLM-Generated Code", Subham Panda, arXiv 2606.30689v1, 28 Jun 2026. No code repository is given — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Format:** "a hierarchical REQ-XXX.Y.Z specification format with mandatory inline citation annotations" on each non-trivial line. The fetched text does not state how compliance is enforced: prompt, validator or post-processing — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Checker:** "extract all REQ IDs cited in the generated code, subtract the set of valid REQ IDs from the specification, and flag any orphans" — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Setup:**
  - Study 1: Claude Sonnet 4.6, 20 Python tasks, 240 implementations.
  - Study 2: GLM-5-turbo, 50 tasks in 8 domains, 600 implementations.
  - Four conditions: traceSDD cited, traceSDD uncited (same REQ spec), Spec Kit prose, OpenSpec with YAML trace files.
  - Three independent cold-start sessions per task and condition.
  - Injected hallucinations: H-SCOPE, H-PRIOR, H-OVER, citing fake IDs such as REQ-099.1.1, which still pass functional tests — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Determinism metric:** LSS, the difflib SequenceMatcher ratio on **comment-stripped**, whitespace-normalised code.

  | Condition | Claude mean LSS | GLM mean LSS |
  |---|---|---|
  | traceSDD cited | 0.535 | 0.510 |
  | traceSDD uncited | 0.745 | 0.644 |
  | Spec Kit | 0.460 | 0.434 |
  | OpenSpec | 0.487 | 0.480 |

  - Cited vs uncited: Claude d = −0.73 (table) or −0.76 (text), p = 0.004 or 0.003 (the paper reports both); GLM d = −0.72, p < 0.001.
  - Cited vs Spec Kit: cited is *higher* (Claude d = 0.47, p = 0.049; GLM d = 0.42, p = 0.003).
  - Cited vs OpenSpec: not significant.
  - GLM subgroups: penalty d = −1.85 for easy tasks and −0.95 for small tasks; not significant for hard (−0.34) or large (−0.21) tasks.

  — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Detection:**
  - True detection rate 86.4% (Claude) and 88.0% (GLM); 0% for all other conditions; 0% false positives.
  - About 12% of hallucinations went uncited and evaded the check.
  - Functional tests passed 100% in all conditions — [arXiv HTML](https://arxiv.org/html/2606.30689)
- **Conclusion:** "citation annotations trade determinism for verifiability". The paper recommends citations for regulated work, and uncited REQ format where determinism matters more.
- **Limits:**
  - Python, about 50–1,000 lines.
  - Two models.
  - Injected rather than organic hallucinations.
  - LSS is lexical, not behavioural.
  - The Claude study is underpowered — [arXiv HTML](https://arxiv.org/html/2606.30689)

### Inferences
- **"Reduced consistency" is lexical similarity only** (comment-stripped code text), not behaviour. SGDD's `compare` measures behaviour, so the finding does not directly bear on whether `compare` will report unexplained differences.
- **The penalty is not the comments themselves.** Because comments were stripped before measurement, citation discipline changes the code's *structure* (plausibly finer-grained statements so that each line maps to one requirement). That is a real effect on generated-code shape.
- **The biggest lever is the requirement format.** Structured REQ IDs raised similarity well above prose specs (uncited 0.745 vs Spec Kit 0.460). This supports SGDD's numbered requirements more than it counts against `// req:`.
- **Citation granularity differs.** SGDD's `// req:` comments are per location, not per line, and are paired with test names. The orphan check is the same idea as SGDD's traceability constraint in the code→spec direction.

### Gaps
- The prompt text and the enforcement mechanism for citations were not visible in the fetched text.

---

## 6. AfterVibe (Paltenghi & Chandra, Meta, 10 Jul 2026) and mcp-emacs issue #132 (30 Sep 2026): blind re-implementation as a test of spec strength

### Takeaway
**AfterVibe carried it out.**
- A spec is recovered from an agent session's diff and transcript.
- A fresh agent re-implements from the spec alone, from the same base commit.
- A three-tier verifier scores equivalence (tests, independently extracted verification conditions, LLM alignment judge).
- A refinement loop strengthens weak specs.
- On 72 internal Meta tasks, the mean score rose from 5.06 to 5.74 (out of 6). Regenerations were structurally diverse but functionally convergent.

**mcp-emacs #132 is a proposal only.** It is open, with no comments, linked PRs or results. It proposes per-area blind regeneration in a scratch worktree, a diff against HEAD, classification of differences (spec gap / acceptable variance / drift), and two models, where agreement means the spec binds.

### Cited Findings

**AfterVibe**
- arXiv 2607.09900v1, 10 Jul 2026, Matteo Paltenghi and Satish Chandra, Meta — [arXiv HTML](https://arxiv.org/html/2607.09900)
- **Recovery:** an LLM reads the diff and the conversation trajectory and writes a spec. It has three prose sections (Intent and Rationale, Essential Design Decisions, Undiscoverable Facts) plus a checklist of declarative requirements. Abstraction is the default; concrete names are kept only where they are undiscoverable — [arXiv HTML](https://arxiv.org/html/2607.09900)
- **Blind re-implementation:** "A fresh agent starts from the same base commit and receives only the spec", with no access to the original code or the conversation. It has tools, a shell and graders — [arXiv HTML](https://arxiv.org/html/2607.09900)
- **Verifier (0–6):**
  - Flexible test execution with the session's test commands (weight 3).
  - Verification conditions extracted independently from the trajectory, diff and summary (weight 2).
  - LLM ground-truth alignment "modulo the conversation" (weight 1).
- **Refinement:** below 6.0, a refinement LLM rewrites the spec from both diffs, the failed VC and the grader's reasoning. Up to 3 rounds, then best-of-K — [arXiv HTML](https://arxiv.org/html/2607.09900)
- **Results:**
  - 122 candidate sessions; 72 in the evaluation set.
  - Baseline mean 5.06, against 4.23 for the human-written summary.
  - After strengthening 5.74 (31 tasks entered the loop, 26 improved).
  - Per-grader pass rates: VC 86.8%, flex 72.1%, alignment 66.2%; all three 54.4%.
  - Negative controls: VCs passed 0% of pre-change code and 1.4% of wrong-task code, but **47% of partially degraded code**.
  - Compression 5.69× relative to the diff.
  - Independent regenerations converged functionally (pass-to-pass chrF 0.89).
  - Concrete, diff-preserving specs score higher, but partly through copied code tokens inflating the alignment grader — [arXiv HTML](https://arxiv.org/html/2607.09900)
- **Failures and limits:** 41 of 122 excluded for infrastructure failures; 9 ground-truth failures; one LLM; one company's data; quality bounded by the session's content — [arXiv HTML](https://arxiv.org/html/2607.09900)

**mcp-emacs #132**
- Title: "Spec-driven regeneration: make orgspec specs sufficient to rebuild the program". Opened by gbastkowski on 30 Sep 2026. Open, no comments, no linked PRs, no results — [issue](https://github.com/gbastkowski/mcp-emacs/issues/132)
- **Missing pieces it lists:** a generation path, an equivalence oracle, a completeness measure, gap attribution — [issue](https://github.com/gbastkowski/mcp-emacs/issues/132)
- **Proposal:**
  - `orgspec_regenerate` for one `specs/<area>.org`.
  - Generate in a scratch worktree with no access to the area's current implementation.
  - Diff against HEAD. Regenerated code is "a probe", not kept.
  - Classify each divergence:
    - **spec gap**: file a change adding the detail;
    - **acceptable variance**: naming, ordering or factoring the spec shouldn't constrain;
    - **drift**: code does something the spec never claimed.
  - "Run the same regeneration with two models… Where they agree, the spec is binding. Where they diverge, it is underspecified."
  - Make scenarios executable so generations can be compared by behaviour.
  - In `apply`, record whether unanticipated work is new intent or a spec defect — [issue](https://github.com/gbastkowski/mcp-emacs/issues/132)
- **Open questions:** the regeneration unit; how to declare acceptable variance; whether scenarios generate or reference tests; byte diff vs behavioural equivalence; triggers and cost. **Smallest first step:** regenerate one small area once by hand and classify the diff — [issue](https://github.com/gbastkowski/mcp-emacs/issues/132)

### Inferences
- **AfterVibe is the only measured study of blind regeneration as a spec-strength test I found.** Its spec is recovered *after* the code, and it is a single-change spec, not a maintained graph.
- **SGDD has and AfterVibe lacks:** the three-way classification by changed requirement IDs (explained/unexplained, old-checks-on-new, new-checks-on-old).
- **AfterVibe has and SGDD lacks:**
  - Independently extracted verification conditions, with negative controls quantifying grader weakness (47% pass on degraded code).
  - An automatic spec-refinement loop.
- **#132's classes map onto SGDD:**
  - spec gap ≈ a hole of the ambiguity kind;
  - drift ≈ an unexplained difference / a finding;
  - acceptable variance ≈ what closed-world contracts deliberately leave free.
- #132's two-model agreement is the same evidential claim as SGDD's blind split. It is subject to the same correlated-error critique (see the first-pass survey: Ron/Baudry/Monperrus 2026; Kim et al. 2025).

### Gaps
- AfterVibe's last ~35k characters (appendix with prompts, possibly cost) were not read. No cost figures or repository URL were seen.

---

## 7. Cross-cutting: per-requirement invalidation, hash locks on code, tiers, thresholds, generation comparison, independence, measured results

### Takeaway
No profiled work combines SGDD's elements. In particular:
- **No work hashes generated implementation files against spec text.** spx hashes spec and tests; SGE uses import graphs; Jouaid fingerprints but says it is "not a lock".
- **None has tiers of change or rebuild thresholds.**
- **None classifies generation differences by changed requirement IDs.**

Independent regeneration as evidence is proposed by #132 and Spec Graph, and measured by AfterVibe and Di Santi (below). Regeneration stability has been measured only lexically (traceSDD), by graded equivalence (AfterVibe), or as oracle pass rates (Di Santi). There are no cost-of-regeneration-vs-patch measurements anywhere.

### Cited Findings

| Feature | SGE | Spec Graph | spx | Jouaid | traceSDD | AfterVibe | #132 |
|---|---|---|---|---|---|---|---|
| Per-requirement invalidation | no (node-level change classes) | no | no (node and subtree) | **yes** (section IDs → `dependsOn`) | no | no | no (per area) |
| Hash lock on generated code | no | no | spec + tests only | fingerprints, "not a lock" | no | no | no |
| Tiers / rebuild thresholds | HARD/SOFT/AUTO approval tiers, not regeneration tiers | no | no | P/R/R/R actions, no thresholds | no | no | no |
| Generation comparison | no | no | (`verification compare`, unread) | no | lexical LSS | yes (graded) | proposed (diff + classes) |
| Independent generation as evidence | no | claimed, untested | no | no | no | yes | proposed |

Sources for each column are given in sections 1–6.

- **Measured stability:**
  - traceSDD LSS 0.43–0.75 by condition — [Panda](https://arxiv.org/html/2606.30689)
  - AfterVibe chrF 0.89 across independent regenerations — [AfterVibe](https://arxiv.org/html/2607.09900)
  - Di Santi 10/10 artefacts passing per domain — [Di Santi](https://arxiv.org/html/2611.23249)
- **Measured cost of selective vs full regeneration:** AssumptionMiner reports that targeted regeneration "modifies less code" and notes "challenges in handling cascading edits" — [AssumptionMiner](https://arxiv.org/abs/2607.22898)
- **Stated failure modes:**
  - SGE cannot tell rewording from a change — [Grabowski 2](https://arxiv.org/html/2610.11725)
  - Jouaid names identity ambiguity, missing lineage, races and small edits with large consequences — [Jouaid](https://adamjouaid.com/writing/specification-changes-selective-regeneration/)
  - About 12% of hallucinations went uncited in traceSDD — [Panda](https://arxiv.org/html/2606.30689)
  - AfterVibe's VCs pass 47% of degraded code — [AfterVibe](https://arxiv.org/html/2607.09900)

### Inferences
- The SGDD-distinctive cluster remains unprecedented in what I found:
  - the lock over generated code, contracts and constraints;
  - the selective/blind/full tiers with `maxPatches` and `maxChanged`;
  - red-first and mutation gating of patches;
  - explained/unexplained generation comparison.
- The closest single precedents are spx for the lock, Jouaid for invalidation, and AfterVibe for blind regeneration evidence.

### Gaps
- No published measurement compares selective patching against full regeneration in cost or defects for an LLM spec-as-source workflow.

---

## 8. Further 2025–2026 work missed by the first pass

### Takeaway
The two or three closest:
- **Di Santi, "The Obsolescence of High-Level Code"** (16 Sep 2026): regeneration from a frozen semantic spec, with independent regenerations scored by one oracle.
- **AssumptionMiner** (24 Jul 2026): an assumption layer linked to code by an AST dependency graph, with targeted regeneration when an assumption is revised.
- **IncreRTL** (Mar 2026) and **DeltaMCP** (May 2026): traceability-guided or diff-guided incremental regeneration in narrow domains.

Tool-level hash locks on generated outputs exist in config generators (agentsmesh, evidrift), not in spec-to-code methods.

### Cited Findings

**Di Santi, "The Obsolescence of High-Level Code: Agentic Generation from Semantic Artifacts"**
- arXiv 2611.23249, v1 stamped 16 Sep 2026; the paper is dated August 2026 and builds on an April 2026 technical note.
- **Protocol:**
  - The semantic spec S = (R, C, I, T, O) is frozen and versioned and is the sole authority. "no prior implementation is an authority for a later one".
  - Each run is isolated, records provenance, and is checked by a common oracle V(A, S).
- **Experiment:**
  - Two domains: pricing_demo and authorization_demo.
  - n = 10 independent LLVM-IR artefacts per domain, generated by "GPT-5.6 Luna" at temperature > 0.
  - About 1,013–1,020 oracle cases per artefact (golden, boundary, property, differential, seeded random).
  - Stability = passing/n = 1.00 in both domains, described as "regeneration coherence", not proof of correctness.
- No patch-vs-regenerate experiment ("specification evolution" is future work). No requirement-to-artefact traceability. Hashes are only suggested for reproducibility. "Regeneration Amnesia" (state and persistent data) is named as an open problem — [arXiv HTML](https://arxiv.org/html/2611.23249)

**AssumptionMiner (Jie Wu)**
- arXiv 2607.22898, 24 Jul 2026.
- An explicit, developer-revisable assumption layer: "a structured representation of inferred constraints and design decisions".
- "An AST-based dependency graph enables targeted regeneration of only the code affected by a revised assumption."
- Benchmark: 180 ambiguous tasks with 676 annotated assumptions.
- Extraction F1 0.816. Targeted regeneration "modifies less code" but has "challenges in handling cascading edits" — [arXiv abs](https://arxiv.org/abs/2607.22898)
- The "1.3–2.4× less code" figure appeared only in a search summary and was not verified — [search summary via bytez](https://bytez.com/docs/arxiv/2607.22898/paper)

**IncreRTL and DeltaMCP**
- IncreRTL (arXiv 2603.25769, Mar 2026): links RTL code to requirement text and regenerates only the affected parts when requirements evolve. Read in a search summary only — [arXiv](https://arxiv.org/html/2603.25769v1)
- DeltaMCP (arXiv 2605.28148, May 2026): regenerates only the MCP-server tools impacted by an OpenAPI spec diff. Read in a search summary only — [arXiv](https://arxiv.org/html/2605.28148)

**Other items, from search summaries only**
- agentsmesh records checksums of every generated output in a lock to catch direct edits to generated files. Its PR #99 (Jul 2026) fixed a check that let direct output edits pass CI — [PR](https://github.com/sampleXbro/agentsmesh/pull/99) (read-secondary)
- evidrift: an API-drift CLI with a lock of content-addressed receipts — [socket.dev](https://socket.dev/npm/package/evidrift/overview/0.3.3) (read-secondary)
- Also surfaced but not read: WiseSpec (arXiv 2609.00568); "Specification Before Generation" pre-registered five-model evaluation (arXiv 2609.23270); EPAM-C2T2C (arXiv 2605.25232); "Verifiable Literate Programming" (arXiv 2607.02333) — [search results](https://arxiv.org/pdf/2609.23270)

### Inferences
- **Di Santi** is the closest new item to SGDD's full-regeneration tier and to "independent generation as evidence". It has no selective tier, no lock and no traceability, and evaluates only stateless single functions.
- **AssumptionMiner** is the closest new item to per-decision invalidation: assumptions ≈ SGDD decision records, mapped to code regions by AST, not by `// req:` citations. Its "cascading edits" difficulty is the problem SGDD's tier thresholds sidestep by switching to reimplementation.
- **agentsmesh's lock-of-generated-outputs** is the same mechanism as SGDD's hand-edit detection, in a config-generation setting. Its PR #99 bug resembles SGDD's own admitted gap ("A full `lock` accepts hand-edited code when the node is unchanged").

### Gaps
- IncreRTL, DeltaMCP, WiseSpec, 2609.23270 and EPAM-C2T2C were not read in full; their mechanisms come from search snippets.
- No Hacker News or engineering-blog discussion of SGE, Spec Graph or spx was found within the call budget.
- Semantic Scholar citing-work searches were not run.
