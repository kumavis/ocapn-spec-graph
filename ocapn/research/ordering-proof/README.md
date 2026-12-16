# A general model of message ordering, toward a proof of ORD-E2E-1

This is a research spike. It is not a unit, and nothing here is locked or
counted by the tool.

## Review (2026-12-16)

The coordinator re-ran a sample before this was committed:

- **The proof module.** tlapm `e82eb09`, empty cache: all 426 obligations
  proved, exit 0, 107 s.
- **Ten TLC runs**, all with the verdict in the tables below: `g2m2.replace`,
  `ho.replace`, `pp3.replace`, `g3m2.replace` (hold, with the same state
  counts as the tables); `g2m3.none`, `ho.none`, `pp3.pr277` (`E2E`
  violated); `wit.ho.NotPathChange`, `wit.pp.NotConcurrentFlush` (reached);
  `inv.pp3.pr277` (`OrdCore` violated).
- **Not re-run:** the long runs (`g2m3.replace`, `g2bm3.replace`, the `inv.*`
  and `ind.*` rows over 5 minutes), the random simulations, and the `nos.*`
  rows. Those numbers are the spike's own.
- **Not checked line by line:** that every rule of the model matches its
  ORD-* rule in the node. The evidence for it is that the model reproduces
  the node's known failures and its known successes.

One correction to "Recommended Contract" at the end. `Spec => []E2E` is
false for `Rule = "none"` and `Rule = "pr277"`, so the theorem to prove is
`Spec => [](Rule = "replace" => E2E)`, or `E2E` under a specification that
fixes the rule. **`Rule = "replace"` is therefore a restriction** in the
sense of the `tla` target (TLA-10): it needs a decision record the owner
signs, and its broader failures are the `none` and `pr277` rows. It is not
a type fact like the rest of `ConstOK`. Res-3 below says the same thing from
the other side.

### Review of phase 2 (2026-12-16)

The coordinator re-ran, before phase 2 was committed:

- **Both proof modules**, tlapm `e82eb09`, empty caches, 2 threads,
  `--stretch 2`: `OrderingGenV2Proofs` 3,240 obligations, all proved
  (993 s); `OrderingGenV2Core` 934 obligations, all proved (349 s).
- **Ten v2 TLC runs**, all with the verdict of the agreement table, and the
  six complete ones with its state counts: `g2m2.replace`, `g2m2.none`,
  `ho.replace`, `g3m2.replace`, `pp3.replace`, `inv.ho.replace` (hold);
  `ho.none`, `pp3.pr277` (`E2E` violated); `pp.pr277` (`FLG3` violated);
  `wit.ho.NotPathChange` (reached).

Three things the phase-2 text below does not say:

1. **v2 often cannot print a counterexample.** With `VIEW Canon`, TLC
   reports the violated invariant and then fails with "Failed to recover
   the initial state from its fingerprint" (`ho.none`, `pp.pr277`,
   `pp3.pr277` here). The verdict stands; the trace does not print. Traces
   come from the phase-1 model, whose runs are in `check/traces/`.
2. **The guards D2 and D3 are owed a proof.** Each disables or changes a
   step in a state TLC never reached at these sizes. Until "never needed"
   is proved for all sizes (`NoStuck` for D2, `ConfImp` for D3), each is a
   narrowing of the model and would have to be listed as a restriction.
3. **The two step lemmas are conditional.** `DA_OrdCore` and `WRH_OrdCore`
   assume `RunqFresh`, `FwdOK`, `FwdVat` and `WVat`, none of which is proved
   yet. They are stated as hypotheses of the lemmas, not as assumptions of
   the module, so nothing unproved is taken as a fact.

The fourth point under "What the project owner has to decide" is settled:
the owner signed the two restrictions, recorded as decision
`ordering-proof-restrictions`. Points 1 to 3 there are technical and the
coordinator takes them: v2 is the model the proof is written against, the
four conjuncts go into `Inv`, and the flush steps are attempted first.

## Phase 2 (2026-12-16): a model for the prover, the type invariant, and a measured core

**Status in one paragraph.** A refactored model, `v2/OrderingGenV2.tla`,
agrees with `OrderingGen.tla` on every TLC row run, with identical state
counts wherever a run completed in one piece. On v2, tlapm proves the full
type invariant (README item 1), that cells only grow and a resolved cell
never changes (item 2, ORD-PROM-4), and the delivery stamps. The five
phase-1 results are covered by these theorems. Item 3
(`Conservation`) and item 4 (the disciplines) are **not** proved. For item
5, `Past`/`Gate`/`DGate` are restated without a depth bound and without
recursion, and the preservation of `OrdCore` is proved for two actions,
`DeliverApp` and the routing hop `WRouteHop`. Both proofs rest on stated
hypotheses (see "D" below). `DeliverConfirm` was analysed but not proved.
No counterexample to ORD-E2E-1 under the replacement rule was found. The
end theorem `Spec => [](Rule = "replace" => E2E)` is not proved.

### Files (all new, under `v2/`; the phase-1 files are unchanged)

| File | What it is |
|---|---|
| `v2/OrderingGenV2.tla` | The refactored model. Extends `Naturals` and `Sequences` only. No `RECURSIVE`. |
| `v2/check/OrderingGenV2Props.tla` | Port of `OrderingGenProps`, plus the TLC view `Canon` and the agreement checks `NmUnique`, `TblSound`, `ConfImp` (and `FwdOK`, `FwdVat`, `WVat` for D). |
| `v2/check/OrderingGenV2Inv.tla`, `v2/check/MCInv.tla` | Port of `Inv` (unchanged in content). |
| `v2/check/MC.tla`, `v2/check/*.cfg`, `v2/check/run.sh` etc. | The same runs as `check/`, with the objects and presences as sequences (`OS2`, `PS2`, ...) and `VIEW Canon`. |
| `v2/proofs/OrderingGenV2Proofs.tla` | Items 1 and 2, and the stamps. |
| `v2/proofs/OrderingGenV2Core.tla` | Item 5, measured: the depth-free `Past`, and `OrdCore` for two actions. |

Commands: as in phase 1, from `v2/check` (`TLC_META=<scratch> ./run.sh g2m2.none.cfg`,
`TLC_MODULE=MCInv ...` for `inv.*`/`ind.*`), and from `v2/proofs`
(`tlapm -I .. --threads 2 --cache-dir <scratch> OrderingGenV2Proofs.tla`, then `OrderingGenV2Core.tla`).

### What the refactor changed, and why

1. **Cells are numbered.** `cells` is a sequence and a cell id is an index;
   a new cell is appended. So a new id is fresh by construction, and no
   step can overwrite a cell by creating one (the old `AddCell` could).
2. **Uniform records.** Every cell record has the same 14 fields (`Rec`),
   and so do wire messages, run-queue items and tasks. Typing is set
   membership in sets parametrised by the number of cells `N` and of
   messages `n`. Message-id facts are folded into the sets (a `deliver`, a
   route task and an `app` item carry an id in `1..nmsg`).
3. **Names and tables.** Each cell keeps its old structured id as an
   immutable field `nm`, with nested ids replaced by numbers. Only two lookups by
   name are left in the rules, and they go through one function `tbl`: the
   import table (`<<"imp", v, u, pos>>`) and the answer table
   (`<<"ans", v, u, pos>>`). A cell's resolver is the field `rs`.
4. **Constants.** The objects and the initial presences are given as
   sequences, `ObjSeq` and `PresSeq`, so that the initial cells have
   numbers. `Objs` and `Holds` are derived from them.

These are the only places where v2 can behave differently from the old
model. Each is a case that TLC shows never occurs:

- **D1. Fresh cell where the old model overwrote.** When an old `AddCell`
  would hit an existing id, v2 makes a new cell and points the table at it.
  This is excluded whenever no two cells share a name; `NmUnique` holds in
  every agreement run. Under `NmUnique` the two models are the same up to
  renaming cells.
- **D2. Receipt guards.** A receipt whose value names a cell that does not
  exist (an answer not yet made, an export position out of range) is not
  enabled in v2 (`TExists`, `DecOK`). The old model took the message and
  then could not route it, leaving a stuck work stack. `NoStuck` holds in
  every run that checks it, so neither happens there.
- **D3. `DeliverConfirm` reads the Holder's resolver as `ImpPos(it.val)`.**
  That is the position of the decoded import, or 0 if the value is not an
  import. The old model read `it.val[4]` whatever `it.val` was. It is
  always an import (`ConfImp`, checked in every non-witness run). The
  change was needed for typing: proving it from the rules needs the item-4
  disciplines (a flush's confirmation resolver is only ever answered with
  `import-object`).

