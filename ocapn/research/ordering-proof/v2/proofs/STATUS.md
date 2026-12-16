> **Unreviewed draft (2026-12-16).** The agent writing phase 3 was stopped
> mid-run when the owner said "pause development". It gave no final report,
> the README has no "Phase 3" section, and the coordinator has not re-run
> any phase-3 proof or TLC run. Every "proved" below that is not from
> phase 2 (`TI`, `CellsGrow`, `FwdStable`, `StampsInvariant`, `DA_OrdCore`,
> `WRH_OrdCore`) is the agent's own claim. To resume: run each module of
> this directory with tlapm from an empty cache, re-run the `inv.*` and
> `indm.*` rows of `../check`, and only then correct this file.

# Proof status (phase 3, 2026-12-16)

Everything below is checked by tlapm `e82eb09` unless a cell says "open".
No `OMITTED`, no `AXIOM`, no module-level `ASSUME` other than the model's
`ConstOK`. `Inv` is the candidate invariant of `../check/OrderingGenV2Inv.tla`
(phase-3 form, see `../../README.md`, "Phase 3").

## By action and conjunct

Columns: `TI` (type invariant), the conjuncts of `Inv`, and `Extra` (the
phase-3 conjuncts `InvExtra`: `FwdVat`, `WVat`, `FlushChain`, `ConfName`,
`ConfOnce`, `NmVat`, `LisSound`, `FlushItem`, `ConfAlone`, `NVat`,
`PeerOK`, `LisKind`, `FlDiff`). `E2E` needs no step proofs: `OrdCore => E2E`
is proved (`OrdCoreE2E`, `OrderingGenV2Lfp`).

"proved" = `P /\ TI /\ action => P'` with no hypothesis beyond proved
invariants. "proved under H" = the step lemma carries the unproved
invariants H as hypotheses. `R` = `Rule = "replace"` (the signed
restriction), carried as a hypothesis.

| Action | TI | Shapes | Conservation | Gift3 | FlushStruct | FLG3s | ResolveSound | SendAhead | OrdCore | E2E | Extra |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AppSend | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| AppResolve | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| Listen | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvDeliver | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvFulfill | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvListen | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvDeposit | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvWithdraw | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| RecvFlush | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| DeliverApp | proved | open | open | open | open | open | open | open | proved under RunqFresh (`DA_OrdCore`) | from OrdCore | open |
| DeliverResolvePending | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| DeliverResolveRemote | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| DeliverConfirm | proved | open | open | open | open | open | open | open | proved under R, FlushNm, NmVat, ConfName, ConfOnce (`DC_OrdCore`) | from OrdCore | open |
| DeliverDeposit | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| DeliverWithdraw | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| DeliverFlush | proved | open | open | open | open | open | open | open | proved under FwdOK, FwdVat, FlushItem (`DF_OrdCore`; any rule) | from OrdCore | open |
| WRouteHop | proved | open | open | open | open | open | open | open | proved under FwdOK, FwdVat, WVat (`WRH_OrdCore`) | from OrdCore | open |
| WRouteObj | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WRoutePend | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WRouteRemote | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WMixRoute | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WMixNotify | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WMixEnd | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WNotifyHop | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WNotifyOwn | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WNotifyObj | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WNotifyPend | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WNotifyRemote | proved | open | open | open | open | open | open | open | proved under R, FwdOK, ConfAlone, NVat, PeerOK, LisKind, NmVat, FlDiff (`WN_OrdCore`) | from OrdCore | open |
| WResolveHop | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WResolveFwd | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WResolveHold | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| WSend | proved | open | open | open | open | open | open | open | open | from OrdCore | open |
| Terminating (stuttering) | proved | open | open | open | open | open | open | open | open | from OrdCore | open |

Also proved, outside the table: `CellsGrow`, `FwdStable` and
`StampsInvariant` (phase 2, all actions); `OrdCoreE2E` (`OrdCore => E2E`).

