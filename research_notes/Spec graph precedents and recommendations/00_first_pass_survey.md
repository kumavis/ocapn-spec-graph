# Precedent for spec-graph driven development: research report

Prepared 2026-12-02. Method: read `workflow/README.md`, `workflow/ADOPTING.md` §1, `workflow/WRITING-SPECS.md` §§1–2 and 9, and `blog/notes.md`, then searched the web. Every claim is marked:

- **[read]**: read in the source at the URL given. Some of these came through a fetch-and-summarise tool, so short quotes are as that tool returned them.
- **[read-secondary]**: read in a secondary source or a search-result summary, not in the primary source.
- **[recalled]**: from memory, not verified in this session.

Repository dates: the git history starts 2026-11-26 (the first three commits are dated 2026-11-26). The method document describes the state at 2026-12-01. Everything below dated before that predates the published method. Whether it predates the owner's *idea* is something only the owner can say; `blog/notes.md` gives no start date for the idea.

---

## 0. Corrections to the seven claims, as checked against the documents

The brief's summary is mostly accurate. These points should be stated more precisely in a public write-up:

1. **Feature 1 (graph, links).** Correct. Three details:
   - Links from requirements to code are `// req:` comments, plus `// req-none: <ID> — <why>`. Links to tests are test names that begin with the IDs. The `traceability` constraint checks both directions.
   - Links between items are typed frontmatter fields: `depends`, `affects`, `about`, `applied`, `sources`, `source`. Prose mentions are not links.
   - Authored nodes (decisions, upstream records) are validated but **not hashed into a lock**. They are "not normative for code". Only behaviour nodes, constraints and dependency contracts feed the lock.
2. **Feature 2 (lock).** Correct. `lock.json` records:
   - the node hash, per-requirement hashes and section hashes (`contract`, `vectors`, `other`);
   - the constraint hashes, and each dependency's contract hash and node hash;
   - a hash for every file.

   `check` fails on any hand edit. Code "never edited by hand" is a rule; the tool's part is *detecting* hand edits.
3. **Feature 3 (invalidation).** "Invalidates only what it touches" overstates it.
   - The **coarse rule marks the whole unit `stale-body`** on any edit to normative text. Per-requirement hashes then let `plan` name the tests and `// req:` locations that cite the changed IDs.
   - Dependants: a contract change makes them `stale-dep`. A change behind an unchanged contract puts them in `recheck` (run the tests; no regeneration unless they fail).
   - Tier choice is only partly mechanical. The tool closes the selective path in three cases: contract changed, an old lock, or a threshold exceeded. The thresholds are `maxPatches` 5 and `maxChanged` 0.40, with warnings at 3 and 0.25.
   - Other tier choices are the coordinator's judgement: properties over all inputs, resource bounds, removals.
   - There is a fourth, cheapest outcome: `lock --clarification`, where no code changes.
   - The owner's notes say "Thresholds are guesses so far".
4. **Feature 4 (independence).** Correct as a description of the method. However:
   - **Blindness is convention, not mechanism.** README "Status": "What is convention… the blindness between roles". `blog/notes.md`: "Renaming finished agents' scratch directories is how blindness between agents was enforced. It is a convention, not a mechanism."
   - Mutation testing *gates* only `lock --selective`. Other lock forms only warn.
   - Red-first is enforced for `lock --selective`.
   - Also add the **adjudication reviewer**, a fresh agent that re-reads the coordinator's rulings. It is a distinctive part of the independence design and the brief omits it.
5. **Feature 5 (holes, decisions, self-contained text).** Correct.
   - Classes `contradiction` and `code-fault` block by default. `blocks:` with `blocks-reason` overrides the default.
   - "Rulings are holes too": every dismissed finding is recorded.
   - Decision statuses are `decided`, `convention`, `needs-owner` and `open`.
6. **Feature 6 (two targets).** Correct, with one limit stated in the method's own "Status": nothing compares the TLA+ model with the code it `models`; "they agree through the spec". `mutate` and `compare` refuse tla units today.
7. **Feature 7 (closed world).** Correct. It is the default, with an opt-out, `world: open`, which must be backed by a decision record.

**Features the brief leaves out**, which also need positioning:

- (a) **Generation comparison** (`compare`): old vs new generation, with three cross-checks. A is behaviour on generated cases. B runs the old checks on the new code. C runs the new checks on the old code. Each difference is classified as explained or unexplained by the changed requirement IDs.
- (b) **Upstream records** pin a line range of an external document by commit and sha256.
- (c) **Contract-only dependencies** between nodes.
- (d) **Promotion of adversary tests into the node**, so that the next blind check writer derives them from the spec.

---

## 1. Table of prior work

Feature codes: F1 spec-as-graph and only documentation, with bidirectional links; F2 generated code locked by hash, hand-edit and staleness detection; F3 per-requirement invalidation and tiered keep/patch/regenerate; F4 independence as evidence, adversaries, mutation and red-first gates; F5 holes, decision records and self-contained text; F6 multiple targets (code and TLA+) from one graph; F7 closed-world contracts. Closeness: **same** = same idea; **partial** = covers part of it; **analogy** = a different domain or mechanism making the same move.

