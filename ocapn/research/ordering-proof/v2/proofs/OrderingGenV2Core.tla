------------------------- MODULE OrderingGenV2Core -------------------------
(***************************************************************************)
(* The ordering core of the invariant (README item 5), measured on a few   *)
(* actions.  Past, Gate and DGate of ../check/OrderingGenV2Inv.tla are     *)
(* restated without a depth bound and without recursion: an argument x     *)
(* holds when it lies in every set P of arguments that is closed under one *)
(* step of justification (Just(P, x) => x \in P).  This is the least       *)
(* fixed point of the TLC definition Rf, which computes its first Kd       *)
(* iterates.  Everything here is checked by tlapm; nothing is OMITTED.     *)
(***************************************************************************)
EXTENDS OrderingGenV2Proofs

USE ConstOK

CIds == 1..Len(cells)
Sent == 1..nmsg
SameStream(m1, m2) == sent[m1].from = sent[m2].from /\ sent[m1].ref = sent[m2].ref
NmOf(c) == cells[c].nm

InRunq(m, v, i) == runq[v][i].k = "app" /\ runq[v][i].msg = m
InChan(m, pr, i) == chan[pr][i].op = "deliver" /\ chan[pr][i].msg = m
\* (written without a tuple binder <<i, j>> \in S: tlapm e82eb09 fails on a
\* module that EXTENDS one with such a set filter)
WKeys(m, v) ==
  {k \in (1..Len(work[v])) \X (0..MaxMsgs) :
      \/ k[2] = 0 /\ work[v][k[1]].t = "route" /\ work[v][k[1]].m = m
      \/ k[2] > 0 /\ work[v][k[1]].t = "mix" /\ k[2] <= Len(work[v][k[1]].q) /\ work[v][k[1]].q[k[2]].msg = m}
LexLt(a, b) == a[1] < b[1] \/ (a[1] = b[1] /\ a[2] < b[2])
WCell(v, key) == work[v][key[1]].c

\* the chain of c: the least set of cells holding c and closed under "fwd"
FwdClosed(S) == \A y \in S : cells[y].k = "fwd" => cells[y].nxt \in S
InChain(c, x) == \A S \in SUBSET CIds : (c \in S /\ FwdClosed(S)) => x \in S
Meet(a, b) == \E x \in CIds : InChain(a, x) /\ InChain(b, x)

TEx(w, v, D) == TExists(tbl, cells, w, v, D)
Tg(w, v, D)  == Target(tbl, w, v, D)
SameWay(w, v, D1, D2) ==
  \/ D1 = D2
  \/ TEx(w, v, D1) /\ TEx(w, v, D2) /\ Meet(Tg(w, v, D1), Tg(w, v, D2))
FlOf(fp) == {fl \in CIds : NmOf(fl)[1] = "fl" /\ NmOf(fl)[3] = NmOf(fp)[2] /\ NmOf(fl)[4] = NmOf(fp)[3]}
GiftIds == {"g"} \X CIds
Args == ({"past"} \X MsgIds \X CIds) \cup ({"gate"} \X MsgIds \X CIds)
        \cup ({"dgate"} \X MsgIds \X Vats \X GiftIds)
DescOf(x) == [t |-> x.t, pos |-> x.pos]

(***************************************************************************)
(* One step of justification, clause by clause (as Rf in the TLC module).  *)
(***************************************************************************)
PP(P, m, c)     == <<"past", m, c>> \in P
PG(P, m, p)     == <<"gate", m, p>> \in P
PD(P, m, w, g)  == g \in GiftIds /\ <<"dgate", m, w, g>> \in P

\* Past
JPWork(m, c) == LET v == cells[c].vat IN
                \E key \in WKeys(m, v) : WCell(v, key) \in CIds /\ Meet(WCell(v, key), c)
JPFwd(P, m, c) == cells[c].k = "fwd" /\ PP(P, m, cells[c].nxt)
JPObj(m, c) == LET v == cells[c].vat IN
               /\ cells[c].k = "obj"
               /\ \/ \E i \in 1..Len(runq[v]) : InRunq(m, v, i) /\ runq[v][i].obj = c
                  \/ dlv[m] # 0 /\ dobj[m] = NmOf(c)[2]
JPPend(P, m, c) == /\ cells[c].k = "pending"
                   /\ \/ \E i \in 1..Len(cells[c].q) : cells[c].q[i].msg = m
                      \/ PG(P, m, c)
JPRem(P, m, c) == LET v == cells[c].vat ce == cells[c] IN
  /\ ce.k = "remote"
  /\ \/ \E i \in 1..Len(chan[<<v, ce.peer>>]) :
           InChan(m, <<v, ce.peer>>, i) /\ SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to)
     \/ TEx(ce.peer, v, ce.to) /\ PP(P, m, Tg(ce.peer, v, ce.to))
     \/ /\ ~TEx(ce.peer, v, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
        /\ PD(P, m, ce.peer, ce.to.pos)
JPast(P, m, c) == JPWork(m, c) \/ JPFwd(P, m, c) \/ JPObj(m, c) \/ JPPend(P, m, c) \/ JPRem(P, m, c)

\* Gate
RS(p) == {r \in CIds : cells[r].k = "res" /\ cells[r].for = p}
FulfillPast(P, m, v, u, j) ==
  LET F == chan[<<u, v>>][j] X == DescOf(F.val) IN
  \/ /\ F.val.t \in {"export", "answer"}
     /\ \/ \E i \in 1..(j - 1) : InChan(m, <<u, v>>, i) /\ SameWay(v, u, chan[<<u, v>>][i].to, X)
        \/ TEx(v, u, X) /\ PP(P, m, Tg(v, u, X))
  \/ /\ F.val.t \in {"import-object", "import-promise"}
     /\ F.val.pos \in CIds /\ PP(P, m, F.val.pos)
  \/ F.val.t = "give" /\ PD(P, m, F.val.exporter, F.val.gift)
  \* Phase 3: a gift answer whose withdraw has not arrived (as in JPRem)
  \/ /\ F.val.t = "answer" /\ ~TEx(v, u, X) /\ X.pos[1] = "g"
     /\ PD(P, m, v, X.pos)
JGTask(P, m, p) == LET v == cells[p].vat IN
  \E i \in 1..Len(work[v]) : work[v][i].t = "resolve" /\ work[v][i].p = p /\ PP(P, m, work[v][i].c)
JGItem(P, m, p) == LET v == cells[p].vat IN
  \E i \in 1..Len(runq[v]) : runq[v][i].k = "resolve" /\ runq[v][i].res \in RS(p)
     /\ runq[v][i].val \in CIds /\ PP(P, m, runq[v][i].val)
JGLis(P, m, p) == LET v == cells[p].vat IN
  \E r \in RS(p) :
     \/ \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<v, r>> \in cells[e2].ls /\ PP(P, m, e2)
     \/ \E w \in Vats : \E i \in 1..Len(work[w]) :
           \/ work[w][i].t = "mix" /\ <<v, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<v, r>> /\ PP(P, m, work[w][i].c)
     \/ \E u \in Vats \ {v} : \E j \in 1..Len(chan[<<u, v>>]) :
           chan[<<u, v>>][j].op = "fulfill" /\ chan[<<u, v>>][j].res = r /\ FulfillPast(P, m, v, u, j)
JGWd(P, m, p) == NmOf(p)[1] = "ans" /\ NmOf(p)[4][1] = "g" /\ PD(P, m, cells[p].vat, NmOf(p)[4])
\* Phase 3: the flush clause requires the Holder's confirmation of fl (a
\* fulfill of fl's resolver) to be behind m on H -> S, or still in H's work
\* (ConfBehind).  Without it the clause is not inductive: README, Phase 3,
\* CTI-5 (check/indm.fl0.replace.cfg).
ConfBehind(fl, H, S, i) ==
  \/ \E j \in (i + 1)..Len(chan[<<H, S>>]) :
        chan[<<H, S>>][j].op = "fulfill" /\ chan[<<H, S>>][j].res = cells[fl].rs
  \/ \E k \in 1..Len(work[H]) : work[H][k].t = "send" /\ work[H][k].to = S
        /\ work[H][k].M.op = "fulfill" /\ work[H][k].M.res = cells[fl].rs
JGFl(P, m, p) == LET H == cells[p].vat IN
  NmOf(p)[1] = "fp" /\ \E fl \in FlOf(p) :
     LET S == NmOf(fl)[2] IN
     /\ cells[fl].k = "flush"
     /\ \/ \E i \in 1..Len(chan[<<H, S>>]) : InChan(m, <<H, S>>, i)
              /\ TEx(S, H, chan[<<H, S>>][i].to)
              /\ Meet(Tg(S, H, chan[<<H, S>>][i].to), cells[fl].tgt)
              /\ ConfBehind(fl, H, S, i)
        \/ PP(P, m, cells[fl].tgt)
JGate(P, m, p) == JGTask(P, m, p) \/ JGItem(P, m, p) \/ JGLis(P, m, p) \/ JGWd(P, m, p) \/ JGFl(P, m, p)

\* DGate
JDDep(P, m, w, g) == \E d \in deposits[w] : d[1] = g /\ PP(P, m, d[2])
JDItem(P, m, w, g) == \E i \in 1..Len(runq[w]) : runq[w][i].k = "deposit" /\ runq[w][i].gift = g
                         /\ PP(P, m, runq[w][i].cell)
JDChan(P, m, w, g) == \E s \in Vats \ {w} : \E i \in 1..Len(chan[<<s, w>>]) :
  LET Dp == chan[<<s, w>>][i] IN
  /\ Dp.op = "deposit" /\ Dp.gift = g
  /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s, w>>, j) /\ SameWay(w, s, chan[<<s, w>>][j].to, DescOf(Dp.val))
     \/ TEx(w, s, DescOf(Dp.val)) /\ PP(P, m, Tg(w, s, DescOf(Dp.val)))
     \* Phase 3: a gift answer whose withdraw has not arrived (as in JPRem)
     \/ /\ ~TEx(w, s, DescOf(Dp.val)) /\ Dp.val.t = "answer" /\ Dp.val.pos[1] = "g"
        /\ PD(P, m, w, Dp.val.pos)
