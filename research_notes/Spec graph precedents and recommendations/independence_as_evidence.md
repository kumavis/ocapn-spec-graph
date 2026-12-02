# Independence and blind agreement as evidence of correctness: what the literature measures

Prepared 2026-12-02. Every claim is marked:
- **[read]**: read in the primary source at the URL given (some through a fetch-and-summarise tool; short quotes as returned, or from local `pdftotext` of the PDF where noted).
- **[read-secondary]**: read in a secondary summary, slide or search snippet, not the primary source.
- **[recalled]**: from memory, not verified in this session. The report writer should treat these as leads, not citations.

Method under assessment (from `workflow/README.md`, "Roles"): implementer and check writer "each see only the spec, so a disagreement between them exposes a spec ambiguity instead of a shared assumption". All agents are one model family; blindness is by instruction. Reported: blind model author and property writer agreed 55/55 and 142/142 on first contact; adversarial reviewers then found 13 of 23 and 20 of 69 injected faults survived the checks.

---

## 1. Cleanroom: specification, development without execution, independent statistical certification

### Takeaway
Cleanroom reported 0–5.1 errors/KLOC (mean 3.3) measured from first execution across >0.5 MLOC, with 486–780 LOC/person-month. It bundles three separable ideas: formal correctness verification by the developers, "no execution" by the developers, and certification by a separate team using statistical usage testing against the specification. The published results cannot attribute the gains to the independence of the certifiers rather than to the verification discipline.

