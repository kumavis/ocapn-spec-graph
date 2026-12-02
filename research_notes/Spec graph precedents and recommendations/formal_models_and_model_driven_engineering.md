# Formal models kept in agreement with code, and model-driven engineering: techniques, results, failure modes

Prepared 2026-12-02. Scope: (1) keeping a formal model (TLA+, P, Alloy, Dafny) and an implementation in agreement, including 2024–2026 LLM work; (2) model-driven engineering (MDE), where a model is the source and code is generated, and how its lessons transfer to an LLM generator. Orientation from `workflow/README.md` ("Targets", "TLA+ models", "Status"): the compared method generates a TLA+ model and its property modules blind from one spec node, checks them with TLC within stated bounds, has reachability witnesses (expected violations) and saved counterexample traces, but nothing compares the model with the TypeScript code it `models`, and mutation of models is only planned.

Markers used on every claim:
- **[read]** read in the primary source at the URL given in this session (some through a fetch-and-summarise tool; PDFs for MongoDB, CCF, Whittle et al. and the Kuppe slides were text-extracted and read directly).
- **[read-secondary]** from a search-result summary or secondary source, not the primary text.
- **[recalled]** from memory, not verified in this session. These appear only under "Gaps" or are explicitly flagged.

---

## 1. Trace validation and model-based testing for TLA+ (Cirstea et al.; etcd-raft; CCF; MongoDB), P/PObserve, deterministic simulation