`Inv` is **not** shown inductive, and the end theorem
`Spec => [](Rule = "replace" => E2E)` is **not** proved.

## Modules

| Module | Extends | Contents | Obligations | Wall time (2 threads, `--stretch 2`) |
|---|---|---|---|---|
| `OrderingGenV2Proofs.tla` | model | `TI`, `CellsGrow`, `FwdStable`, `StampsOK` | 3,240 (phase 2; unchanged, not re-run in phase 3) | 16 min 12 s (phase 2) |
| `OrderingGenV2Core.tla` | Proofs | depth-free `Past`/`Gate`/`DGate`, `Transfer`, chains, `DA_OrdCore`, `WRH_OrdCore` | see README "Phase 3" | see README |
| `OrderingGenV2Confirm.tla` | Core | `DC_OrdCore` | see README | see README |
| `OrderingGenV2Lfp.tla` | Core | primed least-fixed-point lemmas, chain lemmas, `OrdCoreE2E` | see README | see README |
| `OrderingGenV2Flush.tla` | Lfp | `DF_OrdCore` | see README | see README |
| `OrderingGenV2Notify.tla` | Lfp | `WN_OrdCore` | see README | see README |

Each module must be run on its own (a theorem of an extended module is
used as a fact without being re-proved): from `v2/proofs`,
`tlapm -I .. --threads 2 --stretch 2 --cache-dir <scratch> <Module>.tla`.

## Hypotheses, assumptions, restrictions

Module-level assumption: `ConstOK` only (type facts about the constants;
unchanged from phase 2).

Restriction: `Rule = "replace"` (signed decision
`ordering-proof-restrictions`), carried as a hypothesis by `DC_OrdCore` and
`WN_OrdCore`. `DeliverFlush`, `DeliverApp` and `WRouteHop` need no rule.

Hypotheses of the step lemmas (all TLC-checked on every reachable state of
the `inv.*.replace` rows; none proved as an invariant yet):

| Hypothesis | Meaning | Used by | In `Inv` |
|---|---|---|---|
| `RunqFresh` | an app item in a run queue is undelivered | DA | follows from `Conservation` |
| `FwdOK` | a resolved cell points to a cell | WRH, DF, WN | `Shapes` (4th conjunct) |
| `FwdVat` | a resolved cell points to a cell of its vat | WRH, DF | `InvExtra` |
| `WVat` | a route or mix task sits on a cell of its vat | WRH | `InvExtra` |
| `FlushNm` | a flush record's vat and listener are those of its name | DC | part of `FlushStruct` |
| `NmVat` | a cell's vat is the vat of its name | DC, WN | `InvExtra` |
| `ConfName` | a confirmation in a run queue names the Holder's resolver for fp (contains `ConfImp`) | DC | `InvExtra` |
| `ConfOnce` | a confirmation in S's run queue is nowhere else | DC | `InvExtra` |
| `FlushItem` | a flush item names the outstanding flush record; the record's target is on the chain of the Holder's reference's target | DF | `InvExtra` |
| `ConfAlone` | a conf task is alone in its work stack | WN | `InvExtra` |
| `NVat` | a notify or conf task sits on a cell of its vat, for a listener in `Vats` | WN | `InvExtra` |
| `PeerOK` | a remote cell's peer is another vat, and it carries a descriptor | WN | `InvExtra` (overlaps `Shapes`) |
| `LisKind` | a remote notify task serves a reference that is not pending | WN | `InvExtra` |
| `FlDiff` | a flush record is never for its own vat | WN | `InvExtra` |

`FlushChain` and `LisSound` are in `InvExtra` for the proofs of their own
preservation (they are what `FlushItem` needs at `WNotifyRemote` and
`RecvFlush`); no step lemma uses them yet.

The guards D2 (a receipt naming a cell that does not exist is not enabled)
and D3 (`ImpPos`) are still owed proofs (`NoStuck`, `ConfImp`); `ConfImp` is
now a part of `ConfName`. Until then both are narrowings of the model.