JDGate(P, m, w, g) == JDDep(P, m, w, g) \/ JDItem(P, m, w, g) \/ JDChan(P, m, w, g)

Just(P, x) == CASE x[1] = "past"  -> JPast(P, x[2], x[3])
                [] x[1] = "gate"  -> JGate(P, x[2], x[3])
                [] x[1] = "dgate" -> JDGate(P, x[2], x[3], x[4])

PreFixed(P) == \A x \in Args : Just(P, x) => x \in P
Holds(x) == \A P \in SUBSET Args : PreFixed(P) => x \in P
Past(m, c)     == Holds(<<"past", m, c>>)
Gate(m, p)     == Holds(<<"gate", m, p>>)
DGate(m, w, g) == g \in GiftIds /\ Holds(<<"dgate", m, w, g>>)

(***************************************************************************)
(* The ordering core.                                                      *)
(***************************************************************************)
AhDlv(m1, m2) == dlv[m2] # 0 => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])
AhRunq(m1, m2) == \A v \in Vats : \A i \in 1..Len(runq[v]) : InRunq(m2, v, i) =>
        \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i].obj)[2]
        \/ \E j \in 1..(i - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i].obj
AhWork(m1, m2) == \A v \in Vats : \A k2 \in WKeys(m2, v) :
        \/ \E k1 \in WKeys(m1, v) : LexLt(k1, k2) /\ Meet(WCell(v, k1), WCell(v, k2))
        \/ Past(m1, WCell(v, k2))
AhQ(m1, m2) == \A p \in CIds : cells[p].k = "pending" => \A i \in 1..Len(cells[p].q) :
        cells[p].q[i].msg = m2 =>
          \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
          \/ Gate(m1, p)
AhChan(m1, m2) == \A pr \in Pairs : \A i \in 1..Len(chan[pr]) : InChan(m2, pr, i) =>
        LET D == chan[pr][i].to w == pr[2] u == pr[1] IN
        \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
        \/ TEx(w, u, D) /\ Past(m1, Tg(w, u, D))
        \/ ~TEx(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)
Ahead(m1, m2) == AhDlv(m1, m2) /\ AhRunq(m1, m2) /\ AhWork(m1, m2) /\ AhQ(m1, m2) /\ AhChan(m1, m2)
OrdCore == \A m1, m2 \in Sent : (m1 < m2 /\ SameStream(m1, m2)) => Ahead(m1, m2)

(***************************************************************************)
(* What the measured steps use of the rest of Inv (README item 3 and the   *)
(* delivery stamps): a message in a run queue is not yet delivered, stamps *)
(* are at most the clock.  Stated here as hypotheses; they follow from     *)
(* Conservation and StampsOK, which are not proved for v2 yet.             *)
(***************************************************************************)
RunqFresh == \A v \in Vats : \A i \in 1..Len(runq[v]) : runq[v][i].k = "app" => dlv[runq[v][i].msg] = 0

(***************************************************************************)
(* The transfer lemma: if every set closed after a step, cut down to the   *)
(* old arguments, is closed before it, then every argument that holds      *)
(* before holds after.                                                     *)
(***************************************************************************)
LEMMA Transfer ==
  ASSUME Args \subseteq Args',
         \A Q \in SUBSET Args' : PreFixed(Q)' => PreFixed(Q \cap Args),
         NEW x \in Args, Holds(x)
  PROVE  Holds(x)'
  <1> SUFFICES ASSUME NEW Q \in SUBSET Args', PreFixed(Q)' PROVE x \in Q
      BY DEF Holds
  <1>1. PreFixed(Q \cap Args)
        OBVIOUS
  <1>2. Q \cap Args \in SUBSET Args
        OBVIOUS
  <1> QED BY <1>1, <1>2 DEF Holds

LEMMA HoldsArgs == ASSUME NEW x, Holds(x) PROVE x \in Args
  <1>1. PreFixed(Args) /\ Args \in SUBSET Args
        BY DEF PreFixed
  <1> QED BY <1>1 DEF Holds


(***************************************************************************)
(* The least fixed point: what holds is justified by what holds, and what  *)
(* is justified by what holds holds.                                       *)
(***************************************************************************)
HSet == {y \in Args : Holds(y)}

LEMMA JustMono ==
  ASSUME NEW P, NEW Q, P \subseteq Q, NEW x \in Args, Just(P, x) PROVE Just(Q, x)
  <1>1. \A m, c : JPast(P, m, c) => JPast(Q, m, c)
        BY DEF JPast, JPWork, JPFwd, JPObj, JPPend, JPRem, PP, PG, PD
  <1>2. \A m, p : JGate(P, m, p) => JGate(Q, m, p)
        <2> SUFFICES ASSUME NEW m, NEW p PROVE JGate(P, m, p) => JGate(Q, m, p)
            OBVIOUS
        <2>1. JGTask(P, m, p) => JGTask(Q, m, p)
              BY DEF JGTask, PP
        <2>2. JGItem(P, m, p) => JGItem(Q, m, p)
              BY DEF JGItem, PP
        <2>3. \A v, u, j : FulfillPast(P, m, v, u, j) => FulfillPast(Q, m, v, u, j)
              BY DEF FulfillPast, PP, PD
        <2>4. JGLis(P, m, p) => JGLis(Q, m, p)
              BY <2>3 DEF JGLis, PP
        <2>5. JGWd(P, m, p) => JGWd(Q, m, p)
              BY DEF JGWd, PD
        <2>6. JGFl(P, m, p) => JGFl(Q, m, p)
              BY DEF JGFl, PP
        <2> QED BY <2>1, <2>2, <2>4, <2>5, <2>6 DEF JGate
  <1>3. \A m, w, g : JDGate(P, m, w, g) => JDGate(Q, m, w, g)
        BY DEF JDGate, JDDep, JDItem, JDChan, PP, PD
  <1>4. x[1] \in {"past", "gate", "dgate"}
        BY DEF Args
  <1> QED BY <1>1, <1>2, <1>3, <1>4 DEF Just

LEMMA LfpFold ==
  ASSUME NEW x \in Args, Just(HSet, x) PROVE Holds(x)
  <1> SUFFICES ASSUME NEW P \in SUBSET Args, PreFixed(P) PROVE x \in P
      BY DEF Holds
  <1>1. HSet \subseteq P
        BY DEF HSet, Holds
  <1>2. Just(P, x)
        BY <1>1, JustMono
  <1> QED BY <1>2 DEF PreFixed

LEMMA LfpUnfold ==
  ASSUME NEW x, Holds(x) PROVE Just(HSet, x)
  <1>0. x \in Args
        BY HoldsArgs
  <1> DEFINE L2 == {y \in HSet : Just(HSet, y)}
  <1>1. PreFixed(L2)
        <2> SUFFICES ASSUME NEW y \in Args, Just(L2, y) PROVE y \in L2
            BY DEF PreFixed
        <2>1. Just(HSet, y)
              BY JustMono
        <2>2. Holds(y)
              BY <2>1, LfpFold
        <2>3. Just(HSet, y)
              BY <2>1
        <2> QED BY <2>2, <2>3 DEF HSet
  <1>2. L2 \in SUBSET Args
        BY DEF HSet
  <1>3. x \in L2
        BY <1>1, <1>2 DEF Holds
  <1> QED BY <1>3, <1>0

(***************************************************************************)
(* Chains.                                                                 *)
(***************************************************************************)
FwdOK == \A c \in CIds : cells[c].k = "fwd" => cells[c].nxt \in CIds

LEMMA ChainRefl == ASSUME NEW c \in CIds PROVE InChain(c, c)
  BY DEF InChain

LEMMA ChainNext ==
  ASSUME NEW a, NEW y, InChain(a, y), cells[y].k = "fwd" PROVE InChain(a, cells[y].nxt)
  BY DEF InChain, FwdClosed

