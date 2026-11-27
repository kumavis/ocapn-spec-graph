----------------------------- MODULE Scenarios ------------------------------
(***************************************************************************)
(* Reachability witnesses of node `ordering` (ORD-SCN-1 to ORD-SCN-7).     *)
(* Each property DENIES a scenario the node says is reachable; its cfg     *)
(* says `\* expect: violation <Property>`, so the check passes only when   *)
(* TLC finds a behaviour reaching the scenario.                            *)
(***************************************************************************)
EXTENDS Guarantees

-----------------------------------------------------------------------------
(* Scenario B (workload bounce) *)

\* ORD-E2E-1 is never violated in bounce (expected to be refuted).
\* check: ORD-SCN-2, ORD-E2E-1
E2ENeverBrokenBounce == E2EFifo

\* w never precedes z at a (expected to be refuted).
\* check: ORD-SCN-2
WNeverBeforeZAtA == ~ChkPrecedes("w", "z", "a")

(* Scenario A (workload handoff) *)

\* ORD-E2E-1 is never violated in handoff (expected to be refuted).
\* check: ORD-SCN-1, ORD-E2E-1
E2ENeverBrokenHandoff == E2EFifo

\* w never precedes z at carol, handoff (expected to be refuted).
\* check: ORD-SCN-1
WNeverBeforeZAtCarolHandoff == ~ChkPrecedes("w", "z", "carol")

(* Scenario A through a promise chain (workload chain) *)

\* ORD-E2E-1 is never violated in chain (expected to be refuted).
\* check: ORD-SCN-3, ORD-E2E-1
E2ENeverBrokenChain == E2EFifo

\* w never precedes z at carol, chain (expected to be refuted).
\* check: ORD-SCN-3
WNeverBeforeZAtCarolChain == ~ChkPrecedes("w", "z", "carol")

-----------------------------------------------------------------------------
(* Other reachable situations *)

\* No two messages one vat sent on one reference left by different paths
\* (expected to be refuted in every workload).
\* check: ORD-SCN-4
NeverShortened ==
  ~ \E v \in Vats :
      \E i, j \in 1..Len(sent[v]) :
        /\ sent[v][i].ref = sent[v][j].ref
        /\ sent[v][i].via # sent[v][j].via

\* No vat ever holds a deposit and a withdraw of the same gift
\* (expected to be refuted in handoff and chain).
\* check: ORD-SCN-5
HandoffNeverCompletes ==
  ~ \E v \in Vats :
      \E d \in deposits[v], wd \in withdrawals[v] : d[1] = wd[1]

\* No message sent by v on a cell that is "remote" is delivered to an
\* object of v (expected to be refuted in bounce).  "Is a remote cell" is
\* read in the current state, as the node words it.
\* check: ORD-SCN-6
NeverBouncesBack ==
  ~ \E v \in Vats :
      \E i \in 1..Len(sent[v]), o \in Objects :
        /\ sent[v][i].via \in DOMAIN cells
        /\ cells[sent[v][i].via].k = "remote"
        /\ Home[o] = v
        /\ ChkOccurs(sent[v][i].msg, o)

\* No remote cell ever has listeners waiting on it
\* (expected to be refuted in chain).
\* check: ORD-SCN-7
NoListenerWaitsOnRemote ==
  ~ \E c \in DOMAIN cells :
      cells[c].k = "remote" /\ cells[c].ls # {}

=============================================================================
