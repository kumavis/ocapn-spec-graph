------------------------- MODULE OrderingGenProps -------------------------
(* Guarantees, witnesses and bounds for OrderingGen.  TLC only.            *)
EXTENDS OrderingGen, TLC, FiniteSets

CONSTANTS MaxHop,  \* bound on how often one message is forwarded with an answer
          MaxCells \* bound on the number of cells (promise cycles flush forever)

Sent == 1..nmsg
SameStream(m1, m2) == sent[m1].from = sent[m2].from /\ sent[m1].ref = sent[m2].ref

\* ORD-E2E-1, stated generally
E2E == \A m1, m2 \in Sent :
         (m1 < m2 /\ SameStream(m1, m2) /\ dlv[m2] # 0)
           => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])

\* ORD-P2P-1: E2E for references whose path never changes (an object, or a
\* presence of an object)
FixedRef(r) == r[1] = "obj" \/ (r[1] = "imp" /\ r[4][1] = "obj")
P2P == \A m1, m2 \in Sent :
         (m1 < m2 /\ SameStream(m1, m2) /\ FixedRef(sent[m1].ref) /\ dlv[m2] # 0)
           => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])

\* ORD-NODUP-1 (by construction a message is delivered at most once: dlv is
\* written once).  Checked: only sent messages are delivered, stamps distinct.
NoDup == /\ \A m \in MsgIds : dlv[m] # 0 => m \in Sent
         /\ \A m1, m2 \in MsgIds : m1 # m2 /\ dlv[m1] # 0 => dlv[m1] # dlv[m2]
         /\ clock = Cardinality({m \in MsgIds : dlv[m] # 0})

\* ORD-SAME-1 in Done states
Same == Done => \A m1, m2 \in Sent : SameStream(m1, m2) => dobj[m1] = dobj[m2]

\* Every sent message is delivered in a Done state, unless it sits on a
\* promise that never resolves (ORD-DONE-1 generalised: an answer the
\* application never resolved, or a promise cycle).
QueuedSomewhere(m) == \E c \in DOMAIN cells : cells[c].k = "pending"
                        /\ \E i \in 1..Len(cells[c].q) : cells[c].q[i].msg = m

DoneDelivered == Done => \A m \in Sent : dlv[m] # 0 \/ QueuedSomewhere(m)

\* No step the rules leave undefined is ever needed: whatever is at the head
\* of a vat's work stack, run queue or an incoming session can be processed.
NoStuck ==
  \A v \in Vats :
    /\ work[v] # <<>> => ENABLED Work(v)
    /\ (work[v] = <<>> /\ runq[v] # <<>>) => ENABLED Deliver(v)
    /\ \A u \in Vats : (u # v /\ work[v] = <<>> /\ chan[<<u, v>>] # <<>>) => ENABLED Receive(u, v)

\* ORD-PROM-4 and ORD-REF-4 as action properties
FwdStable == [][\A c \in DOMAIN cells : cells[c].k = "fwd" => (c \in DOMAIN cells' /\ cells'[c] = cells[c])]_vars

\* ORD-FLG-3: once a Holder has sent its confirmation on h -> s, it sends no
\* deliver addressed as the flushed reference after it on that session.
FlushedDesc(f) == IF f[1] = "imp" THEN ExD(f[4]) ELSE AnsD(f[3])
FLG3 == \A fp \in DOMAIN cells : fp[1] = "fp" =>
          LET h == fp[2] r == fp[3] f == cells[r].for D == FlushedDesc(f) IN
          \A s \in Vats \ {h} : \A i, j \in 1..Len(chan[<<h, s>>]) :
            (i < j /\ chan[<<h, s>>][i].op = "fulfill"
                   /\ chan[<<h, s>>][i].val = [t |-> "import-object", pos |-> <<"res", h, fp>>])
              => ~(chan[<<h, s>>][j].op = "deliver" /\ chan[<<h, s>>][j].to = D)

(***************************************************************************)
(* Shapes (a TLC-checkable type invariant; the proof's TypeOK is in        *)
(* proofs/).                                                               *)
(***************************************************************************)
IsCellId(c) == c[1] \in {"obj", "imp", "q", "fq", "ans", "res", "fl", "fp"}
IsRes(r) == r[1] = "res"
IsDesc(d) == DOMAIN d = {"t", "pos"} /\ d.t \in {"export", "answer"}
Shapes ==
  /\ \A c \in DOMAIN cells : IsCellId(c) /\ cells[c].vat \in Vats
  /\ \A c \in DOMAIN cells : cells[c].k \in {"pending", "remote"} =>
        \A l \in cells[c].ls : l[1] \in Vats /\ IsRes(l[2]) /\ l[2] \in DOMAIN cells
  /\ \A c \in DOMAIN cells : cells[c].k = "remote" => IsDesc(cells[c].to)
  /\ \A c \in DOMAIN cells : cells[c].k = "fwd" => cells[c].to \in DOMAIN cells
  /\ \A p \in Pairs : \A i \in 1..Len(chan[p]) :
        LET M == chan[p][i] IN
        /\ M.op \in {"deliver", "listen"} => IsDesc(M.to)
        /\ M.op \in {"fulfill", "flush"} => IsRes(M.to)
  /\ \A v \in Vats : \A x \in deposits[v] \cup withdrawals[v] : x[1][1] = "g" /\ IsCellId(x[2])
  /\ \A v \in Vats : \A x \in refs[v] \cup pend[v] : IsCellId(x)

(***************************************************************************)
(* Bounds (state constraints).                                             *)
(***************************************************************************)
HopsOK == \A p \in Pairs : \A i \in 1..Len(chan[p]) :
            (chan[p][i].op = "deliver" /\ chan[p][i].ans # None) => chan[p][i].ans[3] <= MaxHop

CellsOK == Cardinality(DOMAIN cells) <= MaxCells
\* diagnostics: as INVARIANTs, these hold iff the bounds never cut a state
CellsBelow == Cardinality(DOMAIN cells) + 3 <= MaxCells   \* a step adds at most 3 cells
HopsBelow == \A p \in Pairs : \A i \in 1..Len(chan[p]) :
               (chan[p][i].op = "deliver" /\ chan[p][i].ans # None) => chan[p][i].ans[3] < MaxHop
Bounds == HopsOK /\ CellsOK

\* TLC reduction (ACTION_CONSTRAINT): while a vat is in the middle of a
\* split step, only that vat moves.  This restores the node's atomic steps
\* (ORD-VAT-2) as runs of consecutive states; the split steps only read and
\* write the vat's own cells, run queue and work stack and append to its
\* outgoing sessions, so they commute with every other vat's steps.
\* (Only Work(v) changes a non-empty work[v], and every Work(v) step changes it.)
Serial == \A v \in Vats : work[v] # <<>> => work'[v] # work[v]

(***************************************************************************)
(* Scripted application (TLC only, ACTION_CONSTRAINT ScriptOK).  Script is *)
(* a sequence of application actions done in that order; the network, the  *)
(* turns, the listens and every rule's choice stay free.  Entries:         *)
(*   [k |-> "send", v, on, ask, after]  v sends on reference `on`; after   *)
(*        is 0 or a message index that must have been delivered first      *)
(*   [k |-> "res", v, of, to]  v resolves the answer of message `of` to    *)
(*        reference `to`                                                   *)
(* A reference is <<"o", o>> (object o, or v's presence of it) or          *)
(* <<"q", i>> (v's question for its message i).                            *)
(***************************************************************************)
CONSTANT Script
RefOf(v, s) == IF s[1] = "o" THEN (IF Home[s[2]] = v THEN Obj(s[2]) ELSE Pres(v, s[2]))
               ELSE QC(v, s[2])
IsAnsOf(a, i) == (a[1] = "ans" /\ a[4][1] = "m" /\ a[4][2] = i) \/ (a[1] = "q" /\ a[3][1] = "m" /\ a[3][2] = i)
\* script entry p is done
SDone(p) ==
  LET e == Script[p] IN
  IF e.k = "send" THEN Cardinality({q \in 1..p : Script[q].k = "send"}) <= nmsg
  ELSE dlv[e.of] # 0 /\ ~\E a \in pend[e.v] : IsAnsOf(a, e.of)
NextEntry == IF \A p \in 1..Len(Script) : SDone(p) THEN 0
             ELSE CHOOSE p \in 1..Len(Script) : ~SDone(p) /\ \A q \in 1..(p-1) : SDone(q)
ScriptOK ==
  /\ nmsg' # nmsg =>
       LET p == NextEntry IN
       /\ p # 0 /\ Script[p].k = "send"
       /\ \E v \in Vats : work[v] = <<>> /\ work'[v] # <<>>
            /\ v = Script[p].v /\ Head(work'[v]).c = RefOf(v, Script[p].on)
            /\ Head(work'[v]).ask = Script[p].ask
       /\ Script[p].after = 0 \/ dlv[Script[p].after] # 0
  /\ \A v \in Vats : pend'[v] # pend[v] /\ pend'[v] \subseteq pend[v] =>
       LET p == NextEntry IN
       /\ p # 0 /\ Script[p].k = "res" /\ Script[p].v = v
       /\ \E a \in pend[v] \ pend'[v] : IsAnsOf(a, Script[p].of)
       /\ Head(work'[v]).c = RefOf(v, Script[p].to)
ScriptSerial == Serial /\ ScriptOK
\* for random simulation: the script as part of the next-state relation, so
\* that a random step is chosen among the script's steps only (a constraint
\* would end the trace instead)
ScriptNext == Next /\ ScriptOK

(***************************************************************************)
(* Reachability witnesses: each is the negation of a scenario; TLC must    *)
(* report it violated.                                                     *)
(***************************************************************************)
\* a third-party handoff completes (deposit and withdraw both processed)
NotHandoffDone == ~\E v \in Vats : \E d \in deposits[v], w \in withdrawals[v] : d[1] = w[1]
\* a flush is answered (the Shortener ran the confirmation)
NotFlushAnswered == ~\E c \in DOMAIN cells : c[1] = "fl" /\ cells[c].k = "fwd"
\* a message sent on an already-shortened question is delivered
NotPipelinedAfterShortening == ~\E m \in Sent : dlv[m] # 0 /\ sent[m].fw /\ sent[m].ref[1] = "q"
\* the race E2E is about: two messages on one question, the first sent
\* before it was resolved and the second after, both delivered
NotPathChange == ~\E m1, m2 \in Sent :
   m1 < m2 /\ SameStream(m1, m2) /\ sent[m1].ref[1] = "q" /\ ~sent[m1].fw /\ sent[m2].fw
   /\ dlv[m1] # 0 /\ dlv[m2] # 0
\* a question shortened to a gift (directly, or through the Holder's new
\* promise of a flush): the Holder now reaches a third vat
IsGiftQ(t) == t[1] = "q" /\ t[3][1] = "g"
ToGift(c) == /\ cells[c].k = "fwd"
             /\ \/ IsGiftQ(cells[c].to)
                \/ /\ cells[c].to[1] = "fp" /\ cells[cells[c].to].k = "fwd"
                   /\ IsGiftQ(cells[cells[c].to].to)
NotShortenedToGift == ~\E c \in DOMAIN cells : c[1] = "q" /\ ToGift(c)
\* ... and a message sent on such a question after it was resolved, delivered
NotDeliveredViaGift == ~\E m \in Sent :
   sent[m].ref[1] = "q" /\ sent[m].fw /\ dlv[m] # 0 /\ ToGift(sent[m].ref)

\* a second flush is answered while the first is outstanding (ORD-SCN-25)
NotConcurrentFlush == ~\E fl \in DOMAIN cells, c \in DOMAIN cells :
   fl[1] = "fl" /\ cells[fl].k = "flush" /\ c[1] = "fp" /\ c[2] = fl[2]
=============================================================================