\* the chain of a resolved cell is the cell and the chain of its target
LEMMA ChainStep ==
  ASSUME FwdOK, NEW c \in CIds, cells[c].k = "fwd", cells[c].nxt \in CIds, NEW x, InChain(c, x)
  PROVE  x = c \/ InChain(cells[c].nxt, x)
  <1> DEFINE n == cells[c].nxt S == {c} \cup {y \in CIds : InChain(n, y)}
  <1>1. S \in SUBSET CIds
        OBVIOUS
  <1>2. FwdClosed(S)
        <2> SUFFICES ASSUME NEW y \in S, cells[y].k = "fwd" PROVE cells[y].nxt \in S
            BY DEF FwdClosed
        <2>1. CASE y = c
              BY <2>1, ChainRefl
        <2>2. CASE y # c
              <3>1. InChain(n, y)
                    BY <2>2
              <3>2. InChain(n, cells[y].nxt)
                    BY <3>1, ChainNext
              <3>3. cells[y].nxt \in CIds
                    BY <3>1, <2>2 DEF FwdOK
              <3> QED BY <3>2, <3>3
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>1, <1>2 DEF InChain

LEMMA MeetStep ==
  ASSUME FwdOK, NEW c \in CIds, cells[c].k = "fwd", cells[c].nxt \in CIds, NEW b, Meet(c, b)
  PROVE  Meet(cells[c].nxt, b)
  <1> PICK x \in CIds : InChain(c, x) /\ InChain(b, x)
      BY DEF Meet
  <1>1. CASE x = c
        <2>1. InChain(b, cells[c].nxt) /\ InChain(cells[c].nxt, cells[c].nxt)
              BY <1>1, ChainNext, ChainRefl
        <2> QED BY <2>1 DEF Meet
  <1>2. CASE InChain(cells[c].nxt, x)
        BY <1>2 DEF Meet
  <1> QED BY <1>1, <1>2, ChainStep

(***************************************************************************)
(* DeliverApp (the easy case).                                             *)
(***************************************************************************)
\* the parts of a justification that DeliverApp cannot change
LEMMA DA_Same ==
  ASSUME NEW v \in Vats, DeliverApp(v), NEW P, NEW m, NEW c, NEW p, NEW w, NEW g
  PROVE  /\ JPWork(m, c)' = JPWork(m, c) /\ JPFwd(P, m, c)' = JPFwd(P, m, c)
         /\ JPPend(P, m, c)' = JPPend(P, m, c) /\ JPRem(P, m, c)' = JPRem(P, m, c)
         /\ JGTask(P, m, p)' = JGTask(P, m, p) /\ JGLis(P, m, p)' = JGLis(P, m, p)
         /\ JGWd(P, m, p)' = JGWd(P, m, p) /\ JGFl(P, m, p)' = JGFl(P, m, p)
         /\ JDDep(P, m, w, g)' = JDDep(P, m, w, g) /\ JDChan(P, m, w, g)' = JDChan(P, m, w, g)
         /\ CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
  <1>1. cells' = cells /\ work' = work /\ chan' = chan /\ tbl' = tbl /\ deposits' = deposits
        BY DEF DeliverApp
  <1> QED BY <1>1 DEF JPWork, JPFwd, JPPend, JPRem, JGTask, JGLis, JGWd, JGFl, ConfBehind, JDDep, JDChan,
                     WKeys, WCell, Meet, InChain, FwdClosed, CIds, PP, PG, PD, SameWay, TEx, Tg,
                     InChan, FlOf, NmOf, RS, FulfillPast, DescOf, GiftIds, Args

\* facts about the delivered item
LEMMA DA_Facts ==
  ASSUME TI, NEW v \in Vats, DeliverApp(v)
  PROVE  LET it == Head(runq[v]) IN
         /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "app" /\ it.msg \in MsgIds
         /\ runq'[v] = Tail(runq[v]) /\ Len(runq'[v]) = Len(runq[v]) - 1
         /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
         /\ \A u \in Vats : u # v => runq'[u] = runq[u]
         /\ dlv' = [dlv EXCEPT ![it.msg] = clock + 1]
         /\ dobj' = [dobj EXCEPT ![it.msg] = NmOf(it.obj)[2]]
         /\ clock' = clock + 1
         /\ nmsg' = nmsg /\ sent' = sent
  <1> DEFINE it == Head(runq[v])
  <1>1. runq[v] # <<>> /\ it.k = "app"
        BY DEF DeliverApp, DlvPre, HI
  <1>2. runq[v] \in Seq(ItemT(Len(cells), nmsg)) /\ runq \in [Vats -> Seq(ItemT(Len(cells), nmsg))]
        BY DEF TI, TypeOK, TRunq
  <1>3. it \in ItemT(Len(cells), nmsg) /\ it = runq[v][1]
        /\ Tail(runq[v]) \in Seq(ItemT(Len(cells), nmsg)) /\ Len(Tail(runq[v])) = Len(runq[v]) - 1
        /\ \A i \in 1..(Len(runq[v]) - 1) : Tail(runq[v])[i] = runq[v][i + 1]
        BY <1>1, <1>2, TailT
  <1>4. it.msg \in 1..nmsg /\ nmsg <= MaxMsgs
        BY <1>1, <1>3 DEF ItemT, TI, TypeOK, TNm
  <1>5. runq' = [runq EXCEPT ![v] = Tail(@)]
        BY DEF DeliverApp, Rq0
  <1>6. runq'[v] = Tail(runq[v]) /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        BY <1>2, <1>5
  <1>7. dlv' = [dlv EXCEPT ![it.msg] = clock + 1] /\ dobj' = [dobj EXCEPT ![it.msg] = NmOf(it.obj)[2]]
        /\ clock' = clock + 1 /\ nmsg' = nmsg /\ sent' = sent
        BY DEF DeliverApp, HI, NmOf
  <1>8. it.msg \in MsgIds
        <2>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
              BY DEF TI, TypeOK, TNm
        <2> QED BY <2>1, <1>4 DEF MsgIds
  <1> QED BY <1>1, <1>3, <1>6, <1>7, <1>8