| Prior work | Year | What it did | Anticipates | Source | Marker |
|---|---|---|---|---|---|
| Knuth, literate programming | 1984 | Program and documentation as one source; code "tangled" out of it | F1 analogy (one source, no drift) | https://www-cs-faculty.stanford.edu/~knuth/lp.html | recalled |
| IBM Cleanroom (Mills, Dyer, Linger) | 1987 / 1993 | Developers never execute their code; an independent certification team tests statistically from the spec, "no knowledge of design internals" | F4 partial (structural independence of tester from implementation) | https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf | read |
| Knight & Leveson, N-version experiment | 1986 | 27 versions written independently from one spec failed together far more often than independence predicts | F4 critique (agreement ≠ independence) | https://www.kth.se/social/files/564df871f2765419e306178d/KnightLeveson.pdf ; https://catless.ncl.ac.uk/Risks/1/37 | read-secondary |
| Avizienis, N-version programming | 1977–85 | Independent versions from one spec, with voting | F4 partial | (no URL checked) | recalled |
| IETF RFC 2026 §4.1.2 | 1996 | Draft Standard needs two independent, interoperable implementations "from different code bases" for every option and feature, or the feature is removed | F4 same spirit (independent realisations as evidence the spec is sufficient) | https://www.rfc-editor.org/rfc/rfc2026.html | read |
| DO-178C (also ISO 26262, IEC 61508) | 2011 | Documented bidirectional traces from requirements to code and tests; verification "with independence" (30 objectives at Level A) | F1 partial, F4 partial | https://en.wikipedia.org/wiki/DO-178C | read-secondary |
| Back-to-back testing in model-based automotive development (ISO 26262-6) | 2011 | Model and generated code run on the same inputs and compared | F6 analogy; the `compare` feature analogy | (none checked) | recalled |
| OMG MDA, MDD, protected regions, round-trip engineering | 2001– | Platform-independent model → generated code; hand edits in "protected regions"; back-propagating them is unsolved | F1/F2 partial, F6 analogy (one model → several platforms) | https://www.infoq.com/articles/model-driven-dev-best-practices ; https://en.wikipedia.org/wiki/Round-trip_engineering | read-secondary |
| Simonyi, intentional programming | 1995 | Intent as the source; code as a projection | F1 analogy | (none) | recalled |
| Czarnecki & Eisenecker, generative programming | 2000 | Systems generated from domain specifications | F1/F2 analogy | (none) | recalled |
| B-method / Event-B / VDM / Z refinement (e.g. Paris Métro line 14) | 1990s | Proven refinement from a formal spec to code | F1 partial (spec is the source; code is derived) | (none) | recalled |
| Meyer, design by contract | 1986–88 | Contracts as the unit interface; behaviour outside the contract is not promised | F7 partial; F1 contract-only dependencies | (none) | recalled |
| Parnas, information hiding | 1972 | Modules depend only on interfaces | the contract-only dependency rule (analogy) | (none) | recalled |
| DeMillo, Lipton, Sayward, mutation testing | 1978 | Small code mutations measure test adequacy | F4 ingredient | (none) | recalled |
| McKeeman, differential testing | 1998 | Run independent implementations on the same inputs and compare | the `compare` feature: same technique | (none) | recalled |
| Beck, TDD red–green | 2002 | A test must fail before the code is written | F3/F4 ingredient (red-first) | (none) | recalled |
| Nygard, Architecture Decision Records | 2011 | Decisions as small numbered records with a status | F5 partial | https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions | recalled |
| WHATWG working mode, web-platform-tests | 2010s | Normative changes "require tests, usually submitted to web-platform-tests"; CSS tests link to spec sections; issues are tracked per spec | F1 partial, F5 partial | https://whatwg.org/working-mode ; https://web-platform-tests.org/writing-tests/out-of-band-metadata.html | read-secondary |
| Ferrocene Language Specification | 2022– | Rust spec with stable random paragraph IDs (`fls_…`) and a traceability matrix to tests, for qualification | F1 partial (stable item IDs linked to tests) | https://hackmd.io/@rust-spec-team/rku-6wkUp ; https://rust-lang.github.io/fls/ | read-secondary |
| Doorstop | c. 2013– | Requirements as YAML files in git; each link stores the parent's **fingerprint**; a changed parent makes the link **suspect** until `doorstop clear` | F1 partial, **F2/F3 same mechanism (hash → stale link)** for requirement-to-requirement links | https://doorstop.readthedocs.io/en/v3.1/cli/validation.html | read |
| Requiem (`req suspect` / `req accept`) | 2020s | SHA-256 fingerprint of each requirement's content in child links; `req suspect` exits 1 for CI | F2/F3 same mechanism (requirement links) | https://danieleades.github.io/requiem/maintaining/fingerprints.html | read |
| OpenFastTrace | 2010s– | Spec item IDs carry a revision (`dsn~foo~1`); coverage tags in code and tests (`[impl->dsn~foo~1]`) go stale when the revision is bumped | F1 same (bidirectional req↔code↔test tags), F3 partial | https://github.com/itsallcode/openfasttrace | recalled (docs pages returned 404) |
| StrictDoc | 2019– | Text requirements in git; `@relation(REQ-1, scope=function)` markers in source; a per-requirement HASH field | F1 same for req↔code links; F2 partial | https://strictdoc.readthedocs.io/ | read-secondary |
| sphinx-needs; DOORS / Polarion / codebeamer "suspect links" | 2000s– | Linked requirement items; commercial tools flag links as suspect when the linked item changes | F1 partial, F3 partial | https://sphinx-needs.readthedocs.io/ | read (sphinx-needs page); DOORS etc. recalled |
| Mokhov, Mitchell, Peyton Jones, *Build Systems à la Carte* | 2018 / 2020 | Theory of incremental builds; "early cutoff" (stop rebuilding dependants when an output is unchanged) | F3 analogy: a dependant is only rechecked when a dependency's contract is unchanged | https://www.microsoft.com/en-us/research/uploads/prod/2020/04/build-systems-jfp.pdf | read-secondary (definition of early cutoff recalled) |
| Newcombe et al., AWS use of TLA+ | 2014–15 | Lightweight formal models beside production code | F6 partial | (none) | recalled |
| Davis et al. (MongoDB), eXtreme modelling | 2020 | Model-based trace checking and test generation against an implementation | F6 contrast (links model and code directly) | (none) | recalled |
| Cirstea, Kuppe, Merz, TLA+ trace validation; etcd-raft and CCF | 2024 | Instrument the implementation; check its traces against the TLA+ spec | F6 contrast (direct model↔code link, which the owner's method lacks) | https://arxiv.org/pdf/2404.16075 ; https://github.com/etcd-io/raft/issues/111 | read-secondary |
| CodeT (Chen et al.) | Jul 2022 | Generate code and tests with an LLM; "dual execution agreement" between candidates and tests used as evidence | F4 partial (agreement as evidence) | https://arxiv.org/abs/2207.10397 | read |
| Clover (Sun, Sheng, Padon, Barrett) | Oct 2023 | Consistency between code, docstring and Dafny annotations as an acceptance check | F4 partial | https://arxiv.org/abs/2310.17807 | read-secondary |
| AgentCoder (Huang et al.) | Dec 2023 | Programmer, test-designer and executor agents; test designer "generates tests independently without seeing the whole code snippet to keep objectivity" | **F4 same idea (test writer blind to code)** | https://arxiv.org/html/2312.13010v3 | read |
| Kiro (AWS) | 2025 (property-based tests 17 Nov 2025) | Requirements (EARS) → design → tasks; property-based tests traced to requirement numbers | F1 partial, F4 partial | https://kiro.dev/blog/property-based-testing/ ; https://kiro.dev/docs/specs/correctness/ | read-secondary |
| GitHub Spec Kit | 2 Sep 2025 | "Specifications don't serve code—code serves specifications"; code as "continuously regenerated output"; tests must fail before implementation | F1 partial, F2 aspiration, F4 partial (red-first) | https://github.com/github/spec-kit/blob/main/spec-driven.md ; https://blog.github.com/ai-and-ml/generative-ai/spec-driven-development-with-ai-get-started-with-a-new-open-source-toolkit/ | read |
| Tessl Framework and registry | 23 Sep 2025 (private beta) | Specs with `[@generate]` targets and `[@test]` links per capability; code marked `// GENERATED FROM SPEC - DO NOT EDIT`; one spec per code file | **F1/F2 same aspiration ("spec-as-source")**, F1 partial | https://tessl.io/blog/tessl-launches-spec-driven-framework-and-registry/ ; https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html | read |
| Codeplain `***plain` | launched Sep 2025 | Spec language; a renderer generates code **and conformance tests**; "edit the spec, not the code"; regenerates from scratch; reruns earlier specs' conformance tests | **F2 same aspiration**, F3 opposite (always full regeneration) | https://thenewstack.io/codeplain-spec-driven-regenerative-code/ (403 to me) ; plainlang-docs (search summary) | read-secondary |
| Sean Grove (OpenAI), "Specifications are the new code" | Jul 2025 | Argues specs, not prompts or code, are the durable artefact | F1 rhetoric | https://ai.engineer/talks/specifications-are-the-new-code | read-secondary |
| Böckeler, *Understanding SDD: Kiro, spec-kit, Tessl* | 15 Oct 2025 | Taxonomy: spec-first / spec-anchored / spec-as-source; warns of "the downsides of both MDD and LLMs: Inflexibility and non-determinism" | positioning vocabulary | https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html | read |
| Thoughtworks Radar, "Spec-driven development" | Nov 2025 | Assess ring; Tessl: "the specification itself becomes the maintained artifact" | context | https://www.thoughtworks.com/radar/techniques/spec-driven-development | read |
| alexop.dev, TDD with Claude Code subagents | 30 Nov 2025 | Test writer "has no idea how the feature will be implemented"; implementer "sees only the failing test" | F4 same (context isolation between roles) | https://alexop.dev/posts/custom-tdd-workflow-claude-code-vue/ | read |
| Chad Fowler, "Regenerative Software" / Phoenix Architecture | 21 Dec 2025 | "Instead of maintaining code, we can regenerate it"; "Tests and evaluations that define correctness independently of code" | F2 aspiration, F4 partial | https://chadfowler.com/regenerative-software/3majnyfydzs2y/ | read |
| OpenSpec (Fission-AI) | 2025– | Specs as source of truth; change folders with delta specs merged on archive | F1 partial | https://github.com/Fission-AI/OpenSpec | read-secondary |
| Spec Graph (oco-adam) | c. Mar 2026 | "Formal specification framework" — typed nodes (behaviour, decision, constraint, …) and typed edges; agents write nodes; two agents given the same graph should produce "indistinguishable" systems | **F1 same name and very close concept**; F4 aspiration; no lock, tests or regeneration described | https://oco-adam.github.io/specgraph/docs/introduction | read |
| SpecGraph (seanb4t); SpecD | 2026 | Specs as a queryable graph with decisions as first-class nodes (SpecGraph); spec↔code impact and staleness graph (SpecD, Apr 2026) | F1 partial, F5 partial | https://github.com/seanb4t/specgraph ; https://github.com/specd-sdd/specd | read |
| Outcome Engineering, Spec Tree (`spx`) | 2026 (date not shown) | Per-node `spx-lock.yaml` with git blob hashes of spec and tests; stale when either changes; `spx lock` rewrites only if the tests pass; ADR/PDR records in the tree; "every agent starts from the spec" | **F2/F3 very close (per-node hash lock gated on tests)**; F5 partial | https://www.outcome.engineering/ | read |
| fiberplane `drift` | 2026 | `drift.lock` binds docs to code symbols by AST fingerprint; `drift check` fails CI on stale docs | F2 inverse (doc goes stale when code changes) | https://github.com/fiberplane/drift | read |
| Grabowski, *The Spec Growth Engine* + *Implementing…* | 25 Jun 2026 (v2 9 Oct); 8 Oct 2026 | "Machine-readable spec graph"; each node has contract vs design; "N may use D's contract, never D's design or code"; drift gate blocks merge; but code stays primary | **F1 very close (name, contract-only deps)**; F2 contrast | https://arxiv.org/abs/2606.27045 ; https://arxiv.org/abs/2610.11725 | read |
| Ron, Baudry, Monperrus, *N-Version Programming with Coding Agents* | 18 Jun 2026 | Knight–Leveson replicated with 48 agent implementations: "substantial common-mode failure", much of it at ambiguous spec parts; voting still helps | F4 evidence for and against | https://arxiv.org/abs/2606.20158 | read |
| Panda, *Citation Discipline in SDD* (traceSDD) | 28 Jun 2026 | Mandatory per-line requirement citations (`REQ-x.y.z`) in generated code; enables hallucination detection; lowers determinism | **F1 same (code cites requirement IDs)** | https://arxiv.org/abs/2606.30689 | read |
| Haeri & Ghelichi, *Specification Grounding Drives Test Effectiveness* | 7 Jul 2026 | Spec-grounded tester recovers 27/30 bugs vs 2/30 without the spec; false-alarm rate 33% → 0% | F4 empirical support | https://arxiv.org/abs/2607.06636 | read |
| Paltenghi & Chandra, *AfterVibe* | 10 Jul 2026 | Recover a spec, then a **blind agent re-implements from the spec alone** and is compared with the original; refine the spec until equivalent | F4 same (blind regeneration as a test of the spec); the `compare` feature partial | https://arxiv.org/abs/2607.09900 | read |
| TraceDev | 21 Jul 2026 | Multi-agent requirement→design→code→test with a validator maintaining a traceability graph | F1 partial | https://arxiv.org/abs/2607.18886 | read |
| Specula | Jul 2026 | Agents write TLA+ models and conform them to code via trace validation | F6 contrast | https://www.alphaxiv.org/abs/2607.25333 | read-secondary |
| Agarwal et al., *SDD as Prescribed and as Practiced* | 25 Aug 2026 | Interviews and repository mining: specs decay; checks happen at completion | criticism context | https://arxiv.org/abs/2608.25202 | read |
| Jouaid, *Selective Regeneration in LLM Workflows When Specifications Change* | 24 Sep 2026 | Stable logical IDs plus content fingerprints; walk `dependsOn` from changed requirements; plan Preserve / Review / Regenerate / Retire | **F3 very close (per-requirement change → selective regeneration plan)** | https://adamjouaid.com/writing/specification-changes-selective-regeneration/ | read |
| mcp-emacs issue #132 (gbastkowski) | 30 Sep 2026 | Regenerate one spec area blind in a scratch worktree; diff against HEAD; classify as spec gap / acceptable variance / drift; "Run the same regeneration with two models" — agreement means the spec binds | **F4 same idea; the `compare` feature partial; F5 partial (classes)** | https://github.com/gbastkowski/mcp-emacs/issues/132 | read |
| Maji, *When Verification Is Not Agreement* | 4 Nov 2026 | Specifier and implementer agents in Dafny; passing verification ≠ independent agreement; an implementer can call the specifier's predicate | F4 critique | https://arxiv.org/abs/2611.07073 | read |
| Abdo & Brom, *A Gated Spec-Driven Workflow* | 3 Nov 2026 | Claude Code SDD with approval gates, reviewer subagent, executor limited to declared files | F4 partial | https://arxiv.org/abs/2611.05094 | read |
| Shukla et al., *Spec-Driven PBT* | 11 Nov 2026 | Invariants written from the spec before reading the code; finds different bugs than code-derived properties | F4 partial | https://arxiv.org/html/2611.15920v1 | read |
| AdverTest, *Test vs Mutant* (ISSTA 2026) | 2026 | Adversarial test agent vs mutant agent | F4 ingredient (adversary + mutation) | https://arxiv.org/html/2602.08146 | read-secondary |
| Kim et al., *Correlated Errors in LLMs* (ICML 2025); Bradley 2024 | 2024–25 | Different LLMs agree on the same wrong answer about 60% of the time when both err | F4 critique | https://arxiv.org/abs/2506.07962 | read-secondary |

---

## 2. The closest precedents

### 2.1 Tessl, Codeplain and Spec Kit: the "spec-as-source" aspiration (2025)

**Same:**
- The spec is what people edit, and code is derived from it.
- Tessl marks generated files `// GENERATED FROM SPEC - DO NOT EDIT` [read, Böckeler].
- Codeplain: "you edit the spec, not the code, and Codeplain regenerates the implementation from scratch" [read-secondary].
- Spec Kit: "Specifications don't serve code—code serves specifications" [read].
- Tessl links each capability to its tests with `[@test]` [read].

**Differs:**
- None of these locks generated files by hash against the spec text that produced them. None has per-requirement change detection, and none keeps code by default. Codeplain always regenerates. Spec Kit regenerates plans and tasks. Tessl in Sept 2025 was "a 1:1 mapping between spec and code files".
- None separates the test writer from the implementer as a matter of method.
- Böckeler observed non-determinism when generating "multiple times from the same spec" [read].

**Learn and cite:**
- The owner's method is a "spec-as-source" method in Böckeler's taxonomy, and should say so and cite her.
- Its answer to her non-determinism objection is that **code is kept by default** and regenerated only by tier, with `compare` to show that the behavioural difference equals the spec difference. That answer is the part to argue for.

### 2.2 Doorstop, Requiem, OpenFastTrace and StrictDoc: hash-based suspect links (pre-LLM)

**Same:**
- Doorstop stores the parent's fingerprint in each link. A changed parent makes the link "suspect" until a human clears it [read].
- Requiem does the same with SHA-256 over body and tags, and `req suspect` exits 1 for CI [read].
- OpenFastTrace puts revisioned IDs in code and test tags [recalled].
- StrictDoc puts `@relation(REQ-1, scope=function)` in source [read-secondary].
- Together these cover F1's bidirectional requirement↔code↔test links, and the mechanism of F3's "which links did this edit make stale".

**Differs:**
- Their suspect link asks a *human to review*. The owner's stale status triggers *regeneration and re-proof*: red-first, mutation of changed lines, recheck.
- They do not hash the code against the requirement (code is hand-written). The owner's lock hashes both sides.

**Learn and cite:** the owner's per-requirement hashes are **suspect links applied to generated code**. Say so. It is honest and it gives safety-critical readers a familiar anchor.

### 2.3 Outcome Engineering Spec Tree (`spx-lock.yaml`), 2026

**Same:**
- Each node co-locates a spec, its tests and a lock with git blob hashes.
- A changed hash makes the node stale, and "Staleness bubbles up to the root".
- `spx lock` rewrites the lock only if the tests pass.
- Decision records (ADR/PDR) sit in the tree.
- "every agent starts from the spec — not the implementation" [read].

This is the closest mechanical precedent for F2 that I found.

**Differs:**
- It is a tree, not a typed graph with contract-only dependencies.
- The lock records "that the spec and its tests were in agreement", not the implementation files. Hand-edit detection of code is not described.
- No per-requirement hashes, no tiers, no blind split described, no hole classes.
- The page shows no date, so I cannot say whether it predates the owner's repository.

**Cite it** if a date can be established. The owner should check the GitHub organisation `outcomeeng` for a first-commit date.

### 2.4 Grabowski, *The Spec Growth Engine* (arXiv, 25 Jun 2026; implementation paper 8 Oct 2026)

**Same:**
- Uses the term **"spec graph"**.
- Each node has an outward contract and an inward design. "N may use D's contract, never D's design or code" [read]. That is essentially the owner's "A node may use other nodes only through their contract, and only those listed in `depends`".
- A deterministic layer checks the graph against the code and blocks merges on drift.
- Agent roles: intent author, planner, coder.

**Differs:**
- "spec is never the generative source; code remains primary" [read]. That is the opposite of F2.
- Drift is detected from the import graph, not hashes. No independent test writer. ADRs live outside the graph.

**Must cite:** it predates the owner's work and shares the name and the contract-only dependency rule. The owner should state the difference plainly: spec-anchored with a drift gate, versus spec-as-source with a lock.

### 2.5 Spec Graph (oco-adam), c. March 2026

**Same:**
- The name.
- A typed, directed graph of nodes. Behaviours, decisions and constraints are named as node content.
- Agents write the nodes.
- The stated goal: two agents given the same graph produce "indistinguishable" systems [read]. That is the owner's "Two authors working blind would agree" (WRITING-SPECS §1) stated as a design aim.

**Differs:**
- It is "a design specification, not running code" [read]: no lock, no tests, no traceability to code, no regeneration mechanics described.

**Cite** it for name priority and for the shared aim. Do not claim "spec graph" as a coined term.

### 2.6 Independence as evidence: Cleanroom → N-version → AgentCoder → 2025–26 agent practice

**Cleanroom** [read, Linger 1993]:
- Developers do "no execution"; "no private debugging permitted".
- Certification teams "have deep knowledge of expected usage, but no knowledge of design internals".

This is the structural ancestor of "check writer never reads the implementation".

**IETF RFC 2026 §4.1.2** [read]: two independent implementations "from different code bases" for every feature, or the feature is cut. This is the institutional ancestor of "agreement between independent realisations is evidence the spec is sufficient".

**LLM era:**
- **AgentCoder** (Dec 2023): its test designer "generates tests independently without seeing the whole code snippet to keep objectivity" [read].
- **alexop.dev** (Nov 2025): role isolation via subagents [read].
- **mcp-emacs #132** (30 Sep 2026): blind regeneration plus "Run the same regeneration with two models", with agreement meaning the spec binds and divergence meaning it is underspecified [read]. This is nearly the owner's sentence.
- **AfterVibe** (Jul 2026): blind re-implementation as a strength test for a spec [read].

**Critiques the owner must address:**
- **Knight–Leveson** (1986): coincident failures far above independence [read-secondary].
- **Ron, Baudry, Monperrus** (Jun 2026): "substantial common-mode failure" among agent versions, much of it traced to ambiguous spec parts [read].
- **Kim et al.** (2025): different LLMs share wrong answers [read-secondary].
- **Maji** (Nov 2026): "verification is not agreement" [read].

The owner's observation that blind agents "predicted each other's results exactly" (notes) is consistent with these. Agreement shows the spec is *unambiguous to these models*. It does not show it is *right*. Same-family models also share misreadings.

The method's own counterweights are adversaries, mutation testing, `compare`, the adjudication reviewer and the owner. Those should be presented as the answer to Knight–Leveson, not the blind split alone.

### 2.7 Selective regeneration on spec change: Jouaid (24 Sep 2026)

**Same** [read]:
- Stable requirement IDs and content fingerprints.
- Traversal of `dependsOn` from changed requirements.
- A plan of Preserve / Review / Regenerate / Retire.
- "automate what you can establish, expose what you cannot".

This is the closest precedent for F3's idea of using a requirement-level change to decide what is kept.

**Differs:**
- A planner over generated artefacts, with no lock ("This guard is not a lock").
- No red-first or mutation gates, no tier thresholds, no comparison of generations.

### 2.8 traceSDD / Citation Discipline (Panda, 28 Jun 2026)

**Same:** generated code must cite requirement IDs at line level, and the citations make unsupported code detectable [read].

**Learn:** the paper's finding that citations *reduce* output determinism is a measured cost of F1's `// req:` rule. The owner should acknowledge it, since the method relies on comparison across generations.

### 2.9 Kiro property-based tests (Nov 2025)

Requirements in EARS form; properties extracted from requirements; tests traced to requirement numbers [read-secondary]. This is partial for F1 and F4. It is a mainstream product doing requirement→test traceability with an LLM, so it is worth a citation.

### 2.10 Contrast for F6: TLA+ trace validation and Specula

The established way to keep a TLA+ model and code in agreement is to *link them directly*:
- trace validation (Cirstea, Kuppe, Merz 2024; etcd-raft; CCF) [read-secondary];
- MongoDB's model-based trace checking (2020) [recalled];
- Specula (Jul 2026), where agents instrument code and repair the model or the code until traces conform [read-secondary].

The owner's method deliberately links the model and the code *only through the spec*. I found no precedent for that choice, but it is a weakness relative to this literature, and the method's own Status says so. The owner's idea list already names "model-checker traces promoted to vectors that the TypeScript runtime replays" (notes); trace validation is the literature for that.

---

## 3. Feature by feature

**F1. Spec as a linked graph and the only documentation, with mechanically checked bidirectional links.**
- **Inherited.** Earliest: literate programming (1984, one source) [recalled] and DO-178C-style bidirectional traceability [read-secondary].
- Closest tools: Doorstop / OpenFastTrace / StrictDoc (requirements as text items in git, code and test tags) [read / recalled].
- Closest LLM-era work: Spec Graph (oco-adam, c. Mar 2026) and the Spec Growth Engine (Jun 2026), both using the name "spec graph" [read]; traceSDD for line-level requirement citations [read].
- **New in combination:** the particular item kinds (upstream records pinned by commit and line-range hash; holes with blocking classes; decisions with a who-may-change status) in one validated graph. Each kind has ancestors: ADRs, spec issue trackers, vendored pinned sources. Their combination with a code lock is not something I found.

**F2. Generated code locked by hash against the spec node; hand edits and staleness detected.**
- **Aspiration inherited:** MDA "do not edit" generated code [recalled]; Tessl's `DO NOT EDIT` header (Sept 2025) [read]; Codeplain (Sept 2025) [read-secondary].
- **Mechanism nearly anticipated:** Outcome Engineering `spx-lock.yaml` (2026, undated: spec and test hashes, lock gated on passing tests) [read], and suspect links (Doorstop) [read].
- **Not found:** a lock that hashes spec text *and* every generated implementation file *and* dependency contracts *and* constraints, refusing on hand edits.
- Treat this as a new and well-engineered combination, not a new idea.

**F3. Per-requirement invalidation and three tiers that keep code by default, with thresholds.**
- **Ingredients inherited:** suspect links [read]; early cutoff in build systems (contract hash unchanged → only recheck) [recalled]; red-first (TDD) [recalled; Spec Kit's constitution read]; mutation testing [recalled].
- **Closest:** Jouaid (Sep 2026), per-requirement Preserve/Review/Regenerate planning [read].
- **Not found anywhere:**
  - the *tiering itself* (patch → blind reimplementation → full regeneration);
  - drift thresholds since the last full generation (patch count, cumulative changed fraction) that force a rebuild;
  - the selective lock refusing without red-first assertion failures that cite the changed IDs *and* complete mutation of the changed lines.

  This is the most plausibly new part of the method. It is also the least validated: the thresholds are guesses by the owner's own account.

**F4. Independence as evidence; adversaries; mutation and red-first gates.**
- **Inherited and old:** Cleanroom (1987) [read]; N-version programming [recalled]; the IETF two-implementations rule (1996) [read]; DO-178C independence [read-secondary].
- **LLM era:** AgentCoder (2023), test designer blind to code [read]; CodeT (2022), agreement as evidence [read]; alexop (2025) [read]; mcp-emacs #132 (Sep 2026), two-model agreement as evidence of a binding spec [read]; AfterVibe (Jul 2026) [read]; AdverTest (2026), adversarial mutation agents [read-secondary].
- **Possibly new:**
  - the *adjudication reviewer*, an independent agent auditing the coordinator's rulings;
  - mutation survivors on a patch classified by someone other than the patch author;
  - the "errored vs assertion failure" distinction in red-first.

  These are refinements rather than a new principle.

**F5. Holes as classified, blocking records; decisions with status; self-contained text.**
- **Inherited:** ADRs (2011) [recalled]; spec issue trackers and WPT (WHATWG requires tests for normative changes) [read-secondary]; RFC errata and language defect reports [recalled]; problem reports in safety standards [recalled].
- **Closest LLM era:** mcp-emacs #132 classes (spec gap / acceptable variance / drift) [read]; SpecGraph (seanb4t) has decisions as first-class nodes [read].
- **Not found:**
  - hole classes with default blocking semantics on a code lock;
  - "rulings are holes too";
  - a decision status that encodes *who may change it* (owner vs agent).

  The self-containment rules (no "who chose", no pointers to other implementations, no history) resemble requirements-quality guidance such as ISO/IEC/IEEE 29148 and INCOSE [recalled]. Their framing for readers who are agents "who cannot ask anyone" is newer, but the principle is old.

**F6. Code and TLA+ model from one graph, linked only through the spec.**
- **Inherited:** "one model → many platforms" (MDA PIM/PSM) [recalled]; lightweight TLA+ beside code (AWS) [recalled].
- **Not found:** an English spec graph from which *both* a TypeScript implementation and a TLA+ model are generated blind, under the same lock, staleness and tier machinery.
- Plausibly new as an engineering arrangement. It is weaker than trace validation [read-secondary], which links model and code directly. Present it as "one requirement set, two independent realisations", not as a verified model of the code.

**F7. Closed-world contracts.**
- **Inherited:** design by contract [recalled]; "unspecified" or "implementation detail" disclaimers in language and library specs [recalled].
- The opt-in `world: open` backed by a decision record is a neat local rule, not a new idea.
- Known criticism: Hyrum's law [recalled]. With enough users, every observable behaviour gets depended on, whatever the contract says. Closed world is safe only where callers are trusted code, which is exactly the scope the method gives it.

**Generation comparison (`compare`, not in the brief).**
- **Inherited:** differential testing (McKeeman 1998) [recalled]; back-to-back testing [recalled].
- Closest LLM-era work: AfterVibe and mcp-emacs #132 (blind regeneration diffed against the old code) [read].
- **Possibly new:** classifying each difference as *explained or unexplained by the changed requirement IDs*, and the B/C cross-runs of old checks on new code and new checks on old code. I did not find these.

---

## 4. Overall positioning (text the owner could adapt)

> Spec-graph driven development is a *spec-as-source* method in the sense of Böckeler's taxonomy (2025), in the line of Tessl, Codeplain and Spec Kit, and further back of model-driven engineering and literate programming. Most of its parts are inherited:
>
> - bidirectional requirement↔code↔test traceability from safety-critical practice and from tools like Doorstop, OpenFastTrace and StrictDoc;
> - hash-based suspect links (Doorstop, Requiem), here applied to generated code;
> - the separation of implementer and tester from Cleanroom and from multi-agent code generation such as AgentCoder;
> - independent implementations as evidence of a sufficient spec from the IETF's two-implementations rule;
> - adversarial mutation testing, TDD's red-first, decision records, and design-by-contract.
>
> Others have used the name "spec graph" in 2026 (oco-adam's Spec Graph; Grabowski's Spec Growth Engine, which also restricts a node to its dependencies' contracts). Others have proposed blind regeneration as a test of a spec (AfterVibe; the mcp-emacs proposal), and per-requirement selective regeneration (Jouaid).
>
> What this method adds is a combination with mechanical enforcement:
>
> - a lock that binds every generated file to the hashed spec text, contracts and constraints it was built from;
> - three change tiers that keep code by default, with thresholds on accumulated drift that force a rebuild;
> - a selective patch admitted only with red-first evidence citing the changed requirements and complete mutation of the changed lines;
> - a comparison of generations that classifies every behavioural difference by whether a changed requirement explains it;
> - findings and rulings as classified records that can block a lock, audited by an independent adjudicator;
> - a TLA+ model and TypeScript code generated from the same graph.
>
> I have not found these together elsewhere. The tiering, the drift thresholds and the explained/unexplained comparison may be new, but they are early and unmeasured.

**Criticisms of the ancestors that apply, to state in the write-up:**

- **MDA round-trip and rigidity.** Generators and models became the bottleneck, and hand edits leaked. Böckeler warns spec-as-source may get "the downsides of both MDD and LLMs: Inflexibility and non-determinism" [read]. The method's answer is a ban on hand edits plus the comparison of generations. The cost is that every fix goes through the spec, and nodes grow: 713 → 918 → 1,354 lines in the notes.
- **Knight–Leveson and correlated LLM errors.** Blind agreement is weaker evidence than it looks when the agents share a model family. Ron, Baudry and Monperrus (2026) found common-mode failures concentrated at ambiguous spec passages [read]. Present agreement as evidence *the text is unambiguous to these readers*, and rely on adversaries and mutation for correctness.
- **Cost of traceability upkeep.** It is notorious in DO-178C practice [recalled]. Here it is paid in agent tokens: about 17–20M subagent tokens for the project (notes), and 760k for a 7% requirement change in the middle tier.
- **LLM non-determinism in regeneration.** Böckeler [read] and Panda [read]: per-line citations reduce determinism. This is why keeping code by default matters, and why `compare` is needed. Regeneration does not give reproducible builds.
- **Blindness is convention.** The method's own Status says so. Readers from Cleanroom or DO-178C will ask how independence is *documented and enforced*. Today the answer is "by renaming scratch directories" (notes).
- **One project, one owner.** The evidence is one dependency-free library implementing written specs (ADOPTING §1). No controlled comparison exists yet.

---

## 5. Searched for and not found, or not accessible

- **OpenFastTrace user guide pages** (revision semantics of coverage tags) returned 404. The description above is recalled.
- **Ferrocene traceability matrix** (`public-docs.ferrocene.dev`) was too large to fetch. Only secondary meeting notes were read. How FLS paragraph IDs annotate tests is unverified.
- **Codeplain article** (thenewstack.io) returned 403 and the plainlang glossary returned 404. Codeplain claims come from search summaries.
- **Tessl documentation pages** (`docs.tessl.io/introduction-to-tessl/specifications`) returned 404. Tessl claims rest on its launch blog and Böckeler.
- **Outcome Engineering date:** none shown, so it may or may not predate the repository.
- **Spec Graph (oco-adam):** "docs generated in March 2026" comes from a search summary; the page shows only "© 2026".
- **Primary texts not fetched:** OMG MDA Guide, Knuth 1984, Simonyi, Nygard, Meyer, McKeeman, DeMillo, Newcombe et al. (AWS), Davis et al. (MongoDB), *Build Systems à la Carte* (definition of early cutoff). All marked recalled.
- **Knight–Leveson PDF:** not opened; the claims come from search summaries of the paper and of Leveson's RISKS post.
- **Thoughtworks Radar November 2026 edition:** not found. Only Nov 2025 (read) and Apr 2026 (secondary) were seen.
- **Precedents searched for but not found:**
  - A tool that hashes generated *implementation* files against per-requirement spec hashes and refuses hand edits. Closest: spx-lock (spec and test hashes) and drift (doc↔code AST hashes).
  - A tiered change policy with drift thresholds (patch count or changed fraction) forcing a rebuild.
  - A selective-patch gate requiring red-first evidence plus mutation of changed lines.
  - A comparison of two generations that classifies differences by changed requirement IDs.
  - A TLA+ model and an implementation generated blind from the same natural-language spec. Specula and SysMoBench link model to existing code via traces.
  - Hole classes with default lock-blocking semantics.
  - The exact phrase "spec-graph driven development".
- **Not searched (time):** BMAD and Agent OS details (BMAD has dev and QA agent roles [recalled]); MetaGPT and ChatDev role-based multi-agent setups (2023, with QA/tester roles [recalled]); Unison or other content-addressed code; Dafny/Lean agent pipelines beyond Clover and Maji; Rust, Go and C++ defect-report processes; RFC errata.

  Absence of these from the report is not evidence they lack relevant precedent. MetaGPT and ChatDev in particular are older precedents for separate tester agents, though as far as I recall not blind ones.