**For TLC only.** Because v2 numbers cells in creation order, two
interleavings that create the same cells in another order give different
v2 states. On `g2m2.none` that is 939,587 distinct states against 32,463.
`VIEW Canon` replaces every cell number by its recursively expanded name.
With `NmUnique` this is a symmetry reduction, and it gives exactly the old
counts. With a `VIEW`, TLC 2.19 does not evaluate the state's lazily built
functions, and it fails when it spills the queue to disk ("StatePoolWriter
... fcnRcd is null"). The constraint conjunct `Norm == vars = vars` forces
the evaluation. Neither is in the model or the proofs.

### Agreement (A)

Old verdicts and counts are the phase-1 tables above. v2 runs: TLC 2.19,
`Serial` as before, 2 workers unless noted. Each v2 run also checks
`NmUnique TblSound ConfImp`, except the `wit.*` and `ind.*` rows, which
check only what the old cfg checks. For a violation the table gives no
count: TLC stops at the first violation found, and the counts differ with
scheduling.

| Run | Old verdict | v2 verdict | Old found / distinct | v2 found / distinct | v2 time (workers) |
|---|---|---|---|---|---|
| `g2m2.none` | holds | holds | 65064 / 32463 | 65064 / 32463 | 07s (2) |
| `g2m2.pr277` | holds | holds | 56436 / 27527 | 56436 / 27527 | 07s (2) |
| `g2m2.replace` | holds | holds | 56436 / 27527 | 56436 / 27527 | 06s (2) |
| `g2m2b.none` | holds | holds | 65298 / 32631 | 65298 / 32631 | 07s (2) |
| `g2m2b.pr277` | holds | holds | 244440 / 122223 | 244440 / 122223 | 35s (2) |
| `g2m2b.replace` | holds | holds | 282086 / 138907 | 282086 / 138907 | 43s (2) |
| `g3m2.none` | holds | holds | 1181228 / 414388 | 1181228 / 414388 | 02min 09s (2) |
| `g3m2.replace` | holds | holds | 369842 / 159718 | 369842 / 159718 | 38s (2) |
| `g2m3.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `g2m3.pr277` | **FLG3 violated** | **FLG3 violated** | - | - / - | - |
| `g2m3.replace` | holds | holds | 25331584 / 9987373 | 13060186 / 10120596 (resumed; not exact) | 29 min + 6 min 36 s (3) |
| `ho.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `ho.replace` | holds | holds | 9429 / 2336 | 9429 / 2336 | 03s (2) |
| `ch.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `ch.replace` | holds | holds | 399922 / 61432 | 399922 / 61432 | 36s (2) |
| `bq.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `bq.replace` | holds | holds | 355604 / 71705 | 355604 / 71705 | 30s (2) |
| `pp.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `pp.pr277` | **FLG3 violated** | **FLG3 violated** | - | - / - | - |
| `pp.pr277e` | holds | holds | 50526 / 12638 | 50526 / 12638 | 06s (2) |
| `pp.replace` | holds | holds | 53043 / 13376 | 53043 / 13376 | 06s (2) |
| `pp3.none` | **E2E violated** | **E2E violated** | - | - / - | - |
| `pp3.pr277` | **E2E violated** | **E2E violated** | - | - / - | - |
| `pp3.replace` | holds | holds | 1979513 / 655529 | 1979513 / 655529 | 04min 57s (2) |
| `wit.ho.NotHandoffDone` | **NotHandoffDone violated** | **NotHandoffDone violated** | - | - / - | 02s (2) |
| `wit.ho.NotFlushAnswered` | **NotFlushAnswered violated** | **NotFlushAnswered violated** | - | - / - | - |
| `wit.ho.NotPipelinedAfterShortening` | **NotPipelinedAfterShortening violated** | **NotPipelinedAfterShortening violated** | - | - / - | 02s (2) |
| `wit.ho.NotPathChange` | **NotPathChange violated** | **NotPathChange violated** | - | - / - | 03s (2) |
| `wit.ho.NotShortenedToGift` | **NotShortenedToGift violated** | **NotShortenedToGift violated** | - | - / - | - |
| `wit.ho.NotDeliveredViaGift` | **NotDeliveredViaGift violated** | **NotDeliveredViaGift violated** | - | - / - | 03s (2) |
| `wit.pp.NotConcurrentFlush` | **NotConcurrentFlush violated** | **NotConcurrentFlush violated** | - | - / - | - |
| `wit.pp.NotFlushAnswered` | **NotFlushAnswered violated** | **NotFlushAnswered violated** | - | - / - | - |
| `inv.g2m2.replace` | holds | holds | 56436 / 27527 | 56436 / 27527 | 11s (1) |
| `inv.g3m2.replace` | holds | holds | 369842 / 159718 | 369842 / 159718 | 01min 17s (1) |
| `inv.ho.replace` | holds | holds | 9429 / 2336 | 9429 / 2336 | 05s (1) |
| `inv.pp.replace` | holds | holds | 53043 / 13376 | 53043 / 13376 | 18s (1) |
| `inv.g2m3.none` | **OrdCore violated** | **OrdCore violated** | - | - / - | - |
| `inv.ho.none` | **OrdCore violated** | **OrdCore violated** | - | - / - | - |
| `inv.pp3.pr277` | **OrdCore violated** | **OrdCore violated** | - | - / - | - |
| `ind.g2m2.none` | holds | holds | 39492 / 18777 | 39492 / 18777 | 11s (1) |
| `ind.g2m2.pr277` | holds | holds | 56436 / 27527 | 56436 / 27527 | 14s (1) |
| `ind.g3m2.none` | holds | holds | 328736 / 141616 | 328736 / 141616 | 01min 27s (1) |
| `ind.ho.none` | holds | holds | 1042 / 175 | 1042 / 175 | 01s (1) |
| `ind.pp.none` | holds | holds | 9272 / 1325 | 9272 / 1325 | 05s (1) |
| `ind.pp.pr277` | holds | holds | 50034 / 12399 | 50034 / 12399 | 25s (1) |
| `ind.pp3.none` | holds | holds | 89375 / 15461 | 89375 / 15461 | 47s (1) |

- **All 46 rows: same verdict, same violated property.**
- **Identical counts (states found and distinct) in every completed run**
  except `g2m3.replace`. That run hit the 30-minute cap at 9.73M distinct
  states and was resumed from a TLC checkpoint (3 workers). TLC's count
  after a recovery is not exact, so the 10.12M is not comparable. The
  verdict (holds, with `Shapes E2E P2P NoDup NoStuck FLG3` and the three
  v2 checks) is.
- Every row above ran on the final model (after D3), except that
  `g2m3.replace` was resumed as described.
- Not run in phase 2, though their cfgs are translated in `v2/check`: the
  long rows (`g2m3.pr277e`, `g2bm3.replace`, `g3m3.*`, `inv.g2m3.replace`,
  `inv.pp3.replace`, `ind.pp3.pr277`, `ind.g2m3.none`, `p4.*`), the
  `nos.*` and `sup.*` rows, and the random simulations. `nos.g2m2.*`,
  `nos.ho.*`, `nos.pp.replace` and `sup.g2m2b.replace`, `sup.ho.replace`
  ran on an earlier v2 (before D3) with the old verdicts and identical
  counts.

### What is proved (B, C), exactly

All proofs: tlapm `e82eb09`. No `OMITTED`, no `AXIOM`, no lemma or theorem
without a proof (`--summary` reports none missing or omitted). The only
module-level assumption is the model's `ConstOK` (below).

`v2/proofs/OrderingGenV2Proofs.tla`:

| Theorem | Statement | Covers |
|---|---|---|
| `TypeInvariant` | `Spec => []TI`, `TI == TypeOK /\ ObjOK /\ AnsInv` | Item 1. `TypeOK` types every variable for `N = Len(cells)` and `n = nmsg`: sessions, run queues, work stacks, pending queues, listeners, tables, `byp`, history. Every cell reference is in `0..N`, and message ids in a `deliver`, a route task, an `app` item or a queue entry are in `1..nmsg`. `ObjOK`: cells `1..NO` are the objects, never change, and no other cell is an object. `AnsInv`: the answer cell of a message being routed, queued or delivered is an answer or a question with an `<<"m", m, h>>` position. The phase-1 `TopOK` and `CellsOK` are conjuncts of `TypeOK`; `ObjOK` is ported. |
| `CellsGrow` | `Spec => [][Grow]_vars` | Item 2. Cells only grow. A cell keeps its name and vat, and its kind changes only to `fwd`. A `fwd`, `obj` or `res` cell never changes. No new cell is an object. With `TypeOK` (no reference above `Len(cells)`), a new cell number is fresh. This contains the phase-1 "no cell is removed". |
| `FwdStable` | `Spec => [][\A c \in 1..Len(cells) : cells[c].k = "fwd" => cells'[c] = cells[c]]_vars` | ORD-PROM-4. |
| `StampsInvariant` | `Spec => []StampsOK` | Ported. |

Numbers, from an empty cache (tlapm `e82eb09`, 2 threads, `--stretch 2`):
**3,240 obligations, all proved, 16 min 12 s wall time.** (`--summary`
counts 3,245 obligations and lists none missing or omitted.) A few
obligations need more than tlapm's default timeouts on this shared machine,
hence `--stretch 2`.

`v2/proofs/OrderingGenV2Core.tla` (D, below), same settings: **934
obligations, all proved, 5 min 34 s** (`--summary`: 949, none missing or
omitted). The module extends the one above,
whose theorems it uses as facts; both were run.

All theorems above hold under every value of `Rule`. Nothing assumes
`Rule = "replace"`.

### What is not proved

- **Item 3, `Conservation`.** Not started for the prover. As a set
  statement (`Cardinality(Places(m)) = 1`) it needs counting lemmas. A
  restatement ("some place, and any two places are equal") is the way to go.
- **Item 4, `Gift3`, `FlushStruct`, `FLG3s`, `ResolveSound`.** Not started.
  Finding: `ConfImp` (D3) belongs here; `FlushStruct` should be extended
  with it.
- **Item 5.** `SendAhead`: not started. `OrdCore`: 2 of 33 actions, under
  the hypotheses below.
- **Item 6, `Inv => E2E` and the end theorem.** Not proved.

### D: the core, measured

**`Past` without a depth bound.** TLC's `Rf[n, x]` computes the first `Kd`
iterates of a one-step justification. The proof module defines that step
explicitly, as `Just(P, x)` (clauses `JPWork` ... `JDChan`, word for word
the clauses of `Rf`, with each recursive call `Past(n - 1, m, c)` replaced
by `<<"past", m, c>> \in P`). `Holds(x)` is then the least fixed point:
`x` lies in every set of arguments closed under `Just`. Chains are
restated the same way (`InChain`: the least `fwd`-closed set containing
`c`). There is no recursion, no depth bound and no induction. This also
gives a convenient proof method. To show that a step keeps `Past`, it
suffices to show that every clause true before is true after, with the
same premises (lemma `Transfer`). `LfpUnfold`/`LfpFold` give
"what holds is justified" and "what is justified holds".

**Proved (step lemmas, not invariance theorems):**

| Lemma | Hypotheses before the step | Result |
|---|---|---|
| `DA_OrdCore` | `TI`, `RunqFresh`, `StampsOK`, `OrdCore`, `DeliverApp(v)` | `OrdCore'` |
| `WRH_OrdCore` | `TI`, `FwdOK`, `FwdVat`, `WVat`, `OrdCore`, `WRouteHop(v)` | `OrdCore'` |

- `TI` and `StampsOK` are proved invariants.
- `RunqFresh` (a message in a run queue is undelivered) follows from
  `Conservation` (item 3, unproved).
- `FwdOK` (a `fwd` cell points to a cell) is a conjunct of `Shapes`, not
  yet in `TI`.
- **`FwdVat` (a resolved cell points to a cell of the same vat) and `WVat`
  (a route or mix task of `v` sits on a cell of `v`) are not in `Inv`.**
  `Past`'s work clause reads the work stack of the cell's vat, so a hop
  needs both. TLC: both hold on `g2m2.none`, `g2m2.replace`, `g3m2.replace`,
  `ho.replace`, `pp.replace` and `pp3.replace` (rows not in the table; all
  "holds", same counts as the rows above). **`Inv` must gain these two
  conjuncts.** They are typing-like and should be cheap (each step either
  keeps a cell's vat or creates cells of the acting vat).

**Measured cost (wall clock, one person, this machine):**

| Piece | Time | Obligations | Lemmas it needed |
|---|---|---|---|
| Framework (depth-free `Past`, `Transfer`, `JustMono`, `LfpFold`/`LfpUnfold`, chains) and `DeliverApp` (easy) | about 40 min together | 504 (module total after this piece) | `DA_Same` (the clauses that read neither run queues nor history are unchanged), `DA_Just` (clause by clause, with index shifts on the run queue), `DA_Holds` |
| `WRouteHop` (a routing hop) | about 20 min | 430 more (934 in all) | `WRH_Facts`, `WRH_Just`, `MeetStep`, `MeetSym`, `LfpUnfold`/`LfpFold` (the moved message: `Past(m1, c)` with `c` resolved gives `Past(m1, nxt)`), and the hypotheses `FwdVat`, `WVat` |
| `DeliverConfirm` (hard) | analysed, about 10 min; not proved | - | see below |

For comparison, the type invariant (items 1 and 2) over all 33 actions
took about 2 hours, with 3,240 obligations. Most of that time went into the
compositional lemmas (`GrowFrom`, `OKFrom`, typed constructors, `Frame`).
Once they existed, a typing case took 5 to 15 minutes. One tlapm hazard cost the most time, and it will recur in
every core lemma. A prime over an expression that contains a state-dependent
local definition, or a lemma instance under a prime, primes the argument
too: `Past(m1, n)'` with `n == cells[T.c].nxt` is `Past'(m1, n')`, and
`n' # n` when the step changed the task. tlapm either rejects it (an
internal "Assertion failed" in `e_levels.ml` for a prime over an
already primed term) or the obligation fails. The cure is to `PICK` such
values as constants first. With that discipline, a routine core action takes
20 to 40 minutes.

**`DeliverConfirm`, analysed.** After the step, the flush record `fl` is
`fwd`. So `Gate(m, fp)` for the Holder's new promise `fp` can no longer use
`JGFl`, and must be justified by the new `conf` task (`JGLis`, listener
`<<H, r2>>`). This needs:

- (a) `ImpPos(it.val)` is the Holder's resolver `r2` of `fp`, i.e. `ConfImp`
  plus the naming part of `FlushStruct` (item 4);
- (b) `JGFl`'s second disjunct, `Past(m, tgt)`, carries over to the `conf`
  task at `tgt`;
- (c) `JGFl`'s first disjunct (`m` on `H -> S`, its target's chain meeting
  `tgt`) has no counterpart after the step. In reachable states such an
  `m` is ahead of the confirmation, so it has already been received when
  the confirmation is run. But `JGFl` does not say "ahead of the
  confirmation", and `FLG3s` only covers delivers addressed exactly as the
  flushed reference.

I expect `JGFl`'s first disjunct must be strengthened to require the
confirmation to be behind `m` on `H -> S` (or still in `H`'s work), and
`RecvDeliver` at `S` must then turn it into `Past(m, tgt)`. This is
believed, not shown: no CTI was produced, because the `ind.*` test runs
only under rules "none" and "pr277".

**Revised estimate for the rest.** Measured: a routine core action (the run
queue or work stack moves, no new cells or messages) takes 20 to 40
minutes once the framework exists.

- About 15 more routine actions: 8 to 12 hours.
- About 13 actions that create cells or messages (`Recv*`, `WRouteRemote`,
  `WNotify*`, `WResolve*`, `DeliverResolve*`): 1.5 to 3 hours each, so
  20 to 40 hours.
- The three flush and handoff actions (`DeliverConfirm`, `DeliverFlush`,
  `WNotifyRemote`), with the `Inv` changes they force: 15 to 30 hours.
- `SendAhead` over the same 33 actions: about half the `OrdCore` cost
  again, 20 to 35 hours.
- Items 3 and 4 and the new conjuncts (`FwdOK`, `FwdVat`, `WVat`,
  `ConfImp`): 15 to 25 hours.
- Final assembly: 2 hours.

In all, **about 80 to 150 hours: three to five weeks of focused work.**
This replaces "four to eight weeks" for item 5 plus "two to four weeks"
for items 1 to 4. The main risk is not volume but `Inv` changes in the
flush steps (c), which would need new TLC rounds.

### Assumptions and restrictions (phase 2)

- `ConstOK` (one `ASSUME` in the model; type facts about the constants):
  `MaxMsgs \in Nat`; `Rule \in {"none", "pr277", "replace"}`;
  **`NoVat \notin Vats`** (new; the phase-1 README recommended it);
  **`ObjSeq \in Seq(STRING)`, without repetition** (new: an enumeration of
  the objects, `Objs` is its range); `Home \in [Objs -> Vats]`;
  **`PresSeq \in Seq(Vats \X Objs)`, without repetition, and no presence
  of a vat's own object** (new: an enumeration of the initial presences;
  `Holds` is derived). These are type facts with no broader case to run;
  every phase-1 configuration has such an enumeration (`v2/check/MC.tla`).
  No finiteness assumption was needed.
- Model differences D1 to D3 above, each shown by TLC never to occur in the
  agreement runs. They are not narrowings: D1 and D3 change only what a
  step produces in a state that is not reached, and D2 disables only a
  receipt that the old model would have taken into a stuck state.
- `Rule = "replace"` is not assumed anywhere in phase 2.
- The hypotheses of the two core lemmas (`RunqFresh`, `FwdOK`, `FwdVat`,
  `WVat`), as listed under D.

### What the project owner has to decide

1. Whether v2 (with D1 to D3) replaces `OrderingGen.tla` as the model of
   record. TLC agreement is complete on the listed rows. The TLC-only `VIEW`
   and `Norm` are needed to run v2 at the old sizes.
2. Adding `FwdOK`, `FwdVat`, `WVat` and `ConfImp` to `Inv` (and re-running
   `inv.*`/`ind.*`). They are needed by the measured proofs.
3. The expected strengthening of `JGFl` (`DeliverConfirm`, point (c)), and
   an induction test under the replacement rule to settle it before the
   flush steps are attempted.
4. Unchanged from the review: `Rule = "replace"` as a restriction with a
   signed decision record.


The `ordering` unit checks end-to-end reference FIFO (ORD-E2E-1) on 12 fixed
workloads. TLC can only say "no failure in these 12 programs". The goal is a
TLAPS proof for any number of vats and messages. This directory holds the
groundwork:

- **M1.** A general model, `OrderingGen.tla`, with a nondeterministic
  application and no `RECURSIVE`. TLC shows the guarantee holding under the
  replacement rule and failing without flush and under PR #277's rule.
- **M2.** A candidate inductive invariant, `Inv`, in
  `check/OrderingGenInv.tla`. TLC checks it on every reachable state at the
  sizes below. A partial induction test found four counterexamples to
  induction, and `Inv` was strengthened for each.
- **M3.** A proof module, `proofs/OrderingGenProofs.tla`. Five results are
  proved by tlapm, with nothing omitted: delivery stamps, the shapes of the
  top-level variables, the typing of every cell, the object cells, and
  ORD-REF-4 (no cell is removed). The ordering invariant itself is not
  proved.

**Status in one line.** No counterexample to ORD-E2E-1 under the
replacement rule was found anywhere. The guarantee is checked, not proved.
The proof of `Inv` is open, and it is large.

## Files

| File | What it is |
|---|---|
| `OrderingGen.tla` | The model. Extends `Naturals` and `Sequences` only. |
| `check/OrderingGenProps.tla` | Guarantees, witnesses, bounds and the TLC-only reductions. |
| `check/OrderingGenInv.tla` | The candidate invariant `Inv`, its parts, and the induction test. |
| `check/MC.tla`, `check/MCInv.tla` | Constant values and scripts for TLC. |
| `check/*.cfg` | One cfg per run. The first line of each gives its bounds. |
| `check/run.sh`, `check/batch.sh`, `check/simrun.sh`, `check/mk.sh` | Run TLC on a cfg; run a list; run a list of random simulations; write a cfg. |
| `check/table.py`, `check/summarize.py` | Make the results table from TLC's output; summarise a counterexample. |
| `check/traces/*.txt` | Summaries of the counterexamples in the table: the steps, and `sent`, `dlv`, `dobj` at the end. |
| `proofs/OrderingGenProofs.tla` | The TLAPS proofs. |

Commands (from `ocapn/research/ordering-proof/check`):

```sh
TLC_WORKERS=3 ./run.sh g2m3.replace.cfg                 # model check, module MC
TLC_MODULE=MCInv TLC_WORKERS=1 ./run.sh inv.ho.replace.cfg   # check Inv
cd ../proofs && tlapm -I .. --cache-dir <scratch> OrderingGenProofs.tla
```

`run.sh` puts TLC's state files under `$TLC_META` (default
`/tmp/ordering-proof-states`) and deletes them when TLC ends.

## M1: the general model

### What it covers

The model follows the node's rules, with the application made general.

- **Vats, objects, references.** Any finite set of vats and objects
  (constants `Vats`, `Objs`, `Home`, `Holds`). Every reference a vat holds
  is a cell, with the node's cell ids and records (ORD-REF-1, ORD-REF-2).
- **Sessions.** One FIFO channel per ordered pair of vats (ORD-SES-1).
- **The application.** Any idle vat may at any time:
  - send a message on any reference it holds, asking for an answer or not
    (`AppSend`, generalising ORD-SEND-1 to ORD-SEND-4);
  - resolve any answer it has been delivered, to any reference it holds
    (`AppResolve`, generalising ORD-DLV-1);
  - listen on any remote promise it holds (`Listen`, ORD-LSN-1).

  The references an application holds are its own objects, its initial
  presences (`Holds`), and the questions it has made. Only the total number
  of messages is bounded (`MaxMsgs`).
- **Everything else the node's rules cover.** Routing and pipelining
  (ORD-REF-3), forwarding an answer-requesting message with a question of the
  forwarder's own (ORD-REF-6), receipts (ORD-RECV-*), turns (ORD-DLV-*),
  resolution with every interleaving of routings and notifications
  (ORD-PROM-1, ORD-PROM-2), shortening (ORD-PROM-3), holding a queue on an
  unresolved promise (ORD-PROM-5), every notification rule (ORD-RES-1 to
  ORD-RES-6), listens and deferrals (ORD-LSN-2, ORD-LSN-3), third-party
  handoff with either order at the Exporter (ORD-GIFT-1, ORD-GIFT-2), and
  `op:flush` (ORD-FL-1 to ORD-FL-4).
- **The shortening rule** is the constant `Rule`:
  - `"none"`: no `op:flush`. This is the pinned draft (`Flush = FALSE`).
  - `"pr277"`: PR #277's concurrent rule. A vat that confirms a second
    flush keeps forwarding its own Holder's messages to the second
    Shortener until its own flush is confirmed, and then passes the
    committed target. This is the rule of the adversary's variants
    (`spec/holes/evidence/ordering/adv-2026-12-07/variants/mkpr.py`), with
    the same three choices.
  - `"replace"`: the node's rule (ORD-FL-5). Confirm at once, forward
    nothing after the confirmation, and pass `End` of the committed target.
- **The guarantee.** `E2E` in `check/OrderingGenProps.tla` is ORD-E2E-1
  stated generally. For any two messages `m1 < m2` sent by one vat on one
  cell: if `m2` is delivered, then `m1` was delivered earlier, to the same
  object. The history variables are `sent` (who sent a message, on which
  cell), `dlv` (a delivery stamp, 0 while undelivered) and `dobj` (the
  object). Message ids are `1..MaxMsgs`, allocated in send order.
- **Supporting guarantees.** `P2P` (ORD-P2P-1), `NoDup` (ORD-NODUP-1),
  `NoStuck` (no step that the rules leave undefined is ever needed: the
  head of every work stack, run queue and session can be processed), `FLG3`
  (ORD-FLG-3), `Same` and `DoneDelivered` (ORD-SAME-1 and ORD-DONE-1,
  generalised), `FwdStable` (ORD-PROM-4).

### How it differs from the 12-workload model

1. **The application is free.** There is no `Workload` and no `Prog`. A
   workload is one application among all those the model allows. To check
   given shapes quickly, a TLC-only filter `ScriptOK` (an
   `ACTION_CONSTRAINT`) fixes the order of the application's actions. The
   network, the turns, the listens and every rule's choice stay free.
2. **An answer may be resolved later.** The node resolves an answer at the
   end of the turn that delivers its message. Here the application may
   resolve it in any later step. That includes the node's case: the step
   right after the delivery. A vat that returns a local promise and resolves
   it later does the same.
3. **No `RECURSIVE`, and one hop per step.** The node's model routes a
   message through a whole chain of resolved promises in one step, and runs
   a resolution's routings and notifications in one step. Here each vat has
   a work stack (`work`). A step that the node does at once pushes tasks,
   and each later step does one hop of the task on top. While its stack is
   not empty, a vat takes no other step (`Idle(v)` guards every step that
   starts new work). See "Step granularity" below.
4. **Answer positions count hops.** A position is `<<"m", m, h>>`, where `h`
   counts how often `m` was forwarded with an answer (ORD-REF-6). The node
   uses `<<"m", m>>` because no workload message crosses one session twice.
   With a free application a message can cross a session twice, and the
   node's position would name two answers with one id.
5. **No `history` variable** (ORD-HIST-1, ORD-HIST-2). It exists for the
   diagrams. `sent` records `fw` (was the cell already resolved when the
   message was sent?) in place of `via`.
6. **Guards made explicit.** Where a step reads `cells[x]`, it also requires
   `x \in DOMAIN cells`. TLC already stops with an error on any read outside
   the domain, so the guards change no behaviour that TLC explores, and
   `NoStuck` checks that they never block. The prover needs them.

### Step granularity

The node's steps are atomic (ORD-VAT-2, decision `ordering-atomic-steps`).
Here one node step is a run of steps of one vat: the step that starts the
work, then one step per hop. Why this neither hides nor adds behaviour:

- **Nothing is hidden.** Every node step is the sequence of its hops with no
  other step of that vat in between. The work stack is a stack, so a nested
  routing (a resolution inside a routing, ORD-REF-6) finishes before the next
  entry, exactly as in the node's recursion. Each choice the node offers is
  a choice of one hop: `WMixRoute` and `WMixNotify` give every interleaving
  of ORD-PROM-2, and each hop step offers the node's options.
- **Nothing is added.** A busy vat's hops read and write only its own cells,
  run queue and work stack, and append to sessions it sends on. Another
  vat's step reads only its own cells and the heads of its incoming
  sessions. So a hop commutes with every other vat's step, and every
  interleaving is equivalent to one in which the hops run back to back. Only
  the history variables can tell states apart, and they change only in
  `AppSend` and `DeliverApp`, which need an idle vat.
- **Checked, not only argued.** TLC uses the reduction `Serial` (an
  `ACTION_CONSTRAINT`: while a vat is busy, only that vat moves). This makes
  TLC explore exactly the node's interleavings of whole steps. The
  verdicts were the same with and without it: on `g2m2` under all three
  rules, and on the handoff script (`none`: violated; `replace`: holds) and
  the ping-pong script (`replace`: holds). See the rows `nos.*`. The proof
  is about the free interleaving, which is the wider model.

One-hop granularity also brings a behaviour the node excludes: a promise
cycle. A chain of resolved promises can close on itself. Then a hop task
walks the cycle forever, and that vat is stuck. This is a real behaviour of
a protocol without `break` (ORD-OMIT-1). It does not touch safety. See
"Promise cycles" below.

### Cross-check against the 12 workloads

- **Allowed by construction.** Each workload's application is one the
  general model allows. Its presences are `Holds`; `Ans(m)` is the sender's
  own question, which is in `refs`; a message sent "after `<<"sent", m>>`"
  or "in `m`'s turn" is an `AppSend` at a time the model allows; the
  answer's resolution at the end of the turn is an `AppResolve` right after
  the delivery (`twolisten` resolves a second answer to the same question,
  which `AppResolve` also allows). Each node step is a run of this model's
  hop steps ("Step granularity").
- **Run as scripts, same verdicts as the node.** `bounce` is inside the
  exhaustive `g2m3` space (its counterexample is the one BFS finds).
  `handoff`, `chain`, `pingpong`, `bounceq` and `pingpong3` are scripts:
  each is violated without flush and holds under the replacement rule;
  under PR #277, `pingpong` violates only ORD-FLG-3 and `pingpong3`
  violates ORD-E2E-1, as the node records.
- **Not run on their own:** `local`, `bounce3`, `handoffp`, `localchain`,
  `twolisten`, `bouncep`. Their applications are in the general space at
  4 or 5 messages, which was searched only by random simulation.

### Promise cycles flush forever

With two messages, a vat can resolve an answer to a question whose answer
the other vat resolves back. Under the replacement rule the two vats then
send each other `op:flush` without end, and each round makes new cells. TLC
showed this at once (a trace of more than 120 steps of alternating flushes
on `g2m2`). This is hole `ordering-0028` (liveness on a promise cycle),
now with a concrete witness in the general model. It does not violate any
safety property. It does mean that every exhaustive TLC run needs a bound on
the number of cells (`MaxCells`, a `CONSTRAINT`), and that bound is always
reached when two vats can make a cycle.

### Restrictions

A restriction narrows what is claimed. Each is listed with the requirement
it touches and what is known without it.

- **Res-1. References travel only as resolution values.** The application
  passes references only by resolving an answer to them, and holds only its
  own objects, initial presences and own questions. This is the node's own
  limit (ORD-OMIT-1: "no references in message arguments other than
  resolution values"). It is not a new restriction. Every descriptor kind of
  ORD-REF-2 is still exercised, because resolution values use them all. No
  failure is known without it. A model with references in arguments needs
  the same decoding and handoff machinery per argument; that is the next
  widening (see "What next").
- **Res-2. The constants' types** (`ASSUME ConstOK` in the model):
  `MaxMsgs \in Nat`, `Rule \in {"none", "pr277", "replace"}`,
  `Home \in [Objs -> Vats]`, `Holds \in [Vats -> SUBSET Objs]`. These are
  facts about types, with no broader case to run.
- **Res-3. Flush on every session or none** (`Rule` is global). This is the
  node's ORD-E2E-1 caveat (decision `ordering-flush-gating`). A
  per-session flag is a widening for later.

No other restriction is used. The proof, when done, covers every finite set
of vats and objects and every number of messages. `MaxCells`, `MaxHop` and
`Serial` are TLC bounds and reductions only. They are not in the model or
the theorems.

## TLC results

All runs: TLC 2.19 (`tla2tools-v1.7.4.jar`), on a shared 4-core machine,
with the reduction `Serial` unless the run is named `nos.*` (free
interleaving) or `sim.*`. "States found" is TLC's "states generated";
"Depth" is the depth of the complete state graph, or, for a violation, the
length of the counterexample in states (one-hop steps: the node's 8-step
vector V1 is 19 states here). `CellsBelow` and `HopsBelow` in a scripted
run's list are diagnostics: when they hold, the bounds `MaxCells` and
`MaxHop` never cut a state. Summaries of the counterexamples are in
`check/traces/`. The constant names `H2`, `HO2`, ... are defined in
`check/MC.tla`.

### What the runs show

- **The replacement rule: no violation anywhere.** Exhaustively, with 2
  vats and up to 3 messages (up to 14 million distinct states), and with 3
  vats and 2 messages. On the node's shapes `handoff`, `chain`, `pingpong`,
  `bounceq` and `pingpong3` as scripts, with the network and every rule's
  choice free and no bound reached. In random simulation with 4 and 5
  messages and with 3 vats and 4 messages. `P2P`, `NoDup`, `NoStuck`,
  `FLG3`, `Same`, `DoneDelivered` and `FwdStable` hold wherever checked.
- **No flush: violated, as known.** The smallest is 2 vats, 2 objects, 3
  messages, found exhaustively (`g2m3.none`): it is Scenario B (the node's
  `bounce`, vector V1). No violation exists with 2 messages (`g2m2.none`,
  `g2m2b.none`). With 3 vats the first counterexample BFS finds is the same
  2-vat bounce (`g3m3.none`). Scenario A (3 vats, handoff), `chain`,
  `pingpong`, `bounceq` and `pingpong3` all reproduce as scripts.
- **PR #277's rule: violated, as known.** ORD-E2E-1 fails on the
  `pingpong3` shape (2 vats, 3 objects, 5 messages; `pp3.pr277`, a
  63-state trace in which `w` reaches `a2` while `z` is still on its way:
  the failure the node records). It holds exhaustively with 3 messages
  (`g2m3.pr277e`) and on the 4-message `pingpong` script, where only
  ORD-FLG-3 fails (`pp.pr277`), as in the node. So 5 messages is the
  smallest known failure in this model; whether 4 messages suffice in some
  shape is not settled (an exhaustive 4-message run is beyond this
  machine). ORD-FLG-3 already fails with 3 messages (`g2m3.pr277`).
- **The four-vat construction** (`research/pr277-four-party`) was not
  reproduced. It is a hand construction in the project too, not a
  model-checker trace. Its script (`p4.*`) is too large to exhaust here:
  2.56 million distinct states at depth 40 after 28 minutes, with no
  violation yet under rule "none" (stopped by me). Random simulation of the
  script found the rule-"none" violation at once, but nothing under PR
  #277 in 1.3 million states. This is open: a guided search (fewer optional
  listens and resolve-me choices) or a larger machine is needed.
- **Witnesses** (each must be violated, and is): a handoff completes; a
  flush is answered; a promise is shortened to a third vat through the
  Holder's new promise; a message sent on the shortened question is
  delivered through the gift; two messages of one stream straddle the path
  change and are both delivered; a second flush is answered while the first
  is outstanding.

### Exhaustive runs

| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |
|---|---|---|---|---|---|---|---|---|---|
| `g2m2.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 65064 | 32463 | 41 | 03s | 2 |
| `g2m2.pr277` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 56436 | 27527 | 34 | 03s | 2 |
| `g2m2.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 56436 | 27527 | 34 | 03s | 2 |
| `g2m2b.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 2; MaxCells 30 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 65298 | 32631 | 44 | 04s | 3 |
| `g2m2b.pr277` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 2; MaxCells 30 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 244440 | 122223 | 68 | 12s | 3 |
| `g2m2b.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 2; MaxCells 30 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 282086 | 138907 | 73 | 14s | 3 |
| `g2m3.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes E2E | **E2E violated** | 3187550 | 1367956 | trace 19 | 36s | 3 |
| `g2m3.pr277` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck FLG3 | **FLG3 violated** | 18118623 | 7313166 | trace 29 | 07min 33s | 3 |
| `g2m3.pr277e` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck | holds | 25331424 | 9987309 | 51 | 14min 10s | 2 |
| `g2m3.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 25331584 | 9987373 | 51 | 11min 14s | 3 |
| `g2bm3.replace` | replace | vats A, B, objects a, b, b2 (H2b, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 34847721 | 14076469 | 48 | 13min 27s | 3 |
| `g3m2.none` | none | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 2; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 1181228 | 414388 | 31 | 01min 23s | 1 |
| `g3m2.replace` | replace | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 2; MaxHop 1; MaxCells 16 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 369842 | 159718 | 28 | 30s | 1 |
| `g3m3.none` | none | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 3; MaxHop 1; MaxCells 18 | Shapes E2E | **E2E violated** | 66811888 | 24741492 | trace 19 | 19min 04s | 3 |
| `nos.g2m2.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 118172 | 55295 | 41 | 08s | 1 |
| `nos.g2m2.pr277` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 91620 | 42231 | 34 | 07s | 1 |
| `nos.g2m2.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes E2E P2P NoDup NoStuck FLG3 | holds | 91620 | 42231 | 34 | 06s | 1 |

The exhaustive runs are bounded by `MaxCells` (and `MaxHop`). The bound is
reached in all of them, because two vats can always build a promise cycle,
on which flushes repeat forever (see "Promise cycles flush forever").
`g2m2b.*` doubles the cell bound and raises the hop bound for 2 messages,
with the same verdicts. `g3m2.*` and `g3m3.none` ran on the model before
the explicit guards of difference 6, which change nothing TLC explores.

### The node's shapes, as scripts

The script fixes only the order of the application's actions (`check/MC.tla`:
`HOa` is `handoff`, `CHa` `chain`, `PPa` `pingpong`, `BQa` `bounceq`,
`PP3a` the order of the PR #277 trace of `pingpong3`, `P4a` the four-vat
construction). No bound is reached in any of them that completes.

| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |
|---|---|---|---|---|---|---|---|---|---|
| `ho.none` | none | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 14319 | 3252 | trace 27 | 01s | 2 |
| `ho.replace` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | CellsBelow HopsBelow Shapes E2E | holds | 9429 | 2336 | 51 | 01s | 2 |
| `ch.none` | none | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script CHa | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 232864 | 29488 | trace 35 | 14s | 1 |
| `ch.replace` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script CHa | CellsBelow HopsBelow Shapes E2E | holds | 399922 | 61432 | 74 | 27s | 1 |
| `pp.none` | none | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | CellsBelow HopsBelow Shapes E2E FLG3 | **E2E violated** | 17071 | 2777 | trace 33 | 01s | 2 |
| `pp.pr277` | pr277 | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | CellsBelow HopsBelow Shapes E2E FLG3 | **FLG3 violated** | 23393 | 4084 | trace 35 | 02s | 2 |
| `pp.pr277e` | pr277 | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | CellsBelow HopsBelow Shapes E2E | holds | 50526 | 12638 | 63 | 04s | 2 |
| `pp.replace` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | CellsBelow HopsBelow Shapes E2E FLG3 | holds | 53043 | 13376 | 72 | 03s | 2 |
| `bq.none` | none | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script BQa | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 75173 | 8820 | trace 31 | 05s | 1 |
| `bq.replace` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script BQa | CellsBelow HopsBelow Shapes E2E | holds | 355604 | 71705 | 70 | 22s | 1 |
| `pp3.none` | none | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 297266 | 65878 | trace 45 | 14s | 2 |
| `pp3.pr277` | pr277 | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 1221703 | 346346 | trace 63 | 01min 04s | 2 |
| `pp3.replace` | replace | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | CellsBelow HopsBelow Shapes E2E | holds | 1979513 | 655529 | 115 | 01min 33s | 2 |
| `nos.ho.none` | none | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | CellsBelow HopsBelow Shapes E2E | **E2E violated** | 25483 | 5976 | trace 26 | 04s | 1 |
| `nos.ho.replace` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | CellsBelow HopsBelow Shapes E2E | holds | 11220 | 2991 | 51 | 03s | 1 |
| `nos.pp.replace` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | CellsBelow HopsBelow Shapes E2E FLG3 | holds | 66624 | 18428 | 72 | 06s | 1 |
| `p4.none` | none | vats A, B, C, D, objects bob, c1, d1, a2 (H4, HO4); MaxMsgs 6; MaxHop 3; MaxCells 1000; Script P4a | CellsBelow HopsBelow Shapes E2E | stopped by me, no violation yet | 38837504 | 2562966 | 40 (reached) | 28 min | 3 |

### Witnesses and supporting guarantees

| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |
|---|---|---|---|---|---|---|---|---|---|
| `wit.ho.NotHandoffDone` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotHandoffDone | **NotHandoffDone violated** | 4360 | 897 | trace 30 | 01s | 2 |
| `wit.ho.NotFlushAnswered` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotFlushAnswered | **NotFlushAnswered violated** | 1352 | 242 | trace 21 | 01s | 2 |
| `wit.ho.NotPipelinedAfterShortening` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotPipelinedAfterShortening | **NotPipelinedAfterShortening violated** | 9318 | 2286 | trace 41 | 02s | 2 |
| `wit.ho.NotPathChange` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotPathChange | **NotPathChange violated** | 9307 | 2279 | trace 41 | 02s | 2 |
| `wit.ho.NotShortenedToGift` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotShortenedToGift | **NotShortenedToGift violated** | 1759 | 361 | trace 26 | 01s | 2 |
| `wit.ho.NotDeliveredViaGift` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | NotDeliveredViaGift | **NotDeliveredViaGift violated** | 9315 | 2285 | trace 41 | 01s | 2 |
| `wit.pp.NotConcurrentFlush` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | NotConcurrentFlush | **NotConcurrentFlush violated** | 10444 | 1184 | trace 25 | 02s | 2 |
| `wit.pp.NotFlushAnswered` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | NotFlushAnswered | **NotFlushAnswered violated** | 8065 | 869 | trace 21 | 01s | 2 |
| `sup.g2m2b.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 2; MaxCells 30 | Same DoneDelivered FwdStable | holds | 282086 | 138907 | 73 | 09s | 2 |
| `sup.ho.replace` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | Same DoneDelivered FwdStable | holds | 9429 | 2336 | 51 | 01s | 2 |
| `sup.pp3.replace` | replace | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | Same DoneDelivered FwdStable | holds | 1979513 | 655529 | 116 | 01min 06s | 2 |

### Random simulation

| Run | Rule | Bounds | Checked | Result | States checked | Time | Workers |
|---|---|---|---|---|---|---|---|
| `sim.g2m4.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 4; MaxHop 3; MaxCells 40 | E2E | **E2E violated** (TLC then failed printing the trace) | - | 35s | 2 |
| `sim.g2m4.replace` | replace | as `sim.g2m4.none` | Shapes E2E P2P NoStuck FLG3 | no violation | 10,980,153 | 5 min (limit) | 2 |
| `sim.g2m5.replace` | replace | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 50 | Shapes E2E P2P NoStuck FLG3 | no violation | 9,102,952 | 5 min (limit) | 2 |
| `sim.g2m5.pr277` | pr277 | as `sim.g2m5.replace` | E2E | no violation (the known failure is too deep for random search) | 23,198,790 | 5 min (limit) | 2 |
| `sim.g3m4.replace` | replace | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 4; MaxHop 3; MaxCells 50 | Shapes E2E P2P NoStuck FLG3 | no violation | 6,015,971 | 5 min (limit) | 2 |
| `sim.p4.none` | none | vats A, B, C, D, objects bob, c1, d1, a2 (H4, HO4); MaxMsgs 6; script P4a (as `NEXT ScriptNext`) | Shapes E2E | **E2E violated** (trace not printed, as above) | - | 7s | 2 |
| `sim.p4.pr277` | pr277 | as `sim.p4.none` | Shapes E2E | no violation | 1,309,931 | 5 min (limit) | 2 |
| `sim.p4.replace` | replace | as `sim.p4.none` | Shapes E2E | no violation | 1,317,427 | 5 min (limit) | 2 |

Random simulation (`-simulate -depth 150`) runs the free interleaving (no
`Serial`): with an action constraint, a random step that breaks it ends
the trace, and TLC then found nothing even under rule "none". For the same
reason a script is given as the next-state relation (`ScriptNext`), not as
a constraint. These rows are evidence of a wider search, not exhaustive
checks.

### Checks of `Inv` (see M2)

`inv.*` check every conjunct of `Inv` (module `MCInv`) on every reachable
state. Under rules "none" and "pr277" they check only `OrdCore` and `E2E`,
to show that `OrdCore` fails first.

| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |
|---|---|---|---|---|---|---|---|---|---|
| `inv.g2m2.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 56436 | 27527 | 34 | 07s | 1 |
| `inv.g3m2.replace` | replace | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 2; MaxHop 1; MaxCells 16 | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 369842 | 159718 | 28 | 34s | 1 |
| `inv.g2m3.replace` | replace | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 25331584 | 9987373 | 51 | 36min 43s | 1 |
| `inv.ho.replace` | replace | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 9429 | 2336 | 51 | 04s | 1 |
| `inv.pp.replace` | replace | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 53043 | 13376 | 71 | 13s | 1 |
| `inv.pp3.replace` | replace | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | Shapes Conservation Gift3 FlushStruct FLG3s ResolveSound SendAhead OrdCore E2E | holds | 1979513 | 655529 | 115 | 10min 33s | 1 |
| `inv.g2m3.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 | OrdCore E2E | **OrdCore violated** | 1277709 | 584291 | trace 16 | 35s | 1 |
| `inv.ho.none` | none | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 1; MaxCells 30; Script HOa | OrdCore E2E | **OrdCore violated** | 1016 | 161 | trace 16 | 01s | 1 |
| `inv.pp3.pr277` | pr277 | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a | OrdCore E2E | **OrdCore violated** | 425412 | 71962 | trace 41 | 48s | 1 |

`ind.*` are the induction test: only `Inv`-states are explored
(`CONSTRAINT InvBounds`), and every step that the replacement rule also
takes must keep `Inv` (`PROPERTY InvStepCommon`). "holds" means no CTI was
found among the `Inv`-states reached.

| Run | Rule | Bounds | Checked | Verdict | States found | Distinct | Depth | Time | Workers |
|---|---|---|---|---|---|---|---|---|---|
| `ind.g2m2.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 |  InvStepCommon | holds | 39492 | 18777 | 33 | 08s | 1 |
| `ind.g2m2.pr277` | pr277 | vats A, B, objects a, b (H2, HO2); MaxMsgs 2; MaxHop 1; MaxCells 14 |  InvStepCommon | holds | 56436 | 27527 | 34 | 12s | 1 |
| `ind.g3m2.none` | none | vats A, B, C, objects a, b, c (H3, HO3f); MaxMsgs 2; MaxHop 1; MaxCells 16 |  InvStepCommon | holds | 328736 | 141616 | 28 | 01min 11s | 1 |
| `ind.ho.none` | none | vats A, B, C, objects bob, carol (HHO, HOHO); MaxMsgs 3; MaxHop 3; MaxCells 1000; Script HOa |  InvStepCommon | holds | 1042 | 175 | 27 | 02s | 1 |
| `ind.pp.none` | none | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa |  InvStepCommon | holds | 9272 | 1325 | 43 | 05s | 1 |
| `ind.pp.pr277` | pr277 | vats A, B, objects a, bob (HPP, HOPP); MaxMsgs 4; MaxHop 3; MaxCells 1000; Script PPa |  InvStepCommon | holds | 50034 | 12399 | 63 | 26s | 1 |
| `ind.pp3.none` | none | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a |  InvStepCommon | holds | 89375 | 15461 | 59 | 48s | 1 |
| `ind.pp3.pr277` | pr277 | vats A, B, objects a, a2, bob (HPP3, HOPP3); MaxMsgs 5; MaxHop 3; MaxCells 1000; Script PP3a |  InvStepCommon | holds | 1534835 | 483087 | 102 | 22min 55s | 1 |
| `ind.g2m3.none` | none | vats A, B, objects a, b (H2, HO2); MaxMsgs 3; MaxHop 1; MaxCells 16 |  InvStepCommon | no CTI; stopped at the time limit | 12124709 | 4680994 | 28 (reached) | 45 min | 1 |

## M2: the candidate invariant

`Inv` is in `check/OrderingGenInv.tla`. `Inv` has `E2E` as a conjunct, so
`Inv => E2E` is immediate. The work is to show that `Inv` is inductive. Its
conjuncts:

| Conjunct | What it says | Which step needs it |
|---|---|---|
| `Shapes` | Every cell id has a known tag; listeners name resolvers that exist; remote cells carry descriptors; every `fwd` points to a cell. | All: the other conjuncts read these fields. |
| `Conservation` | Every sent, undelivered message is in exactly one place: a session, a run queue, a promise's queue, or a work stack. A delivered or unsent one is nowhere. | `DeliverApp` (no message is delivered twice) and every step that moves a message (it moves, it is not copied or lost). |
| `Gift3` | A withdraw answer is resolved only after its deposit (ORD-GIFT-3). | The receipt of a message on the withdraw answer: it must find the gift already in place. |
| `FlushStruct` | A Holder's new promise `fp` exists only with its Shortener's flush record; a flush record names its listener and a committed target of its own vat. | `DeliverConfirm` and every gate on `fp`. |
| `FLG3s` | Once a Holder has its new promise, every message on its session to the Shortener addressed as the old reference is followed by the confirmation (or the confirmation is still to be sent by the flush turn). | `RecvFulfill`/`DeliverConfirm` of the confirmation: nothing of the Holder's is still to come on the old path. Found as CTI-3. |
| `ResolveSound` | A resolution on its way to a still-remote reference names a cell on the same peer that lies on the chain of the reference's old target. | `DeliverResolveRemote` (shortening without flush): the new path ends where the old one did. Found as CTI-2, restated as CTI-4. |
| `SendAhead` | Every sent message is "past" its own reference: anything sent later on that reference will be behind it. | `AppSend`: the new message must be behind every earlier one of its stream. Found as CTI-1. |
| `OrdCore` | For two messages `m1 < m2` of one stream, wherever `m2` is, `m1` is ahead of it (`Ahead`). | `DeliverApp` of `m2`: `m1` must be delivered already, to the same object. |
| `E2E` | The guarantee. | It is what is claimed. |

**`Ahead(m1, m2)`** is defined by where `m2` is:

- in a run queue: `m1` is delivered to the same object, or earlier in the
  same run queue to the same object;
- in a work stack: `m1` is earlier in the same stack, at a cell whose
  chain meets the chain of `m2`'s cell, or `m1` is past the cell `m2` is at;
- in a promise's queue: `m1` is earlier in that queue, or `m1` is past the
  event that will resolve the promise (`Gate`);
- on a session: `m1` is earlier on the same session and takes the same way
  at the receiver (`SameWay`: the two targets' chains meet), or `m1` is past the cell `m2` will be routed at, or (for
  a withdraw answer not made yet) past the deposit (`DGate`).

**`Past(m, c)`** says: every message routed at cell `c` from now on reaches
each later point after `m`, and is delivered to the object `m` is delivered
to. It follows the cell: a resolved promise to its target; an object to its
run queue or to `m`'s delivery; a pending promise to its queue or to its
gate; a remote reference to the session and then to the target at the peer.
**`Gate(m, p)`** finds the event that will resolve a pending cell `p`: a
Resolve task, a resolve item, the listener of any of `p`'s resolvers
(wherever it waits: in a cell's listeners, in a notify or mix task, or as a
fulfill on a session), a deposit for a withdraw answer, or, for a Holder's
`fp`, the outstanding flush (then `m` must be on the old path ahead of the
confirmation, or past the committed target). **`DGate(m, w, g)`** follows the
deposit of gift `g` at the Exporter `w`.

These three are one function `Rf[n, x]` over a depth `n` and a tagged
argument, because a TLA+ recursive function cannot be mutually recursive
with another. No `RECURSIVE` operator is used. TLC takes `n` up to
`MaxCells + 3` (TLC also evaluates states just past the cell bound). For the proof, `Past(m, c)` should become `\E n \in Nat :
Rf[n, ...]`, which needs no bound.

### How `Inv` was tested

- **Reachable states.** TLC checks every conjunct of `Inv` on every
  reachable state (rows `inv.*` in the table).
- **Not vacuous.** Under `Rule = "none"` and `"pr277"`, `OrdCore` fails
  before `E2E` does: it flags the state from which a reordering is certain.
  In `g2m3` (no flush) `OrdCore` fails at depth 16 and `E2E` at depth 19; in
  the handoff script at depth 16 and 27; in PR #277's `pingpong3` at depth
  41 and 63.
- **Induction, partly.** Enumerating every state that satisfies `Inv` over a
  small typed universe is far out of reach here: a state holds a function
  from nested cell ids to records. So I used a weaker test. TLC runs the
  model under `Rule = "none"` or `"pr277"` with `CONSTRAINT InvBounds`: it
  explores only states that satisfy `Inv`. On every step it checks the
  action property `InvStepCommon`: `Inv /\ ~RuleSpecific => Inv'`.
  `RuleSpecific` names the steps in which the rules differ (rule "none"
  notifying a remote listener by handoff; PR #277's forwarding and its pass
  at the confirmation). These runs reach many `Inv`-states that the
  replacement rule never reaches. A failing step that the replacement rule
  also takes is a counterexample to induction (CTI).

### Counterexamples found, and how `Inv` was strengthened

- **G-1 (a reachable state, not a CTI).** In the handoff script, a Holder
  held its new promise on the gift's question (ORD-PROM-5). When that
  question resolved, the hold's listener moved from the cell's listener set
  into a mix task, and `Gate` lost track of it. Fix: `Gate` follows the
  listener of every resolver of `p` wherever it waits (cell listeners, mix
  and notify tasks, a fulfill on a session, a resolve item).
- **CTI-1.** Under rule "none", a Holder shortened its question while an
  earlier message was in flight on the old path. The state satisfied `Inv`
  because `OrdCore` only relates messages already sent. The next `AppSend`
  on that question broke `OrdCore`. Fix: `SendAhead`.
- **CTI-2.** After CTI-1, the same run failed in the step that resolved the
  remote question to the gift (a common step, from a state the replacement
  rule cannot reach: a give in flight to a remote reference's resolver).
  Fix: `ResolveSound`. Under rule "none" the run now stops at the
  rule-specific step itself.
- **CTI-3.** Under PR #277, a vat forwarded its Holder's message on the old
  path after its own confirmation had already been received. `FLG3` only
  looks at the confirmation while it is still on the session, so the state
  satisfied `Inv`; the next `DeliverConfirm` broke `SendAhead`. Fix:
  `FLG3s`.
- **CTI-4.** Under rule "none", in the unscripted 2-vat, 3-message space
  (`ind.g2m3.none`, after 2.25 million `Inv`-states), a vat resolved its own
  question to a second question that was already resolved to the first: a
  promise cycle of one vat. `Inv` compared "the end of a chain", and on a
  cycle a bounded walk stops at an arbitrary point. The step that closed the
  cycle (`WResolveFwd`, common to all rules) broke `ResolveSound`. This is a
  defect of how `Inv` was phrased, not of the protocol. Fix: chains are
  compared by whether they share a cell (`Meet`), and `ResolveSound` says the
  new cell is on the old target's chain (`Chain`). Both are well defined on a
  cycle, and both suit the prover better than a computed end.

After these, the induction test finds no CTI in the rows `ind.*` of the
table (all rerun with the final `Inv`). That is evidence, not proof: the
test only reaches `Inv`-states that some rule reaches.

## M3: the proof

`proofs/OrderingGenProofs.tla` extends the model and `TLAPS`. It uses no
`OMITTED`, no `AXIOM`, and no `ASSUME` beyond the model's `ConstOK`. tlapm
`e82eb09` (the new build) was used throughout.

**Proved** (each `Spec => []P` by `Init => P`, `P /\ [Next]_vars => P'`
and `PTL`; the last by `[Next]_vars => A` and `PTL`):

| Theorem | P | What it says |
|---|---|---|
| `StampsInvariant` | `StampsOK` | Delivery stamps are naturals, at most `clock`, and distinct. This is the part of ORD-NODUP-1 that needs no typing of messages. |
| `TopInvariant` | `TopOK` | `chan`, `runq`, `work`, `refs`, `pend`, `deposits`, `withdrawals`, `sent` and `dobj` keep their domains; `nmsg \in 0..MaxMsgs`. |
| `CellsInvariant` | `CellsOK` | Every cell is a record with exactly the fields of its kind (`obj`, `pending`, `remote`, `fwd`, `res`, `flush`), at a vat in `Vats`, with boolean flags. |
| `ObjInvariant` | `CellsOK /\ ObjOK` | Every object's cell exists and never changes, and no other cell is an object. |
| `CellsNeverRemoved` | (action property) | `Spec => [][DOMAIN cells \subseteq DOMAIN cells']_vars`: no cell is ever removed. This is ORD-REF-4 for the general model. |

`CellsInvariant`, `ObjInvariant` and `CellsNeverRemoved` are the first
proofs about `cells` across all 33 actions. They
show that the action-by-action style works with this model's records and
`AddCell`: tlapm's SMT backend proves most cases from the definitions, with
small lemmas for the cell-building operators (`AddLisOK`, `QuestionOK`,
`DecOK`, `AddCellObj`, `QuestionObj`, `DecObj`).

Numbers, from scratch (empty fingerprint cache), tlapm `e82eb09`, 2 threads:
426 obligations: 426 proved, 0 failed, none left unattempted. 266 are
trivial (closed by tlapm itself), 155 were proved by SMT, 2 by Zenon and 5
by LS4 (the `PTL` steps). 110 s wall time. One obligation failed in SMT and
was then proved by Zenon; tlapm counts it as proved. The module has no
`OMITTED` step, no `AXIOM`, no module-level `ASSUME` of its own, and no
unproved lemma.

**Open, in the order a proof would take them:**

1. **Typing of the rest of the state.** Sessions, run queues, work stacks
   and queues hold records of the right shape, and their message ids are in
   `1..nmsg`. This gives the rest of ORD-NODUP-1 (only sent messages are
   delivered). Same technique as `CellsOK`; 33 action cases.
2. **Freshness and stability of cells.** A new cell id is never in use
   (each id is built from a fresh message id, a fresh position or a
   resolver notified once), so a `fwd` cell never changes (ORD-PROM-4).
   Needed for every "chain" argument. (Object cells and ORD-REF-4 are
   done.)
3. **`Conservation`.** Every action moves a message from one place to
   another.
4. **The disciplines.** `Gift3`, `FlushStruct`, `FLG3s`, `ResolveSound`.
5. **`SendAhead` and `OrdCore`.** For each action, `Past`, `Gate` and `DGate`
   before the step imply them after it, by induction on the depth `n`.
   This is the heart of the proof and most of its size.
6. **`Inv => E2E`** is immediate, and `Spec => []E2E` follows by `PTL`.

## What next, and how large

- **Refactor the model for the prover first.** Two changes would remove most
  of the typing work: number cells with a counter and keep import and
  export tables as functions (cell ids are naturals, not nested tuples);
  give every cell record the same fields. Then `TypeOK` is set membership,
  and freshness is "the counter only grows". Keep the old model as the TLC
  reference and check that both have the same verdicts. About one week.
- **Typing, freshness, conservation, disciplines** (open items 1 to 4):
  two to four weeks of TLAPS work.
- **`SendAhead` and `OrdCore`** (item 5): four to eight weeks. Each of the 33
  actions needs "`Past` before implies `Past` after", by induction on
  depth, with cases for each clause of `Past`, `Gate` and `DGate`. Expect
  further CTIs: the induction test above is partial.
- **Widen the TLC checks.** Reproduce the four-vat PR #277 construction
  with a guided search (fix the resolve-me choices and switch off listens
  by choice for that run only) or on a larger machine; settle whether PR
  #277 fails with 4 messages; exhaust `MaxMsgs = 4` (with symmetry over
  vats, or a larger machine); references in message arguments (Res-1);
  per-session flush (Res-3).

In all, a full proof is a matter of months, not weeks, for one person who
knows TLAPS. The spike's main value is that the claim survived a much wider
model, and that `Inv` gives the proof a concrete target with four CTIs
already removed.

## Recommended Contract for a future spec node

Module `OrderingGen` (in `gen/ordering-gen/OrderingGen.tla`), extending
`Naturals` and `Sequences` only. No `RECURSIVE`. Every top-level name the
Contract does not list begins with `Ord`.

**Constants and assumptions** (one `ASSUME`, each conjunct a requirement in
`restrictions`):

| Name | Type | Meaning |
|---|---|---|
| `Vats` | a finite set of strings | the vats |
| `Objs` | a finite set of strings | the application objects |
| `Home` | `[Objs -> Vats]` | each object's vat |
| `Holds` | `[Vats -> SUBSET Objs]` | the presences each vat starts with |
| `MaxMsgs` | `Nat` | how many application messages may be sent in all |
| `Rule` | `{"none", "pr277", "replace"}` | the shortening rule |

**Variables:**

| Variable | Shape |
|---|---|
| `chan` | `[Pairs -> Seq(Wire)]` |
| `runq` | `[Vats -> Seq(Item)]` |
| `cells` | a function from cell ids to cell records, with the node's ids and records |
| `work` | `[Vats -> Seq(Task)]`, tasks `route`, `mix`, `notify`, `conf`, `resolve`, `send` |
| `refs`, `pend` | `[Vats -> SUBSET CellId]` |
| `deposits`, `withdrawals` | `[Vats -> SUBSET (GiftId \X CellId)]` |
| `byp` | a set of records `[v, f, fl, holder, old]` (only under `"pr277"`) |
| `nmsg` | `0..MaxMsgs` |
| `sent` | `[1..MaxMsgs -> [from : Vats \cup {NoVat}, ref : CellId \cup {None}, fw : BOOLEAN]]` |
| `dlv` | `[1..MaxMsgs -> Nat]`, 0 while undelivered |
| `dobj` | `[1..MaxMsgs -> Objs \cup {NoVat}]` |
| `clock` | `Nat` |

If the refactor above is taken, cell ids become `Nat` and the node should
say so; the records and the rules stay the same.

Two assumptions should be added to `ConstOK` in the node, though the spike's
model does not have them yet: `IsFiniteSet(Vats) /\ IsFiniteSet(Objs)` (the
proofs so far do not need it; a proof about chains of cells will), and
`NoVat \notin Vats` (the history's "no sender" value must not be a vat's
name). Both are type facts with no broader case to run.

**Actions:** `AppSend(v, r, ask)`, `AppResolve(v, a, r)`, `Listen(v, c)`,
`RecvDeliver`, `RecvFulfill`, `RecvListen`, `RecvDeposit`, `RecvWithdraw`,
`RecvFlush` (each `(u, v)`), `DeliverApp`, `DeliverResolvePending`,
`DeliverResolveRemote`, `DeliverConfirm`, `DeliverDeposit`,
`DeliverWithdraw`, `DeliverFlush` (each `(v)`), the work steps `WRouteHop`,
`WRouteObj`, `WRoutePend`, `WRouteRemote`, `WMixRoute`, `WMixNotify`,
`WMixEnd`, `WNotifyHop`, `WNotifyOwn`, `WNotifyObj`, `WNotifyPend`,
`WNotifyRemote`, `WResolveHop`, `WResolveFwd`, `WResolveHold`, `WSend`
(each `(v)`), `Terminating`; and `Receive(u, v)`, `Deliver(v)`, `Work(v)`,
`Next`, `Init`, `Spec`, `vars`.

**Operators a property may name:** `None`, `NoVat`, `Obj`, `Pos`,
`MsgIds`, `Pairs`, `Flushing`, `Target`, `Idle`, `Done`, `AddCell`,
`QC`, `Pres`. Property modules add `Sent`, `SameStream`, `E2E` and the
others in `check/OrderingGenProps.tla`.

**The proved guarantee** would be stated as `Spec => []E2E`, with `E2E`
exactly as in `check/OrderingGenProps.tla` and restricted by nothing but
`ConstOK` (Res-2) and the node's own ORD-OMIT-1 (Res-1). Its broader
failures are the `none` and `pr277` rows of the table, which should be
committed with their traces as `\* expect: violation` cfgs.