LEMMA DA_Just ==
  ASSUME TI, RunqFresh, NEW v \in Vats, DeliverApp(v), NEW Q, NEW x \in Args, Just(Q, x)
  PROVE  Just(Q, x)'
  <1> DEFINE it == Head(runq[v])
  <1>0. /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "app" /\ it.msg \in MsgIds
        /\ Len(runq'[v]) = Len(runq[v]) - 1
        /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
        /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        /\ dlv' = [dlv EXCEPT ![it.msg] = clock + 1]
        /\ dobj' = [dobj EXCEPT ![it.msg] = NmOf(it.obj)[2]]
        /\ cells' = cells
        BY DA_Facts DEF DeliverApp
  <1>1. dlv[it.msg] = 0 /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1
        BY <1>0 DEF RunqFresh, TI, TypeOK, TRunq
  <1>2. dlv \in [MsgIds -> Nat] /\ dobj \in [MsgIds -> Objs \cup {NoVat}]
        BY DEF TI, TypeOK, THist
  <1>3. CASE x[1] = "past"
        <2> DEFINE m == x[2] c == x[3]
        <2>1. JPast(Q, m, c) /\ m \in MsgIds /\ c \in CIds
              BY <1>3 DEF Just, Args
        <2>2. JPObj(m, c) => JPObj(m, c)'
              <3> SUFFICES ASSUME JPObj(m, c) PROVE JPObj(m, c)'
                  OBVIOUS
              <3> DEFINE u == cells[c].vat
              <3>0. u \in Vats
                    BY <2>1, Basics DEF CellT, CIds
              <3>1. cells[c].k = "obj" /\ u' = u
                    BY <1>0 DEF JPObj
              <3>2. CASE \E i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                    <4> PICK i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                        BY <3>2
                    <4>1. CASE u # v
                          <5>1. runq'[u] = runq[u] /\ cells'[c] = cells[c]
                                BY <4>1, <1>0, <3>0
                          <5>2. i \in 1..Len(runq'[u]) /\ InRunq(m, u, i)'
                                /\ runq'[u][i].obj = c /\ cells'[c].k = "obj" /\ cells'[c].vat = u
                                BY <5>1, <3>1 DEF InRunq
                          <5> QED BY <5>2 DEF JPObj
                    <4>2. CASE u = v /\ i = 1
                          <5>1. m = it.msg /\ it.obj = c
                                BY <4>2, <1>0 DEF InRunq
                          <5>2. dlv'[m] = clock + 1 /\ clock + 1 # 0 /\ dobj'[m] = NmOf(c)[2]
                                BY <5>1, <1>0, <1>2 DEF TI, TypeOK, THist
                          <5> QED BY <5>2, <3>1, <1>0 DEF JPObj, NmOf
                    <4>3. CASE u = v /\ i # 1
                          <5>1. i - 1 \in 1..(Len(runq[v]) - 1) /\ runq'[v][i - 1] = runq[v][i]
                                BY <4>3, <1>0, <1>1
                          <5> QED BY <5>1, <4>3, <3>1, <1>0 DEF JPObj, InRunq, NmOf
                    <4> QED BY <4>1, <4>2, <4>3
              <3>3. CASE dlv[m] # 0 /\ dobj[m] = NmOf(c)[2]
                    <4>1. m # it.msg
                          BY <3>3, <1>1
                    <4>2. dlv'[m] = dlv[m] /\ dobj'[m] = dobj[m]
                          BY <4>1, <1>0, <1>2, <2>1
                    <4> QED BY <4>2, <3>3, <3>1, <1>0 DEF JPObj, NmOf
              <3> QED BY <3>2, <3>3 DEF JPObj
        <2>3. JPast(Q, m, c)'
              BY <2>1, <2>2, DA_Same DEF JPast
        <2> QED BY <2>3, <1>3 DEF Just
  <1>4. CASE x[1] = "gate"
        <2> DEFINE m == x[2] p == x[3]
        <2>1. JGate(Q, m, p) /\ m \in MsgIds /\ p \in CIds
              BY <1>4 DEF Just, Args
        <2>2. JGItem(Q, m, p) => JGItem(Q, m, p)'
              <3> SUFFICES ASSUME JGItem(Q, m, p) PROVE JGItem(Q, m, p)'
                  OBVIOUS
              <3> DEFINE u == cells[p].vat
              <3>0. u \in Vats
                    BY <2>1, Basics DEF CellT, CIds
              <3>1. PICK i \in 1..Len(runq[u]) : runq[u][i].k = "resolve" /\ runq[u][i].res \in RS(p)
                       /\ runq[u][i].val \in CIds /\ PP(Q, m, runq[u][i].val)
                    BY DEF JGItem
              <3>2. CASE u # v
                    <4>1. runq'[u] = runq[u] /\ cells' = cells
                          BY <3>2, <1>0, <3>0
                    <4>2. i \in 1..Len(runq'[cells'[p].vat]) /\ runq'[cells'[p].vat][i].k = "resolve"
                          /\ runq'[cells'[p].vat][i].res \in RS(p)' /\ runq'[cells'[p].vat][i].val \in CIds'
                          /\ PP(Q, m, runq'[cells'[p].vat][i].val)
                          BY <4>1, <3>1 DEF RS, CIds
                    <4> QED BY <4>2 DEF JGItem
              <3>3. CASE u = v
                    <4>1. i # 1
                          BY <3>1, <3>3, <1>0
                    <4>2. i - 1 \in 1..(Len(runq[v]) - 1) /\ runq'[v][i - 1] = runq[v][i]
                          BY <4>1, <3>3, <1>0, <1>1
                    <4> QED BY <4>2, <3>1, <3>3, <1>0 DEF JGItem, RS, CIds, PP
              <3> QED BY <3>2, <3>3
        <2>3. JGate(Q, m, p)'
              BY <2>1, <2>2, DA_Same DEF JGate
        <2> QED BY <2>3, <1>4 DEF Just
  <1>5. CASE x[1] = "dgate"
        <2> DEFINE m == x[2] w == x[3] g == x[4]
        <2>1. JDGate(Q, m, w, g) /\ w \in Vats
              BY <1>5 DEF Just, Args
        <2>2. JDItem(Q, m, w, g) => JDItem(Q, m, w, g)'
              <3> SUFFICES ASSUME JDItem(Q, m, w, g) PROVE JDItem(Q, m, w, g)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(runq[w]) : runq[w][i].k = "deposit" /\ runq[w][i].gift = g
                       /\ PP(Q, m, runq[w][i].cell)
                    BY DEF JDItem
              <3>2. CASE w # v
                    <4>1. runq'[w] = runq[w]
                          BY <3>2, <1>0, <2>1
                    <4> QED BY <4>1, <3>1 DEF JDItem
              <3>3. CASE w = v
                    <4>1. i # 1
                          BY <3>1, <3>3, <1>0
                    <4>2. i - 1 \in 1..(Len(runq[v]) - 1) /\ runq'[v][i - 1] = runq[v][i]
                          BY <4>1, <3>3, <1>0, <1>1
                    <4>3. runq'[w][i - 1].k = "deposit" /\ runq'[w][i - 1].gift = g /\ PP(Q, m, runq'[w][i - 1].cell)
                          /\ i - 1 \in 1..Len(runq'[w])
                          BY <4>2, <3>1, <3>3, <1>0
                    <4> QED BY <4>3 DEF JDItem
              <3> QED BY <3>2, <3>3
        <2>3. JDGate(Q, m, w, g)'
              BY <2>1, <2>2, DA_Same DEF JDGate
        <2> QED BY <2>3, <1>5 DEF Just
  <1> QED BY <1>3, <1>4, <1>5 DEF Args

LEMMA DA_JustAll ==
  ASSUME TI, RunqFresh, NEW v \in Vats, DeliverApp(v)
  PROVE  \A Q2 : \A x2 \in Args : Just(Q2, x2) => Just(Q2, x2)'
  BY DA_Just

LEMMA DA_Holds ==
  ASSUME TI, RunqFresh, NEW v \in Vats, DeliverApp(v), NEW x \in Args, Holds(x)
  PROVE  Holds(x)'
  <1>1. Args' = Args
        BY DA_Same
  <1>2. \A Q \in SUBSET Args' : PreFixed(Q)' => PreFixed(Q \cap Args)
        <2> SUFFICES ASSUME NEW Q, Q \subseteq Args', PreFixed(Q)', NEW y \in Args, Just(Q \cap Args, y)
                     PROVE  y \in Q \cap Args
            BY DEF PreFixed
        <2>2. Q \cap Args = Q
              BY <1>1
        <2>3. Just(Q, y)
              BY <2>2
        <2>1. Just(Q, y)'
              BY <2>3, DA_Just
        <2> QED BY <2>1, <2>2, <1>1 DEF PreFixed
  <1> QED BY <1>1, <1>2, Transfer

LEMMA DA_Past ==
  ASSUME TI, RunqFresh, NEW v \in Vats, DeliverApp(v), NEW m \in MsgIds
  PROVE  /\ \A c \in CIds : Past(m, c) => Past(m, c)'
         /\ \A p \in CIds : Gate(m, p) => Gate(m, p)'
         /\ \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
  <1>1. Args' = Args /\ GiftIds' = GiftIds /\ CIds' = CIds
        BY DA_Same
  <1> QED BY <1>1, DA_Holds DEF Past, Gate, DGate, Args

\* OrdCore is kept by DeliverApp
THEOREM DA_OrdCore ==
  ASSUME TI, RunqFresh, StampsOK, OrdCore, NEW v \in Vats, DeliverApp(v)
  PROVE  OrdCore'
  <1> DEFINE it == Head(runq[v]) d == it.msg
  <1>0. /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "app" /\ d \in MsgIds
        /\ Len(runq'[v]) = Len(runq[v]) - 1
        /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
        /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        /\ dlv' = [dlv EXCEPT ![d] = clock + 1]
        /\ dobj' = [dobj EXCEPT ![d] = NmOf(it.obj)[2]]
        /\ clock' = clock + 1 /\ nmsg' = nmsg /\ sent' = sent
        /\ cells' = cells /\ work' = work /\ chan' = chan /\ tbl' = tbl
        BY DA_Facts DEF DeliverApp
  <1>1. dlv[d] = 0 /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1 /\ InRunq(d, v, 1)
        BY <1>0 DEF RunqFresh, TI, TypeOK, TRunq, InRunq
  <1>2. dlv \in [MsgIds -> Nat] /\ dobj \in [MsgIds -> Objs \cup {NoVat}] /\ clock \in Nat
        /\ \A m \in MsgIds : dlv[m] <= clock
        BY DEF StampsOK, TI, TypeOK, THist
  <1>3. Sent' = Sent /\ Sent \subseteq MsgIds /\ \A m1, m2 \in Sent : SameStream(m1, m2)' = SameStream(m1, m2)
        <2>1. Sent' = Sent
              BY <1>0 DEF Sent
        <2>2. Sent \subseteq MsgIds
              <3>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
                    BY DEF TI, TypeOK, TNm
              <3> QED BY <3>1 DEF Sent, MsgIds
        <2>3. \A m1, m2 \in Sent : SameStream(m1, m2)' = SameStream(m1, m2)
              BY <1>0 DEF SameStream
        <2> QED BY <2>1, <2>2, <2>3
  <1> SUFFICES ASSUME NEW m1 \in Sent, NEW m2 \in Sent, m1 < m2, SameStream(m1, m2)
               PROVE  Ahead(m1, m2)'
      BY <1>3 DEF OrdCore
  <1>4. Ahead(m1, m2)
        BY DEF OrdCore
  <1>5. m1 \in MsgIds /\ m2 \in MsgIds
        BY <1>3
  <1>6. \* m1 is not the message being delivered unless it was in the run queue
        (dlv[m1] # 0 => m1 # d) /\ (dlv[m2] # 0 => m2 # d)
        BY <1>1
  <1>7. \A m \in MsgIds : m # d => (dlv'[m] = dlv[m] /\ dobj'[m] = dobj[m])
        BY <1>0, <1>2
  <1>8. dlv'[d] = clock + 1 /\ dobj'[d] = NmOf(it.obj)[2]
        BY <1>0, <1>2
  \* the clause on run queues, at v's head: m1 is already delivered, to the object
  <1>9. m2 = d => (dlv[m1] # 0 /\ dobj[m1] = NmOf(it.obj)[2])
        <2> SUFFICES ASSUME m2 = d PROVE dlv[m1] # 0 /\ dobj[m1] = NmOf(it.obj)[2]
            OBVIOUS
        <2>1. InRunq(m2, v, 1) /\ 1 \in 1..Len(runq[v])
              BY <1>1
        <2>2. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][1].obj)[2]
              \/ \E j \in 1..(1 - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][1].obj
              BY <2>1, <1>4 DEF Ahead, AhRunq
        <2> QED BY <2>2, <1>0
  <1>10. AhDlv(m1, m2)'
        <2>1. CASE m2 = d
              <3>1. dlv[m1] # 0 /\ m1 # d /\ dlv[m1] <= clock
                    BY <2>1, <1>9, <1>6, <1>2, <1>5
              <3> QED BY <2>1, <3>1, <1>7, <1>8, <1>9, <1>5, <1>2 DEF AhDlv
        <2>2. CASE m2 # d
              <3>1. dlv'[m2] = dlv[m2] /\ dobj'[m2] = dobj[m2]
                    BY <2>2, <1>7, <1>5
              <3>2. dlv[m2] # 0 => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2] /\ m1 # d)
                    BY <1>4, <1>6 DEF Ahead, AhDlv
              <3> QED BY <3>1, <3>2, <1>7, <1>5 DEF AhDlv
        <2> QED BY <2>1, <2>2
  <1>11. AhRunq(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in Nat, i \in 1..Len(runq'[u]), InRunq(m2, u, i)'
                     PROVE  \/ dlv'[m1] # 0 /\ dobj'[m1] = NmOf(runq'[u][i].obj)[2]
                            \/ \E j \in 1..(i - 1) : InRunq(m1, u, j)' /\ runq'[u][j].obj = runq'[u][i].obj
            BY <1>0 DEF AhRunq, NmOf
        <2>1. CASE u # v
              <3>1. runq'[u] = runq[u] /\ InRunq(m2, u, i) /\ i \in 1..Len(runq[u])
                    BY <2>1, <1>0 DEF InRunq
              <3>2. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[u][i].obj)[2]
                    \/ \E j \in 1..(i - 1) : InRunq(m1, u, j) /\ runq[u][j].obj = runq[u][i].obj
                    BY <3>1, <1>4 DEF Ahead, AhRunq
              <3>3. CASE dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[u][i].obj)[2]
                    BY <3>3, <3>1, <1>6, <1>7, <1>5
              <3>4. CASE \E j \in 1..(i - 1) : InRunq(m1, u, j) /\ runq[u][j].obj = runq[u][i].obj
                    BY <3>4, <3>1 DEF InRunq
              <3> QED BY <3>2, <3>3, <3>4
        <2>2. CASE u = v
              <3>1. i + 1 \in 1..Len(runq[v]) /\ runq'[v][i] = runq[v][i + 1] /\ InRunq(m2, v, i + 1)
                    BY <2>2, <1>0, <1>1 DEF InRunq
              <3>2. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i + 1].obj)[2]
                    \/ \E j \in 1..i : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                    BY <3>1, <1>4 DEF Ahead, AhRunq
              <3>3. CASE dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i + 1].obj)[2]
                    BY <3>3, <3>1, <2>2, <1>6, <1>7, <1>5
              <3>4. CASE \E j \in 1..i : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                    <4> PICK j \in 1..i : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                        BY <3>4
                    <4>1. CASE j = 1
                          <5>1. m1 = d /\ it.obj = runq[v][i + 1].obj
                                BY <4>1, <1>0 DEF InRunq
                          <5> QED BY <5>1, <1>8, <1>2, <3>1, <2>2
                    <4>2. CASE j # 1
                          <5>1. j - 1 \in 1..(i - 1) /\ runq'[v][j - 1] = runq[v][j]
                                BY <4>2, <1>0, <1>1, <3>1
                          <5> QED BY <5>1, <3>1, <2>2 DEF InRunq
                    <4> QED BY <4>1, <4>2
              <3> QED BY <3>2, <3>3, <3>4
        <2> QED BY <2>1, <2>2
  <1>12. AhWork(m1, m2)' /\ AhQ(m1, m2)' /\ AhChan(m1, m2)'
        <2>1. /\ \A c \in CIds : Past(m1, c) => Past(m1, c)'
              /\ \A p \in CIds : Gate(m1, p) => Gate(m1, p)'
              /\ \A w \in Vats, g \in GiftIds : DGate(m1, w, g) => DGate(m1, w, g)'
              BY <1>5, DA_Past
        <2>2. /\ \A c \in CIds : Past(m1, c)' => Past(m1, c)'
              /\ CIds' = CIds /\ GiftIds' = GiftIds
              BY DA_Same
        <2>3. AhWork(m1, m2)'
              <3>1. \A u \in Vats : WKeys(m1, u)' = WKeys(m1, u) /\ WKeys(m2, u)' = WKeys(m2, u)
                    BY <1>0 DEF WKeys
              <3>2. \A u \in Vats : \A k1, k2 : Meet(WCell(u, k1), WCell(u, k2))' = Meet(WCell(u, k1), WCell(u, k2))
                    BY <1>0 DEF Meet, WCell, InChain, FwdClosed, CIds
              <3>3. \A u \in Vats : \A k2 \in WKeys(m2, u) : WCell(u, k2) \in CIds \/ ~Past(m1, WCell(u, k2))
                    BY HoldsArgs DEF Past, Args
              <3> QED BY <3>1, <3>2, <3>3, <2>1, <1>4, <1>0 DEF Ahead, AhWork, WCell
        <2>4. AhQ(m1, m2)'
              BY <2>1, <2>2, <1>4, <1>0 DEF Ahead, AhQ, CIds
        <2>5. AhChan(m1, m2)'
              <3>1. \A pr \in Pairs, i \in Nat : \A w, u, D :
                       /\ InChan(m1, pr, i)' = InChan(m1, pr, i) /\ InChan(m2, pr, i)' = InChan(m2, pr, i)
                       /\ TEx(w, u, D)' = TEx(w, u, D) /\ Tg(w, u, D)' = Tg(w, u, D)
                       /\ \A D2 : SameWay(w, u, D2, D)' = SameWay(w, u, D2, D)
                    BY <1>0 DEF InChan, TEx, Tg, SameWay, Meet, InChain, FwdClosed, CIds, TExists, Target
              <3>2. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
                    BY TargetT, TIFacts DEF TEx, Tg, CIds
              <3>0. chan' = chan
                    BY <1>0
              <3> SUFFICES ASSUME NEW pr \in Pairs, NEW i \in Nat, i \in 1..Len(chan[pr]), InChan(m2, pr, i)
                           PROVE  \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)'
                                  \/ TEx(pr[2], pr[1], chan[pr][i].to)' /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))'
                                  \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to)' /\ chan[pr][i].to.t = "answer"
                                     /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)'
                  BY <3>0 DEF AhChan, InChan
              <3> DEFINE D == chan[pr][i].to w == pr[2] u == pr[1]
              <3>3. chan'[pr] = chan[pr] /\ InChan(m2, pr, i) /\ w \in Vats
                    BY <1>0, <3>1 DEF Pairs
              <3>4. \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
                    \/ TEx(w, u, D) /\ Past(m1, Tg(w, u, D))
                    \/ ~TEx(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)
                    BY <3>3, <1>4 DEF Ahead, AhChan
              <3>5. CASE \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
                    BY <3>5, <3>1, <3>3
              <3>6. CASE TEx(w, u, D) /\ Past(m1, Tg(w, u, D))
                    <4>1. Tg(w, u, D) \in CIds
                          BY <3>6, <3>2
                    <4> QED BY <4>1, <3>6, <3>1, <3>3, <2>1
              <3>7. CASE ~TEx(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)
                    <4>1. D.pos \in GiftIds
                          BY <3>7 DEF DGate
                    <4> QED BY <4>1, <3>7, <3>1, <3>3, <2>1
              <3> QED BY <3>4, <3>5, <3>6, <3>7
        <2> QED BY <2>3, <2>4, <2>5
  <1> QED BY <1>10, <1>11, <1>12 DEF Ahead
