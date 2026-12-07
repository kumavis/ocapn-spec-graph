----------------------------- MODULE OrderingAdv -----------------------------
(***************************************************************************)
(* Adversary checks of the CapTP message-ordering model (node `ordering`), *)
(* ported from the model adversary's findings of 2026-12-07 (holes        *)
(* ordering-0029 to ordering-0032).  They were written by an agent that    *)
(* saw the model, so they are kept apart from the blind property module    *)
(* OrderingProps, whose helpers (CellsTagged, InSeq) they use, until the   *)
(* node's next revision promotes each into a stated property or witness.   *)
(* The definitions are the adversary's, unchanged.  Uses only the names    *)
(* the node's Contract fixes.                                              *)
(***************************************************************************)
EXTENDS OrderingProps

---------------------------------------------------------------------------
(* ordering-0029: must hold (action property)                              *)
---------------------------------------------------------------------------

\* D-attack, ORD-FLG-3 strengthened: once a Holder h has created its new
\* promise fp (in the turn that puts its confirmation on h -> s), no later step
\* appends to a session from h a "deliver" addressed by the descriptor of the
\* diverted cell, whether or not the confirmation is still on the wire.
\* check: ORD-FLG-3
HolderNeverResendsOldPath ==
  [][\A fp \in CellsTagged("fp") :
       LET h == fp[2]
           f == cells[fp[3]].for
           D == IF f[1] = "imp" THEN [t |-> "export", pos |-> f[4]]
                                ELSE [t |-> "answer", pos |-> f[3]]
       IN \A s \in Vats \ {h} :
            \A k \in (Len(chan[<<h, s>>]) + 1)..Len(chan'[<<h, s>>]) :
              ~(chan'[<<h, s>>][k].op = "deliver" /\ chan'[<<h, s>>][k].to = D)]_vars

---------------------------------------------------------------------------
(* ordering-0030: witness (expect: violation)                              *)
---------------------------------------------------------------------------

\* ORD-SCN-26, stronger: a message sent by the Holder of a vat's outstanding
\* flush waits in that vat's own new promise fp (V11 step 6: B's fp_B queues
\* A's z while B's flush to A is outstanding)
\* check: ORD-SCN-26
NoHolderMsgAtShortenersFp ==
  ~\E c \in CellsTagged("fp"), fl \in CellsTagged("fl") :
     /\ cells[fl].k = "flush"
     /\ fl[2] = c[2]
     /\ cells[c].k = "pending"
     /\ \E i \in 1..Len(cells[c].q) : Prog[cells[c].q[i].msg].from = cells[fl].lis[1]

---------------------------------------------------------------------------
(* ordering-0031: witness (expect: violation)                              *)
---------------------------------------------------------------------------

\* A-attack, ORD-E2E-1 with Flush = TRUE: the state the guarantee is about,
\* a later message on a reference sent by a path other than the earlier one's
\* and other than a Holder's new promise, and delivered.
\* check: ORD-E2E-1
NoShortenedDelivery ==
  ~\E v \in Vats : \E i, j \in 1..Len(sent[v]) :
     /\ i < j
     /\ sent[v][i].ref = sent[v][j].ref
     /\ sent[v][i].via # sent[v][j].via
     /\ sent[v][j].via[1] # "fp"
     /\ \E o \in Objects : InSeq(sent[v][j].msg, delivered[o])

---------------------------------------------------------------------------
(* ordering-0032: witness (expect: violation)                              *)
---------------------------------------------------------------------------

\* ORD-SCN-25, stronger: the fp of a vat was created while that vat's flush
\* was outstanding (the flush cell's resolver cc exists, the flush is still
\* "flush", and the Holder's new promise's resolver was confirmed: its
\* confirmation is on the wire or received)
FpAfterOwnFlush(c, fl) ==
  /\ cells[fl].k = "flush"
  /\ c[2] = fl[2]
  /\ \E p \in Pairs : p[1] = c[2] /\ \E i \in 1..Len(chan[p]) :
       chan[p][i].op = "fulfill" /\ chan[p][i].val = [t |-> "import-object", pos |-> <<"res", c[2], c>>]

\* check: ORD-SCN-25
NoConfirmWhileOwnFlush == ~\E c \in CellsTagged("fp"), fl \in CellsTagged("fl") : FpAfterOwnFlush(c, fl)

=============================================================================
