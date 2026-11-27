----------------------------- MODULE Guarantees -----------------------------
(***************************************************************************)
(* Guarantees of node `ordering` (its checked-only list) and checks of a   *)
(* few of its rules, written from the node's Contract alone.  Uses only    *)
(* the names the Contract fixes; every helper defined here starts with     *)
(* `Chk` so it cannot clash with the model's names.                        *)
(* "m precedes m2 at o": both occur in delivered[o], m at a smaller index. *)
(***************************************************************************)
EXTENDS Ordering

\* m occurs in delivered[o]
ChkOccurs(m, o) == \E i \in 1..Len(delivered[o]) : delivered[o][i] = m

\* m precedes m2 at o
ChkPrecedes(m, m2, o) ==
  \E i, j \in 1..Len(delivered[o]) :
    i < j /\ delivered[o][i] = m /\ delivered[o][j] = m2

\* the objects that message m was delivered to
ChkDeliveredTo(m) == {o \in Objects : ChkOccurs(m, o)}

\* a reference that never changes path (ORD-P2P-1): an object of the
\* sending vat, or a presence of an application object
ChkFixedPath(r) == \/ r[1] = "obj"
                   \/ (r[1] = "imp" /\ r[4][1] = "obj")

\* the FIFO condition of ORD-E2E-1, for the pairs i < j of sent[v] whose
\* (common) reference satisfies P
ChkFifoOn(P(_)) ==
  \A v \in Vats :
    \A i, j \in 1..Len(sent[v]) :
      (i < j /\ sent[v][i].ref = sent[v][j].ref /\ P(sent[v][i].ref)) =>
        \A o \in Objects :
          ChkOccurs(sent[v][j].msg, o) =>
            ChkPrecedes(sent[v][i].msg, sent[v][j].msg, o)

ChkAnyRef(r) == TRUE

ChkIsPrefix(s, t) == Len(s) <= Len(t) /\ SubSeq(t, 1, Len(s)) = s

-----------------------------------------------------------------------------
(* Guarantees *)

\* check: ORD-E2E-1
E2EFifo == ChkFifoOn(ChkAnyRef)

\* check: ORD-P2P-1
P2PFifo == ChkFifoOn(ChkFixedPath)

\* check: ORD-SAME-1
SameObject ==
  Done =>
    \A v \in Vats :
      \A i, j \in 1..Len(sent[v]) :
        sent[v][i].ref = sent[v][j].ref =>
          ChkDeliveredTo(sent[v][i].msg) = ChkDeliveredTo(sent[v][j].msg)

\* check: ORD-NODUP-1
NoDuplicate ==
  /\ \A o1, o2 \in Objects :
       \A i \in 1..Len(delivered[o1]), j \in 1..Len(delivered[o2]) :
         delivered[o1][i] = delivered[o2][j] => (o1 = o2 /\ i = j)
  /\ \A o \in Objects :
       \A i \in 1..Len(delivered[o]) : delivered[o][i] \in SentMsgs

\* check: ORD-DONE-1
AllDelivered ==
  Done => \A m \in Msgs : \E o \in Objects : ChkOccurs(m, o)

-----------------------------------------------------------------------------
(* Checks of rules the model cites *)

\* Each cell belongs to the vat its id names (Contract "Cell ids") and is
\* used by no other vat.
\* check: ORD-REF-1
CellsAtTheirVat ==
  \A c \in DOMAIN cells :
    IF c[1] = "obj" THEN cells[c].vat = Home[c[2]]
                    ELSE cells[c].vat = c[2]

\* Sessions are FIFO: in every step each session either only grows at its
\* tail, or loses exactly its head (the Receive of that session).
\* check: ORD-SES-1
SessionsFifo ==
  [][\A p \in Pairs :
       \/ ChkIsPrefix(chan[p], chan'[p])
       \/ (chan[p] # <<>> /\ chan'[p] = Tail(chan[p]))]_vars

\* Run queues: in every step each run queue either only grows at its tail,
\* or loses exactly its head (then possibly grows at its tail).
\* check: ORD-VAT-1, ORD-VAT-3
RunQueuesFifo ==
  [][\A v \in Vats :
       \/ ChkIsPrefix(runq[v], runq'[v])
       \/ (runq[v] # <<>> /\ ChkIsPrefix(Tail(runq[v]), runq'[v]))]_vars

\* Deliveries and sends are only ever appended.
\* check: ORD-DLV-1, ORD-SEND-4
LogsOnlyGrow ==
  [][/\ \A o \in Objects : ChkIsPrefix(delivered[o], delivered'[o])
     /\ \A v \in Vats : ChkIsPrefix(sent[v], sent'[v])]_vars

\* No rule changes a cell that is "fwd", and the domain of cells only grows
\* (Contract, Variables and cell records).
\* check: ORD-PROM-1, ORD-PROM-3
FwdCellsStay ==
  [][/\ DOMAIN cells \subseteq DOMAIN cells'
     /\ \A c \in DOMAIN cells :
          cells[c].k = "fwd" => cells'[c] = cells[c]]_vars

=============================================================================
