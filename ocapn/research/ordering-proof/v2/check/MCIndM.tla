------------------------------- MODULE MCIndM -------------------------------
(***************************************************************************)
(* Phase 3: an induction test under the replacement rule (TLC only).       *)
(* Under Rule = "replace" every reachable state satisfies Inv, so a plain  *)
(* run cannot find a counterexample to induction.  This module adds one    *)
(* mutation to the model: two adjacent entries of a session may swap       *)
(* (Swap).  The run explores only states that satisfy Inv (CONSTRAINT      *)
(* InvBounds), so a swap that breaks Inv is cut off at once; the states    *)
(* kept are Inv-states the protocol itself never reaches.  On every        *)
(* protocol step (not a swap) the property InvStepM checks Inv => Inv'.    *)
(* A failure is a counterexample to induction (CTI) for a step of the      *)
(* replacement rule.  What it covers: the Inv-states reachable from Init   *)
(* by protocol steps and Inv-preserving swaps of adjacent session entries, *)
(* at the bounds of the cfg.                                               *)
(***************************************************************************)
EXTENDS MC, OrderingGenV2Inv

SwapSeq(s, i) == [s EXCEPT ![i] = s[i + 1], ![i + 1] = s[i]]
Swap(p, i) ==
  /\ i \in 1..(Len(chan[p]) - 1)
  /\ chan' = [chan EXCEPT ![p] = SwapSeq(@, i)]
  /\ UNCHANGED <<runq, cells, work, refs, pend, deposits, withdrawals, byp, tbl, Hist>>
Mutate == \E p \in Pairs : \E i \in 1..(Len(chan[p]) - 1) : Swap(p, i)
\* a swap step: only chan changes and every session keeps its length (no
\* protocol step does that: a send appends, a receipt removes the head)
IsMut == /\ UNCHANGED <<runq, cells, work, refs, pend, deposits, withdrawals, byp, tbl, Hist>>
         /\ \A p \in Pairs : Len(chan'[p]) = Len(chan[p])
         /\ chan' # chan
NextM == Next \/ Mutate
SpecM == Init /\ [][NextM]_vars
SerialM == Serial \/ IsMut
ScriptSerialM == ScriptSerial \/ IsMut
CTIState == <<chan, runq, cells, work, refs, pend, deposits, withdrawals, tbl, nmsg, sent, dlv, dobj>>
InvStepM == [][(Inv /\ ~IsMut /\ ~RuleSpecific) =>
                 (Inv' \/ (PrintT(<<"CTI: parts after", InvParts', "before", CTIState, "after", CTIState'>>) /\ FALSE))]_vars
=============================================================================
