------------------------ MODULE OrderingGenV2Props -------------------------
(* Guarantees, witnesses and bounds for OrderingGenV2 (TLC).  A port of     *)
(* ../../check/OrderingGenProps.tla: an old cell id c is now a number, and   *)
(* tests on the old id's shape (c[1] = "q", ...) read the cell's name nm.   *)
EXTENDS OrderingGenV2, TLC, FiniteSets

CONSTANTS MaxHop,  \* bound on how often one message is forwarded with an answer
          MaxCells \* bound on the number of cells (promise cycles flush forever)

Sent == 1..nmsg
SameStream(m1, m2) == sent[m1].from = sent[m2].from /\ sent[m1].ref = sent[m2].ref
NmOf(c) == cells[c].nm

\* ORD-E2E-1, stated generally
E2E == \A m1, m2 \in Sent :
         (m1 < m2 /\ SameStream(m1, m2) /\ dlv[m2] # 0)
           => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])

\* the theorem's form: the guarantee under the replacement rule
E2EReplace == Rule = "replace" => E2E

FixedRef(r) == NmOf(r)[1] = "obj" \/ (NmOf(r)[1] = "imp" /\ NmOf(NmOf(r)[4])[1] = "obj")
P2P == \A m1, m2 \in Sent :
         (m1 < m2 /\ SameStream(m1, m2) /\ FixedRef(sent[m1].ref) /\ dlv[m2] # 0)
           => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])

