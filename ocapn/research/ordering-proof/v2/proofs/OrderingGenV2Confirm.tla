----------------------- MODULE OrderingGenV2Confirm -----------------------
(***************************************************************************)
(* Phase 3: OrdCore is kept by DeliverConfirm (the Shortener's            *)
(* confirmation turn, ORD-FL-4) under the replacement rule.  After the     *)
(* step the flush record is "fwd", so a gate that rested on the flush      *)
(* clause JGFl must rest on the new conf task (JGLis).  The strengthened   *)
(* JGFl (ConfBehind, see OrderingGenV2Core) makes this work: its first     *)
(* disjunct cannot hold once the confirmation is in the run queue          *)
(* (ConfOnce), and its second disjunct is what the conf task needs.        *)
(* Hypotheses (not proved here; TLC: check/OrderingGenV2Inv.tla):          *)
(* FlushNm (a part of FlushStruct), NmVat, ConfName, ConfOnce.             *)
(***************************************************************************)
EXTENDS OrderingGenV2Core

USE ConstOK

\* the parts of FlushStruct used here: a flush record of S for listener
\* <<H, r>> is named <<"fl", S, H, r>>
FlushNm == \A fl \in CIds : (NmOf(fl)[1] = "fl" /\ cells[fl].k = "flush") =>
             (cells[fl].vat = NmOf(fl)[2] /\ cells[fl].lis = <<NmOf(fl)[3], NmOf(fl)[4]>>)
\* a cell's vat is the vat of its name
NmVat == \A c \in CIds : NmOf(c)[1] # "obj" => cells[c].vat = NmOf(c)[2]
FlRes(fl) == cells[fl].lis[2]
FpOf(H, r) == {fp \in CIds : NmOf(fp) = <<"fp", H, r>>}
\* a confirmation in a run queue names the Holder's resolver for fp
ConfName == \A v \in Vats : \A i \in 1..Len(runq[v]) :
  LET it == runq[v][i] IN
  (it.k = "resolve" /\ it.res \in CIds /\ cells[it.res].for \in CIds
   /\ cells[cells[it.res].for].k = "flush") =>
    LET fl == cells[it.res].for H == cells[fl].lis[1] IN
    /\ it.res = cells[fl].rs /\ cells[fl].vat = v
    /\ it.val \in CIds /\ NmOf(it.val)[1] = "imp" /\ NmOf(it.val)[2] = v /\ NmOf(it.val)[3] = H
    /\ \A fp \in FpOf(H, FlRes(fl)) :
         /\ NmOf(it.val)[4] = cells[fp].rs /\ cells[fp].rs \in CIds
         /\ cells[cells[fp].rs].k = "res" /\ cells[cells[fp].rs].for = fp
\* once a confirmation is in S's run queue, it is nowhere else
ConfOnce == \A fl \in CIds : cells[fl].k = "flush" =>
  LET S == cells[fl].vat H == cells[fl].lis[1] IN
  (\E i \in 1..Len(runq[S]) : runq[S][i].k = "resolve" /\ runq[S][i].res = cells[fl].rs) =>
    /\ ~\E j \in 1..Len(chan[<<H, S>>]) :
          chan[<<H, S>>][j].op = "fulfill" /\ chan[<<H, S>>][j].res = cells[fl].rs
    /\ ~\E k \in 1..Len(work[H]) : work[H][k].t = "send" /\ work[H][k].to = S
          /\ work[H][k].M.op = "fulfill" /\ work[H][k].M.res = cells[fl].rs

(***************************************************************************)
(* The step, with its values as constants.                                 *)
(***************************************************************************)
DCF(v, it, f, l, tg) ==
  /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "resolve" /\ it.res \in CIds
  /\ f = cells[it.res].for /\ f \in CIds /\ it.val \in CIds /\ cells[f].k = "flush"
  /\ l = <<cells[f].lis[1], ImpPos(it.val)>> /\ tg = cells[f].tgt
  /\ Len(cells') = Len(cells)
  /\ \A c \in CIds : c # f => cells'[c] = cells[c]
  /\ cells'[f].k = "fwd" /\ cells'[f].nxt = it.val /\ cells'[f].vat = cells[f].vat
  /\ cells'[f].nm = cells[f].nm /\ cells'[f].rs = cells[f].rs
  /\ work[v] = <<>> /\ Len(work'[v]) = 1 /\ work'[v][1].t = "conf" /\ work'[v][1].l = l
  /\ work'[v][1].c = tg
  /\ \A u \in Vats : u # v => work'[u] = work[u]
  /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1 /\ Len(runq'[v]) = Len(runq[v]) - 1
  /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
  /\ \A u \in Vats : u # v => runq'[u] = runq[u]
  /\ chan' = chan /\ tbl' = tbl /\ deposits' = deposits
  /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg

LEMMA DC_Facts ==
  ASSUME TI, Rule = "replace", NEW v \in Vats, DeliverConfirm(v)
  PROVE  \E it, f, l, tg : DCF(v, it, f, l, tg)
  <1> DEFINE it == Head(runq[v]) f == cells[it.res].for old == cells[f]
             l == <<old.lis[1], ImpPos(it.val)>> N == Len(cells) n == nmsg
  <1>1. runq[v] # <<>> /\ it.k = "resolve" /\ it.res \in CIds /\ f \in CIds /\ it.val \in CIds
        /\ old.k = "flush" /\ work[v] = <<>>
        BY DEF DeliverConfirm, DlvPre, HI, Cell, CIds, Idle
  <1>2. runq[v] \in Seq(ItemT(N, n)) /\ runq \in [Vats -> Seq(ItemT(N, n))]
        /\ work \in [Vats -> Seq(TaskT(N, n))] /\ N \in Nat /\ n \in Nat
        BY Basics DEF TI, TypeOK, TRunq, TWork, TNm
  <1>3. it = runq[v][1] /\ Len(Tail(runq[v])) = Len(runq[v]) - 1
        /\ (\A i \in 1..(Len(runq[v]) - 1) : Tail(runq[v])[i] = runq[v][i + 1])
        /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1
        BY <1>1, <1>2, TailT
  <1>4. runq'[v] = Tail(runq[v]) /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        BY <1>2 DEF DeliverConfirm, Rq0
  <1>5. cells' = [cells EXCEPT ![f] = FwdOf(old, it.val)]
        BY DEF DeliverConfirm, HI
  <1>6. old \in CellT(N, n) /\ it.val \in 0..N
        BY <1>1, Basics DEF CIds
  <1>7. FwdOf(old, it.val).k = "fwd" /\ FwdOf(old, it.val).nxt = it.val
        /\ FwdOf(old, it.val).vat = old.vat /\ FwdOf(old, it.val).nm = old.nm
        /\ FwdOf(old, it.val).rs = old.rs
        BY <1>6, <1>2, FwdOfT
  <1>8. /\ Len(cells') = N /\ (\A c \in CIds : c # f => cells'[c] = cells[c])
        /\ cells'[f] = FwdOf(old, it.val)
        BY <1>5, <1>1, Basics DEF CIds, TI, TypeOK, TCells
  <1>9. work' = [work EXCEPT ![v] = <<TConf(l, old.tgt)>>]
        BY DEF DeliverConfirm, HI
  <1>10. TConf(l, old.tgt).t = "conf" /\ TConf(l, old.tgt).l = l /\ TConf(l, old.tgt).c = old.tgt
        BY DEF TConf, T0
  <1>11. Len(work'[v]) = 1 /\ work'[v][1] = TConf(l, old.tgt) /\ \A u \in Vats : u # v => work'[u] = work[u]
        BY <1>9, <1>2
  <1>12. chan' = chan /\ tbl' = tbl /\ deposits' = deposits
         /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
        BY DEF DeliverConfirm, Hist
  <1>13. /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "resolve" /\ it.res \in CIds
         /\ f = cells[it.res].for /\ f \in CIds /\ it.val \in CIds /\ cells[f].k = "flush"
        BY <1>1, <1>3
  <1>14. /\ Len(cells') = Len(cells)
         /\ \A c \in CIds : c # f => cells'[c] = cells[c]
         /\ cells'[f].k = "fwd" /\ cells'[f].nxt = it.val /\ cells'[f].vat = cells[f].vat
         /\ cells'[f].nm = cells[f].nm /\ cells'[f].rs = cells[f].rs
        <2>1. Len(cells') = Len(cells) /\ \A c \in CIds : c # f => cells'[c] = cells[c]
              BY <1>8
        <2>2. PICK fw : fw = FwdOf(old, it.val)
              OBVIOUS
        <2>4. cells'[f] = fw
              BY <2>2, <1>8
        <2>5. fw.k = "fwd" /\ fw.nxt = it.val /\ fw.vat = old.vat /\ fw.nm = old.nm /\ fw.rs = old.rs
              BY <2>2, <1>7
        <2>3. cells'[f] = fw /\ fw.k = "fwd" /\ fw.nxt = it.val /\ fw.vat = old.vat /\ fw.nm = old.nm
              /\ fw.rs = old.rs
              BY <2>4, <2>5
        <2> QED BY <2>1, <2>3
  <1>15. /\ work[v] = <<>> /\ Len(work'[v]) = 1 /\ work'[v][1].t = "conf" /\ work'[v][1].l = l
         /\ work'[v][1].c = old.tgt
         /\ \A u \in Vats : u # v => work'[u] = work[u]
        BY <1>1, <1>10, <1>11
  <1>16. /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1 /\ Len(runq'[v]) = Len(runq[v]) - 1
         /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
         /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        BY <1>3, <1>4
  <1>17. DCF(v, it, f, l, old.tgt)
        <2> USE DEF DCF
        <2> QED BY <1>12, <1>13, <1>14, <1>15, <1>16
  <1> QED BY <1>17

(***************************************************************************)
(* Chains only grow: the step resolves a cell that was not resolved.       *)
(***************************************************************************)
LEMMA DC_Chain ==
  ASSUME NEW v, NEW it, NEW f, NEW l, NEW tg, DCF(v, it, f, l, tg), NEW a, NEW x, InChain(a, x)
  PROVE  InChain(a, x)'
  <1> SUFFICES ASSUME NEW S \in SUBSET CIds', a \in S, FwdClosed(S)' PROVE x \in S
      BY DEF InChain
  <1>1. CIds' = CIds
        BY DEF DCF, CIds
  <1>2. FwdClosed(S)
        <2> SUFFICES ASSUME NEW y \in S, cells[y].k = "fwd" PROVE cells[y].nxt \in S
            BY DEF FwdClosed
        <2>1. y # f /\ y \in CIds
              BY <1>1 DEF DCF
        <2>2. cells'[y] = cells[y]
              BY <2>1 DEF DCF
        <2> QED BY <2>2 DEF FwdClosed
  <1> QED BY <1>1, <1>2 DEF InChain

LEMMA DC_Meet ==
  ASSUME NEW v, NEW it, NEW f, NEW l, NEW tg, DCF(v, it, f, l, tg), NEW a, NEW b, Meet(a, b)
  PROVE  Meet(a, b)'
  <1>1. PICK x \in CIds : InChain(a, x) /\ InChain(b, x)
        BY DEF Meet
  <1>2. InChain(a, x)' /\ InChain(b, x)' /\ x \in CIds'
        BY <1>1, DC_Chain DEF DCF, CIds
  <1> QED BY <1>2 DEF Meet

\* what reads only tables and the number of cells is unchanged
LEMMA DC_Tg ==
  ASSUME NEW v, NEW it, NEW f, NEW l, NEW tg, DCF(v, it, f, l, tg)
  PROVE  /\ \A w, u, D : TEx(w, u, D)' = TEx(w, u, D) /\ Tg(w, u, D)' = Tg(w, u, D)
         /\ CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
         /\ \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
  <1>1. \A w, u, D : TEx(w, u, D)' = TEx(w, u, D) /\ Tg(w, u, D)' = Tg(w, u, D)
        BY DEF DCF, TEx, Tg, TExists, Target
  <1>2. CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
        BY DEF DCF, CIds, Args, GiftIds
  <1>3. \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
        <2> SUFFICES ASSUME NEW w, NEW u, NEW D1, NEW D2, SameWay(w, u, D1, D2)
                     PROVE  SameWay(w, u, D1, D2)'
            OBVIOUS
        <2>1. CASE D1 = D2
              BY <2>1 DEF SameWay
        <2>2. CASE TEx(w, u, D1) /\ TEx(w, u, D2) /\ Meet(Tg(w, u, D1), Tg(w, u, D2))
              <3>1. PICK t1, t2 : t1 = Tg(w, u, D1) /\ t2 = Tg(w, u, D2)
                    OBVIOUS
              <3>2. Meet(t1, t2)'
                    BY <3>1, <2>2, DC_Meet
              <3>3. TEx(w, u, D1)' /\ TEx(w, u, D2)' /\ Tg(w, u, D1)' = t1 /\ Tg(w, u, D2)' = t2
                    BY <3>1, <2>2, <1>1
              <3> QED BY <3>2, <3>3 DEF SameWay
        <2> QED BY <2>1, <2>2 DEF SameWay
  <1> QED BY <1>1, <1>2, <1>3

(***************************************************************************)
(* The arguments that may be lost: the gates of the flush record itself.   *)
(* No clause reads them (a flush record is not pending), so they are left  *)
(* out of the transfer.                                                    *)
(***************************************************************************)
GOf(f) == {<<"gate", m, f>> : m \in MsgIds}

LEMMA TransferX ==
  ASSUME Args \subseteq Args', NEW G \in SUBSET Args,
         \A Q \in SUBSET Args' : PreFixed(Q)' => PreFixed((Q \cap Args) \cup G),
         NEW x \in Args, x \notin G, Holds(x)
  PROVE  Holds(x)'
  <1> SUFFICES ASSUME NEW Q \in SUBSET Args', PreFixed(Q)' PROVE x \in Q
      BY DEF Holds
  <1>1. PreFixed((Q \cap Args) \cup G) /\ (Q \cap Args) \cup G \in SUBSET Args
        OBVIOUS
  <1> QED BY <1>1 DEF Holds

LEMMA DC_Just ==
  ASSUME TI, FlushNm, NmVat, ConfName, ConfOnce,
         NEW v \in Vats, NEW it, NEW f, NEW l, NEW tg, DCF(v, it, f, l, tg),
         NEW Q \in SUBSET Args, NEW y \in Args, y \notin GOf(f), Just(Q \cup GOf(f), y)
  PROVE  Just(Q, y)'
  <1> DEFINE P == Q \cup GOf(f)
  <1>0. DCF(v, it, f, l, tg)
        OBVIOUS
  <1>t. /\ \A w, u, D : TEx(w, u, D)' = TEx(w, u, D) /\ Tg(w, u, D)' = Tg(w, u, D)
        /\ CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
        /\ \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
        BY <1>0, DC_Tg
  <1>pp. \A m, c : PP(P, m, c) = PP(Q, m, c)
        BY DEF PP, GOf
  <1>pd. \A m, w, g : PD(P, m, w, g) = PD(Q, m, w, g)
        BY DEF PD, GOf
  <1>pg. \A m, c : c # f => PG(P, m, c) = PG(Q, m, c)
        BY DEF PG, GOf
  <1>c. \A c \in CIds : cells[c].k \in {"fwd", "obj", "pending", "remote", "res"} => cells'[c] = cells[c]
        BY <1>0 DEF DCF
  <1>v. \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
        BY <1>0 DEF DCF
  <1>rs. \A p : RS(p)' = RS(p)
        <2> SUFFICES ASSUME NEW p PROVE RS(p)' = RS(p)
            OBVIOUS
        <2>1. \A r \in CIds : (cells'[r].k = "res" /\ cells'[r].for = p) <=> (cells[r].k = "res" /\ cells[r].for = p)
              BY <1>0 DEF DCF
        <2> QED BY <2>1, <1>t DEF RS
  \* the run queue of v loses its head, a resolve item; the others are unchanged
  <1>rq. \A u \in Vats : \A i \in 1..Len(runq[u]) : (u = v => i # 1) =>
           \E i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in 1..Len(runq[u]), u = v => i # 1
                     PROVE  \E i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
            OBVIOUS
        <2>1. CASE u = v
              <3>1. i - 1 \in 1..Len(runq'[v]) /\ runq'[v][i - 1] = runq[v][i]
                    BY <2>1, <1>0 DEF DCF
              <3> QED BY <3>1, <2>1
        <2>2. CASE u # v
              BY <2>2, <1>0 DEF DCF
        <2> QED BY <2>1, <2>2
  <1>wk. \A u \in Vats : \A i \in 1..Len(work[u]) : i \in 1..Len(work'[u]) /\ work'[u][i] = work[u][i]
        BY <1>0 DEF DCF
  <1>wv. \A c \in CIds : \A m : WKeys(m, cells[c].vat)' = WKeys(m, cells[c].vat)
         /\ \A key \in WKeys(m, cells[c].vat) : WCell(cells[c].vat, key)' = WCell(cells[c].vat, key)
        <2> SUFFICES ASSUME NEW c \in CIds, NEW m
                     PROVE  WKeys(m, cells[c].vat)' = WKeys(m, cells[c].vat)
                            /\ \A key \in WKeys(m, cells[c].vat) : WCell(cells[c].vat, key)' = WCell(cells[c].vat, key)
            OBVIOUS
        <2> DEFINE u == cells[c].vat
        <2>1. CASE u = v
              <3>1. WKeys(m, v) = {} /\ WKeys(m, v)' = {}
                    BY <1>0 DEF DCF, WKeys
              <3> QED BY <3>1, <2>1, <1>v
        <2>2. CASE u # v
              <3>0. u \in Vats
                    BY Basics DEF CIds, CellT
              <3>1. work'[u] = work[u]
                    BY <2>2, <3>0, <1>0 DEF DCF
              <3> QED BY <3>1, <1>v DEF WKeys, WCell
        <2> QED BY <2>1, <2>2
  <1>1. CASE y[1] = "past"
        <2> DEFINE m == y[2] c == y[3]
        <2>0. m \in MsgIds /\ c \in CIds /\ y = <<"past", m, c>>
              BY <1>1 DEF Args
        <2>1. JPast(P, m, c)
              BY <1>1 DEF Just
        <2>2. JPWork(m, c) => JPWork(m, c)'
              <3> SUFFICES ASSUME JPWork(m, c) PROVE JPWork(m, c)'
                  OBVIOUS
              <3>1. PICK key \in WKeys(m, cells[c].vat) :
                       WCell(cells[c].vat, key) \in CIds /\ Meet(WCell(cells[c].vat, key), c)
                    BY DEF JPWork
              <3>2. PICK wc : wc = WCell(cells[c].vat, key)
                    OBVIOUS
              <3>3. Meet(wc, c)'
                    BY <3>1, <3>2, <1>0, DC_Meet
              <3>4. key \in WKeys(m, cells[c].vat)' /\ WCell(cells[c].vat, key)' = wc
                    BY <3>1, <3>2, <2>0, <1>wv
              <3>5. cells'[c].vat = cells[c].vat
                    BY <2>0, <1>v
              <3> QED BY <3>1, <3>2, <3>3, <3>4, <3>5, <1>t DEF JPWork
        <2>3. JPFwd(P, m, c) => JPFwd(Q, m, c)'
              BY <1>c, <1>pp, <2>0 DEF JPFwd, PP
        <2>4. JPObj(m, c) => JPObj(m, c)'
              <3> SUFFICES ASSUME JPObj(m, c) PROVE JPObj(m, c)'
                  OBVIOUS
              <3> DEFINE u == cells[c].vat
              <3>0. u \in Vats /\ cells'[c] = cells[c] /\ cells[c].k = "obj"
                    BY <1>c, <2>0, Basics DEF JPObj, CIds, CellT
              <3>1. CASE \E i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                    <4>1. PICK i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                          BY <3>1
                    <4>2. u = v => i # 1
                          BY <4>1, <1>0 DEF DCF, InRunq
                    <4>3. PICK i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
                          BY <4>1, <4>2, <3>0, <1>rq
                    <4> QED BY <4>1, <4>3, <3>0 DEF JPObj, InRunq, NmOf
              <3>2. CASE dlv[m] # 0 /\ dobj[m] = NmOf(c)[2]
                    BY <3>2, <3>0, <1>0 DEF DCF, JPObj, NmOf
              <3> QED BY <3>1, <3>2 DEF JPObj
        <2>5. JPPend(P, m, c) => JPPend(Q, m, c)'
              <3> SUFFICES ASSUME JPPend(P, m, c) PROVE JPPend(Q, m, c)'
                  OBVIOUS
              <3>1. cells[c].k = "pending" /\ cells'[c] = cells[c] /\ c # f
                    BY <1>c, <2>0, <1>0 DEF JPPend, DCF
              <3> QED BY <3>1, <1>pg DEF JPPend, PG
        <2>6. JPRem(P, m, c) => JPRem(Q, m, c)'
              <3> SUFFICES ASSUME JPRem(P, m, c) PROVE JPRem(Q, m, c)'
                  OBVIOUS
              <3> DEFINE ce == cells[c] u == ce.vat
              <3>1. ce.k = "remote" /\ cells'[c] = ce
                    BY <1>c, <2>0 DEF JPRem
              <3>2. CASE \E i \in 1..Len(chan[<<u, ce.peer>>]) :
                           InChan(m, <<u, ce.peer>>, i) /\ SameWay(ce.peer, u, chan[<<u, ce.peer>>][i].to, ce.to)
                    <4>1. PICK i \in 1..Len(chan[<<u, ce.peer>>]) :
                           InChan(m, <<u, ce.peer>>, i) /\ SameWay(ce.peer, u, chan[<<u, ce.peer>>][i].to, ce.to)
                          BY <3>2
                    <4>2. PICK dd, w, pe, cto : dd = chan[<<u, ce.peer>>][i].to /\ w = u /\ pe = ce.peer
                                                 /\ cto = ce.to
                          OBVIOUS
                    <4>3. SameWay(pe, w, dd, cto)'
                          BY <4>1, <4>2, <1>t
                    <4> QED BY <4>1, <4>2, <4>3, <3>1, <1>0 DEF JPRem, InChan, DCF
              <3>3. CASE TEx(ce.peer, u, ce.to) /\ PP(P, m, Tg(ce.peer, u, ce.to))
                    BY <3>3, <3>1, <1>t, <1>pp DEF JPRem, PP
              <3>4. CASE ~TEx(ce.peer, u, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
                         /\ PD(P, m, ce.peer, ce.to.pos)
                    BY <3>4, <3>1, <1>t, <1>pd DEF JPRem, PD
              <3> QED BY <3>2, <3>3, <3>4 DEF JPRem
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6, <2>0 DEF Just, JPast
  <1>2. CASE y[1] = "gate"
        <2> DEFINE m == y[2] p == y[3]
        <2>0. m \in MsgIds /\ p \in CIds /\ y = <<"gate", m, p>> /\ p # f
              BY <1>2 DEF Args, GOf
        <2>1. JGate(P, m, p)
              BY <1>2 DEF Just
        <2>pv. cells'[p].vat = cells[p].vat /\ cells[p].vat \in Vats
              BY <2>0, <1>v, Basics DEF CIds, CellT
        <2>2. JGTask(P, m, p) => JGTask(Q, m, p)'
              <3> SUFFICES ASSUME JGTask(P, m, p) PROVE JGTask(Q, m, p)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(work[cells[p].vat]) : work[cells[p].vat][i].t = "resolve"
                       /\ work[cells[p].vat][i].p = p /\ PP(P, m, work[cells[p].vat][i].c)
                    BY DEF JGTask
              <3>2. i \in 1..Len(work'[cells[p].vat]) /\ work'[cells[p].vat][i] = work[cells[p].vat][i]
                    BY <3>1, <2>pv, <1>wk
              <3> QED BY <3>1, <3>2, <2>pv, <1>pp DEF JGTask, PP
        <2>3. JGItem(P, m, p) => JGItem(Q, m, p)'
              <3> SUFFICES ASSUME JGItem(P, m, p) PROVE JGItem(Q, m, p)'
                  OBVIOUS
              <3> DEFINE u == cells[p].vat
              <3>1. PICK i \in 1..Len(runq[u]) : runq[u][i].k = "resolve" /\ runq[u][i].res \in RS(p)
                       /\ runq[u][i].val \in CIds /\ PP(P, m, runq[u][i].val)
                    BY DEF JGItem
              <3>2. u = v => i # 1
                    <4>1. cells[runq[u][i].res].for = p
                          BY <3>1 DEF RS
                    <4> QED BY <4>1, <2>0, <1>0 DEF DCF
              <3>3. PICK i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
                    BY <3>2, <2>pv, <1>rq
              <3> QED BY <3>1, <3>3, <2>pv, <1>rs, <1>pp, <1>t DEF JGItem, PP
        <2>4. JGLis(P, m, p) => JGLis(Q, m, p)'
              <3> SUFFICES ASSUME JGLis(P, m, p) PROVE JGLis(Q, m, p)'
                  OBVIOUS
              <3> DEFINE u == cells[p].vat
              <3>1. PICK r \in RS(p) :
                     \/ \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                     \/ \E w \in Vats : \E i \in 1..Len(work[w]) :
                           \/ work[w][i].t = "mix" /\ <<u, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
                           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<u, r>> /\ PP(P, m, work[w][i].c)
                     \/ \E w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                    BY DEF JGLis
              <3>2. r \in RS(p)'
                    BY <3>1, <1>rs
              <3>3. \A w, j : FulfillPast(P, m, u, w, j) => FulfillPast(Q, m, u, w, j)'
                    <4> SUFFICES ASSUME NEW w, NEW j, FulfillPast(P, m, u, w, j)
                                 PROVE  FulfillPast(Q, m, u, w, j)'
                        OBVIOUS
                    <4> DEFINE F == chan[<<w, u>>][j] X == DescOf(F.val)
                    <4>0. chan' = chan
                          BY <1>0 DEF DCF
                    <4>1. CASE /\ F.val.t \in {"export", "answer"}
                               /\ \/ \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                  \/ TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                          <5>1. CASE \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                <6>1. PICK i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                      BY <5>1
                                <6>2. PICK dd, XX, uu, ww : dd = chan[<<w, u>>][i].to /\ XX = X /\ uu = u /\ ww = w
                                      OBVIOUS
                                <6>3. SameWay(uu, ww, dd, XX)'
                                      BY <6>1, <6>2, <1>t
                                <6> QED BY <6>1, <6>2, <6>3, <4>0, <4>1, <2>pv DEF FulfillPast, InChan, DescOf
                          <5>2. CASE TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                                BY <5>2, <4>0, <4>1, <1>t, <1>pp, <2>pv DEF FulfillPast, PP, DescOf
                          <5> QED BY <5>1, <5>2, <4>1
                    <4>2. CASE F.val.t \in {"import-object", "import-promise"} /\ F.val.pos \in CIds /\ PP(P, m, F.val.pos)
                          BY <4>2, <4>0, <1>t, <1>pp, <2>pv DEF FulfillPast, PP
                    <4>3. CASE F.val.t = "give" /\ PD(P, m, F.val.exporter, F.val.gift)
                          BY <4>3, <4>0, <1>t, <1>pd, <2>pv DEF FulfillPast, PD
                    <4>4. CASE /\ F.val.t = "answer" /\ ~TEx(u, w, X) /\ X.pos[1] = "g"
                               /\ PD(P, m, u, X.pos)
                          <5>1. PICK XX, uu, ww : XX = X /\ uu = u /\ ww = w
                                OBVIOUS
                          <5>2. ~TEx(uu, ww, XX)' /\ PD(Q, m, uu, XX.pos)'
                                BY <5>1, <4>4, <1>t, <1>pd DEF PD
                          <5> QED BY <5>1, <5>2, <4>4, <4>0, <2>pv DEF FulfillPast, DescOf
                    <4> QED BY <4>1, <4>2, <4>3, <4>4 DEF FulfillPast
              <3>4. CASE \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                    <4>1. PICK e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                          BY <3>4
                    <4>2. cells'[e2] = cells[e2]
                          BY <4>1, <1>c
                    <4> QED BY <4>1, <4>2, <3>2, <2>pv, <1>pp, <1>t DEF JGLis, PP
              <3>5. CASE \E w \in Vats : \E i \in 1..Len(work[w]) :
                           \/ work[w][i].t = "mix" /\ <<u, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
                           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<u, r>> /\ PP(P, m, work[w][i].c)
                    <4>0. PICK w \in Vats : \E i \in 1..Len(work[w]) :
                           \/ work[w][i].t = "mix" /\ <<u, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
                           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<u, r>> /\ PP(P, m, work[w][i].c)
                          BY <3>5
                    <4>1. PICK i \in 1..Len(work[w]) :
                           \/ work[w][i].t = "mix" /\ <<u, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
                           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<u, r>> /\ PP(P, m, work[w][i].c)
                          BY <4>0
                    <4>2. i \in 1..Len(work'[w]) /\ work'[w][i] = work[w][i]
                          BY <4>1, <1>wk
                    <4> QED BY <4>1, <4>2, <3>2, <2>pv, <1>pp DEF JGLis, PP
              <3>6. CASE \E w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                    <4>0. PICK w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                          BY <3>6
                    <4>1. PICK j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                          BY <4>0
                    <4>2. FulfillPast(Q, m, u, w, j)' /\ chan' = chan
                          BY <4>1, <3>3, <1>0 DEF DCF
                    <4> QED BY <4>1, <4>2, <3>2, <2>pv DEF JGLis
              <3> QED BY <3>1, <3>4, <3>5, <3>6
        <2>5. JGWd(P, m, p) => JGWd(Q, m, p)'
              BY <2>pv, <1>v, <1>pd, <1>t, <2>0 DEF JGWd, PD, NmOf
        <2>6. JGFl(P, m, p) => JGate(Q, m, p)'
              <3> SUFFICES ASSUME JGFl(P, m, p) PROVE JGate(Q, m, p)'
                  OBVIOUS
              <3> DEFINE H == cells[p].vat
              <3>1. NmOf(p)[1] = "fp"
                    BY DEF JGFl
              <3>2. PICK fl \in FlOf(p) :
                      /\ cells[fl].k = "flush"
                      /\ \/ \E i \in 1..Len(chan[<<H, NmOf(fl)[2]>>]) : InChan(m, <<H, NmOf(fl)[2]>>, i)
                               /\ TEx(NmOf(fl)[2], H, chan[<<H, NmOf(fl)[2]>>][i].to)
                               /\ Meet(Tg(NmOf(fl)[2], H, chan[<<H, NmOf(fl)[2]>>][i].to), cells[fl].tgt)
                               /\ ConfBehind(fl, H, NmOf(fl)[2], i)
                         \/ PP(P, m, cells[fl].tgt)
                    BY DEF JGFl
              <3>3. CASE fl # f
                    <4>0. PICK hh, ss : hh = cells[p].vat /\ ss = NmOf(fl)[2]
                          OBVIOUS
                    <4>a. fl \in CIds /\ cells'[fl] = cells[fl]
                          BY <3>3, <1>0 DEF DCF, FlOf
                    <4>b. fl \in FlOf(p)' /\ NmOf(p)' = NmOf(p)
                          BY <4>a, <2>0, <1>v, <1>t DEF FlOf, NmOf
                    <4>c. cells'[p].vat = hh /\ NmOf(fl)'[2] = ss /\ cells'[fl].k = "flush"
                          /\ cells'[fl].tgt = cells[fl].tgt
                          BY <4>0, <4>a, <2>pv, <3>2 DEF NmOf
                    <4>1. CASE \E i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl].tgt)
                               /\ ConfBehind(fl, hh, ss, i)
                          <5>1. PICK i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl].tgt)
                               /\ ConfBehind(fl, hh, ss, i)
                                BY <4>1
                          <5>2. PICK tt, ft, dd : tt = Tg(ss, hh, chan[<<hh, ss>>][i].to) /\ ft = cells[fl].tgt
                                   /\ dd = chan[<<hh, ss>>][i].to
                                OBVIOUS
                          <5>3. Meet(tt, ft)'
                                BY <5>1, <5>2, <1>0, DC_Meet
                          <5>4. ConfBehind(fl, hh, ss, i)'
                                <6>1. chan' = chan /\ cells'[fl].rs = cells[fl].rs
                                      BY <4>a, <1>0 DEF DCF
                                <6>2. CASE \E j \in (i + 1)..Len(chan[<<hh, ss>>]) :
                                        chan[<<hh, ss>>][j].op = "fulfill" /\ chan[<<hh, ss>>][j].res = cells[fl].rs
                                      BY <6>1, <6>2 DEF ConfBehind
                                <6>3. CASE \E k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                        /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl].rs
                                      <7>1. PICK k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                              /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl].rs
                                            BY <6>3
                                      <7>2. k \in 1..Len(work'[hh]) /\ work'[hh][k] = work[hh][k]
                                            BY <7>1, <1>wk, <2>pv, <4>0
                                      <7> QED BY <7>1, <7>2, <6>1 DEF ConfBehind
                                <6> QED BY <6>2, <6>3, <5>1 DEF ConfBehind
                          <5>5. TEx(ss, hh, dd)' /\ Tg(ss, hh, dd)' = tt /\ chan'[<<hh, ss>>] = chan[<<hh, ss>>]
                                BY <5>1, <5>2, <1>t, <1>0 DEF DCF
                          <5>6. (\E i2 \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i2)
                                   /\ TEx(ss, hh, chan[<<hh, ss>>][i2].to)
                                   /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i2].to), cells[fl].tgt)
                                   /\ ConfBehind(fl, hh, ss, i2))'
                                BY <5>1, <5>2, <5>3, <5>4, <5>5, <4>c DEF InChan
                          <5>7. JGFl(Q, m, p)'
                                BY <5>6, <4>b, <4>c, <3>1 DEF JGFl
                          <5> QED BY <5>7 DEF JGate
                    <4>2. CASE PP(P, m, cells[fl].tgt)
                          <5>1. JGFl(Q, m, p)'
                                BY <4>2, <4>b, <4>c, <3>1, <1>pp DEF JGFl, PP
                          <5> QED BY <5>1 DEF JGate
                    <4> QED BY <3>2, <4>0, <4>1, <4>2
              <3>4. CASE fl = f
                    \* the flush record is now resolved; the conf task carries the gate
                    <4>0. NmOf(f)[1] = "fl" /\ NmOf(f)[3] = NmOf(p)[2] /\ NmOf(f)[4] = NmOf(p)[3]
                          /\ cells[f].k = "flush" /\ f \in CIds
                          BY <3>4, <3>2 DEF FlOf
                    <4>1. cells[f].vat = NmOf(f)[2] /\ cells[f].lis = <<NmOf(f)[3], NmOf(f)[4]>>
                          BY <4>0 DEF FlushNm
                    <4>2. H = NmOf(p)[2]
                          BY <3>1, <2>0 DEF NmVat
                    <4>3. NmOf(p) = <<"fp", NmOf(p)[2], NmOf(p)[3]>>
                          <5>1. cells[p] \in CellT(Len(cells), nmsg)
                                BY <2>0, Basics DEF CIds
                          <5>2. NmOf(p) \in TagT(Len(cells), nmsg)
                                BY <5>1 DEF CellT, NmOf
                          <5> QED BY <5>2, <3>1 DEF TagT
                    <4>4. p \in FpOf(cells[f].lis[1], FlRes(f))
                          BY <4>0, <4>1, <4>3, <2>0 DEF FpOf, FlRes
                    <4>5. /\ it.res = cells[f].rs
                          /\ it.val \in CIds /\ NmOf(it.val)[1] = "imp"
                          /\ NmOf(it.val)[4] = cells[p].rs /\ cells[p].rs \in CIds
                          /\ cells[cells[p].rs].k = "res" /\ cells[cells[p].rs].for = p
                          <5>1. 1 \in 1..Len(runq[v]) /\ runq[v][1] = it /\ it.k = "resolve" /\ it.res \in CIds
                                /\ cells[it.res].for = f /\ f \in CIds /\ cells[f].k = "flush"
                                BY <1>0 DEF DCF
                          <5> QED BY <5>1, <4>4 DEF ConfName
                    <4>6. l = <<H, cells[p].rs>>
                          <5>1. l = <<cells[f].lis[1], ImpPos(it.val)>>
                                BY <1>0 DEF DCF
                          <5>2. cells[f].lis[1] = H
                                BY <4>0, <4>1, <4>2
                          <5>3. ImpPos(it.val) = cells[p].rs
                                BY <4>5 DEF ImpPos, NmOf
                          <5> QED BY <5>1, <5>2, <5>3
                    <4>7. PP(Q, m, tg)
                          <5>1. CASE PP(P, m, cells[fl].tgt)
                                BY <5>1, <3>4, <1>pp, <1>0 DEF DCF
                          <5>2. CASE \E i \in 1..Len(chan[<<H, NmOf(fl)[2]>>]) : InChan(m, <<H, NmOf(fl)[2]>>, i)
                                       /\ ConfBehind(fl, H, NmOf(fl)[2], i)
                                <6>1. PICK i \in 1..Len(chan[<<H, NmOf(f)[2]>>]) : ConfBehind(f, H, NmOf(f)[2], i)
                                      BY <5>2, <3>4
                                <6>2. cells[f].vat = NmOf(f)[2] /\ cells[f].lis[1] = H /\ cells[f].vat = v
                                      <7>1. cells[f].lis[1] = H
                                            BY <4>1, <4>0, <4>2
                                      <7>2. cells[f].vat = v
                                            <8>1. 1 \in 1..Len(runq[v]) /\ runq[v][1] = it /\ it.k = "resolve"
                                                  /\ it.res \in CIds /\ cells[it.res].for = f /\ f \in CIds
                                                  /\ cells[f].k = "flush"
                                                  BY <1>0 DEF DCF
                                            <8> QED BY <8>1 DEF ConfName
                                      <7> QED BY <7>1, <7>2, <4>1
                                <6>3. 1 \in 1..Len(runq[v]) /\ runq[v][1].k = "resolve" /\ runq[v][1].res = cells[f].rs
                                      BY <4>5, <1>0 DEF DCF
                                <6>4. /\ ~\E j \in 1..Len(chan[<<H, v>>]) :
                                            chan[<<H, v>>][j].op = "fulfill" /\ chan[<<H, v>>][j].res = cells[f].rs
                                      /\ ~\E k \in 1..Len(work[H]) : work[H][k].t = "send" /\ work[H][k].to = v
                                            /\ work[H][k].M.op = "fulfill" /\ work[H][k].M.res = cells[f].rs
                                      BY <6>2, <6>3, <4>0 DEF ConfOnce
                                <6> QED BY <6>1, <6>2, <6>4 DEF ConfBehind
                          <5> QED BY <5>1, <5>2, <3>2
                    <4>8. JGLis(Q, m, p)'
                          <5>1. cells[p].rs \in RS(p)'
                                BY <4>5, <1>rs DEF RS
                          <5>2. 1 \in 1..Len(work'[v]) /\ work'[v][1].t \in {"notify", "conf"}
                                /\ work'[v][1].l = <<cells'[p].vat, cells[p].rs>> /\ PP(Q, m, work'[v][1].c)
                                BY <4>6, <4>7, <2>pv, <1>0 DEF DCF
                          <5> QED BY <5>1, <5>2 DEF JGLis
                    <4> QED BY <4>8 DEF JGate
              <3> QED BY <3>3, <3>4
        <2>7. JGate(Q, m, p)'
              BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF JGate
        <2> QED BY <2>7, <2>0, <1>2 DEF Just
  <1>3. CASE y[1] = "dgate"
        <2> DEFINE m == y[2] w == y[3] g == y[4]
        <2>0. m \in MsgIds /\ w \in Vats /\ g \in GiftIds /\ y = <<"dgate", m, w, g>>
              BY <1>3 DEF Args
        <2>1. JDGate(P, m, w, g)
              BY <1>3 DEF Just
        <2>2. JDDep(P, m, w, g) => JDDep(Q, m, w, g)'
              BY <1>0, <1>pp DEF DCF, JDDep, PP
        <2>3. JDItem(P, m, w, g) => JDItem(Q, m, w, g)'
              <3> SUFFICES ASSUME JDItem(P, m, w, g) PROVE JDItem(Q, m, w, g)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(runq[w]) : runq[w][i].k = "deposit" /\ runq[w][i].gift = g
                       /\ PP(P, m, runq[w][i].cell)
                    BY DEF JDItem
              <3>2. w = v => i # 1
                    BY <3>1, <1>0 DEF DCF
              <3>3. PICK i2 \in 1..Len(runq'[w]) : runq'[w][i2] = runq[w][i]
                    BY <3>2, <2>0, <1>rq
              <3> QED BY <3>1, <3>3, <1>pp DEF JDItem, PP
        <2>4. JDChan(P, m, w, g) => JDChan(Q, m, w, g)'
              <3> SUFFICES ASSUME JDChan(P, m, w, g) PROVE JDChan(Q, m, w, g)'
                  OBVIOUS
              <3>0. chan' = chan
                    BY <1>0 DEF DCF
              <3>0a. PICK s \in Vats \ {w} : \E i \in 1..Len(chan[<<s, w>>]) :
                      LET Dp == chan[<<s, w>>][i] IN
                      /\ Dp.op = "deposit" /\ Dp.gift = g
                      /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s, w>>, j)
                               /\ SameWay(w, s, chan[<<s, w>>][j].to, DescOf(Dp.val))
                         \/ TEx(w, s, DescOf(Dp.val)) /\ PP(P, m, Tg(w, s, DescOf(Dp.val)))
                         \/ /\ ~TEx(w, s, DescOf(Dp.val)) /\ Dp.val.t = "answer" /\ Dp.val.pos[1] = "g"
                            /\ PD(P, m, w, Dp.val.pos)
                    BY DEF JDChan
              <3>1. PICK i \in 1..Len(chan[<<s, w>>]) :
                      LET Dp == chan[<<s, w>>][i] IN
                      /\ Dp.op = "deposit" /\ Dp.gift = g
                      /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s, w>>, j)
                               /\ SameWay(w, s, chan[<<s, w>>][j].to, DescOf(Dp.val))
                         \/ TEx(w, s, DescOf(Dp.val)) /\ PP(P, m, Tg(w, s, DescOf(Dp.val)))
                         \/ /\ ~TEx(w, s, DescOf(Dp.val)) /\ Dp.val.t = "answer" /\ Dp.val.pos[1] = "g"
                            /\ PD(P, m, w, Dp.val.pos)
                    BY <3>0a
              <3>2. PICK X : X = DescOf(chan[<<s, w>>][i].val)
                    OBVIOUS
              <3>3. CASE \E j \in 1..(i - 1) : InChan(m, <<s, w>>, j) /\ SameWay(w, s, chan[<<s, w>>][j].to, X)
                    <4>1. PICK j \in 1..(i - 1) : InChan(m, <<s, w>>, j) /\ SameWay(w, s, chan[<<s, w>>][j].to, X)
                          BY <3>3
                    <4>2. PICK dd : dd = chan[<<s, w>>][j].to
                          OBVIOUS
                    <4>3. SameWay(w, s, dd, X)'
                          BY <4>1, <4>2, <1>t
                    <4> QED BY <3>0, <3>1, <3>2, <4>1, <4>2, <4>3 DEF JDChan, InChan, DescOf
              <3>4. CASE TEx(w, s, X) /\ PP(P, m, Tg(w, s, X))
                    BY <3>4, <3>0, <3>1, <3>2, <1>t, <1>pp DEF JDChan, PP, DescOf
              <3>5. CASE ~TEx(w, s, X) /\ chan[<<s, w>>][i].val.t = "answer"
                         /\ chan[<<s, w>>][i].val.pos[1] = "g" /\ PD(P, m, w, chan[<<s, w>>][i].val.pos)
                    <4>1. ~TEx(w, s, X)' /\ PD(Q, m, w, chan[<<s, w>>][i].val.pos)'
                          BY <3>5, <3>0, <1>t, <1>pd DEF PD
                    <4> QED BY <4>1, <3>5, <3>0, <3>1, <3>2 DEF JDChan, DescOf
              <3> QED BY <3>1, <3>2, <3>3, <3>4, <3>5
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>0 DEF Just, JDGate
  <1> QED BY <1>1, <1>2, <1>3 DEF Args

LEMMA DC_Holds ==
  ASSUME TI, FlushNm, NmVat, ConfName, ConfOnce,
         NEW v \in Vats, NEW it, NEW f, NEW l, NEW tg, DCF(v, it, f, l, tg),
         NEW x \in Args, x \notin GOf(f), Holds(x)
  PROVE  Holds(x)'
  <1>0. Args' = Args /\ f \in CIds
        BY DC_Tg DEF DCF
  <1>1. GOf(f) \in SUBSET Args
        BY <1>0 DEF GOf, Args
  <1>2. \A Q \in SUBSET Args' : PreFixed(Q)' => PreFixed((Q \cap Args) \cup GOf(f))
        <2> SUFFICES ASSUME NEW Q \in SUBSET Args', PreFixed(Q)', NEW y \in Args,
                            Just((Q \cap Args) \cup GOf(f), y)
                     PROVE  y \in (Q \cap Args) \cup GOf(f)
            BY DEF PreFixed
        <2>1. Q \cap Args = Q /\ Q \in SUBSET Args
              BY <1>0
        <2>2. CASE y \in GOf(f)
              BY <2>2
        <2>3. CASE y \notin GOf(f)
              <3>1. Just(Q \cup GOf(f), y)
                    BY <2>1
              <3>2. Just(Q, y)'
                    BY <3>1, <2>1, <2>3, DC_Just
              <3>3. y \in Q
                    BY <3>2, <1>0 DEF PreFixed
              <3> QED BY <3>3, <2>1
        <2> QED BY <2>2, <2>3
  <1> QED BY <1>0, <1>1, <1>2, TransferX

\* OrdCore is kept by the confirmation turn (under the replacement rule)
THEOREM DC_OrdCore ==
  ASSUME TI, Rule = "replace", FlushNm, NmVat, ConfName, ConfOnce, OrdCore,
         NEW v \in Vats, DeliverConfirm(v)
  PROVE  OrdCore'
  <1> PICK it, f, l, tg : DCF(v, it, f, l, tg)
      BY DC_Facts
  <1>0. DCF(v, it, f, l, tg)
        OBVIOUS
  <1>t. /\ \A w, u, D : TEx(w, u, D)' = TEx(w, u, D) /\ Tg(w, u, D)' = Tg(w, u, D)
        /\ CIds' = CIds /\ Args' = Args /\ GiftIds' = GiftIds
        /\ \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
        BY <1>0, DC_Tg
  <1>s. Sent' = Sent /\ Sent \subseteq MsgIds
        <2>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
              BY DEF TI, TypeOK, TNm
        <2> QED BY <2>1, <1>0 DEF Sent, MsgIds, DCF
  <1>h. \A m \in MsgIds : /\ \A c \in CIds : Past(m, c) => Past(m, c)'
                           /\ \A p \in CIds : p # f => (Gate(m, p) => Gate(m, p)')
                           /\ \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
        <2> SUFFICES ASSUME NEW m \in MsgIds
                     PROVE  /\ \A c \in CIds : Past(m, c) => Past(m, c)'
                            /\ \A p \in CIds : p # f => (Gate(m, p) => Gate(m, p)')
                            /\ \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
            OBVIOUS
        <2>1. \A c \in CIds : Past(m, c) => Past(m, c)'
              <3> SUFFICES ASSUME NEW c \in CIds, Past(m, c) PROVE Past(m, c)'
                  OBVIOUS
              <3>1. <<"past", m, c>> \in Args /\ <<"past", m, c>> \notin GOf(f)
                    BY DEF Args, GOf
              <3> QED BY <3>1, <1>0, DC_Holds DEF Past
        <2>2. \A p \in CIds : p # f => (Gate(m, p) => Gate(m, p)')
              <3> SUFFICES ASSUME NEW p \in CIds, p # f, Gate(m, p) PROVE Gate(m, p)'
                  OBVIOUS
              <3>1. <<"gate", m, p>> \in Args /\ <<"gate", m, p>> \notin GOf(f)
                    BY DEF Args, GOf
              <3> QED BY <3>1, <1>0, DC_Holds DEF Gate
        <2>3. \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
              <3> SUFFICES ASSUME NEW w \in Vats, NEW g \in GiftIds, DGate(m, w, g) PROVE DGate(m, w, g)'
                  OBVIOUS
              <3>1. <<"dgate", m, w, g>> \in Args /\ <<"dgate", m, w, g>> \notin GOf(f)
                    BY DEF Args, GOf
              <3> QED BY <3>1, <1>0, <1>t, DC_Holds DEF DGate
        <2> QED BY <2>1, <2>2, <2>3
  <1> SUFFICES ASSUME NEW m1 \in Sent, NEW m2 \in Sent, m1 < m2, SameStream(m1, m2)
               PROVE  Ahead(m1, m2)'
      BY <1>s, <1>0 DEF OrdCore, SameStream, DCF
  <1>4. Ahead(m1, m2) /\ m1 \in MsgIds /\ m2 \in MsgIds
        BY <1>s DEF OrdCore
  <1>5. AhDlv(m1, m2)'
        BY <1>4, <1>0 DEF Ahead, AhDlv, DCF
  <1>6. AhRunq(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in 1..Len(runq'[u]), InRunq(m2, u, i)'
                     PROVE  \/ dlv'[m1] # 0 /\ dobj'[m1] = cells'[runq'[u][i].obj].nm[2]
                            \/ \E j \in 1..(i - 1) : InRunq(m1, u, j)' /\ runq'[u][j].obj = runq'[u][i].obj
            BY DEF AhRunq, NmOf
        <2>0. runq[u] \in Seq(ItemT(Len(cells), nmsg))
              BY DEF TI, TypeOK, TRunq
        <2>1. CASE u = v
              <3>1. i + 1 \in 1..Len(runq[v]) /\ runq'[v][i] = runq[v][i + 1] /\ i \in Nat
                    BY <2>1, <1>0 DEF DCF
              <3>2. InRunq(m2, v, i + 1)
                    BY <3>1, <2>1 DEF InRunq
              <3>3. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i + 1].obj)[2]
                    \/ \E j \in 1..(i + 1 - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                    BY <3>1, <3>2, <1>4 DEF Ahead, AhRunq
              <3>4. CASE dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i + 1].obj)[2]
                    <4>1. cells'[runq'[u][i].obj].nm = NmOf(runq[v][i + 1].obj)
                          <5>1. runq[v][i + 1].obj \in CIds
                                <6>1. runq[v][i + 1] \in ItemT(Len(cells), nmsg) /\ runq[v][i + 1].k = "app"
                                      BY <3>1, <3>2, <2>0, <2>1 DEF InRunq
                                <6>2. NO <= Len(cells)
                                      BY Basics
                                <6> QED BY <6>1, <6>2, Basics DEF ItemT, CIds
                          <5> QED BY <5>1, <3>1, <2>1, <1>0 DEF DCF, NmOf
                    <4> QED BY <3>4, <4>1, <1>0 DEF DCF
              <3>5. CASE \E j \in 1..(i + 1 - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                    <4>1. PICK j \in 1..i : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                          BY <3>5, <3>1
                    <4>2. j # 1
                          BY <4>1, <1>0 DEF DCF, InRunq
                    <4>3. j - 1 \in 1..(i - 1) /\ runq'[v][j - 1] = runq[v][j]
                          BY <4>1, <4>2, <3>1, <1>0 DEF DCF
                    <4> QED BY <4>1, <4>3, <3>1, <2>1 DEF InRunq
              <3> QED BY <3>3, <3>4, <3>5
        <2>2. CASE u # v
              <3>1. runq'[u] = runq[u]
                    BY <2>2, <1>0 DEF DCF
              <3>2. InRunq(m2, u, i) /\ i \in 1..Len(runq[u])
                    BY <3>1 DEF InRunq
              <3>3. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[u][i].obj)[2]
                    \/ \E j \in 1..(i - 1) : InRunq(m1, u, j) /\ runq[u][j].obj = runq[u][i].obj
                    BY <3>2, <1>4 DEF Ahead, AhRunq
              <3>4. cells'[runq'[u][i].obj].nm = NmOf(runq[u][i].obj)
                    <4>1. runq[u][i].obj \in CIds
                          <5>1. runq[u][i] \in ItemT(Len(cells), nmsg) /\ runq[u][i].k = "app"
                                BY <3>2, <2>0 DEF InRunq
                          <5>2. NO <= Len(cells)
                                BY Basics
                          <5> QED BY <5>1, <5>2, Basics DEF ItemT, CIds
                    <4> QED BY <4>1, <3>1, <1>0 DEF DCF, NmOf
              <3> QED BY <3>1, <3>3, <3>4, <1>0 DEF DCF, InRunq
        <2> QED BY <2>1, <2>2
  <1>7. AhWork(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW k2, k2 \in WKeys(m2, u)'
                     PROVE  \/ \E k1 \in WKeys(m1, u)' : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))'
                            \/ Past(m1, WCell(u, k2))'
            BY DEF AhWork
        <2>1. \A mm : WKeys(mm, u)' = WKeys(mm, u) /\ \A key \in WKeys(mm, u) : WCell(u, key)' = WCell(u, key)
              <3>1. CASE u = v
                    <4>1. \A mm : WKeys(mm, v) = {} /\ WKeys(mm, v)' = {}
                          BY <1>0 DEF DCF, WKeys
                    <4> QED BY <4>1, <3>1
              <3>2. CASE u # v
                    <4>1. work'[u] = work[u]
                          BY <3>2, <1>0 DEF DCF
                    <4> QED BY <4>1 DEF WKeys, WCell
              <3> QED BY <3>1, <3>2
        <2>2. k2 \in WKeys(m2, u) /\ WCell(u, k2)' = WCell(u, k2)
              BY <2>1
        <2>3. \/ \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
              \/ Past(m1, WCell(u, k2))
              BY <2>2, <1>4 DEF Ahead, AhWork
        <2>4. CASE \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
              <3>1. PICK k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
                    BY <2>4
              <3>2. PICK a, b : a = WCell(u, k1) /\ b = WCell(u, k2)
                    OBVIOUS
              <3>3. Meet(a, b)'
                    BY <3>1, <3>2, <1>0, DC_Meet
              <3>4. k1 \in WKeys(m1, u)' /\ WCell(u, k1)' = a /\ WCell(u, k2)' = b
                    BY <3>1, <3>2, <2>1, <2>2
              <3> QED BY <3>1, <3>3, <3>4
        <2>5. CASE Past(m1, WCell(u, k2))
              <3>1. PICK b : b = WCell(u, k2)
                    OBVIOUS
              <3>2. b \in CIds
                    BY <3>1, <2>5, HoldsArgs DEF Past, Args
              <3>3. Past(m1, b)'
                    BY <3>1, <3>2, <2>5, <1>h, <1>4
              <3> QED BY <3>1, <3>3, <2>2
        <2> QED BY <2>3, <2>4, <2>5
  <1>8. AhQ(m1, m2)'
        <2> SUFFICES ASSUME NEW p \in CIds', cells'[p].k = "pending", NEW i \in 1..Len(cells'[p].q),
                            cells'[p].q[i].msg = m2
                     PROVE  \/ \E j \in 1..(i - 1) : cells'[p].q[j].msg = m1
                            \/ Gate(m1, p)'
            BY DEF AhQ
        <2>1. p \in CIds /\ p # f /\ cells'[p] = cells[p]
              BY <1>0, <1>t DEF DCF
        <2>2. \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              \/ Gate(m1, p)
              BY <2>1, <1>4 DEF Ahead, AhQ
        <2>3. CASE \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              BY <2>3, <2>1
        <2>4. CASE Gate(m1, p)
              <3>1. <<"gate", m1, p>> \in Args /\ <<"gate", m1, p>> \notin GOf(f)
                    BY <2>1, <1>4 DEF Args, GOf
              <3> QED BY <3>1, <2>4, <1>0, DC_Holds DEF Gate
        <2> QED BY <2>2, <2>3, <2>4
  <1>9. AhChan(m1, m2)'
        <2>0. chan' = chan
              BY <1>0 DEF DCF
        <2>2. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
              BY TargetT, TIFacts DEF TEx, Tg, CIds
        <2> SUFFICES ASSUME NEW pr \in Pairs, NEW i \in Nat, i \in 1..Len(chan[pr]), InChan(m2, pr, i)
                     PROVE  \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)'
                            \/ TEx(pr[2], pr[1], chan[pr][i].to)' /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))'
                            \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to)' /\ chan[pr][i].to.t = "answer"
                               /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)'
            BY <2>0 DEF AhChan, InChan
        <2>4. pr[2] \in Vats
              BY DEF Pairs
        <2>5. \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              \/ TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                 /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              BY <1>4 DEF Ahead, AhChan
        <2>7. CASE TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              <3>0. PICK tg2, dd : tg2 = Tg(pr[2], pr[1], chan[pr][i].to) /\ dd = chan[pr][i].to
                    OBVIOUS
              <3>1. tg2 \in CIds /\ Past(m1, tg2)
                    BY <3>0, <2>7, <2>2
              <3>2. Past(m1, tg2)'
                    BY <3>1, <1>h, <1>4
              <3>4. TEx(pr[2], pr[1], dd)' /\ Tg(pr[2], pr[1], dd)' = tg2 /\ chan'[pr][i].to = dd
                    BY <3>0, <1>t, <2>7, <2>0
              <3> QED BY <3>2, <3>4, <3>0
        <2>8. CASE /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                   /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              <3>0. PICK dd : dd = chan[pr][i].to
                    OBVIOUS
              <3>1. dd.pos \in GiftIds /\ DGate(m1, pr[2], dd.pos)
                    BY <3>0, <2>8 DEF DGate
              <3>a. <<"dgate", m1, pr[2], dd.pos>> \in Args /\ <<"dgate", m1, pr[2], dd.pos>> \notin GOf(f)
                    BY <3>1, <2>4, <1>4 DEF Args, GOf
              <3>2. DGate(m1, pr[2], dd.pos)'
                    BY <3>1, <3>a, <1>0, <1>t, DC_Holds DEF DGate
              <3>3. ~TEx(pr[2], pr[1], dd)' /\ chan'[pr][i].to = dd
                    BY <3>0, <2>8, <1>t, <2>0
              <3> QED BY <3>0, <3>2, <3>3, <2>8
        <2>9. CASE \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              <3>1. PICK j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
                    BY <2>9
              <3>2. PICK d1, d2 : d1 = chan[pr][j].to /\ d2 = chan[pr][i].to
                    OBVIOUS
              <3>3. SameWay(pr[2], pr[1], d1, d2)' /\ chan'[pr][j].to = d1 /\ chan'[pr][i].to = d2
                    /\ InChan(m1, pr, j)'
                    BY <3>1, <3>2, <1>t, <2>0 DEF InChan
              <3> QED BY <3>1, <3>2, <3>3
        <2> QED BY <2>5, <2>7, <2>8, <2>9
  <1> QED BY <1>5, <1>6, <1>7, <1>8, <1>9 DEF Ahead
=============================================================================
