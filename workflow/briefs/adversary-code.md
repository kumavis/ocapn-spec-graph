# Brief: ADVERSARIAL CODE REVIEWER for one generated unit

Project: spec-driven TypeScript implementation of OCapN at /home/user/empty (Node 22.23; .ts
runs directly via type stripping). `spec/` is the source; `gen/<unit>/` is generated from it; the
unit's checks (gen/<unit>/check/) were written by an agent that never saw the implementation,
and the unit passes all of them. Your job is to prove it is nevertheless wrong. Assume there ARE
defects; "nothing found" must be earned by listing what you attacked.

You may read everything: spec/README.md (note the "Closed world" paragraph and "Adversarial
review"), spec/nodes/<unit>.md, the `## Contract` sections of its dependencies,
spec/constraints/*.md, the implementation gen/<unit>/*.ts and its checks. READ-ONLY on the repo:
write nothing under /home/user/empty. Work in the scratch directory named in your task message
(import the unit by absolute path).

What counts (closed world): a finding must be about behaviour the node PROMISES. Behaviour the
node does not state is outside the contract and is not a finding — no reports about imitation
objects, overridden methods on arguments, receivers, property placement, or incidental shape.
Arguments are genuine values of their declared types, including every value of those types
(e.g. any string, any Uint8Array view or Buffer, any SyrupValue).

Targets, in priority order:
A. CODE VIOLATES A REQUIREMENT. Read the implementation line by line against every requirement
   (not just the vectors) and hunt for inputs where promised behaviour deviates: wrong error
   code when several faults coincide; check order; boundary values of every limit and option;
   resumable state machines at every chunk boundary; ordering and canonical-form rules;
   aliasing and freezing of results where promised; views with non-zero byteOffset and Buffer
   inputs; resource promises (find an input family that is superlinear — measure n vs 8n, a
   time ratio ≥ 24 violates NQ-1 — and memory promises, measured the way the node says).
   Write your own reference model from the spec and run differential fuzz against it hard
   (hundreds of thousands to millions of cases where cheap), with deterministic seeds.
B. THE NODE CONTRADICTS ITSELF or promises something impossible or genuinely two-way: give the
   requirement IDs, both readings, and a concrete input a well-typed caller could pass that
   tells them apart, plus what the implementation does.

Evidence rules — a finding counts ONLY with:
- for A: a minimal standalone test file (node:test, importing the unit by absolute path) that
  FAILS against the current implementation, its name starting with the requirement ID(s) it
  relies on, plus 2–4 lines quoting the requirement text that makes the expected value
  unambiguous. If the expected value is arguable, it is a B finding. Run every A test and paste
  the actual failure output.
- for B: the IDs, the two readings, the distinguishing input, the current behaviour.
Do not pad; rank by severity.

Final report: (1) confirmed A findings with test file paths and output; (2) B findings;
(3) the attack areas you covered and how (harness sizes, case counts), so a clean area is
distinguishable from an unexamined one; (4) areas you did not get to.