NoDup == /\ \A m \in MsgIds : dlv[m] # 0 => m \in Sent
         /\ \A m1, m2 \in MsgIds : m1 # m2 /\ dlv[m1] # 0 => dlv[m1] # dlv[m2]
         /\ clock = Cardinality({m \in MsgIds : dlv[m] # 0})

Same == Done => \A m1, m2 \in Sent : SameStream(m1, m2) => dobj[m1] = dobj[m2]

QueuedSomewhere(m) == \E c \in 1..Len(cells) : cells[c].k = "pending"
                        /\ \E i \in 1..Len(cells[c].q) : cells[c].q[i].msg = m
DoneDelivered == Done => \A m \in Sent : dlv[m] # 0 \/ QueuedSomewhere(m)

NoStuck ==
  \A v \in Vats :
    /\ work[v] # <<>> => ENABLED Work(v)
    /\ (work[v] = <<>> /\ runq[v] # <<>>) => ENABLED Deliver(v)
    /\ \A u \in Vats : (u # v /\ work[v] = <<>> /\ chan[<<u, v>>] # <<>>) => ENABLED Receive(u, v)

FwdStable == [][\A c \in 1..Len(cells) : cells[c].k = "fwd" => (Len(cells') >= c /\ cells'[c] = cells[c])]_vars

\* ORD-FLG-3
FlushedDesc(f) == IF NmOf(f)[1] = "imp" THEN ExD(NmOf(f)[4]) ELSE AnsD(NmOf(f)[3])
ConfirmVal(fp) == VImp("import-object", cells[fp].rs)
FLG3 == \A fp \in 1..Len(cells) : NmOf(fp)[1] = "fp" =>
          LET h == NmOf(fp)[2] r == NmOf(fp)[3] f == cells[r].for D == FlushedDesc(f) IN
          \A s \in Vats \ {h} : \A i, j \in 1..Len(chan[<<h, s>>]) :
            (i < j /\ chan[<<h, s>>][i].op = "fulfill" /\ chan[<<h, s>>][i].val = ConfirmVal(fp))
              => ~(chan[<<h, s>>][j].op = "deliver" /\ chan[<<h, s>>][j].to = D)

(***************************************************************************)
(* New in v2: the old model's ids are the names nm.  When no two cells     *)
(* share a name, the two models are the same up to renaming cells (an old  *)
(* AddCell never hit an existing id).  Checked in every agreement run.     *)
(***************************************************************************)
NmUnique == \A c1, c2 \in 1..Len(cells) : c1 # c2 => cells[c1].nm # cells[c2].nm
\* the confirmation of a flush resolves to an import (the Holder's resolver)
ConfImp == \A v \in Vats : \A i \in 1..Len(runq[v]) :
  LET it == runq[v][i] IN
  (it.k = "resolve" /\ it.res \in 1..Len(cells) /\ cells[it.res].for \in 1..Len(cells)
   /\ cells[cells[it.res].for].k = "flush")
    => (it.val \in 1..Len(cells) /\ NmOf(it.val)[1] = "imp")
\* facts the measured core proofs assume beyond Inv (README, Phase 2, D)
FwdOK == \A c \in 1..Len(cells) : cells[c].k = "fwd" => cells[c].nxt \in 1..Len(cells)
FwdVat == \A c \in 1..Len(cells) : cells[c].k = "fwd" => cells[cells[c].nxt].vat = cells[c].vat
WVat == \A v \in Vats : \A i \in 1..Len(work[v]) :
          work[v][i].t \in {"route", "mix"} => (work[v][i].c \in 1..Len(cells) /\ cells[work[v][i].c].vat = v)
\* the tables point at the cells of their name
TblSound == \A k \in DOMAIN tbl : tbl[k] \in 1..Len(cells) /\ cells[tbl[k]].nm = k


(***************************************************************************)
(* TLC view (VIEW Canon in every cfg).  v2 numbers cells in creation       *)
(* order, so two interleavings that create the same cells in another order *)
(* reach states that differ only in the numbering; the old model, which    *)
(* names cells, identifies them.  Canon replaces every cell number in the  *)
(* state by the cell's name with its inner numbers replaced in turn (an    *)
(* inner number is always an older cell, so CN is well founded).  When     *)
(* names are unique (NmUnique, checked in every run) two states with the   *)
(* same Canon are the same state up to renumbering, every property checked *)
(* is invariant under renumbering, and so is Next (a new cell is always    *)
(* Len(cells) + 1).  So the view is a symmetry reduction, for TLC only.    *)
(***************************************************************************)
CN[c \in 1..Len(cells)] ==
  LET n == cells[c].nm
      N(x) == IF x \in 1..(c - 1) THEN CN[x] ELSE x
  IN CASE n[1] = "res" -> <<"res", n[2], N(n[3])>>
       [] n[1] = "imp" -> <<"imp", n[2], n[3], N(n[4])>>
       [] n[1] = "ans" -> <<"ans", n[2], n[3], IF n[4][1] = "g" THEN <<"g", N(n[4][2])>> ELSE n[4]>>
       [] n[1] = "q"   -> <<"q", n[2], IF n[3][1] = "g" THEN <<"g", N(n[3][2])>> ELSE n[3]>>
       [] n[1] = "fl"  -> <<"fl", n[2], n[3], N(n[4])>>
       [] n[1] = "fp"  -> <<"fp", n[2], N(n[3])>>
       [] OTHER        -> n
CNo(x) == IF x \in 1..Len(cells) THEN CN[x] ELSE x
CGi(g) == IF g[1] = "g" /\ g[2] \in 1..Len(cells) THEN <<"g", CN[g[2]]>> ELSE g
CPos(x) == IF x = None \/ x[1] = "m" THEN x ELSE CGi(x)
CD(d) == CASE d.t = "export" -> [d EXCEPT !.pos = CNo(@)]
           [] d.t = "answer" -> [d EXCEPT !.pos = CPos(@)]
           [] OTHER -> d
CV(x) == CASE x.t \in {"import-object", "import-promise", "export"} -> [x EXCEPT !.pos = CNo(@)]
           [] x.t = "answer" -> [x EXCEPT !.pos = CPos(@)]
           [] OTHER -> [x EXCEPT !.gift = CGi(@)]
CL(l) == <<l[1], CNo(l[2])>>
CQ(q) == [i \in 1..Len(q) |-> [msg |-> q[i].msg, ans |-> CNo(q[i].ans)]]
CRec(r) == [r EXCEPT !.nm = IF @[1] = "obj" THEN @ ELSE "x", !.q = CQ(@), !.ls = {CL(l) : l \in @},
                     !.to = CD(@), !.nxt = CNo(@), !.for = CNo(@), !.lis = CL(@),
                     !.tgt = CNo(@), !.rs = CNo(@)]
CM(M) == [M EXCEPT !.to = CD(@), !.ans = CPos(@), !.rm = CNo(@), !.res = CNo(@),
                   !.val = CV(@), !.gift = CGi(@), !.confirm = CNo(@)]
CI(it) == [it EXCEPT !.obj = CNo(@), !.ans = CNo(@), !.res = CNo(@), !.val = CNo(@),
                     !.gift = CGi(@), !.cell = CNo(@), !.confirm = CNo(@)]
CT(T) == [T EXCEPT !.c = CNo(@), !.a = CNo(@), !.q = CQ(@), !.ls = {CL(l) : l \in @},
                   !.l = CL(@), !.p = CNo(@), !.at = CNo(@), !.M = CM(@)]
CK(k) == IF k[1] = "imp" THEN <<"imp", k[2], k[3], CNo(k[4])>> ELSE <<"ans", k[2], k[3], CPos(k[4])>>
Canon ==
  <<Len(cells),
    {<<CN[c], CRec(cells[c])>> : c \in 1..Len(cells)},
    [p \in Pairs |-> [i \in 1..Len(chan[p]) |-> CM(chan[p][i])]],
    [v \in Vats |-> [i \in 1..Len(runq[v]) |-> CI(runq[v][i])]],
    [v \in Vats |-> [i \in 1..Len(work[v]) |-> CT(work[v][i])]],
    [v \in Vats |-> {CNo(c) : c \in refs[v]}], [v \in Vats |-> {CNo(c) : c \in pend[v]}],
    [v \in Vats |-> {<<CGi(d[1]), CNo(d[2])>> : d \in deposits[v]}],
    [v \in Vats |-> {<<CGi(d[1]), CNo(d[2])>> : d \in withdrawals[v]}],
    {[b EXCEPT !.f = CNo(@), !.fl = CNo(@), !.old = CRec(@)] : b \in byp},
    {<<CK(k), CNo(tbl[k])>> : k \in DOMAIN tbl},
    nmsg, [m \in MsgIds |-> [sent[m] EXCEPT !.ref = CNo(@)]], dlv, dobj, clock>>

(***************************************************************************)
(* Shapes (as in the old model; the proof's TypeOK is in ../proofs).       *)
(***************************************************************************)
IsDesc(d) == d.t \in {"export", "answer"}
Shapes ==
  /\ \A c \in 1..Len(cells) : cells[c].vat \in Vats
  /\ \A c \in 1..Len(cells) : cells[c].k \in {"pending", "remote"} =>
        \A l \in cells[c].ls : l[1] \in Vats /\ l[2] \in 1..Len(cells) /\ cells[l[2]].nm[1] = "res"
  /\ \A c \in 1..Len(cells) : cells[c].k = "remote" => IsDesc(cells[c].to)
  /\ \A c \in 1..Len(cells) : cells[c].k = "fwd" => cells[c].nxt \in 1..Len(cells)
  /\ \A p \in Pairs : \A i \in 1..Len(chan[p]) :
        LET M == chan[p][i] IN
        /\ M.op \in {"deliver", "listen"} => IsDesc(M.to)
        /\ M.op \in {"fulfill", "flush"} => M.res \in Nat \ {0}
  /\ \A v \in Vats : \A x \in deposits[v] \cup withdrawals[v] : x[1][1] = "g" /\ x[2] \in 1..Len(cells)
  /\ \A v \in Vats : \A x \in refs[v] \cup pend[v] : x \in 1..Len(cells)

(***************************************************************************)
(* Bounds (state constraints).                                             *)
(***************************************************************************)
HopsOK == \A p \in Pairs : \A i \in 1..Len(chan[p]) :
            (chan[p][i].op = "deliver" /\ chan[p][i].ans # None) => chan[p][i].ans[3] <= MaxHop
CellsBound == Len(cells) <= MaxCells
CellsBelow == Len(cells) + 3 <= MaxCells
HopsBelow == \A p \in Pairs : \A i \in 1..Len(chan[p]) :
               (chan[p][i].op = "deliver" /\ chan[p][i].ans # None) => chan[p][i].ans[3] < MaxHop
\* With a VIEW, TLC fingerprints the view only and leaves the state's lazily
\* built functions unevaluated; it then fails when it writes such a state to
\* disk.  Comparing every variable with itself makes TLC evaluate them.
Norm == vars = vars
Bounds == HopsOK /\ CellsBound /\ Norm

Serial == \A v \in Vats : work[v] # <<>> => work'[v] # work[v]

(***************************************************************************)
(* Scripted application (TLC only), as in the old model.  A reference is   *)
(* <<"o", o>> (object o, or v's presence of it) or <<"q", i>> (v's         *)
(* question for its message i); it is found by its name.                   *)
(***************************************************************************)
CONSTANT Script
NameOf(v, s) == IF s[1] = "o"
                THEN (IF Home[s[2]] = v THEN <<"obj", s[2]>>
                      ELSE ImpKey(v, Home[s[2]], ObjNum(s[2])))
                ELSE QC(v, s[2])
RefsOf(v, s) == {c \in 1..Len(cells) : cells[c].nm = NameOf(v, s)}
IsAnsOf(a, i) == LET n == NmOf(a) IN
                 (n[1] = "ans" /\ n[4][1] = "m" /\ n[4][2] = i) \/ (n[1] = "q" /\ n[3][1] = "m" /\ n[3][2] = i)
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
            /\ v = Script[p].v /\ Head(work'[v]).c \in RefsOf(v, Script[p].on)
            /\ Head(work'[v]).ask = Script[p].ask
       /\ Script[p].after = 0 \/ dlv[Script[p].after] # 0
  /\ \A v \in Vats : pend'[v] # pend[v] /\ pend'[v] \subseteq pend[v] =>
       LET p == NextEntry IN
       /\ p # 0 /\ Script[p].k = "res" /\ Script[p].v = v
       /\ \E a \in pend[v] \ pend'[v] : IsAnsOf(a, Script[p].of)
       /\ Head(work'[v]).c \in RefsOf(v, Script[p].to)
ScriptSerial == Serial /\ ScriptOK
ScriptNext == Next /\ ScriptOK

(***************************************************************************)
(* Reachability witnesses (negations of scenarios; TLC must violate them). *)
(***************************************************************************)
NotHandoffDone == ~\E v \in Vats : \E d \in deposits[v], w \in withdrawals[v] : d[1] = w[1]
NotFlushAnswered == ~\E c \in 1..Len(cells) : NmOf(c)[1] = "fl" /\ cells[c].k = "fwd"
NotPipelinedAfterShortening == ~\E m \in Sent : dlv[m] # 0 /\ sent[m].fw /\ NmOf(sent[m].ref)[1] = "q"
NotPathChange == ~\E m1, m2 \in Sent :
   m1 < m2 /\ SameStream(m1, m2) /\ NmOf(sent[m1].ref)[1] = "q" /\ ~sent[m1].fw /\ sent[m2].fw
   /\ dlv[m1] # 0 /\ dlv[m2] # 0
IsGiftQ(t) == NmOf(t)[1] = "q" /\ NmOf(t)[3][1] = "g"
ToGift(c) == /\ cells[c].k = "fwd"
             /\ \/ IsGiftQ(cells[c].nxt)
                \/ /\ NmOf(cells[c].nxt)[1] = "fp" /\ cells[cells[c].nxt].k = "fwd"
                   /\ IsGiftQ(cells[cells[c].nxt].nxt)
NotShortenedToGift == ~\E c \in 1..Len(cells) : NmOf(c)[1] = "q" /\ ToGift(c)
NotDeliveredViaGift == ~\E m \in Sent :
   NmOf(sent[m].ref)[1] = "q" /\ sent[m].fw /\ dlv[m] # 0 /\ ToGift(sent[m].ref)
NotConcurrentFlush == ~\E fl \in 1..Len(cells), c \in 1..Len(cells) :
   NmOf(fl)[1] = "fl" /\ cells[fl].k = "flush" /\ NmOf(c)[1] = "fp" /\ NmOf(c)[2] = NmOf(fl)[2]
=============================================================================
