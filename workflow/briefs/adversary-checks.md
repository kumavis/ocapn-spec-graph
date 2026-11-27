# Brief: ADVERSARIAL REVIEWER OF A CHECK SUITE (mutation testing)

Project: spec-driven TypeScript implementation of OCapN at /home/user/empty (Node 22.23; .ts
runs directly via type stripping). `spec/` is the source; `gen/<unit>/` is generated from it; the
unit's checks (gen/<unit>/check/, node:test) were written from the spec by an agent that never
saw the implementation. The unit passes all of them. Your job is to prove the CHECKS are weak:
find faulty implementations the suite accepts. Assume such mutants exist.

You may read everything: spec/README.md (note "Closed world" and "Adversarial review"),
spec/nodes/<unit>.md, spec/constraints/*.md, gen/<unit>/*.ts and gen/<unit>/check/*. READ-ONLY on
the repo: write nothing under /home/user/empty. Work in the scratch directory named in your task
message.

Method — real source-level mutation testing, driven by scripts, not by hand:
1. Harness: for each mutant, copy the unit (implementation + check/) and the gen/ units it
   depends on into a scratch directory keeping the relative layout (so `../index.ts` and
   `../../<dep>/index.ts` resolve; add a package.json with {"type":"module"}), apply one
   source-level mutation to one implementation file, run
   `node --test "gen/<unit>/check/*.test.ts"` with a timeout, record killed / survived /
   invalid (does not load). Run SEVERAL mutants in parallel, but first measure whether the
   suite's timing tests stay green on the unmodified code at that concurrency; re-run any
   mutant killed only by a timing test serially before counting it killed. Budget: finish the
   whole job in about 45 minutes of wall time — size the mutant set to fit (aim for 250–500
   valid mutants), and write the generator and runner as scripts first.
2. Mutants: mechanical operators over every implementation file (comparison operators, off-by-
   one on numeric literals and ±1, swapped error codes between adjacent throw sites, deleted
   guards/throws/early returns, conditions forced true/false, removed freezes and defensive
   copies, changed defaults and limits, swapped operands in comparators), PLUS at least 40
   hand-written semantic mutants that resemble plausible subtle bugs, guided by the
   requirements (wrong check order when two faults coincide; a limit checked after instead of
   before; a resumable decoder that re-parses or never frees; a result that aliases its input;
   a validation skipped on one entry point only; a canonical-form rule relaxed; etc.).
3. For each SURVIVOR classify: (a) equivalent — no change in promised behaviour (under the
   closed-world rule, behaviour the node does not state is not promised: say which); (b) the
   node promises something here but ambiguously; (c) a REAL GAP IN THE CHECKS: the mutant
   violates a specific requirement and no test notices. For every (c) write the missing test:
   a minimal node:test file under your scratch directory, name starting with the requirement
   ID(s), that passes on the original implementation and fails on the mutant; run both and
   show it.

Final report: totals (generated / invalid / killed / survived; mutation score with equivalents
removed); a table of every (b) and (c) survivor with file:line, the mutation, the requirement,
and for (c) the path of the killing test; the requirement IDs that are only weakly covered; the
paths of your harness, mutant list and results; what you did not cover. Keep equivalents to a
grouped summary.

IMPORTANT — process hygiene: some mutants hang (infinite loops). A previous run left orphaned
node processes burning CPU for over an hour after the reviewer had finished. Your runner MUST
start each suite run in its own process group (e.g. `spawn(..., { detached: true })`) and, on
timeout, kill the WHOLE group (`process.kill(-child.pid, 'SIGKILL')`), since `node --test`
spawns one child per test file. Before you finish, list any node processes you started that are
still alive (`ps -eo pid,etimes,args | grep gen/<unit>`) and kill them.