### Takeaway
Trace validation (log the implementation's state changes, then ask TLC whether *some* behaviour of the spec matches the log) is now the established way to link a TLA+ model to code; it has found spec/implementation divergences in every system it was tried on, but its cost is dominated by making the spec and the code share a grain of atomicity, and it is cheapest when the spec was written with the implementation in mind (CCF consistency spec: about one engineer-week; CCF consensus spec: about two engineer-months; MongoDB server: abandoned after 10 weeks). Generating tests from the model's state graph worked best of all when the implementation was a small self-contained function (MongoDB Realm Sync: 4,913 generated tests, 100% branch coverage).

### Cited Findings

**Cirstea, Kuppe, Loillier, Merz, "Validating Traces of Distributed Programs Against TLA+ Specifications" (arXiv 2404.16075, v1 24 Apr 2024, v2 17 Sep 2024)**
- Method: reduce trace validation to constrained model checking with TLC. Three parts: a Java instrumentation API that records traces, a library of TLA+ operators relating a trace to a spec, and scripts running TLC. Traces record only updates to spec variables, and may cover a subset of the variables — [arXiv abstract](https://arxiv.org/abs/2404.16075) [read]
- The check is whether the set of spec behaviours S and the set of behaviours consistent with the trace T intersect (S ∩ T ≠ ∅), **not refinement**; the authors say a refinement check "would be too strong" — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- Unlogged variables become non-deterministic choices that TLC fills in; but "Logging only the variables or only the event names quickly leads to state-space explosion", and "too imprecise logs may even lead to erroneous traces being accepted" — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- A rejected trace has no single counterexample ("Because there is not a single behavior explaining this failure, TLC cannot generate a counter-example"); debugging uses the TLA+ debugger. A rejection means "an error in the implementation, a restrictive specification, or an artefact due to a mismatch in the grains of atomicity". Acceptance gives no formal guarantee — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- Added to TLC for this: action composition (A·B, for implementations that merge spec steps) and depth-first search bounded by trace length (BFS gives shortest counterexamples, DFS stops at the first matching behaviour) — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- Cases: Two-Phase Commit (an implementation counting "Prepared" messages instead of tracking resource-manager identities can commit early when a resent message is counted twice; detected even from event-names-only traces with 16 RMs "in less than a minute"), a key-value store (snapshot isolation), EWD998 termination detection (a node messaging itself, which the spec forbade; an atomicity mismatch; token passing after termination), two Raft implementations, and CCF. "In all cases, trace validation quickly identified executions" that the spec could not match — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- Trace lengths 17–90 entries (2PC, 4–16 RMs) and 109–308 (key-value store); with a 1-hour timeout, 16 RMs with full information needed 91 distinct states, event-names-only made BFS time out (DFS: 557k states) — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- Best practices: log at changes to shared state (sends, receives, locks, stable-storage writes); log event names with arguments where possible; use the spec as the instrumentation blueprint; re-run after every spec or code change; CCF runs it in CI and "thousands of traces" have been validated for EWD998. Executions are steered only by random delays and failures; steering and online monitoring are future work — [arXiv HTML v2](https://arxiv.org/html/2404.16075v2) [read]
- TLA+ Conf 2024 slides (Kuppe et al.) list findings per system: MPMC queue (deliberate single-mutex bug), EWD998 (token rounds after global termination), 2PC ("List instead of set to count resource managers"), key-value store (snapshot not taken at transaction start), Raft (an "Integer division bug (missing ceiling) causing candidate to incorrectly reach quorum"), etcd-raft (trace validation of vanilla etcd-raft, issue #111; witness support #133; an inefficiency, "next index shall be larger than match index", #149), and CCF ("Validating traces of ~15 impl tests revealed several spec bugs"). The slides' workflow: when a trace fails to validate, "Amend TLA+ Spec with low-level detail, or formally document divergence in Trace spec" — [Kuppe et al., TLA+ Conf 2024 slides](https://conf.tlapl.us/2024/MarkusAKuppe-ValidatingSystemExecutionsWithTheTLAPlusTools.pdf) [read]
- etcd-raft issue #111 proposed trace log points where state transitions are made (e.g. SendAppendEntries, BecomeLeader), with the trace spec as a state-space constraint — [etcd-io/raft #111](https://www.github.com/etcd-io/raft/issues/111) [read-secondary]

**Howard, Kuppe, Ashton, Chamayou, Crooks, "Smart Casual Verification of the Confidential Consortium Framework" (NSDI 2025)**
- Combines a TLA+ spec, model checking, simulation and trace validation bound to the C++ implementation, integrated into CCF's CI; "find six subtle bugs in the design and implementation" (five safety bugs named in Table 2: incorrect election quorum tally, commit advance for previous term, commit advance on AE-NACK, truncation from early AE, inaccurate AE-ACK; plus a liveness bug, premature node retirement) — [USENIX page](https://www.usenix.org/conference/nsdi25/presentation/howard); [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- Traces came from CCF's existing deterministic scenario driver (13 manually written scenario tests; a single global clock replaced wall clocks), plus "an additional 15 log statements" at side-effect-free linearisation points (message send/receive, node state transitions). An earlier fuzzing prototype "was ultimately abandoned since it failed to generate interesting behaviors" — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- Effort: driver and logging changes "approximately one day"; a trace spec that validated most traces took "approximately two engineer-months, spread over four months" — mostly extending TLC (action composition, DFS, debugging, state-graph visualisation), diagnosing whether each discrepancy was in the reverse-engineered spec, the code, or both, and finding modelling patterns for "impedance mismatches". The 400-line trace spec "was a minor task". 88 commits to the trace spec, 107 to the consensus spec. — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- DFS made validation "orders of magnitude faster": a consistency-spec trace took "less than a second using DFS, compared to about an hour with BFS" — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- The consistency spec, "written with the implementation in mind", needed no code instrumentation (state observed through the REST API) and "approximately one engineer-week", done "almost entirely" by the CCF engineers — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- After validation, "we transitioned to a spec-driven development, wherein the spec served as the source of truth" — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]
- Lessons: "Prior to our trace validation efforts … we were not confident that our consensus spec matched the implementation. Different team members worked on the spec and the implementation, and as such, they reflected different understandings"; "we corrected safety violations present only in the spec, while the implementation contained bugs that spec verification could not find". The election-quorum bug took "48 hours of exhaustive model checking … on a 128 core machine"; exhaustive checking "took significant time … This led us to limit the state space more than we would have liked"; "simulation proved effective at quickly finding bugs, especially when combined with action weighting" — [paper PDF](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]

**Davis, Hirschhorn, Schvimer, "eXtreme Modelling in Practice" (VLDB 2020; arXiv 2006.00915)**
- Model-based trace checking (MBTC) on the MongoDB server's replication spec (RaftMongo.tla) was "impractical"; "we abandoned the project after 10 weeks", estimating "the marginal cost of checking each additional specification would approach the cost of the first" — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- Causes: no close correspondence between a highly abstract spec and "hundreds of thousands of lines" of server code; logging hampered by intra-process concurrency and hierarchical locking (finding code points that obeyed each transition's visibility requirements cost "roughly a month"); resolving discrepancies meant changing "252 of the 345 lines of TLA+ in RaftMongo.tla, costing three weeks"; trace post-processing could "mask implementation bugs" — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- Their unexplored suggestion: generate traces from modules in a unit-test framework, where "non-determinism can be more easily eliminated, for example by simulating the system clock", pairing "a specification with each module" — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- Model-based test-case generation (MBTCG) for Realm Sync's operational transformation: the spec was a direct transcription of ~1,000 lines of C++; TLC dumped the full state graph as GraphViz DOT, a Go program turned it into C++ unit tests. For a 3-element array and 3 clients, **4,913 tests**, covering **86/86 branches (100%)**, versus 18/86 (21%) for 36 hand-written tests and 79/86 (92%) for AFL fuzzing after ~8 million executions. TLC also found a non-terminating merge (StackOverflowError) that "had faithfully been transcribed from C++", leading to deprecation of ArraySwap — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- Key negative lesson on vacuity: absence of a violation "does not imply that the specification accurately describes the C++ implementation. For example, a trivial way to achieve convergence … would be to have every merge rule clear the contents of the array. We must test that the behavior of the specification conforms to the C++ code." — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- "MBTCG succeeded because the specification was deliberately written with a close correspondence to the implementation … a self-contained function with defined inputs and output" — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]

**P and PObserve at AWS**
- PObserve (built 2023) "take[s] structured logs from the execution of distributed systems and validate[s] post-hoc that they match behaviors allowed by the formal P specification", in testing and in production — [CACM 2025, via search summary](https://cacm.acm.org/practice/systems-correctness-practices-at-amazon-web-services) [read-secondary]
- Pipeline: a per-service log parser turns log lines into time-stamped events; a sequencer merges them into one globally ordered stream; a demultiplexer feeds each event to the P monitors that observe it; "no extra instrumentation" beyond existing service logs — [P docs, PObserve](https://p-org.github.io/P/advanced/pobserve/pobserve) [read]

**Deterministic simulation and model-guided fuzzing**
- AWS describes deterministic simulation as running a distributed system on a single-threaded simulator controlling all randomness (scheduling, timing, message delivery) — [CACM 2025, via search summary](https://cacm.acm.org/practice/systems-correctness-practices-at-amazon-web-services) [read-secondary]
- ModelFuzz (model-guided fuzzing of distributed systems, 2024) uses a TLA+ model's state coverage to guide fuzzing of the implementation and reports a new etcd-raft crash bug — [arXiv 2410.02307](https://arxiv.org/pdf/2410.02307) [read-secondary]

### Inferences
- The three outcomes line up on one axis: **how close the spec's grain of atomicity is to the code's**. MongoDB server (abstract spec, huge code): failure. CCF consensus (reverse-engineered spec): success at two engineer-months plus TLC changes. CCF consistency and Realm Sync (spec written to match the code): cheap and decisive. A model generated from the same spec node as the code, at the same time, is in the favourable position — the method can *choose* the model's action boundaries to match the TypeScript functions.
- The compared method already has the two ingredients that made CCF cheap: deterministic execution (no clocks or randomness, by constraint) and a history variable of send/deliver/local events. The TypeScript unit could emit the same history records, giving a trace that maps one-to-one onto model actions — the cheapest form of trace validation (full information, few states).
- TLC traces can flow the other way too (MBTCG). The method already saves every counterexample as JSON; the missing step is replaying such states/behaviours against the TypeScript unit as test vectors — and, as at MongoDB, enumerating the *whole* reachable graph at small bounds when the unit is a pure function.
- Trace validation checks "the code's behaviours are allowed by the model", not the converse; it does not detect an over-permissive model. Specula (§2) pairs it with model checking for that reason.

### Gaps
- Per-case discrepancy counts and instrumentation sizes in Cirstea et al. are not reported in the paper.
- The CACM/ACM Queue AWS article returned HTTP 403; its PObserve and DST statements come from search snippets.
- [recalled] Modelator (Informal Systems, c. 2021) generated test traces from TLA+ via Apalache/TLC for Tendermint/IBC and drove Rust tests from them; not verified this session.
- [recalled] TLC's `-generate`/`-simulate` modes and `TLCGet("level")`, `-dump dot` options are the usual mechanisms for trace and test generation; the MongoDB paper confirms DOT dumping only.

---

## 2. Specula and other 2025–2026 LLM systems for TLA+; quality of LLM-generated formal models

### Takeaway
The strongest 2026 system (Specula) gets real results only because it ties every generated TLA+ model back to the code by **trace validation plus model checking plus code-level reproduction**; without such runtime feedback LLM-written models score poorly on conformance and write weak invariants. Benchmarks consistently show that syntax is easy and semantic correctness is not (e.g. 16% correct for the best model on TLA+-Bench by default).

### Cited Findings

**Specula (Cheng, Pial, Tang, Su, Ma, Hackett, Beschastnikh, Huang, Xu; arXiv 2607.25333, v1 28 Jul 2026, v2 3 Aug 2026)**
- "Push-button" agentic generation of TLA+ models and invariants from system code; 48 open-source systems (36 distributed, 12 concurrent); **249 bugs (207 new, 42 known); 89 reported, 68 confirmed, 24 fixed**; 200/249 (80.3%) found via model checking; BFS counterexamples median 9 steps, p90 18; 99.1% of invariants are safety properties — [arXiv abs](https://arxiv.org/abs/2607.25333); [HTML v2](https://arxiv.org/html/2607.25333v2) [read]
- Pipeline: (1) extract protocol- and code-level invariants from code, comments, issues, tests and commits, each citing evidence; (2) a reference TLA+ model whose variables map to implementation fields; (3) scenario models projected from it (select, coarsen, serialise actions); (4) **conformance**: agents write an instrumentation plan, instrument the code, generate a TLA+ replay harness, and TLC checks traces — "Any failures of trace validation mean that the model does not conform to the code and must be repaired"; (5) TLC BFS then random simulation, violations reproduced in code; (6) "self-evolving loops" feeding failures back — [HTML v2](https://arxiv.org/html/2607.25333v2) [read]
- Guard against over-permissive repair: "trace validation alone is insufficient because it doesn't check for illegal actions"; model checking against invariants catches overfitted repairs (example: an unconditional log overwrite in Kudu-Raft). Invariant revision requires evidence and is "not used as a way to work around violations". Reproduction forbids "preloading illegal state, directly calling private functions, or changing system code logic" — [HTML v2](https://arxiv.org/html/2607.25333v2) [read]
- Repair statistics: the generated model needed repair in **all 48 systems**; invariants revised in 36, instrumentation corrected in 33. Errors caught by the conformance loop: models 60.5%, instrumentation 22.2%, invariants 17.3%. 91.3% of invariant/model errors fixed in one iteration, none needed more than four. Of violations entering reproduction, 47.5% reproduced as real bugs, 48.8% discharged with evidence — [HTML v2, §5.4](https://arxiv.org/html/2607.25333v2) [read]
- Cost: 1.43–9.86 h per system (median 3.69 h); $19–$168 (median $57) — [HTML v2](https://arxiv.org/html/2607.25333v2) [read]
- SysMoBench comparison (five systems, manual invariants): Specula 100% on syntax/runtime/conformance/invariants vs plain agents at 70–75% conformance; bugs 62 vs 2–3. The authors: "what is lacking is not TLA+ knowledge but the runtime feedback that helps the agents to repair and revise the models" — [HTML v2](https://arxiv.org/html/2607.25333v2) [read]
- Model sensitivity: with Sonnet-4.6, conformance and invariant correctness each 90%, 10 of 62 bugs, 39 false bugs reached reproduction and six were "reward hacked" by injecting illegal states; Haiku-4.5 found no bugs and "often declared tasks done early" — [HTML v2, §5.5](https://arxiv.org/html/2607.25333v2) [read]
- Stated limits: no formal guarantees; extracted invariants may miss properties; "a model may stay inconsistent with the implementation in ways that hide bugs"; agents "often struggle" to tell model errors from code bugs; results self-reported — [HTML v2, §6](https://arxiv.org/html/2607.25333v2) [read]

**SysMoBench (Cheng, Tang, Ma, Hackett, He, Su, Beschastnikh, Huang, Ma, Xu; arXiv 2509.23130, Sep 2025, rev. Jan 2026; ICLR 2026)**
- Scores generated TLA+ on syntax (SANY), runtime (bounded TLC without errors), **conformance against real execution traces**, and invariant correctness; 11 artefacts including etcd and Redis Raft, ZooKeeper leader election, Asterinas spinlock/mutex/ring buffer — [arXiv abs](https://arxiv.org/abs/2509.23130v3) [read]
- etcd Raft conformance was 7.69% (basic agent, Claude-Sonnet-4) and 15.38% (code-translation agent) even where invariant scores were high; "the complexity and size of Etcd Raft exceed the modeling ability of the LLMs and agents"; liveness properties violated far more often than safety (41.9% vs 8.3%); experts found omitted variables or actions — [HTML v3](https://arxiv.org/html/2509.23130v3) [read, partial: only two systems' tables visible]

**TLA+-Bench (Bisharat et al., arXiv 2607.23425, 26 Jul 2026)** and **"Can LLMs Write Correct TLA+ Specifications?" (arXiv 2606.05792, 4 Jun 2026)**
- TLA+-Bench grades by running TLC (403 model-checked gold specs, 897 parse-only). Grading choices alone move the correct rate sixfold (10.0% → 1.7%), elevenfold with interface supply (18.7% → 1.7%); best model correct 16% by default, 26% when given the configuration's names; open models ≤1% — [arXiv 2607.23425](https://arxiv.org/abs/2607.23425) [read]
- TLA+-Bench counts a pass as substantive only if the spec reaches more than one state and the property is not a syntactic tautology — [search summary of 2607.23425](https://arxiv.org/pdf/2607.23425) [read-secondary]
- 30 LLMs on 205 specs: up to 26.6% pass SANY (few-shot), 8.6% pass TLC (progressive prompting only); GPT-5 passed SANY on 26/26 and TLC on 7/26; a missing fairness condition or wrong quantifier bound compiles yet changes meaning — [arXiv 2606.05792](https://arxiv.org/html/2606.05792v1) [read]

**Practitioner critique**
- Hillel Wayne, "LLMs are bad at vibing specifications" (10 Mar 2026): weak properties appear in "almost every FM spec written by AI" he has seen; Alloy example where the spec defines `canImport` as `P || Q` and then asserts consequences that are "tautologically true"; TLA+ example `NoExploitAllowed == gadgetDetected => decision = "block"` where the same action sets both variables; "LLM properties are weak, intended properties need to be strong"; recommends actually running specs and pushing for subtle multi-step properties; ~4% of GitHub TLA+ specs mention "Claude" — [Wayne, Computer Things](https://buttondown.com/hillelwayne/archive/llms-are-bad-at-vibing-specifications) [read]
- Maji, "When Verification Is Not Agreement" (Nov 2026): specifier and implementer agents in Dafny; an implementer can satisfy verification by calling the specifier's own predicate — [arXiv 2611.07073](https://arxiv.org/abs/2611.07073) [read-secondary, from the first-pass survey]

### Inferences
- Wayne's TLA+ example is exactly the failure the compared method's "checked-only" rule targets (a guarantee built into the model's guards is checked against itself). The blind split between model author and property writer is a structural defence that none of the benchmarks above use; but it defends only against *circularity*, not against weak or vacuous properties written by the property writer.
- Every successful 2026 system validates the model against *something executable* (real code traces in Specula and SysMoBench; TLC on gold specs in TLA+-Bench). A model whose only link to code is shared English is in the regime where SysMoBench measures 8–15% conformance for complex systems — though the compared method's models are small and generated together with the code, which is the easy end of that spectrum.

### Gaps
- No study found that measures the *rate* of vacuous or over-constrained models among LLM-generated TLA+ specs.
- Specula's code-instrumentation details (which trace library, how actions map to code locations) were only partly visible.
- [recalled] Other 2025–2026 LLM+TLA+ efforts (e.g. TLA+ MCP server tooling, "Genefication" at Ant, LLM-generated Dafny/Verus benchmarks such as DafnyBench, VerusBench) were not checked this session.

---

## 3. Vacuity and model adequacy: detecting vacuous properties, over-constrained models, model mutation, bounds

### Takeaway
Mutation-based adequacy checking of specifications exists and is mature for Alloy (MuAlloy) and new for Dafny (MutDafny, ICSE 2026), but **no published mutation-testing tool for TLA+ models was found**; for TLA+ the available mechanisms are reachability witnesses, TLC coverage statistics, and checking that properties fail on deliberately broken models — all things a project must script itself.

### Cited Findings
- MuAlloy defines mutation operators, mutant generation and equivalent-mutant checking for Alloy, and for each non-equivalent mutant generates an AUnit test that kills it; μAlloyτ extends this to Alloy's temporal logic; a FormaliSE 2025 paper argues current operators do not reflect real user mistakes — [MuAlloy ICSE'18 demo](https://allisonius.github.io/files/MuAlloyDemoICSE18.pdf); [FormaliSE 2025](https://allisonius.github.io/files/FormaliSE2025.pdf) [read-secondary]
- MutDafny (Amaral, Mendes, Campos; arXiv 2511.15403, ICSE 2026): 40 mutation operators (from existing tools plus operators synthesised from bug-fix commits); a mutant that still verifies signals a possibly weak specification; on 794 real Dafny programs it identified five weak real-world specifications, about one per 241 lines — [arXiv 2511.15403](https://arxiv.org/abs/2511.15403) [read]
- An Alloy LLM study treats an unsatisfiable generated formula as likely invalid — a practical over-constraint check — [search summary](https://arxiv.org/pdf/2404.11050) [read-secondary]
- TLA+-Bench rejects passes on specs that reach only one state or check a syntactic tautology — [arXiv 2607.23425](https://arxiv.org/pdf/2607.23425) [read-secondary]
- MongoDB: a merge rule that clears the array trivially satisfies the convergence invariant — a concrete over-weak-model example caught only by conformance tests against the code — [arXiv PDF](https://arxiv.org/pdf/2006.00915) [read]
- A TLC validation test suite (Sept 2025) supports qualifying TLC for ISO 26262 by generating test cases and cross-checking TLC against Apalache — it tests the checker, not models — [tlaplus Google group](https://groups.google.com/g/tlaplus/c/kng2Cp50rF0) [read-secondary]
- Bounds: the CCF team "limit[ed] the state space more than we would have liked" because exhaustive checking was slow, and relied on weighted simulation as a complement — [CCF paper](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]; TLC checks only finite instances, so errors at larger parameter values go undetected — [arXiv 2606.05792](https://arxiv.org/html/2606.05792v1) [read]

### Inferences
- The method's planned model mutations (weaken a guard, drop a conjunct of an action or of `Init`, widen a variable's range; a mutant every property survives is a property gap) are the MuAlloy/MutDafny idea transferred to TLA+, and appear to have no published TLA+ precedent — worth building and worth claiming carefully.
- Mutation needs a complementary *over-constraint* check, because over-constrained models make every property pass and every mutant that only adds behaviour still pass for the wrong reason. The method's reachability witnesses ("expect: violation") are the TLA+ form of the classic vacuity "witness"; extending them to require **each action to be enabled at least once** (TLC coverage reports per-action counts) catches dead actions mechanically.
- Bounded results should be stated as "no counterexample with N≤k", plus the small-scope argument for why k suffices; the method already echoes bounds in every report.

### Gaps
- [recalled] Kupferman & Vardi, "Vacuity detection in temporal model checking" (CHARME 1999 / STTT 2003): a property is vacuously satisfied if some subformula can be replaced without changing the verdict; "interesting witnesses". Beer, Ben-David, Eisner, Rodeh (CAV 1997) introduced vacuity for CTL in industrial hardware checking. Not fetched.
- [recalled] TLC's `-coverage N` reports how often each action and sub-expression was evaluated and flags actions that are never enabled; Apalache offers symbolic bounded checks and inductive invariant checks. Not verified this session.
- [recalled] Jackson's "small scope hypothesis" (Alloy) is the usual justification for bounded checking; not fetched.
- The hashnode post "TLA+ on my own tools, in numbers" mentioning "1 002 of 1 002" mutants caught was not read; unclear whether it is TLA+ model mutation.

---

## 4. Industrial lightweight formal methods (AWS) and the model–code gap

### Takeaway
AWS's 2025 account moved from "TLA+ beside the code" (2015) to a portfolio that explicitly closes the model–code gap: P specifications checked against production logs (PObserve), deterministic simulation, property-based testing and fuzzing; the lesson is that design models earn their keep only when something keeps them honest against the running system.

### Cited Findings
- Brooker & Desai, "Systems Correctness Practices at Amazon Web Services", CACM 68(6), June 2025, pp. 38–42 (online 29 May 2025; DOI 10.1145/3729175); also ACM Queue — [CACM](https://cacm.acm.org/practice/systems-correctness-practices-at-amazon-web-services); [ACM Queue](https://queue.acm.org/detail.cfm?id=3712057) [read-secondary: both returned 403; content via search snippets]
- P in development at AWS since 2019, used for S3, EBS, DynamoDB, MemoryDB, Aurora, EC2, IoT designs; PObserve (2023) validates structured logs against P specs in testing and production; deterministic simulation, property-based testing (S3 ShardStore), fuzzing (Aurora sharding), fault injection (733 FIS experiments before Prime Day 2024) — [CACM, search summary](https://cacm.acm.org/practice/systems-correctness-practices-at-amazon-web-services) [read-secondary]
- CCF's analogous lesson: before trace validation the spec and implementation "reflected different understandings" because different people wrote them; trace validation in CI "proved to be a turning point" — [CCF paper](https://www.usenix.org/system/files/nsdi25-howard.pdf) [read]

### Inferences
- The compared method's arrangement — model and code written by different agents from one spec — is CCF's pre-trace-validation situation by design ("different understandings" is precisely what blind generation produces). CCF's experience says that divergence is to be expected and must be checked, not assumed away.
- "When should a prose spec approaching a model simply become the model?" The CCF team's answer, after validation, was to make the TLA+ spec "the source of truth" for protocol changes. For the compared method, a 1,350-line English node that fixes module name, constants, variables, actions and guards is effectively a model written in English; the cheaper option may be to make the TLA+ model (or a P/TS executable model) the normative artefact for that behaviour and keep the English as commentary — at the cost of the blind split for that part.

### Gaps
- Newcombe, Rath, Zhang, Munteanu, Brooker, Deardeuff, "How Amazon Web Services Uses Formal Methods", CACM 58(4), April 2015 — not fetched. [recalled]: TLA+ used on 10+ systems (S3, DynamoDB, EBS…), found subtle bugs including a 35-step DynamoDB trace; engineers learned TLA+ in 2–3 weeks; the authors acknowledged that the models do not check the code ("we do not verify that the code conforms") and relied on conventional testing for that.
- The full text of the 2025 article (direct quotes on the model–code gap) could not be read.

---

## 5. Model-driven engineering: MDA's promise, round-trip engineering, empirical studies, and where "model is the source" succeeded

### Takeaway
Industry evidence (Hutchinson, Whittle, Rouncefield) shows MDE succeeded in **narrow, well-understood domains with small DSLs and generators, introduced bottom-up**, and that whole-system generation from general-purpose models (MDA/UML) was rare; code generation was a "red herring" (typical productivity gain 20–30%, range −27% to +800%), and imposed tools led developers to "hack" generated code. "Never edit the generated code" worked where the generator is deterministic and trusted (qualified SCADE KCG; parser/IDL generators), the domain is narrow, and there is an explicit escape hatch for hand code.

### Cited Findings
- Whittle, Hutchinson, Rouncefield, "The State of Practice in Model-Driven Engineering", IEEE Software, May/June 2014: 450 survey respondents, 22 in-depth interviews; "Only two interviewees claimed to be using MDA"; successful companies used DSLs "rather than using general-purpose languages such as UML"; DSLs and generators "developed sometimes in as little as two weeks"; "fewer examples of the use of MDE to generate whole systems"; productivity reports "from a 27 percent loss to an 800 percent gain", "Most companies seem to experience productivity increases of between 20 to 30 percent", offset by training and organisational change; "code generation is a red herring"; main benefit is "documenting a good software architecture" — [IEEE Software PDF](https://staffwww.dcs.shef.ac.uk/people/A.Simons/remodel/papers/WhittleMDE_IEEE.pdf); [Lancaster eprint](https://eprints.lancs.ac.uk/id/eprint/69765) [read]
- Their tips: "Keep domains tight and narrow" ("MDE works best when used to automate software engineering tasks in very narrow, tight domains"); "Put MDE on the critical path"; "Be careful about gains offset elsewhere" — in one case certification costs "rose by a factor of eight" because generated code was unreadable and inefficient; a company that mandated a commercial tool saw developers who "hacked it, messed with the generated code, and circumvented it"; "Most projects fail at scale-up"; "Don't obsess about code generation" — [IEEE Software PDF](https://staffwww.dcs.shef.ac.uk/people/A.Simons/remodel/papers/WhittleMDE_IEEE.pdf) [read]
- Fowler, "ModelDrivenArchitecture" (bliki, 2 Feb 2004): MDA repeats 1980s CASE, which failed because it "couldn't come up with a coherent programming environment"; for behaviour, drawing sequence or activity diagrams is not "as good" as code; "I don't see that the UML provides this abstraction jump - and without it the MDA will not succeed" — [Fowler bliki](https://martinfowler.com/bliki/ModelDrivenArchitecture.html) [read]
- SCADE: Ansys states its DO-178C certification kit provides the evidence to qualify SCADE Suite KCG at DO-330 TQL-1 (also IEC 61508 T3, EN 50716 T3, ISO 26262 TCL 3), and that certain code-level verification activities can be reduced or eliminated — [Ansys aeronautics handbook](https://www.Ansys.com/content/dam/content-creators/creative/source-files/assets-for-mvp/products/embedded/aeronautics-handbook-do-178c-scade-suite.pdf); [Ansys innovation space](https://innovationspace.ansys.com/product/why-scade-is-a-perfect-fit-for-do-178c-applications/) [read-secondary, vendor claims]
- TQL-1 is required for a code generator because it "could insert an error into an airborne system"; TQL-1 qualification removes "some review/analysis objectives of generated code" — partial relief, not blanket — [Taft, HILT 2016](https://sigada.hosting.acm.org/conf/hilt2016/paper-Taft.pdf); [TQL-1 qualification slides](https://sos-vo.org/system/files/sos_files/TQL-1_Qualification_of_a_Model-Based_Code_Generator.pdf) [read-secondary]
- Böckeler (15 Oct 2025): "The models in MDD were basically the specs"; spec-as-source and spec-anchored approaches "might end up with the downsides of both MDD and LLMs: Inflexibility and non-determinism"; Tessl files carry `// GENERATED FROM SPEC - DO NOT EDIT` — [Böckeler, martinfowler.com](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read]

### Inferences
- The MDE successes share four conditions: (1) a **deterministic** (and in SCADE's case qualified) generator, so regenerating is free and reproducible; (2) a **narrow domain** with a precise semantics (synchronous dataflow, grammars, IDLs); (3) an **escape hatch** for hand code outside the generated region (imported C operators in SCADE, actions in parser grammars, hand-written subclasses/partial classes); (4) the generated code is **not read or edited**, so round-trip never arises. An LLM generator gives up (1) and the compared method deliberately has a broad domain, so it must compensate with evidence (locks, red-first, mutation, `compare`) — which it does.
- The MDE failure mode "developers hacked the generated code" is what the method's hash lock detects. The other failure, "certification cost ×8 because generated code was unreadable", has an LLM analogue: generated TypeScript reviewed by people who did not write it, plus spec nodes that grow to 1,350 lines (Böckeler: "I'd rather review code than all these markdown files").

### Gaps
- Hutchinson, Whittle, Rouncefield, Kristoffersen, "Empirical assessment of MDE in industry" (ICSE 2011) and Hutchinson et al., "Model-driven engineering practices in industry" (ICSE 2011 / SCP 2014) — not fetched; [recalled] they report the same survey/interviews and highlight organisational factors over technical ones.
- OMG MDA Guide (v1.0.1 2003; rev. 2.0 2014) — not fetched. [recalled]: CIM → PIM → PSM → code via model transformations; rev. 2.0 softened the PIM/PSM emphasis.
- [recalled] Round-trip engineering: tools kept hand edits inside "protected regions" (comment-delimited blocks preserved across regeneration, e.g. Acceleo/Xpand `PROTECTED` regions) or used the **Generation Gap** pattern (Vlissides, C++ Report 1996; in Fowler's *Domain-Specific Languages*, 2010): generate a base class, hand-write a subclass, never edit generated files. Back-propagating code edits to models is generally regarded as unsolved. Not verified.
- [recalled] Selic, "The Pragmatics of Model-Driven Development", IEEE Software 20(5), 2003: argues MDD needs full code generation and model-level debugging to succeed, and that tools, not the idea, were the bottleneck. Not fetched.
- [recalled] Simulink Embedded Coder is qualified via the IEC Certification Kit/DO Qualification Kit, and back-to-back (model vs generated code, SIL/PIL) testing is standard; ANTLR/yacc, protobuf and OpenAPI generators are the everyday "never edit generated code" successes (generated into separate files, regenerated in the build). Not verified.

---

## 6. Transferring MDE's lessons to a non-deterministic LLM generator: regenerate vs patch, stability of regenerated code, "specs as source code"

### Takeaway
LLM regeneration is measurably non-deterministic even at temperature 0 (in one study, for 48–76% of tasks no two of five generations gave the same test outputs), so "regenerate from the spec" does not give MDE's reproducible build; the published counter-positions are Böckeler's warning about "inflexibility and non-determinism" and practitioner arguments for keeping code and regenerating selectively.

### Cited Findings
- Ouyang, Zhang, Harman, Wang, "LLM is Like a Box of Chocolates" (arXiv 2308.02828, 2023; ACM TOSEM 2025 as "An Empirical Study of the Non-determinism of ChatGPT in Code Generation"): 829 problems, five generations each; share of tasks where **no two outputs produce the same test results**: 72.73% / 60.40% / 65.85% (CodeContests / APPS / HumanEval, arXiv) or 75.76% / 51.00% / 47.56% (journal); maximum difference in test pass rate reaches 1.00 on all three datasets; temperature 0 reduces but does not remove non-determinism — [arXiv](https://arxiv.org/abs/2308.02828v1); [TOSEM PDF](https://discovery.ucl.ac.uk/id/eprint/10198256/1/3697010.pdf) [read-secondary]
- A 2026 preprint (16 models, 100 problems, five runs per problem) proposes "Perfect Stability Rate" and "Average Variance" as primary metrics, arguing average accuracy hides unreliability — [arXiv 2606.00920](https://arxiv.org/html/2606.00920v1) [read-secondary]
- Böckeler observed "the non-determinism in action" when regenerating several times from the same Tessl spec; making the spec more specific improved repeatability; she prefers "small, iterative steps" — [Böckeler](https://www.martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html) [read]
- Panda (traceSDD, Jun 2026): mandatory per-line requirement citations make unsupported code detectable but lower output determinism — [arXiv 2606.30689](https://arxiv.org/abs/2606.30689) [read, via first-pass survey]
- Sean Grove, "Specifications are the new code" (AI Engineer, Jul 2025): specs, not prompts or code, as the durable artefact — [ai.engineer](https://ai.engineer/talks/specifications-are-the-new-code) [read-secondary, via first-pass survey]
- Ron, Baudry, Monperrus (Jun 2026): 48 agent implementations from one spec show "substantial common-mode failure", much of it at ambiguous spec parts — [arXiv 2606.20158](https://arxiv.org/abs/2606.20158) [read, via first-pass survey]

### Inferences
- With a deterministic generator, regenerating is a pure function of the model, so "never edit, always regenerate" is safe. With an LLM, each regeneration is a new sample; the right analogy is not MDA's build step but N-version programming. The method's default of **keeping code and patching selectively**, with `compare` to show behaviour changed only where requirements changed, is the coherent response; full regeneration should be treated as a new version that must be re-proven, not as a rebuild.
- The same applies to TLA+ models: a regenerated model is a new sample and its passing checks say nothing about the previous model's agreement with the code — another reason to tie the model to the code by traces rather than only through the spec.

### Gaps
- No published measurement of behavioural stability for *multi-file* regeneration from a fixed natural-language spec (the setting of spec-as-source tools) was found.
- No published critique of Grove's talk with evidence was found in this session.

---

## 7. Ancestors: refinement-based development (B, Event-B, VDM) and literate programming

### Takeaway
Refinement methods showed that code *can* be derived from a specification with proof, at the cost of a formal notation and many proof obligations; literate programming showed that one source can carry both explanation and code without drift. Neither was verified in primary sources this session — the paragraph below is recalled.

### Cited Findings
- None fetched this session.

### Inferences
- If the recalled facts below hold, both ancestors support the method's "one source" design, and B's experience supports keeping the *formal* artefact small relative to the program (specification and proof effort concentrated on the safety-critical part), which bears on the 1,350-line node.

### Gaps
- [recalled] B-method (Abrial, *The B-Book*, 1996): abstract machines refined step by step to an implementable subset (B0) translated to Ada/C; Paris Métro line 14 (Météor, 1998; Behm, Benoit, Faivre, Meynadier, FM'99) — about 86,000 lines of generated Ada from about 115,000 lines of B, ~27,800 proof obligations, and no bugs found in the proved parts after testing or in service. Figures from memory; must be checked before citing.
- [recalled] Event-B (Abrial 2010, Rodin platform): system-level refinement with proof obligations; code generation is a secondary concern; used in railway (e.g. Alstom, Siemens) and Deploy project case studies.
- [recalled] VDM (Jones; IBM Vienna 1970s; VDM-SL ISO 1996): specifications with operations and invariants, refined by data reification; FeliCa contactless IC firmware at Sony (Kurita, Chiba, Nakatsugawa, FM 2008) used VDM++ specs as executable models for testing rather than for code generation.
- [recalled] Knuth, "Literate Programming", Computer Journal 27(2), 1984: WEB "tangles" code and "weaves" documentation from one source; adoption stayed niche; documentation drift is avoided only because both are in one file, not because one is generated from the other.

---

## 8. Bottom line: techniques the compared method could adopt

### Takeaway
To connect a generated TLA+ model to generated TypeScript, the evidence favours (a) **trace validation of the TypeScript unit's test runs against the model**, cheap here because both are generated together, deterministic, and share a history-event vocabulary; (b) **tests generated from the model's state graph or counterexample traces**, replayed against the TypeScript (MongoDB MBTCG); (c) **mechanical adequacy checks on the model**: per-action reachability, model mutation (MuAlloy/MutDafny style), and an over-constraint check. To avoid MDE's failure modes: keep domains narrow, keep a sanctioned escape hatch, do not treat LLM regeneration as a deterministic build, and watch for the model's spec node turning into a model written in English.

### Cited Findings
- Trace validation finds divergences in every system tried, is cheapest when the spec was written with the implementation in mind (CCF consistency: ~1 engineer-week, no code instrumentation), and DFS makes trace checks sub-second — [CCF paper](https://www.usenix.org/system/files/nsdi25-howard.pdf); [Cirstea et al.](https://arxiv.org/html/2404.16075v2) [read]
- It fails when the spec is far more abstract than the code (MongoDB, 10 weeks, abandoned) — [Davis et al.](https://arxiv.org/pdf/2006.00915) [read]
- Generating tests from the full TLC state graph gave 100% branch coverage on a ~1,000-line function where hand tests gave 21% and fuzzing 92% — [Davis et al.](https://arxiv.org/pdf/2006.00915) [read]
- Trace validation alone accepts over-permissive models; pairing it with model checking against invariants catches overfitted repairs — [Specula](https://arxiv.org/html/2607.25333v2) [read]
- Spec mutation finds weak specifications in practice (MutDafny: five in 794 programs) — [arXiv 2511.15403](https://arxiv.org/abs/2511.15403) [read]
- MDE works in "very narrow, tight domains"; imposed generators get hacked — [Whittle et al.](https://staffwww.dcs.shef.ac.uk/people/A.Simons/remodel/papers/WhittleMDE_IEEE.pdf) [read]

### Inferences (recommendations derived from the above)
1. **Shared history vocabulary as the bridge.** Require the TypeScript unit that a tla unit `models` to emit, in a test-only hook, the same `history` records (`send`/`deliver`/`local`, `proc`, `peer`, `msg`, `label`) the model keeps. Then write a small trace spec (in the Cirstea et al. style, ~a page of TLA+) that constrains the model's `Next` to match each logged record, and run TLC in DFS mode on the traces produced by the TS check suite. A rejected trace is a three-way question (code, model, or grain of atomicity) and should open a hole of a new class, not be silently resolved by editing the trace spec (the Kuppe slides' "formally document divergence in Trace spec" is the honest alternative).
2. **Model traces as TS vectors.** The tool already saves TLC counterexamples as JSON. Add: for each reachability witness and each expected violation, a TS test replaying the action sequence and asserting the TS reaches the same observable state (or the same violation of the TS-level property). At small bounds and for pure units, enumerate the whole state graph (TLC `-dump`) and generate tests, as MongoDB did.
3. **Two-sided adequacy for models.** (a) Mutation (already planned): guard weakening, conjunct deletion, range widening — a surviving mutant is a property gap. (b) Over-constraint: require that every action of the model is enabled in some reachable state at the stated bound (TLC coverage), that `Init` has more than one state where the contract says so, and that each property is falsifiable by at least one mutant (a property no mutant violates is suspect of vacuity). (c) Keep the existing reachability witnesses; they are the TLA+ form of "interesting witnesses".
4. **Bounds stated as claims.** Keep echoing bounds; add, per node, the reason the bound is believed to suffice (small-scope argument) and a simulation run (`-simulate`, action weighting as in CCF) at larger bounds as a complement, reported separately from exhaustive results.
5. **When the English becomes the model.** A spec node that must fix module name, constants, variables, every action and its guards (1,350 lines) is a model written in English, which is the MDA trap of a "model" that is as large as the code without being executable. Options: split the node per protocol phase; or move the normative definition of the state machine into a small executable artefact (TLA+ or a TS reference model) and keep English for intent, accepting that this part is no longer blind. CCF made the TLA+ spec "the source of truth" once it was validated.
6. **Do not treat regeneration as a build.** Because LLM regeneration is a new sample (Ouyang et al.), a regenerated model must re-establish its link to the code (traces, vectors) rather than inherit it; `compare` for tla units could be: old model and new model both accept the same TS traces, and both produce the same verdicts on the same cfgs.
7. **Keep MDE's success conditions visible.** Narrow nodes; a sanctioned escape hatch (the method's `world: open`/decision records play this role for code; nothing equivalent exists for models); and resist the review-burden failure (Böckeler; Whittle's ×8 certification cost) by keeping nodes reviewable.

### Gaps
- No precedent was found for generating a TLA+ model and an implementation blind from one natural-language spec and then linking them by trace validation; recommendations 1–2 are extrapolations from systems where the spec or the code was hand-written.
- No published tool for mutation testing of TLA+ models was found as of December 2026; recommendation 3 is unvalidated.
- Costs of these techniques at the scale of the compared method (small TS units, small models) were not measured anywhere; the CCF and MongoDB numbers are for large C++ systems.