(***************************************************************************)
(* WRouteHop (a routing hop).  It needs three facts beyond Inv, checked by *)
(* TLC (check/OrderingGenV2Props.tla: FwdOK, FwdVat, WVat): a resolved    *)
(* cell points to a cell of the same vat, and a route or mix task at v     *)
(* sits on a cell of v.                                                    *)
(***************************************************************************)
FwdVat == \A c \in CIds : cells[c].k = "fwd" => cells[cells[c].nxt].vat = cells[c].vat
WVat == \A v \in Vats : \A i \in 1..Len(work[v]) :
          work[v][i].t \in {"route", "mix"} => (work[v][i].c \in CIds /\ cells[work[v][i].c].vat = v)

LEMMA MeetSym == ASSUME NEW a, NEW b, Meet(a, b) PROVE Meet(b, a)
  BY DEF Meet

\* the facts of a routing hop, with the head task and its new cell as constants
WRHF(v, TT, nn) ==
  /\ work[v] # <<>> /\ TT = work[v][1] /\ TT.t = "route" /\ TT.c \in CIds /\ cells[TT.c].k = "fwd"
  /\ nn = cells[TT.c].nxt /\ nn \in CIds /\ cells[nn].vat = cells[TT.c].vat /\ cells[TT.c].vat = v
  /\ Len(work'[v]) = Len(work[v]) /\ work'[v][1].c = nn
  /\ work'[v][1].t = "route" /\ work'[v][1].m = TT.m /\ work'[v][1].q = TT.q
  /\ \A i \in 2..Len(work[v]) : work'[v][i] = work[v][i]
  /\ \A u \in Vats : u # v => work'[u] = work[u]
  /\ cells' = cells /\ runq' = runq /\ chan' = chan /\ tbl' = tbl /\ deposits' = deposits
  /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
  /\ Len(work[v]) \in Nat

LEMMA WRH_Facts ==
  ASSUME TI, FwdOK, FwdVat, WVat, NEW v \in Vats, WRouteHop(v)
  PROVE  \E TT, nn : WRHF(v, TT, nn)
  <1> DEFINE T == Head(work[v]) n == cells[T.c].nxt T2 == [T EXCEPT !.c = n]
  <1>1. work[v] # <<>> /\ T.t = "route" /\ T.c \in CIds /\ cells[T.c].k = "fwd" /\ n \in CIds
        BY DEF WRouteHop, WPre, HT, TCell, Cell, CIds, FwdOK
  <1>2. work[v] \in Seq(TaskT(Len(cells), nmsg)) /\ work \in [Vats -> Seq(TaskT(Len(cells), nmsg))]
        BY DEF TI, TypeOK, TWork
  <1>3. T = work[v][1] /\ T \in TaskT(Len(cells), nmsg) /\ Tail(work[v]) \in Seq(TaskT(Len(cells), nmsg))
        /\ Len(Tail(work[v])) = Len(work[v]) - 1
        /\ (\A i \in 1..(Len(work[v]) - 1) : Tail(work[v])[i] = work[v][i + 1]) /\ Len(work[v]) \in Nat
        /\ Len(work[v]) >= 1
        BY <1>1, <1>2, TailT
  <1>4. work' = [work EXCEPT ![v] = <<T2>> \o Tail(work[v])]
        BY DEF WRouteHop, SetWork, HT, Rest
  <1>5. T2.t = "route" /\ T2.m = T.m /\ T2.q = T.q /\ T2.c = n
        <2>1. T \in TaskR(Len(cells), nmsg)
              BY <1>3 DEF TaskT
        <2> QED BY <2>1, <1>1 DEF TaskR
  <1>6. LET s == <<T2>> \o Tail(work[v]) IN
          /\ Len(s) = Len(work[v]) /\ s[1] = T2 /\ \A i \in 2..Len(work[v]) : s[i] = work[v][i]
        <2> DEFINE s == <<T2>> \o Tail(work[v])
        <2>1. Len(s) = 1 + Len(Tail(work[v]))
              BY <1>3
        <2>2. s[1] = T2
              BY <1>3
        <2>3. \A i \in 2..Len(work[v]) : s[i] = Tail(work[v])[i - 1]
              BY <1>3
        <2> QED BY <2>1, <2>2, <2>3, <1>3
  <1>7. cells[n].vat = cells[T.c].vat /\ cells[T.c].vat = v
        <2>1. cells[n].vat = cells[T.c].vat
              BY <1>1 DEF FwdVat
        <2>2. cells[T.c].vat = v
              <3>1. 1 \in 1..Len(work[v]) /\ work[v][1].t \in {"route", "mix"}
                    BY <1>1, <1>3
              <3> QED BY <3>1, <1>3 DEF WVat
        <2> QED BY <2>1, <2>2
  <1>7b. work'[v] = <<T2>> \o Tail(work[v]) /\ \A u \in Vats : u # v => work'[u] = work[u]
        BY <1>2, <1>4
  <1>7c. cells' = cells /\ runq' = runq /\ chan' = chan /\ tbl' = tbl /\ deposits' = deposits
         /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
        BY DEF WRouteHop, Hist
  <1>8. WRHF(v, T, n)
        BY <1>1, <1>3, <1>5, <1>6, <1>7, <1>7b, <1>7c DEF WRHF
  <1> QED BY <1>8

LEMMA MeetSame ==
  ASSUME cells' = cells PROVE \A a, b : Meet(a, b)' = Meet(a, b)
  BY DEF Meet, InChain, FwdClosed, CIds

\* the step keeps every justification
LEMMA WRH_Just ==
  ASSUME TI, FwdOK, FwdVat, WVat, NEW v \in Vats, WRouteHop(v), NEW TT, NEW nn, WRHF(v, TT, nn),
         NEW Q, NEW x \in Args, Just(Q, x)
  PROVE  Just(Q, x)'
  <1>0. WRHF(v, TT, nn)
        OBVIOUS
  <1>1. CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
        BY <1>0 DEF WRHF, CIds, Args, GiftIds
  <1>m. \A a, b : Meet(a, b)' = Meet(a, b)
        BY <1>0, MeetSame DEF WRHF
  <1>2a. \A m, c : JPFwd(Q, m, c)' = JPFwd(Q, m, c) /\ JPObj(m, c)' = JPObj(m, c)
         /\ JPPend(Q, m, c)' = JPPend(Q, m, c)
        BY <1>0 DEF WRHF, JPFwd, JPObj, JPPend, PP, PG, InRunq, NmOf
  <1>2b. \A m, c : JPRem(Q, m, c)' = JPRem(Q, m, c)
        BY <1>0, <1>m DEF WRHF, JPRem, PP, PD, InChan, SameWay, TEx, Tg, TExists, Target, GiftIds, CIds
  <1>2c. \A m, p : JGItem(Q, m, p)' = JGItem(Q, m, p) /\ JGWd(Q, m, p)' = JGWd(Q, m, p)
        BY <1>0 DEF WRHF, JGItem, JGWd, PP, PD, RS, CIds, NmOf, GiftIds
  <1>2s. \A fl, S, i : \A H \in Vats : ConfBehind(fl, H, S, i)' = ConfBehind(fl, H, S, i)
        <2> SUFFICES ASSUME NEW fl, NEW S, NEW i, NEW H \in Vats
                     PROVE  ConfBehind(fl, H, S, i)' = ConfBehind(fl, H, S, i)
            OBVIOUS
        <2>0. Len(work'[H]) = Len(work[H])
              BY <1>0 DEF WRHF
        <2>1. \A k \in 1..Len(work[H]) : work[H][k].t = "send" <=> work'[H][k].t = "send"
              <3>1. CASE H = v
                    BY <3>1, <1>0 DEF WRHF
              <3>2. CASE H # v
                    BY <3>2, <1>0 DEF WRHF
              <3> QED BY <3>1, <3>2
        <2>2. \A k \in 1..Len(work[H]) : work[H][k].t = "send" => work'[H][k] = work[H][k]
              <3>1. CASE H = v
                    BY <3>1, <1>0 DEF WRHF
              <3>2. CASE H # v
                    BY <3>2, <1>0 DEF WRHF
              <3> QED BY <3>1, <3>2
        <2>3. \A k \in 1..Len(work[H]) : work[H][k].t # "send" => work'[H][k].t # "send"
              BY <2>1
        <2> QED BY <2>0, <2>1, <2>2, <2>3, <1>0 DEF ConfBehind, WRHF
  <1>2d. \A m : \A p \in CIds : JGFl(Q, m, p)' = JGFl(Q, m, p)
        <2> SUFFICES ASSUME NEW m, NEW p \in CIds PROVE JGFl(Q, m, p)' = JGFl(Q, m, p)
            OBVIOUS
        <2>1. cells[p].vat \in Vats
              BY Basics DEF CIds, CellT
        <2> QED BY <2>1, <1>0, <1>m, <1>2s DEF WRHF, JGFl, PP, InChan, TEx, Tg, TExists, Target, FlOf,
                                         NmOf, CIds
  <1>2e. \A m, w, g : JDGate(Q, m, w, g)' = JDGate(Q, m, w, g)
        <2> SUFFICES ASSUME NEW m, NEW w, NEW g PROVE JDGate(Q, m, w, g)' = JDGate(Q, m, w, g)
            OBVIOUS
        <2>1. JDDep(Q, m, w, g)' = JDDep(Q, m, w, g) /\ JDItem(Q, m, w, g)' = JDItem(Q, m, w, g)
              BY <1>0 DEF WRHF, JDDep, JDItem, PP
        <2>2. \A w2, s2, D : TEx(w2, s2, D)' = TEx(w2, s2, D) /\ Tg(w2, s2, D)' = Tg(w2, s2, D)
              BY <1>0 DEF WRHF, TEx, Tg, TExists, Target
        <2>3. \A w2, s2, D1, D2 : SameWay(w2, s2, D1, D2)' = SameWay(w2, s2, D1, D2)
              BY <1>0, <1>m, <2>2 DEF WRHF, SameWay
        <2>4. JDChan(Q, m, w, g)' = JDChan(Q, m, w, g)
              BY <1>0, <2>2, <2>3 DEF WRHF, JDChan, PP, PD, InChan, DescOf, GiftIds, CIds
        <2> QED BY <2>1, <2>4 DEF JDGate
  \* tasks other than route tasks are unchanged
  <1>3. \A u \in Vats : \A i \in Nat :
           (i \in 1..Len(work[u]) /\ work[u][i].t # "route") => (i \in 1..Len(work'[u]) /\ work'[u][i] = work[u][i])
        BY <1>0 DEF WRHF
  <1>4. \A u \in Vats : \A i \in Nat :
           (i \in 1..Len(work'[u]) /\ work'[u][i].t # "route") => (i \in 1..Len(work[u]) /\ work'[u][i] = work[u][i])
        BY <1>0 DEF WRHF
  <1>5. \A m : \A p \in CIds : JGTask(Q, m, p) => JGTask(Q, m, p)'
        <2> SUFFICES ASSUME NEW m, NEW p \in CIds, JGTask(Q, m, p) PROVE JGTask(Q, m, p)'
            OBVIOUS
        <2> DEFINE u == cells[p].vat
        <2>0. u \in Vats /\ cells'[p].vat = u
              BY <1>0, Basics DEF CellT, CIds, WRHF
        <2>1. PICK i \in 1..Len(work[u]) : work[u][i].t = "resolve" /\ work[u][i].p = p /\ PP(Q, m, work[u][i].c)
              BY DEF JGTask
        <2>2. i \in 1..Len(work'[u]) /\ work'[u][i] = work[u][i]
              BY <2>0, <2>1, <1>3
        <2> QED BY <2>0, <2>1, <2>2 DEF JGTask
  <1>6. \A m : \A p \in CIds : JGLis(Q, m, p) => JGLis(Q, m, p)'
        <2> SUFFICES ASSUME NEW m, NEW p \in CIds, JGLis(Q, m, p) PROVE JGLis(Q, m, p)'
            OBVIOUS
        <2>1. \A v2, u, j : FulfillPast(Q, m, v2, u, j)' = FulfillPast(Q, m, v2, u, j)
              BY <1>0, <1>m DEF WRHF, FulfillPast, PP, PD, InChan, SameWay, TEx, Tg, TExists, Target,
                                CIds, DescOf, GiftIds
        <2>2. RS(p)' = RS(p) /\ cells' = cells /\ chan' = chan
              BY <1>0 DEF WRHF, RS, CIds
        <2>3. \A w \in Vats : \A i \in Nat : (i \in 1..Len(work[w]) /\ work[w][i].t \in {"mix", "notify", "conf"})
                 => (i \in 1..Len(work'[w]) /\ work'[w][i] = work[w][i])
              BY <1>3
        <2> QED BY <2>1, <2>2, <2>3, <1>1 DEF JGLis, PP
  <1>7. \A m : \A c \in CIds : JPWork(m, c) => JPWork(m, c)'
        <2> SUFFICES ASSUME NEW m, NEW c \in CIds, JPWork(m, c) PROVE JPWork(m, c)'
            OBVIOUS
        <2> DEFINE u == cells[c].vat
        <2>0. u \in Vats /\ cells'[c].vat = u
              BY <1>0, Basics DEF CellT, CIds, WRHF
        <2>1. PICK key \in WKeys(m, u) : WCell(u, key) \in CIds /\ Meet(WCell(u, key), c)
              BY DEF JPWork
        <2>2. key \in WKeys(m, u)'
              <3>0. \A mm : WKeys(mm, u)' = WKeys(mm, u)
                    <4>1. CASE u = v
                          <5>1. \A i \in 1..Len(work[v]) :
                                   /\ work'[v][i].t = work[v][i].t /\ work'[v][i].m = work[v][i].m
                                   /\ work'[v][i].q = work[v][i].q
                                BY <1>0 DEF WRHF
                          <5> QED BY <5>1, <4>1, <1>0 DEF WKeys, WRHF
                    <4>2. CASE u # v
                          BY <4>2, <2>0, <1>0 DEF WKeys, WRHF
                    <4> QED BY <4>1, <4>2
              <3> QED BY <3>0, <2>1
        <2>3. CASE u = v /\ key[1] = 1
              <3>1. WCell(u, key)' = nn /\ WCell(u, key) = TT.c
                    BY <2>3, <1>0, <2>2 DEF WCell, WRHF, WKeys
              <3>2. Meet(TT.c, c)
                    BY <3>1, <2>1
              <3>3. Meet(nn, c)
                    BY <3>2, <1>0, MeetStep DEF WRHF
              <3>4. Meet(nn, c)' /\ nn \in CIds'
                    BY <3>3, <1>m, <1>1, <1>0 DEF WRHF
              <3> QED BY <3>1, <3>4, <2>2, <2>0 DEF JPWork
        <2>4. CASE ~(u = v /\ key[1] = 1)
              <3>1. WCell(u, key)' = WCell(u, key)
                    <4>1. key[1] \in 1..Len(work[u])
                          BY <2>1 DEF WKeys
                    <4> QED BY <4>1, <2>4, <2>0, <1>0 DEF WCell, WRHF
              <3>0. PICK wc : wc = WCell(u, key)
                    OBVIOUS
              <3>2. Meet(wc, c)' /\ wc \in CIds' /\ WCell(u, key)' = wc
                    BY <3>0, <3>1, <2>1, <1>m, <1>1
              <3> QED BY <3>2, <2>2, <2>0 DEF JPWork
        <2> QED BY <2>3, <2>4
  <1>8. CASE x[1] = "past"
        <2>1. x[3] \in CIds
              BY <1>8 DEF Args
        <2> QED BY <2>1, <1>8, <1>2a, <1>2b, <1>7 DEF Just, JPast
  <1>9. CASE x[1] = "gate"
        <2>1. x[3] \in CIds
              BY <1>9 DEF Args
        <2> QED BY <2>1, <1>9, <1>2c, <1>2d, <1>5, <1>6 DEF Just, JGate
  <1>10. CASE x[1] = "dgate"
        BY <1>10, <1>2e DEF Just
  <1> QED BY <1>8, <1>9, <1>10 DEF Args

LEMMA WRH_Holds ==
  ASSUME TI, FwdOK, FwdVat, WVat, NEW v \in Vats, WRouteHop(v), NEW TT, NEW nn, WRHF(v, TT, nn),
         NEW x \in Args, Holds(x)
  PROVE  Holds(x)'
  <1>1. Args' = Args
        BY DEF WRHF, Args, CIds, GiftIds
  <1>2. \A Q \in SUBSET Args' : PreFixed(Q)' => PreFixed(Q \cap Args)
        <2> SUFFICES ASSUME NEW Q, Q \subseteq Args', PreFixed(Q)', NEW y \in Args, Just(Q \cap Args, y)
                     PROVE  y \in Q \cap Args
            BY DEF PreFixed
        <2>2. Q \cap Args = Q
              BY <1>1
        <2>3. Just(Q, y)
              BY <2>2
        <2>1. Just(Q, y)'
              BY <2>3, WRH_Just
        <2> QED BY <2>1, <2>2, <1>1 DEF PreFixed
  <1> QED BY <1>1, <1>2, Transfer

\* OrdCore is kept by a routing hop
THEOREM WRH_OrdCore ==
  ASSUME TI, FwdOK, FwdVat, WVat, OrdCore, NEW v \in Vats, WRouteHop(v)
  PROVE  OrdCore'
  <1> PICK TT, nn : WRHF(v, TT, nn)
      BY WRH_Facts
  <1>0. WRHF(v, TT, nn)
        OBVIOUS
  <1>1. Args' = Args /\ CIds' = CIds /\ GiftIds' = GiftIds /\ Sent' = Sent
        BY <1>0 DEF WRHF, Args, CIds, GiftIds, Sent
  <1>2. \A x \in Args : Holds(x) => Holds(x)'
        BY <1>0, WRH_Holds
  <1>3. \A m \in MsgIds : \A c \in CIds : Past(m, c) => Past(m, c)'
        BY <1>2, <1>1 DEF Past, Args
  <1>m. \A a, b : Meet(a, b)' = Meet(a, b)
        BY <1>0, MeetSame DEF WRHF
  <1> SUFFICES ASSUME NEW m1 \in Sent, NEW m2 \in Sent, m1 < m2, SameStream(m1, m2)
               PROVE  Ahead(m1, m2)'
      BY <1>0, <1>1 DEF OrdCore, SameStream, WRHF
  <1>4. Ahead(m1, m2) /\ m1 \in MsgIds
        <2>1. Sent \subseteq MsgIds
              <3>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
                    BY DEF TI, TypeOK, TNm
              <3> QED BY <3>1 DEF Sent, MsgIds
        <2> QED BY <2>1 DEF OrdCore
  <1>5. AhDlv(m1, m2)' /\ AhRunq(m1, m2)'
        BY <1>4, <1>0 DEF Ahead, AhDlv, AhRunq, InRunq, NmOf, WRHF
  <1>6. AhQ(m1, m2)'
        <2>1. \A p \in CIds : Gate(m1, p) => Gate(m1, p)'
              BY <1>2, <1>4 DEF Gate, Args
        <2> QED BY <2>1, <1>4, <1>0, <1>1 DEF Ahead, AhQ, WRHF
  <1>7. AhChan(m1, m2)'
        <2>1. \A w \in Vats, g \in GiftIds : DGate(m1, w, g) => DGate(m1, w, g)'
              BY <1>2, <1>4, <1>1 DEF DGate, Args
        <2>2. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
              BY TargetT, TIFacts DEF TEx, Tg, CIds
        <2>3. chan' = chan
              BY <1>0 DEF WRHF
        <2> SUFFICES ASSUME NEW pr \in Pairs, NEW i \in Nat, i \in 1..Len(chan[pr]), InChan(m2, pr, i)
                     PROVE  \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)'
                            \/ TEx(pr[2], pr[1], chan[pr][i].to)' /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))'
                            \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to)' /\ chan[pr][i].to.t = "answer"
                               /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)'
            BY <2>3 DEF AhChan, InChan
        <2>4. pr[2] \in Vats
              BY DEF Pairs
        <2>5. \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              \/ TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                 /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              BY <1>4 DEF Ahead, AhChan
        <2>6. \A w, u, D1, D2 : SameWay(w, u, D1, D2)' = SameWay(w, u, D1, D2)
              /\ TEx(w, u, D1)' = TEx(w, u, D1) /\ Tg(w, u, D1)' = Tg(w, u, D1)
              BY <1>0, <1>m DEF WRHF, SameWay, TEx, Tg, TExists, Target, CIds
        <2>7. CASE TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              <3>0. PICK tg : tg = Tg(pr[2], pr[1], chan[pr][i].to)
                    OBVIOUS
              <3>1. tg \in CIds /\ Past(m1, tg)
                    BY <3>0, <2>7, <2>2
              <3>2. Past(m1, tg)'
                    BY <3>1, <1>3, <1>4
              <3>3. PICK dd : dd = chan[pr][i].to
                    OBVIOUS
              <3>4. TEx(pr[2], pr[1], dd)' /\ Tg(pr[2], pr[1], dd)' = tg /\ chan'[pr][i].to = dd
                    BY <3>0, <3>3, <2>6, <2>7, <2>3
              <3> QED BY <3>2, <3>4, <3>3
        <2>8. CASE /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                   /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              <3>0. PICK dd : dd = chan[pr][i].to
                    OBVIOUS
              <3>1. dd.pos \in GiftIds /\ DGate(m1, pr[2], dd.pos)
                    BY <3>0, <2>8 DEF DGate
              <3>2. DGate(m1, pr[2], dd.pos)'
                    BY <3>1, <2>1, <2>4
              <3>3. ~TEx(pr[2], pr[1], dd)' /\ chan'[pr][i].to = dd
                    BY <3>0, <2>8, <2>6, <2>3
              <3> QED BY <3>0, <3>2, <3>3, <2>8
        <2>9. CASE \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              <3>1. PICK j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
                    BY <2>9
              <3>2. PICK d1, d2 : d1 = chan[pr][j].to /\ d2 = chan[pr][i].to
                    OBVIOUS
              <3>3. SameWay(pr[2], pr[1], d1, d2)' /\ chan'[pr][j].to = d1 /\ chan'[pr][i].to = d2
                    /\ InChan(m1, pr, j)'
                    BY <3>1, <3>2, <2>6, <2>3 DEF InChan
              <3> QED BY <3>1, <3>2, <3>3
        <2> QED BY <2>5, <2>7, <2>8, <2>9
  <1>8. AhWork(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW k2, k2 \in WKeys(m2, u)'
                     PROVE  \/ \E k1 \in WKeys(m1, u)' : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))'
                            \/ Past(m1, WCell(u, k2))'
            BY DEF AhWork
        <2>1. \A mm \in MsgIds : WKeys(mm, u)' = WKeys(mm, u)
              <3>1. CASE u = v
                    <4>1. \A i \in 1..Len(work[v]) :
                             /\ work'[v][i].t = work[v][i].t /\ work'[v][i].m = work[v][i].m
                             /\ work'[v][i].q = work[v][i].q
                          BY <1>0 DEF WRHF
                    <4> QED BY <4>1, <3>1, <1>0 DEF WKeys, WRHF
              <3>2. CASE u # v
                    BY <3>2, <1>0 DEF WKeys, WRHF
              <3> QED BY <3>1, <3>2
        <2>a. m2 \in MsgIds
              <3>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
                    BY DEF TI, TypeOK, TNm
              <3> QED BY <3>1 DEF Sent, MsgIds
        <2>2. k2 \in WKeys(m2, u) /\ k2[1] \in 1..Len(work[u])
              BY <2>1, <2>a DEF WKeys
        <2>3. \/ \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
              \/ Past(m1, WCell(u, k2))
              BY <2>2, <1>4 DEF Ahead, AhWork
        <2>4. \A k \in WKeys(m1, u) \cup WKeys(m2, u) :
                 \/ (u = v /\ k[1] = 1 /\ WCell(u, k) = TT.c /\ WCell(u, k)' = nn)
                 \/ WCell(u, k)' = WCell(u, k)
              BY <1>0 DEF WKeys, WCell, WRHF
        <2>6. CASE u = v /\ k2[1] = 1
              <3>1. WCell(u, k2) = TT.c /\ WCell(u, k2)' = nn /\ k2 = <<1, 0>>
                    BY <2>6, <2>2, <1>0 DEF WKeys, WCell, WRHF
              <3>2. ~\E k1 \in WKeys(m1, u) : LexLt(k1, k2)
                    BY <3>1 DEF WKeys, LexLt
              <3>3. Past(m1, TT.c)
                    BY <2>3, <3>1, <3>2
              <3>4. JPast(HSet, m1, TT.c)
                    BY <3>3, LfpUnfold DEF Past, Just
              <3>5. Past(m1, nn)
                    <4>1. CASE JPFwd(HSet, m1, TT.c)
                          BY <4>1, <1>0 DEF JPFwd, PP, HSet, Past, WRHF
                    <4>2. CASE JPWork(m1, TT.c)
                          <5>1. PICK key \in WKeys(m1, cells[TT.c].vat) :
                                   WCell(cells[TT.c].vat, key) \in CIds /\ Meet(WCell(cells[TT.c].vat, key), TT.c)
                                BY <4>2 DEF JPWork
                          <5>2. Meet(TT.c, WCell(cells[TT.c].vat, key))
                                BY <5>1, MeetSym
                          <5>3. Meet(nn, WCell(cells[TT.c].vat, key))
                                BY <5>2, <1>0, MeetStep DEF WRHF
                          <5>5. JPWork(m1, nn)
                                BY <5>1, <5>3, <1>0, MeetSym DEF JPWork, WRHF
                          <5>6. <<"past", m1, nn>> \in Args
                                BY <1>4, <1>0 DEF Args, WRHF
                          <5> QED BY <5>5, <5>6, LfpFold DEF Just, JPast, Past
                    <4> QED BY <3>4, <4>1, <4>2, <1>0 DEF JPast, JPObj, JPPend, JPRem, WRHF
              <3>6. Past(m1, nn)'
                    BY <3>5, <1>3, <1>4, <1>0 DEF WRHF
              <3> QED BY <3>6, <3>1
        <2>7. CASE ~(u = v /\ k2[1] = 1)
              <3>1. WCell(u, k2)' = WCell(u, k2)
                    BY <2>7, <2>4, <2>2
              <3>2. CASE \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
                    <4>1. PICK k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
                          BY <3>2
                    <4>2. Meet(WCell(u, k1)', WCell(u, k2))
                          <5>1. CASE u = v /\ k1[1] = 1 /\ WCell(u, k1) = TT.c /\ WCell(u, k1)' = nn
                                BY <5>1, <4>1, <1>0, MeetStep DEF WRHF
                          <5>2. CASE WCell(u, k1)' = WCell(u, k1)
                                BY <5>2, <4>1
                          <5> QED BY <5>1, <5>2, <2>4
                    <4>3. k1 \in WKeys(m1, u)' /\ Meet(WCell(u, k1), WCell(u, k2))'
                          BY <4>2, <3>1, <2>1, <1>m, <1>4
                    <4> QED BY <4>1, <4>3
              <3>3. CASE Past(m1, WCell(u, k2))
                    <4>1. WCell(u, k2) \in CIds
                          BY <3>3, HoldsArgs DEF Past, Args
                    <4> QED BY <4>1, <3>3, <3>1, <1>3, <1>4
              <3> QED BY <2>3, <3>2, <3>3
        <2> QED BY <2>6, <2>7
  <1> QED BY <1>5, <1>6, <1>7, <1>8 DEF Ahead
=============================================================================