### Cited Findings
- Definition: Cleanroom "combines formal methods of object-based box structure specification and design, function-theoretic correctness verification, and statistical usage testing for quality certification" [read, local pdftotext] — [Linger 1993, "Cleanroom Software Engineering for Zero-Defect Software", ICSE](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- Development rule: "Team correctness verification takes the place of unit testing and debugging, and software enters system testing directly, with no execution by the development team. All errors are accounted for from first execution on, with no private debugging permitted." [read] — [Linger 1993](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- Certification's role: "The certification (test) team is not responsible for testing in quality, an impossible task, but rather for certifying the quality of software with respect to its specification. Certification is carried out by statistical usage testing that produces objective assessments of product quality." Increments "are developed and certified by small, independent teams"; each certified increment yields "a new quality measurement in MTTF". [read] — [Linger 1993](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- The first-pass survey records that certification teams "have deep knowledge of expected usage, but no knowledge of design internals" [read in first-pass survey; not re-located in this session's grep of the text, which may be due to OCR] — [Linger 1993](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- Results table (Linger 1993, Table 1; OCR of the scanned table): IBM Flight Control (helicopter avionics), 33 KLOC JOVIAL, "79 corrections ... during statistical certification for an error rate of 2.3 errors per KLOC for verified software with no prior execution or debugging"; IBM COBOL Structuring Facility, 85 KLOC product, 52 KLOC new code, six-person team, "179 corrections during statistical certification of five increments, for a rate of 3.4 errors per KLOC", productivity "740 LOC per person-month", maintenance "less than one person-year per year"; NASA Satellite Control Project 1, 40 KLOC FORTRAN, 780 LOC/PM, certification failure rate 3.0 errors/KLOC; other IBM projects 0.0–5.1 errors/KLOC; one at 486 LOC/PM. Overall: "over a half a million lines of Cleanroom code with a range of 0 to 5.1 errors per KLOC for an average of 3.3 errors per KLOC found in all testing", compared to "traditional software typically exhibits 30-50 errors/KLOC" at entry to unit testing. [read] — [Linger 1993](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- Caveat stated in the paper: traditional projects "often report errors beginning with function testing (or later), omitting errors found in private unit testing", so comparisons are "meaningful when measured from first execution" [read] — [Linger 1993](https://userweb.cs.txstate.edu/~rp31/papersSP/LingerCleanroom1993.pdf)
- NASA SEL Cleanroom experiments (Basili & Green, early 1990s): first project showed improved reliability and productivity; later projects showed smaller or mixed gains, and the SEL adopted parts selectively [recalled; no source fetched].
- Why it did not spread: commonly cited reasons are the cost and skill of function-theoretic verification, resistance to the no-execution rule, and the difficulty of building usage models [recalled; e.g. Beizer's 1997 critique of the no-unit-testing rule].

### Inferences
- The Cleanroom analogue to the method is the *certifier who sees the specification and usage, not the code*. The method's check writer matches that. But Cleanroom's certifier measured reliability by *statistical usage testing* (an operational-profile sample with an MTTF estimate), not agreement with the developer; a blind check writer's agreement with the implementer is a different, weaker signal.
- The no-execution rule has no LLM analogue in the method (implementers can run code); the quality gains in Linger's table are not attributable to independence alone.

### Gaps
- NASA SEL Cleanroom reports (SEL-90-002 etc.) not fetched; their mixed later results are from memory.
- No study found that ablates the certifier's independence while keeping verification fixed.

---

## 2. N-version programming, Knight & Leveson, and design diversity

### Takeaway
Independently developed versions do not fail independently. Knight & Leveson (1986): 27 versions, 1,000,000 tests, independence rejected at z = 100.55. Eckhardt–Lee's model explains why even truly independent development yields correlated failures: some inputs are harder for everyone. Forced diversity reduces but does not remove the correlation, and voting still helps on average.

### Cited Findings
- Design: "27 versions of a program were prepared independently from the same specification at two universities and then subjected to one million tests" (9 UVA, 18 UCI; Pascal; launch-interceptor anti-missile spec from an aerospace company; gold program converted from a well-tested FORTRAN version; 15 input/output sets given for debugging; acceptance test of 200 random cases per version) [read-secondary, KTH course summary of the paper] — [KTH summary](https://www.kth.se/social/files/564df871f2765419e306178d/KnightLeveson.pdf)
- Results: "6 reported no failure whatsoever; 21 were successful for more than 99% of the test cases; 23 out of the 27 ... more than 99.9%"; pairs failing on the same case: 551; "eight programs failed on a common test case twice"; null hypothesis of independence rejected "at α = 0.01 ... (z-score was 100.55)" [read-secondary] — [KTH summary](https://www.kth.se/social/files/564df871f2765419e306178d/KnightLeveson.pdf)
- Fault analysis: Knight & Leveson reported that correlated faults were mostly not specification ambiguities but logically distinct errors that clustered on difficult parts of the problem (e.g. geometric edge cases, comparisons of reals) [recalled].
- 1990 reply: "A reply to the criticisms of the Knight & Leveson experiment", ACM SIGSOFT SEN 15(1):24–35, responding to Kelly, Lyu and Joseph (Avizienis's UCLA group) by quoting their statements and answering each [read-secondary, search snippet] — [Knight & Leveson 1990](https://sunnyday.mit.edu/critics.pdf) (returned HTTP 503 this session). Avizienis's side argued the experiment did not follow a rigorous N-version process (no forced diversity, students, spec quality, no inter-team spec clarification protocol) [recalled].
- Avizienis's methodology (1985, 1995 "The Methodology of N-Version Programming"): requires a carefully debugged specification, isolated teams, a communication protocol where spec questions go through a coordinator and answers go to all teams, and deliberately diverse languages and tools [recalled].
- Eckhardt & Lee (1985): if the probability that a randomly developed version fails varies across inputs ("difficulty"), coincident failure probability exceeds the product of individual failure probabilities even when versions are developed independently; Littlewood & Miller (1989) generalised to *forced* diversity (different methodologies), showing correlation can in principle be lowered or even made negative if methodologies' difficulty functions differ [recalled]. Littlewood, Popov & Strigini, "Modeling software design diversity: a review", ACM Computing Surveys 2001, summarise: independent development ≠ independent failure; diversity's benefit is real but must be measured, not assumed [recalled].
- Hatton (1997, IEEE Software, "N-version design versus one good version") argued from Knight–Leveson data that a 3-version system still beats a single good version despite correlation [recalled; numbers not verified].
- **LLM replication** — Ron, Baudry & Monperrus, "N-Version Programming with Coding Agents", arXiv 2606.20158, 18 Jun 2026 [read]:
  - Same Launch Interceptor Program spec. 69 [harness, model, language] configurations (Cursor, Claude Code, Codex, Gemini CLI, OpenCode; 23 models incl. Claude Opus/Sonnet/Haiku 4.5–4.6, GPT‑5.x, Gemini 2.5–3.1, Qwen, Gemma; Pascal, Python, Rust); "48/69 passed all 200 acceptance cases"; 1,000,000 random inputs against a shared oracle.
  - 27/48 versions failure-free; mean 387.44 failures, median 0, P99 6,004, max 10,469.
  - "429 coincident-failure cases where the random independence model predicts only 115.36", z = 29.20; per-language slices z = 80.69 (Python), 186.93 (Rust), 253.30 (Pascal); excess 17.5× to 155.1×.
  - Of 146 defined cross-language pairs, 81 have φ = 1. 34/52 same-agent pairs and 87/158 cross-agent pairs reach φ = 1: "Crossing an agent boundary therefore does not eliminate highly correlated failure profiles."
  - Where failures concentrate: LICs #9 and #14 (minimum enclosing circle): "many implementations compute the circumcircle of the selected triple instead of the minimum enclosing circle"; LICs #3/#10 angle ambiguity (interior vs complementary angle) interacting with REALCOMPARE tolerance; also wrong circumradius formula, segment vs infinite-line distance, dropped applicability guards. The abstract traces co-occurring failures to spec parts "particularly hard or ambiguous".
  - Voting: all 17,296 triples; mean failures 130.99 vs 387.44 (≈66% lower); 68.48% of triples zero-failure vs 56.25% of singles; max 10,469 → 419. Authors: "the strongest evidence to date that N-Version Programming with coding agents is a useful engineering strategy."
  - Threats: single spec; each configuration generated once; different temperature or date "would likely change the exact failure counts".

### Inferences
- In Ron et al., agents from different vendors, in different languages, produced the *same wrong reading* (circumcircle for minimum enclosing circle). Two such versions would agree with each other and both be wrong. This is exactly the failure mode blind agreement cannot see. Same-family agents (the method's setup) should be expected to correlate at least as much as Ron et al.'s cross-vendor pairs.
- Both experiments used a 200-case acceptance screen before measurement; residual faults were rare (most versions >99.9% correct) and concentrated. A 55/55 or 142/142 first-contact agreement on a few hundred spec-derived cases is the same order of evidence as passing that acceptance screen — which most faulty versions in both experiments did.

### Gaps
- Original 1986 paper and 1990 reply not read directly (PDF a course summary; reply returned 503). Fault-cause breakdown and the exact count of coincident-failure tests (I believe 1,255) are recalled.
- No primary fetch of Eckhardt–Lee, Littlewood–Miller, Littlewood–Popov–Strigini, Hatton.

---

## 3. IETF and W3C: independent implementations as evidence about a specification

### Takeaway
Standards bodies use independent interoperating implementations as evidence that a specification is *implementable and sufficiently clear*, and to prune unused features — not as evidence that the protocol is correct or secure.

### Cited Findings
- RFC 2026 §4.1.2 (Draft Standard): at least two independent, interoperable implementations "from different code bases" for every option and feature, or the feature is removed [read in first-pass survey] — [RFC 2026](https://www.rfc-editor.org/rfc/rfc2026.html)
- RFC 6410 (2011) Internet Standard criteria: "There are at least two independent interoperating implementations with widespread deployment and successful operational experience"; "no errata against the specification that would cause a new implementation to fail to interoperate with deployed ones"; "no unused features in the specification that greatly increase implementation complexity". It "no longer requires a formal interoperability report"; RFC 5657 "can be helpful to conduct interoperability testing". Experience "is expected to motivate revisions that clarify, modify, enhance, or remove features." [read] — [RFC 6410](https://www.rfc-editor.org/rfc/rfc6410.html)
- RFC 5657 (implementation reports) asks reports to state per feature whether implementations interoperate and to record where the spec was unclear [recalled].
- W3C Process: Candidate Recommendation exit requires demonstrating that each feature is implemented, typically "two independent implementations" of each feature, usually via a test suite with an implementation report; features without them are marked "at risk" and dropped [recalled].

### Inferences
- The IETF test is *interoperation* between implementations (A talks to B), plus deployment; the method's test is agreement between an implementation and a test suite written from the same text. The former checks the spec at the boundary between two parties; the latter is closer to W3C's test-suite-plus-implementation-report model.
- Neither process claims that agreement shows correctness; the IETF explicitly expects revision after deployment.

### Gaps
- RFC 2026, RFC 5657 and W3C Process text not re-read this session.

---

## 4. Differential and back-to-back testing

### Takeaway
Differential testing finds disagreements cheaply and at scale (thousands of compiler and TLS bugs), but by construction it is blind to faults shared by all implementations compared.

### Cited Findings
- McKeeman, "Differential Testing for Software", Digital Technical Journal 10(1), 1998: run multiple compilers on generated programs; any difference flags a bug in at least one; acknowledged that agreement is not correctness [recalled].
- Csmith (Yang, Chen, Eide, Regehr, PLDI 2011): random C programs differentially tested across compilers; reported 325+ previously unknown bugs in GCC, LLVM and others [recalled]. Frankencerts (Brubaker et al., S&P 2014): synthetic X.509 certificates differentially tested across TLS libraries found many certificate-validation discrepancies; follow-ups (e.g. mucerts, RFC-compliance checkers) noted that discrepancies need a spec reading to decide who is wrong [recalled].
- Shared-misreading blind spot is shown directly in the LLM setting: 81/146 cross-language pairs with identical failure profiles (φ = 1) in Ron et al. [read] — [arXiv 2606.20158](https://arxiv.org/abs/2606.20158)

### Inferences
- The method's `compare` (old vs new generation) and blind implementer-vs-checker disagreement are both differential tests. They find ambiguity where readers *differ*; they cannot find places where every reader of the same model family reads the same wrong thing.

### Gaps
- Primary McKeeman/Csmith/Frankencerts papers not fetched this session.

---

## 5. LLM multi-agent coding: separating implementer and tester

### Takeaway
AgentCoder's ablation is the main measured evidence: separate programmer and test-designer agents beat one agent writing both (HumanEval pass@1 71.3 → 79.9; test accuracy 61.0 → 87.8, GPT‑3.5). Konstantinou et al. (2026) isolate the effect cleanly: showing the implementation to the test generator lowers fault detection by 13.2% on average across five models. MetaGPT and ChatDev have tester roles but those testers see the code.

### Cited Findings
- AgentCoder (Huang et al., arXiv 2312.13010): programmer, test designer, test executor; test designer "generates tests independently without seeing the whole code snippet to keep objectivity" [read in first-pass survey]. Ablation, single agent vs multi-agent (GPT‑3.5‑turbo): pass@1 HumanEval 71.3 vs 79.9, HumanEval‑ET 61.6 vs 77.4, MBPP 79.4 vs 89.9, MBPP‑ET 59.1 vs 89.1; test accuracy HumanEval 61.0 vs 87.8, MBPP 51.8 vs 89.9; line coverage HumanEval 72.5 vs 87.5, MBPP 75.9 vs 89.5. Single-agent tests were generated in the same conversation as the code and so "biased by the code". There is no condition where the separate test designer sees the code. Headline GPT‑4: 96.3% HumanEval, 91.8% MBPP pass@1 with 56.9K/66.3K tokens; the abstract's state-of-the-art comparison numbers are internally inconsistent with Table 9 [read] — [AgentCoder](https://arxiv.org/html/2312.13010v3)
- Konstantinou, Tambon & Papadakis, "On the risk of coding before testing", arXiv 2607.05139, 6 Jul 2026 [read]: models GPT‑5‑mini, GPT‑4.1‑mini, DeepSeek‑V4‑Flash, Claude Haiku 4.5, Llama 3.3 70B; HumanEval+ (164), MBPP (974), BigCodeBench (1,140). "Providing both the task description and the implementation decreases fault detection by 13.2% on average compared to using the task description alone" (range 9.1–18.2% per model; code-only −15.1%). Test-driven workflow (tests from description alone) beats agentic code-then-tests by 7.9–17.7% (mean 11.7%), all significant. Headline: fault detection 25% (independent) vs ~14% (after faulty code). Chain-of-thought did *worse* than plain prompting by 9.5–25.8%. Oracle correctness not directly evaluated. — [arXiv 2607.05139](https://arxiv.org/html/2607.05139)
- MetaGPT (Hong et al., 2023) assigns product manager, architect, engineer and QA engineer roles via SOPs and shared structured documents; the QA engineer writes tests *for the engineer's code* [recalled]. ChatDev (Qian et al., 2023) runs chat chains with programmer, reviewer and tester roles, where testing runs the code and feeds errors back [recalled]. Neither enforces tester blindness to code [recalled].
- Haeri & Ghelichi (Jul 2026): a spec-grounded tester recovered 27/30 bugs vs 2/30 without the spec; false-alarm rate 33% → 0% [read in first-pass survey] — [arXiv 2607.06636](https://arxiv.org/abs/2607.06636)
- Shukla et al. (Nov 2026): invariants written from the spec before reading code find different bugs than code-derived properties [read in first-pass survey] — [arXiv 2611.15920](https://arxiv.org/html/2611.15920v1)
- Maji (Nov 2026): "verification is not agreement": an implementer can call the specifier's predicate, so passing verification is not independent agreement [read in first-pass survey] — [arXiv 2611.07073](https://arxiv.org/abs/2611.07073)

### Inferences
- The best-measured gain from blindness is *test-writer not seeing code* (≈12–13% relative more faults detected). That supports the method's check-writer rule. But absolute detection stayed low (≈25%), so blindness improves tests without making them strong.
- Blindness by instruction is weaker than by construction: Konstantinou et al. show that merely *having* the code in context harms tests, so any leak (shared scratch, coordinator summaries) loses the benefit.

### Gaps
- No ablation found that varies *implementer* blindness to tests.
- No study measures first-contact agreement rate between blind LLM implementer and tester as a predictor of residual faults.

---

## 6. Common-mode failure and correlated errors across LLMs; agreement as a signal

### Takeaway
LLM errors are strongly correlated across models and vendors; larger, more accurate models correlate *more*. Agreement among samples or between code and generated tests is a useful *ranking* signal (CodeT +18.8 points pass@1) but not a certificate.

### Cited Findings
- Kim, Garg, Peng, Garg, "Correlated Errors in Large Language Models", ICML 2025, >350 LLMs: on one leaderboard dataset "models agree 60% of the time when both models err"; shared architecture and provider increase correlation; "larger and more accurate models have highly correlated errors, even with distinct architectures and providers" [read, abstract] — [arXiv 2506.07962](https://arxiv.org/abs/2506.07962)
- Ron et al. 2026: cross-agent pairs reach φ = 1 in 87/158 cases vs 34/52 same-agent [read] — [arXiv 2606.20158](https://arxiv.org/html/2606.20158)
- CodeT (Chen et al., 2022): "dual execution agreement" ranks code samples by agreement with generated tests and with each other; HumanEval pass@1 65.8% with code-davinci-002, "an absolute improvement of 18.8%" [read] — [arXiv 2207.10397](https://arxiv.org/abs/2207.10397). MBR-exec (Shi et al., 2022) and self-consistency similarly pick the plurality execution behaviour; gains are largest when the model is often right and degrade where the plurality is wrong [recalled].
- Leu, Oertel, Hebig, "Don't Bother to Use a Second LLM and Write Tests Yourself! A Study on Elixir", ESEM 2026: 5 LLMs, 459 implementations, 2,709 test suites, 9,417 failures analysed manually; "We find no difference between tests generated by the same or a different LLM as the code. However, of the 247 implementations flagged as faulty, 99 were only flagged by manually written tests." Caveat: tests were white-box (saw code), so bias may have "spilled" across models [read, local pdftotext] — [ESEM 2026](https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.11/LIPIcs.ESEM.2026.11.pdf)

### Inferences
- Agreement between same-family agents is evidence that *those readers* read the text the same way; Kim et al. and Ron et al. show different families often share the same misreading too, so even cross-model agreement is weak evidence of correctness.
- CodeT-style agreement improves the *expected* pick but says nothing about the hard inputs where all samples fail together (Eckhardt–Lee).

### Gaps
- No study found that reports first-contact implementer/tester agreement rates and then measures residual faults (the exact statistic the method reports).
- Kim et al.'s code-specific numbers not extracted (abstract only).

---

## 7. What increases independence for LLM agents

### Takeaway
Evidence is thin and mixed. Spec-only test generation (no code in context) helps measurably; human-written black-box tests catch what LLM tests miss; cross-model review helps only when the second reviewer is strong; changing language or vendor does not remove common-mode failure.

### Cited Findings
- Language diversity: all three language slices reject independence; Rust versions failed only on LICs #9/#14 [read] — [Ron et al.](https://arxiv.org/html/2606.20158)
- Vendor diversity: cross-agent pairs still often φ = 1 [read] — [Ron et al.](https://arxiv.org/html/2606.20158)
- Cross-model tests: no significant benefit over same-model tests (Elixir) [read] — [Leu et al.](https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.11/LIPIcs.ESEM.2026.11.pdf)
- Human oracles: 99 of 247 faulty implementations found only by manual tests [read] — [Leu et al.](https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.11/LIPIcs.ESEM.2026.11.pdf)
- Cross-model review: Song, "When Does a Second Model Help?", arXiv 2610.01471 (Oct 2026): 30 artifacts, 150 planted errors, 900 sessions; top-tier cross-model reviewer not significantly different in F1 from same-model fresh-session review; reviewers found partly different errors (Jaccard 41.2%); one same-model + one cross-model review matched 56.7% of planted errors vs 42.7% for two same-model reviews (Holm p = .006); a lightweight cross-model reviewer was no better; withholding requirements raised F1 for weaker reviewers only. Model identity and capability are confounded [read, abstract] — [arXiv 2610.01471](https://arxiv.org/abs/2610.01471)
- Stone (Zenodo, Jun 2026): 18 artifacts, 154 confirmed defects, 87 (56.5%) found by exactly one model; largest marginal gain from adding a different-provider model; author calls results directional [read-secondary, search snippet] — [Zenodo 20519585](https://zenodo.org/records/20519585)
- Not read, directly relevant: "Cross-Model LLM Code Review: Should you use Claude to review Codex or vice versa?" [arXiv 2607.21656](https://arxiv.org/pdf/2607.21656); "Cross-Provider Review as a Runtime Contract for Coding Agents: A Controlled Pilot and Fault-Injection Study" [arXiv 2610.10961](https://arxiv.org/pdf/2610.10961).
- Diverse spec presentations / formalisms: Shukla et al. (spec-derived invariants differ from code-derived ones) [read in first-pass survey]; Littlewood–Miller theory that diversity of *method* is what lowers correlation [recalled].

### Inferences
- The most consistently supported levers are (a) keep code out of the tester's context, (b) add oracles of a different kind (human black-box tests, property-based/metamorphic properties, an independent reference model), and (c) aim diversity at the *hard/ambiguous* spec regions rather than spreading it evenly.
- Two reviews of different models beat two of the same (+14 points, Song), but a weaker second model adds nothing; temperature or prompt variation within one model has no measured support found.

### Gaps
- No quantified study of temperature/prompt diversity on common-mode failure in code. No study of different spec *presentations* (e.g. paraphrased spec per agent) on agreement.

---

## 8. LLM-written tests, mutation testing, and adversarial reviewers

### Takeaway
LLM-generated tests often have low fault detection and can encode the code's faults; mutation testing exposes this. LLM-generated mutants detect more real faults than rule-based ones but are less often compilable and more often equivalent/duplicate. Adversarial agents find faults tests miss, but measured evidence is mostly preprints.

### Cited Findings
- Fault detection of spec-only LLM tests ≈25% in Konstantinou et al. [read] — [arXiv 2607.05139](https://arxiv.org/html/2607.05139)
- "A Comprehensive Study on Large Language Models for Mutation Testing" (arXiv 2406.09843): later revision reports LLM-generated mutants reach real-fault detection 76.47% vs 44.15% for rule-based (earliest revision 87.98% vs 41.64%); Major: 97.6% compilable, 0% duplicates, 2.0% equivalent; GPT‑4o: 76.4% compilable, 7.8% duplicate, 3.1% equivalent. Numbers shift between revisions [read-secondary, search snippet] — [arXiv 2406.09843](https://arxiv.org/html/2406.09843v5)
- Equivalent mutant detection by LLMs: empirical study on 3,302 Java method-level mutant pairs; best results from fine-tuned code embeddings [read-secondary] — [arXiv 2408.01760](https://arxiv.org/html/2408.01760v1)
- Class-level LLM tests on Defects4J/SF110: tests that passed but targeted trivial methods yielded 0% mutation score; compile failure up to 86% [read-secondary] — [arXiv 2407.00225](https://arxiv.org/html/2407.00225v3)
- AdverTest, "Test vs Mutant" (ISSTA 2026): adversarial test agent vs mutant agent [read-secondary in first-pass survey] — [arXiv 2602.08146](https://arxiv.org/html/2602.08146)
- "Design choices made by LLM-based test generators prevent them from finding bugs": generators that keep only tests passing on the current code validate its bugs [read-secondary, title/snippet] — [arXiv 2412.14137](https://arxiv.org/html/2412.14137v1)

### Inferences
- The method's numbers (13/23 and 20/69 injected faults surviving checks that had 100% blind agreement) fit this literature: blind agreement and suite adequacy are separate properties. Mutation and adversaries are what measured adequacy; agreement did not.
- Keeping the rule-based `mutate` as the gate is consistent with the evidence (fewer equivalents/invalid); LLM mutants could be added as `--extra` to reach semantically richer faults, with a different agent classifying equivalence.

### Gaps
- No controlled study found of red-team reviewer agents vs tests on the same faults with numbers beyond Song and Stone.

---

## 9. Independence in safety standards (DO-178C, NASA IV&V)

### Takeaway
Safety standards define independence as separation of responsibility (and at NASA, technical, managerial and financial separation), and pair it with objective, reviewable criteria (structural coverage, requirements-based tests, traceability). None treats agreement between two developers as sufficient.

### Cited Findings
- DO-178C: verification "with independence" required for a set of objectives at Level A (about 30 of 71) and fewer at Level B [read-secondary in first-pass survey] — [DO-178C](https://en.wikipedia.org/wiki/DO-178C). The glossary defines independence as separation of responsibilities ensuring objective evaluation; for verification, achieved when performed by a person other than the developer of the item; tools may substitute; Level A also requires MC/DC structural coverage and requirements-based tests [recalled].
- NASA IV&V / IEEE 1012: IV&V must be technically, managerially and financially independent of the developer; NASA's IV&V Facility (Fairmont, WV) is organisationally separate [recalled].
- Avizienis-style NVP and ARP4754A dissimilar redundancy: DO-178C does not grant credit for multiple-version dissimilar software without showing the versions' independence [recalled].

### Inferences
- By DO-178C's definition the method's roles are "a different person" only nominally: same model, same briefs, blindness by instruction. NASA's notion would ask for a different organisation with different incentives; the nearest analogue is a different model vendor or a human.
- The standards' answer to correlated error is not more independence but objective adequacy criteria (coverage, traceability), which the method already has (traceability, mutation).

### Gaps
- DO-178C text itself and IEEE 1012 not fetched (paywalled).

---

## 10. Bottom line for a method that reads blind agreement as evidence

### Takeaway
Blind first-contact agreement shows the spec is unambiguous *to readers like these agents*; it cannot show the shared reading is right. History (Knight–Leveson; Ron et al.) and the method's own data (100% agreement, then 13/23 and 20/69 injected faults surviving) say the same. The literature supports keeping blindness and strengthening it with oracles of a different kind.

### Cited Findings
- Independent development, correlated failure: z = 100.55 (1986) [read-secondary]; z = 29.20, 429 vs 115.36 expected (2026, across vendors and languages) [read] — [KTH summary](https://www.kth.se/social/files/564df871f2765419e306178d/KnightLeveson.pdf); [Ron et al.](https://arxiv.org/html/2606.20158)
- Failures concentrate on hard or ambiguous spec parts (minimum enclosing circle, angle definition) [read] — [Ron et al.](https://arxiv.org/html/2606.20158)
- Tester blindness to code helps by ~12–13% relative [read] — [Konstantinou et al.](https://arxiv.org/html/2607.05139); [AgentCoder](https://arxiv.org/html/2312.13010v3)
- Human black-box tests caught 99/247 faulty implementations no LLM suite caught [read] — [Leu et al.](https://drops.dagstuhl.de/storage/00lipics/lipics-vol394-esem2026/LIPIcs.ESEM.2026.11/LIPIcs.ESEM.2026.11.pdf)
- Cross-model second review: 56.7% vs 42.7% of planted errors [read] — [Song 2026](https://arxiv.org/abs/2610.01471)

### Inferences (practices the evidence supports, for the method)
1. **Report agreement as a statement about ambiguity, not correctness.** Record "agreed on N/N cases" beside mutation score and adversary yield; do not use 100% agreement to skip either.
2. **Enforce, do not instruct, blindness.** Konstantinou et al. show code in context degrades tests; run implementer and check writer with filesystem/context isolation and log what each read.
3. **Diversify where failures cluster.** Use a different model vendor for the check writer or adversary on the hardest requirements (geometry, numeric tolerance, boundaries, "over all inputs"); expect modest gain (Song: +14 points for a strong second model; none for a weak one).
4. **Add a different kind of oracle.** Property-based/metamorphic properties, an independent reference model (the code adversary already writes one), and a small set of owner-written or upstream vectors for ambiguous regions — the Elixir result says human tests find faults no LLM suite finds.
5. **Hunt for shared misreadings deliberately.** Seed adversaries with "places two readers would both get wrong" (Eckhardt–Lee difficulty): ask each blind agent to list alternative readings before writing; disagreement in *readings listed*, not only in outputs, exposes ambiguity that agreement hides.
6. **Keep mutation and fault injection as the adequacy gate.** The method's own data and the LLM-test literature show suites written blind and agreeing fully are still weak; rule-based mutants with independent equivalence rulings are the better-supported gate; LLM mutants as supplements.
7. **Avizienis's protocol point.** Answers to spec questions should be written into the spec and broadcast to all roles (the method's hole records do this), so clarification does not create a private shared assumption.

### Gaps
- No published measure of how first-contact agreement rate predicts residual faults, for humans or LLMs.
- No study of same-family role-briefed agents vs cross-family on agreement/common-mode, beyond Ron et al.'s same-agent vs cross-agent φ counts.
