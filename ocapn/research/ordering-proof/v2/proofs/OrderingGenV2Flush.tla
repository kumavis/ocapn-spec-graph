------------------------ MODULE OrderingGenV2Flush ------------------------
(***************************************************************************)
(* Phase 3: OrdCore is kept by DeliverFlush (the Holder's flush turn,      *)
(* ORD-FL-3), under any rule (the step's only rule-dependent part, byp, is *)
(* not read by OrdCore).  The Holder's remote reference f becomes "fwd" to *)
(* the new promise fp, so every message past f must become past fp: by the *)
(* flush clause of Gate (JGFl), either because it is on H -> S ahead of    *)
(* the confirmation (which the step puts in H's work), or because it is    *)
(* past the committed target (a message past f's target at S is past each  *)
(* cell of that target's chain, and the flush record's target is one).     *)
(* Hypotheses (not proved here): FwdOK, FwdVat, FlushItem.                 *)
(***************************************************************************)
EXTENDS OrderingGenV2Lfp

USE ConstOK

\* a flush item in H's run queue names the outstanding flush record at S;
\* while H's reference f is remote, f's target at S exists and its chain
\* holds the record's committed target (TLC: FlushItem in check/)
FlushItem == \A v \in Vats : \A i \in 1..Len(runq[v]) : runq[v][i].k = "flush" =>
  LET it == runq[v][i] S == it.from r == it.res IN
  /\ S \in Vats \ {v} /\ r \in CIds /\ cells[r].for \in CIds
  /\ \E fl \in CIds :
       /\ cells[fl].k = "flush" /\ cells[fl].vat = S /\ NmOf(fl) = <<"fl", S, v, r>>
       /\ cells[fl].rs = it.confirm /\ cells[fl].lis = <<v, r>>
       /\ LET f == cells[r].for IN
          cells[f].k = "remote" =>
            /\ cells[f].vat = v /\ cells[f].peer = S /\ TEx(S, v, cells[f].to)
            /\ InChain(Tg(S, v, cells[f].to), cells[fl].tgt)
FwdVat == \A c \in CIds : cells[c].k = "fwd" => cells[cells[c].nxt].vat = cells[c].vat

(***************************************************************************)
(* The step, with its values as constants.                                 *)
(***************************************************************************)
DFF(v, it, f, S, fl) ==
  /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "flush" /\ it.res \in CIds
  /\ f = cells[it.res].for /\ f \in CIds /\ cells[f].k = "remote"
  /\ S = it.from /\ S \in Vats /\ S # v
  /\ fl \in CIds /\ cells[fl].k = "flush" /\ cells[fl].vat = S /\ NmOf(fl) = <<"fl", S, v, it.res>>
  /\ cells[fl].rs = it.confirm
  /\ cells[f].vat = v /\ cells[f].peer = S /\ TEx(S, v, cells[f].to)
  /\ InChain(Tg(S, v, cells[f].to), cells[fl].tgt)
  /\ Len(cells) \in Nat /\ Len(cells') = Len(cells) + 2
  /\ \A c \in CIds : c # f => cells'[c] = cells[c]
  /\ cells'[f].k = "fwd" /\ cells'[f].nxt = Len(cells) + 1 /\ cells'[f].vat = v
  /\ cells'[f].nm = cells[f].nm
  /\ cells'[Len(cells) + 1].k = "pending" /\ cells'[Len(cells) + 1].q = <<>>
  /\ cells'[Len(cells) + 1].vat = v /\ cells'[Len(cells) + 1].nm = <<"fp", v, it.res>>
  /\ cells'[Len(cells) + 2].k = "res" /\ cells'[Len(cells) + 2].vat = v
  /\ work[v] = <<>>
  /\ \A i \in 1..Len(work'[v]) : work'[v][i].t \in {"mix", "send"}
  /\ \A i \in 1..Len(work'[v]) : work'[v][i].t = "mix" =>
        (work'[v][i].c = Len(cells) + 1 /\ work'[v][i].q = <<>> /\ work'[v][i].ls = cells[f].ls)
  /\ cells[f].ls # {} => (1 \in 1..Len(work'[v]) /\ work'[v][1].t = "mix")
  /\ \E k \in 1..Len(work'[v]) : work'[v][k].t = "send" /\ work'[v][k].to = S
        /\ work'[v][k].M.op = "fulfill" /\ work'[v][k].M.res = it.confirm
  /\ \A u \in Vats : u # v => work'[u] = work[u]
  /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1 /\ Len(runq'[v]) = Len(runq[v]) - 1
  /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
  /\ \A u \in Vats : u # v => runq'[u] = runq[u]
  /\ chan' = chan /\ tbl' = tbl /\ deposits' = deposits
  /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg

LEMMA DF_Facts ==
  ASSUME TI, FlushItem, NEW v \in Vats, DeliverFlush(v)
  PROVE  \E it, f, S, fl : DFF(v, it, f, S, fl)
  <1> DEFINE N == Len(cells) n == nmsg it == Head(runq[v]) r == it.res f == cells[r].for fp == N + 1
             pr == [PendRec(v, <<"fp", v, r>>, {}) EXCEPT !.rs = fp + 1]
             rr == ResRec(v, <<"res", v, fp>>, fp)
             cs1 == Append(Append(cells, pr), rr)
             snd == TSend(it.from, MFulfill(it.confirm, VImp("import-object", fp + 1)))
  <1>0. CT(cells, n) /\ N \in Nat /\ n \in Nat /\ runq[v] # <<>> /\ it.k = "flush"
        /\ r \in CIds /\ f \in CIds /\ cells[f].k = "remote" /\ work[v] = <<>>
        BY TIFacts DEF DeliverFlush, DlvPre, HI, Cell, CIds, Idle
  <1>1. runq[v] \in Seq(ItemT(N, n)) /\ runq \in [Vats -> Seq(ItemT(N, n))]
        /\ work \in [Vats -> Seq(TaskT(N, n))]
        BY DEF TI, TypeOK, TRunq, TWork
  <1>2. it = runq[v][1] /\ Len(Tail(runq[v])) = Len(runq[v]) - 1
        /\ (\A i \in 1..(Len(runq[v]) - 1) : Tail(runq[v])[i] = runq[v][i + 1])
        /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1
        BY <1>0, <1>1, TailT
  <1>3. 1 \in 1..Len(runq[v]) /\ runq[v][1].k = "flush"
        BY <1>0, <1>2
  <1>4. PICK fl \in CIds :
          /\ cells[fl].k = "flush" /\ cells[fl].vat = it.from /\ NmOf(fl) = <<"fl", it.from, v, r>>
          /\ cells[fl].rs = it.confirm /\ cells[fl].lis = <<v, r>>
          /\ cells[f].k = "remote" =>
               /\ cells[f].vat = v /\ cells[f].peer = it.from /\ TEx(it.from, v, cells[f].to)
               /\ InChain(Tg(it.from, v, cells[f].to), cells[fl].tgt)
        BY <1>3, <1>2 DEF FlushItem
  <1>5. it.from \in Vats /\ it.from # v
        BY <1>3, <1>2 DEF FlushItem
  <1>6. runq'[v] = Tail(runq[v]) /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        BY <1>1 DEF DeliverFlush, Rq0
  <1>7. cells' = [cs1 EXCEPT ![f] = FwdOf(cells[f], fp)]
        BY DEF DeliverFlush, HI
  <1>8. pr.k = "pending" /\ pr.q = <<>> /\ pr.vat = v /\ pr.nm = <<"fp", v, r>>
        /\ rr.k = "res" /\ rr.vat = v
        BY DEF PendRec, ResRec, Rec
  <1>9. Len(cs1) = N + 2 /\ cs1[N + 1] = pr /\ cs1[N + 2] = rr /\ \A c \in CIds : cs1[c] = cells[c]
        BY <1>0 DEF CT, CIds
  <1>10. FwdOf(cells[f], fp).k = "fwd" /\ FwdOf(cells[f], fp).nxt = fp
         /\ FwdOf(cells[f], fp).vat = cells[f].vat /\ FwdOf(cells[f], fp).nm = cells[f].nm
        BY DEF FwdOf, Rec
  <1>11. /\ Len(cells') = N + 2
         /\ \A c \in CIds : c # f => cells'[c] = cells[c]
         /\ cells'[f] = FwdOf(cells[f], fp)
         /\ cells'[N + 1] = pr /\ cells'[N + 2] = rr
        <2>1. f \in 1..Len(cs1) /\ f # N + 1 /\ f # N + 2
              BY <1>0, <1>9 DEF CIds
        <2>2. DOMAIN cs1 = 1..(N + 2) /\ cells' = [cs1 EXCEPT ![f] = FwdOf(cells[f], fp)]
              BY <1>0, <1>7 DEF CT
        <2>3. PICK X : X = CellT(N, n) \cup {pr, rr, FwdOf(cells[f], fp)}
              OBVIOUS
        <2>7. cells \in Seq(X) /\ cs1 \in Seq(X) /\ Len(cs1) = N + 2
              BY <2>3, <1>0 DEF CT
        <2>4. Len(cells') = N + 2
              <3>1. cells' \in Seq(X) /\ DOMAIN cells' = DOMAIN cs1
                    BY <2>7, <2>2, <2>3, <2>1
              <3> QED BY <3>1, <2>7
        <2>5. \A c \in 1..(N + 2) : c # f => cells'[c] = cs1[c]
              BY <2>2
        <2>6. cells'[f] = FwdOf(cells[f], fp)
              BY <2>1, <2>2, <1>9
        <2> QED BY <2>4, <2>5, <2>6, <1>9, <2>1, <1>0 DEF CIds
  <1>12. work' = [work EXCEPT ![v] = MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>>]
        BY DEF DeliverFlush, HI
  <1>13. snd.t = "send" /\ snd.to = it.from /\ snd.M.op = "fulfill" /\ snd.M.res = it.confirm
        BY DEF TSend, T0, MFulfill, W0
  <1>14. TMix(fp, <<>>, cells[f].ls).t = "mix" /\ TMix(fp, <<>>, cells[f].ls).c = fp
         /\ TMix(fp, <<>>, cells[f].ls).q = <<>> /\ TMix(fp, <<>>, cells[f].ls).ls = cells[f].ls
        BY DEF TMix, T0
  <1>15a. PICK sq : sq = MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>>
        OBVIOUS
  <1>15. /\ \A i \in 1..Len(sq) : sq[i].t \in {"mix", "send"}
         /\ \A i \in 1..Len(sq) : sq[i].t = "mix" =>
               (sq[i].c = fp /\ sq[i].q = <<>> /\ sq[i].ls = cells[f].ls)
         /\ cells[f].ls # {} => (1 \in 1..Len(sq) /\ sq[1].t = "mix")
         /\ \E k \in 1..Len(sq) : sq[k].t = "send" /\ sq[k].to = it.from
               /\ sq[k].M.op = "fulfill" /\ sq[k].M.res = it.confirm
        <2>1. CASE cells[f].ls = {}
              <3>1. sq = <<snd>>
                    BY <2>1, <1>15a DEF MixOrNone
              <3>2. Len(sq) = 1 /\ sq[1] = snd
                    BY <3>1
              <3>3. \A i \in 1..1 : i = 1
                    OBVIOUS
              <3>4. sq[1].t = "send" /\ sq[1].to = it.from /\ sq[1].M.op = "fulfill" /\ sq[1].M.res = it.confirm
                    BY <3>2, <1>13
              <3> QED BY <3>2, <3>3, <3>4, <2>1
        <2>2. CASE cells[f].ls # {}
              <3>0. PICK tm : tm = TMix(fp, <<>>, cells[f].ls)
                    OBVIOUS
              <3>1. sq = <<tm>> \o <<snd>>
                    BY <2>2, <1>15a, <3>0 DEF MixOrNone
              <3>2. Len(sq) = 2 /\ sq[1] = TMix(fp, <<>>, cells[f].ls) /\ sq[2] = snd
                    BY <3>1, <3>0
              <3>3. \A i \in 1..2 : i = 1 \/ i = 2
                    OBVIOUS
              <3> QED BY <3>2, <3>3, <1>13, <1>14
        <2> QED BY <2>1, <2>2
  <1>16. work'[v] = sq /\ \A u \in Vats : u # v => work'[u] = work[u]
        BY <1>12, <1>1, <1>15a
  <1>17. chan' = chan /\ tbl' = tbl /\ deposits' = deposits
         /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
        BY DEF DeliverFlush, Hist
  <1>18. /\ runq[v] # <<>> /\ it = runq[v][1] /\ it.k = "flush" /\ it.res \in CIds
         /\ f = cells[it.res].for /\ f \in CIds /\ cells[f].k = "remote"
         /\ it.from = it.from /\ it.from \in Vats /\ it.from # v
         /\ fl \in CIds /\ cells[fl].k = "flush" /\ cells[fl].vat = it.from
         /\ NmOf(fl) = <<"fl", it.from, v, it.res>> /\ cells[fl].rs = it.confirm
         /\ cells[f].vat = v /\ cells[f].peer = it.from /\ TEx(it.from, v, cells[f].to)
         /\ InChain(Tg(it.from, v, cells[f].to), cells[fl].tgt)
        BY <1>0, <1>2, <1>4, <1>5
  <1>19. /\ Len(cells) \in Nat /\ Len(cells') = Len(cells) + 2
         /\ \A c \in CIds : c # f => cells'[c] = cells[c]
         /\ cells'[f].k = "fwd" /\ cells'[f].nxt = Len(cells) + 1 /\ cells'[f].vat = v
         /\ cells'[f].nm = cells[f].nm
         /\ cells'[Len(cells) + 1].k = "pending" /\ cells'[Len(cells) + 1].q = <<>>
         /\ cells'[Len(cells) + 1].vat = v /\ cells'[Len(cells) + 1].nm = <<"fp", v, it.res>>
         /\ cells'[Len(cells) + 2].k = "res" /\ cells'[Len(cells) + 2].vat = v
        BY <1>0, <1>8, <1>10, <1>11, <1>18
  <1>20. /\ work[v] = <<>>
         /\ \A i \in 1..Len(work'[v]) : work'[v][i].t \in {"mix", "send"}
         /\ \A i \in 1..Len(work'[v]) : work'[v][i].t = "mix" =>
               (work'[v][i].c = Len(cells) + 1 /\ work'[v][i].q = <<>> /\ work'[v][i].ls = cells[f].ls)
         /\ cells[f].ls # {} => (1 \in 1..Len(work'[v]) /\ work'[v][1].t = "mix")
         /\ \E k \in 1..Len(work'[v]) : work'[v][k].t = "send" /\ work'[v][k].to = it.from
               /\ work'[v][k].M.op = "fulfill" /\ work'[v][k].M.res = it.confirm
         /\ \A u \in Vats : u # v => work'[u] = work[u]
        BY <1>0, <1>15, <1>16
  <1>21. /\ Len(runq[v]) \in Nat /\ Len(runq[v]) >= 1 /\ Len(runq'[v]) = Len(runq[v]) - 1
         /\ \A i \in 1..(Len(runq[v]) - 1) : runq'[v][i] = runq[v][i + 1]
         /\ \A u \in Vats : u # v => runq'[u] = runq[u]
        BY <1>2, <1>6
  <1>22. DFF(v, it, f, it.from, fl)
        <2> USE DEF DFF
        <2> QED BY <1>17, <1>18, <1>19, <1>20, <1>21
  <1> QED BY <1>22

(***************************************************************************)
(* What the step keeps.                                                    *)
(***************************************************************************)
LEMMA DF_Basic ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl)
  PROVE  /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
         /\ Len(cells) + 1 \in CIds' /\ Len(cells) + 1 \notin CIds
         /\ \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
         /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
         /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
         /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
         /\ FwdOK' /\ FwdVat'
  <1>0. DFF(v, it, f, S, fl)
        OBVIOUS
  <1>1. CIds \subseteq CIds' /\ Len(cells) + 1 \in CIds' /\ Len(cells) + 1 \notin CIds
        /\ Len(cells) + 2 \in CIds' /\ CIds' = CIds \cup {Len(cells) + 1, Len(cells) + 2}
        BY <1>0 DEF DFF, CIds
  <1>2. Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        BY <1>1 DEF Args, GiftIds
  <1>3. \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
        BY <1>0 DEF DFF
  <1>4. \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        BY <1>0, <1>1 DEF DFF, TEx, TExists, CIds
  <1>5. \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        BY <1>0 DEF DFF, TEx, TExists
  <1>6. \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        BY <1>0 DEF DFF, Tg, Target
  <1>7. FwdOK'
        <2> SUFFICES ASSUME NEW c \in CIds', cells'[c].k = "fwd" PROVE cells'[c].nxt \in CIds'
            BY DEF FwdOK
        <2>1. CASE c \in CIds /\ c # f
              BY <2>1, <1>0, <1>1 DEF DFF, FwdOK
        <2>2. CASE c = f
              BY <2>2, <1>0, <1>1 DEF DFF
        <2>3. CASE c \notin CIds
              BY <2>3, <1>0, <1>1 DEF DFF
        <2> QED BY <2>1, <2>2, <2>3
  <1>8. FwdVat'
        <2> SUFFICES ASSUME NEW c \in CIds', cells'[c].k = "fwd" PROVE cells'[cells'[c].nxt].vat = cells'[c].vat
            BY DEF FwdVat
        <2>1. CASE c \in CIds /\ c # f
              <3>1. cells'[c] = cells[c] /\ cells[c].k = "fwd"
                    BY <2>1, <1>0 DEF DFF
              <3>2. cells[c].nxt \in CIds /\ cells[cells[c].nxt].vat = cells[c].vat
                    BY <3>1, <2>1 DEF FwdOK, FwdVat
              <3> QED BY <3>1, <3>2, <1>3
        <2>2. CASE c = f
              BY <2>2, <1>0 DEF DFF
        <2>3. CASE c \notin CIds
              BY <2>3, <1>0, <1>1 DEF DFF
        <2> QED BY <2>1, <2>2, <2>3
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7, <1>8

\* chains of cells other than the two new ones only grow
LEMMA DF_Chain ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW a, a \notin {Len(cells) + 1, Len(cells) + 2}, NEW x, InChain(a, x)
  PROVE  InChain(a, x)'
  <1> SUFFICES ASSUME NEW S0 \in SUBSET CIds', a \in S0, FwdClosed(S0)' PROVE x \in S0
      BY DEF InChain
  <1>0. a \in CIds
        BY DEF DFF, CIds
  <1>1. FwdClosed(S0 \cap CIds)
        <2> SUFFICES ASSUME NEW y \in S0 \cap CIds, cells[y].k = "fwd" PROVE cells[y].nxt \in S0 \cap CIds
            BY DEF FwdClosed
        <2>1. y # f /\ cells'[y] = cells[y]
              BY DEF DFF
        <2>2. cells[y].nxt \in S0
              BY <2>1 DEF FwdClosed
        <2>3. cells[y].nxt \in CIds
              BY DEF FwdOK
        <2> QED BY <2>2, <2>3
  <1>2. S0 \cap CIds \in SUBSET CIds /\ a \in S0 \cap CIds
        BY <1>0
  <1> QED BY <1>1, <1>2 DEF InChain

LEMMA DF_Meet ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW a, NEW b, a \notin {Len(cells) + 1, Len(cells) + 2}, b \notin {Len(cells) + 1, Len(cells) + 2},
         Meet(a, b)
  PROVE  Meet(a, b)'
  <1>1. PICK x \in CIds : InChain(a, x) /\ InChain(b, x)
        BY DEF Meet
  <1>2. InChain(a, x)' /\ InChain(b, x)' /\ x \in CIds'
        BY <1>1, DF_Chain, DF_Basic
  <1> QED BY <1>2 DEF Meet

LEMMA DF_SameWay ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW w, NEW u, NEW D1, NEW D2, SameWay(w, u, D1, D2)
  PROVE  SameWay(w, u, D1, D2)'
  <1>0. /\ \A w2, u2, D : TEx(w2, u2, D) => TEx(w2, u2, D)'
        /\ \A w2, u2, D : Tg(w2, u2, D)' = Tg(w2, u2, D)
        BY DF_Basic
  <1>1. CASE D1 = D2
        BY <1>1 DEF SameWay
  <1>2. CASE TEx(w, u, D1) /\ TEx(w, u, D2) /\ Meet(Tg(w, u, D1), Tg(w, u, D2))
        <2>1. PICK t1, t2 : t1 = Tg(w, u, D1) /\ t2 = Tg(w, u, D2)
              OBVIOUS
        <2>2. t1 \in CIds /\ t2 \in CIds
              BY <1>2, <2>1, TargetT, TIFacts DEF TEx, Tg, CIds
        <2>3. Meet(t1, t2)'
              <3>1. t1 \notin {Len(cells) + 1, Len(cells) + 2} /\ t2 \notin {Len(cells) + 1, Len(cells) + 2}
                    BY <2>2, Basics DEF CIds
              <3> QED BY <2>1, <3>1, <1>2, DF_Meet
        <2>4. TEx(w, u, D1)' /\ TEx(w, u, D2)' /\ Tg(w, u, D1)' = t1 /\ Tg(w, u, D2)' = t2
              BY <2>1, <1>2, <1>0
        <2> QED BY <2>3, <2>4 DEF SameWay
  <1> QED BY <1>1, <1>2 DEF SameWay

GOf(f) == {<<"gate", m, f>> : m \in MsgIds}

\* a cell number below the new ones (typing)
LEMMA DF_Old ==
  ASSUME TI, NEW c \in 0..Len(cells) PROVE c \notin {Len(cells) + 1, Len(cells) + 2}
  BY Basics

(***************************************************************************)
(* Clause by clause: what is justified before the step by arguments that   *)
(* hold after it is justified after it.                                    *)
(***************************************************************************)
LEMMA DF_Just ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW Hs, Hs = HSet',
         NEW y \in Args, y \notin GOf(f), \A mm : y # <<"past", mm, f>>,
         Just((Hs \cap Args) \cup GOf(f), y)
  PROVE  Just(Hs, y)'
  <1> DEFINE P == (Hs \cap Args) \cup GOf(f)
  <1>0. DFF(v, it, f, S, fl)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        /\ Len(cells) + 1 \in CIds' /\ Len(cells) + 1 \notin CIds
        /\ \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
        /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        /\ FwdOK' /\ FwdVat'
        BY <1>0, DF_Basic
  <1>pp. \A m, c : PP(P, m, c) => PP(Hs, m, c)
        BY DEF PP, GOf
  <1>pg. \A m, c : c # f => (PG(P, m, c) => PG(Hs, m, c))
        BY DEF PG, GOf
  <1>pd. \A m, w, g : PD(P, m, w, g) => PD(Hs, m, w, g)'
        BY <1>b DEF PD, GOf
  <1>tg. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
        BY TargetT, TIFacts DEF TEx, Tg, CIds
  <1>c. \A c \in CIds : c # f => cells'[c] = cells[c]
        BY <1>0 DEF DFF
  <1>rs. \A p \in CIds : \A r \in RS(p) : r \in RS(p)'
        <2> SUFFICES ASSUME NEW p \in CIds, NEW r \in RS(p) PROVE r \in RS(p)'
            OBVIOUS
        <2>1. r \in CIds /\ cells[r].k = "res" /\ cells[r].for = p /\ r # f
              BY <1>0 DEF RS, DFF
        <2> QED BY <2>1, <1>c, <1>b DEF RS
  <1>rq. \A u \in Vats : \A i \in 1..Len(runq[u]) : (u = v => i # 1) =>
           \E i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in 1..Len(runq[u]), u = v => i # 1
                     PROVE  \E i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
            OBVIOUS
        <2>1. CASE u = v
              <3>1. i - 1 \in 1..Len(runq'[v]) /\ runq'[v][i - 1] = runq[v][i]
                    BY <2>1, <1>0 DEF DFF
              <3> QED BY <3>1, <2>1
        <2>2. CASE u # v
              BY <2>2, <1>0 DEF DFF
        <2> QED BY <2>1, <2>2
  <1>wk. \A u \in Vats : \A i \in 1..Len(work[u]) : i \in 1..Len(work'[u]) /\ work'[u][i] = work[u][i]
        BY <1>0 DEF DFF
  <1>w0. \A m : WKeys(m, v) = {} /\ WKeys(m, v)' = {}
        <2> SUFFICES ASSUME NEW m PROVE WKeys(m, v) = {} /\ WKeys(m, v)' = {}
            OBVIOUS
        <2>1. \A i \in 1..Len(work'[v]) : work'[v][i].t # "route" /\ (work'[v][i].t = "mix" => work'[v][i].q = <<>>)
              BY <1>0 DEF DFF
        <2> QED BY <2>1, <1>0 DEF DFF, WKeys
  <1>wv. \A c \in CIds : \A m : WKeys(m, cells[c].vat)' = WKeys(m, cells[c].vat)
         /\ \A key \in WKeys(m, cells[c].vat) : WCell(cells[c].vat, key)' = WCell(cells[c].vat, key)
        <2> SUFFICES ASSUME NEW c \in CIds, NEW m
                     PROVE  WKeys(m, cells[c].vat)' = WKeys(m, cells[c].vat)
                            /\ \A key \in WKeys(m, cells[c].vat) : WCell(cells[c].vat, key)' = WCell(cells[c].vat, key)
            OBVIOUS
        <2>0. cells'[c].vat = cells[c].vat /\ cells[c].vat \in Vats
              BY <1>b, Basics DEF CIds, CellT
        <2>1. CASE cells[c].vat = v
              BY <2>1, <1>w0, <2>0
        <2>2. CASE cells[c].vat # v
              <3>1. work'[cells[c].vat] = work[cells[c].vat]
                    BY <2>2, <2>0, <1>0 DEF DFF
              <3> QED BY <3>1, <2>0 DEF WKeys, WCell
        <2> QED BY <2>1, <2>2
  <1>sw. \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
        BY <1>0, DF_SameWay
  <1>mt. \A a, b : a \in CIds /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
        <2> SUFFICES ASSUME NEW a \in CIds, NEW b \in 0..Len(cells), Meet(a, b) PROVE Meet(a, b)'
            OBVIOUS
        <2>1. a \notin {Len(cells) + 1, Len(cells) + 2} /\ b \notin {Len(cells) + 1, Len(cells) + 2}
              BY DF_Old DEF CIds
        <2> QED BY <2>1, <1>0, DF_Meet
  \* the argument f: a message past f is past fp after the step
  <1>pf. \A m : <<"past", m, f>> \in Hs => <<"past", m, Len(cells) + 1>> \in Hs
        <2> SUFFICES ASSUME NEW m, <<"past", m, f>> \in Hs PROVE <<"past", m, Len(cells) + 1>> \in Hs
            OBVIOUS
        <2>1. Holds(<<"past", m, f>>)'
              BY DEF HSet
        <2>2. Just(HSet, <<"past", m, f>>)'
              BY <2>1, LfpUnfoldP
        <2>3. JPast(HSet, m, f)'
              BY <2>2 DEF Just
        <2>4. cells'[f].k = "fwd" /\ cells'[f].nxt = Len(cells) + 1 /\ cells'[f].vat = v
              BY <1>0 DEF DFF
        <2>5. ~JPWork(m, f)'
              BY <2>4, <1>w0 DEF JPWork
        <2>6. JPFwd(HSet, m, f)'
              BY <2>3, <2>4, <2>5 DEF JPast, JPObj, JPPend, JPRem
        <2> QED BY <2>6, <2>4 DEF JPFwd, PP
  <1>1. CASE y[1] = "past"
        <2> DEFINE m == y[2] c == y[3]
        <2>0. m \in MsgIds /\ c \in CIds /\ y = <<"past", m, c>> /\ c # f
              BY <1>1 DEF Args
        <2>1. JPast(P, m, c)
              BY <1>1 DEF Just
        <2>v. cells'[c].vat = cells[c].vat /\ cells'[c] = cells[c]
              BY <2>0, <1>b, <1>c
        <2>2. JPWork(m, c) => JPWork(m, c)'
              <3> SUFFICES ASSUME JPWork(m, c) PROVE JPWork(m, c)'
                  OBVIOUS
              <3>1. PICK key \in WKeys(m, cells[c].vat) :
                       WCell(cells[c].vat, key) \in CIds /\ Meet(WCell(cells[c].vat, key), c)
                    BY DEF JPWork
              <3>2. PICK wc : wc = WCell(cells[c].vat, key)
                    OBVIOUS
              <3>3. Meet(wc, c)'
                    BY <3>1, <3>2, <2>0, <1>mt DEF CIds
              <3>4. key \in WKeys(m, cells[c].vat)' /\ WCell(cells[c].vat, key)' = wc
                    BY <3>1, <3>2, <2>0, <1>wv
              <3> QED BY <3>1, <3>2, <3>3, <3>4, <2>v, <1>b DEF JPWork
        <2>3. JPFwd(P, m, c) => JPFwd(Hs, m, c)'
              BY <2>v, <1>pp DEF JPFwd, PP
        <2>4. JPObj(m, c) => JPObj(m, c)'
              <3> SUFFICES ASSUME JPObj(m, c) PROVE JPObj(m, c)'
                  OBVIOUS
              <3> DEFINE u == cells[c].vat
              <3>0. u \in Vats /\ cells[c].k = "obj"
                    BY <2>0, Basics DEF JPObj, CIds, CellT
              <3>1. CASE \E i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                    <4>1. PICK i \in 1..Len(runq[u]) : InRunq(m, u, i) /\ runq[u][i].obj = c
                          BY <3>1
                    <4>2. u = v => i # 1
                          BY <4>1, <1>0 DEF DFF, InRunq
                    <4>3. PICK i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
                          BY <4>1, <4>2, <3>0, <1>rq
                    <4> QED BY <4>1, <4>3, <3>0, <2>v DEF JPObj, InRunq, NmOf
              <3>2. CASE dlv[m] # 0 /\ dobj[m] = NmOf(c)[2]
                    BY <3>2, <3>0, <2>v, <1>0 DEF DFF, JPObj, NmOf
              <3> QED BY <3>1, <3>2 DEF JPObj
        <2>5. JPPend(P, m, c) => JPPend(Hs, m, c)'
              BY <2>v, <2>0, <1>pg DEF JPPend, PG
        <2>6. JPRem(P, m, c) => JPRem(Hs, m, c)'
              <3> SUFFICES ASSUME JPRem(P, m, c) PROVE JPRem(Hs, m, c)'
                  OBVIOUS
              <3> DEFINE ce == cells[c] u == ce.vat
              <3>1. ce.k = "remote"
                    BY DEF JPRem
              <3>2. CASE \E i \in 1..Len(chan[<<u, ce.peer>>]) :
                           InChan(m, <<u, ce.peer>>, i) /\ SameWay(ce.peer, u, chan[<<u, ce.peer>>][i].to, ce.to)
                    <4>1. PICK i \in 1..Len(chan[<<u, ce.peer>>]) :
                           InChan(m, <<u, ce.peer>>, i) /\ SameWay(ce.peer, u, chan[<<u, ce.peer>>][i].to, ce.to)
                          BY <3>2
                    <4>2. PICK dd, w, pe, cto : dd = chan[<<u, ce.peer>>][i].to /\ w = u /\ pe = ce.peer
                                                 /\ cto = ce.to
                          OBVIOUS
                    <4>3. SameWay(pe, w, dd, cto)'
                          BY <4>1, <4>2, <1>sw
                    <4> QED BY <4>1, <4>2, <4>3, <3>1, <2>v, <1>0 DEF JPRem, InChan, DFF
              <3>3. CASE TEx(ce.peer, u, ce.to) /\ PP(P, m, Tg(ce.peer, u, ce.to))
                    <4>1. PICK pe, w, cto : pe = ce.peer /\ w = u /\ cto = ce.to
                          OBVIOUS
                    <4>2. TEx(pe, w, cto)' /\ Tg(pe, w, cto)' = Tg(pe, w, cto) /\ PP(Hs, m, Tg(pe, w, cto))
                          BY <4>1, <3>3, <1>b, <1>pp
                    <4> QED BY <4>1, <4>2, <3>1, <2>v DEF JPRem, PP
              <3>4. CASE ~TEx(ce.peer, u, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
                         /\ PD(P, m, ce.peer, ce.to.pos)
                    <4>1. PICK pe, w, cto : pe = ce.peer /\ w = u /\ cto = ce.to
                          OBVIOUS
                    <4>2. ~TEx(pe, w, cto)' /\ PD(Hs, m, pe, cto.pos)'
                          BY <4>1, <3>4, <1>b, <1>pd
                    <4> QED BY <4>1, <4>2, <3>4, <3>1, <2>v DEF JPRem
              <3> QED BY <3>2, <3>3, <3>4 DEF JPRem
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6, <2>0 DEF Just, JPast
  <1>2. CASE y[1] = "gate"
        <2> DEFINE m == y[2] p == y[3]
        <2>0. m \in MsgIds /\ p \in CIds /\ y = <<"gate", m, p>> /\ p # f
              BY <1>2 DEF Args, GOf
        <2>1. JGate(P, m, p)
              BY <1>2 DEF Just
        <2>pv. cells'[p].vat = cells[p].vat /\ cells[p].vat \in Vats /\ cells'[p].nm = cells[p].nm
              BY <2>0, <1>b, Basics DEF CIds, CellT
        <2>2. JGTask(P, m, p) => JGTask(Hs, m, p)'
              <3> SUFFICES ASSUME JGTask(P, m, p) PROVE JGTask(Hs, m, p)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(work[cells[p].vat]) : work[cells[p].vat][i].t = "resolve"
                       /\ work[cells[p].vat][i].p = p /\ PP(P, m, work[cells[p].vat][i].c)
                    BY DEF JGTask
              <3>2. i \in 1..Len(work'[cells[p].vat]) /\ work'[cells[p].vat][i] = work[cells[p].vat][i]
                    BY <3>1, <2>pv, <1>wk
              <3> QED BY <3>1, <3>2, <2>pv, <1>pp DEF JGTask, PP
        <2>3. JGItem(P, m, p) => JGItem(Hs, m, p)'
              <3> SUFFICES ASSUME JGItem(P, m, p) PROVE JGItem(Hs, m, p)'
                  OBVIOUS
              <3> DEFINE u == cells[p].vat
              <3>1. PICK i \in 1..Len(runq[u]) : runq[u][i].k = "resolve" /\ runq[u][i].res \in RS(p)
                       /\ runq[u][i].val \in CIds /\ PP(P, m, runq[u][i].val)
                    BY DEF JGItem
              <3>2. u = v => i # 1
                    BY <3>1, <1>0 DEF DFF
              <3>3. PICK i2 \in 1..Len(runq'[u]) : runq'[u][i2] = runq[u][i]
                    BY <3>2, <2>pv, <1>rq
              <3>4. runq[u][i].res \in RS(p)' /\ runq[u][i].val \in CIds'
                    BY <3>1, <1>rs, <1>b, <2>0
              <3> QED BY <3>1, <3>3, <3>4, <2>pv, <1>pp DEF JGItem, PP
        <2>4. JGLis(P, m, p) => JGLis(Hs, m, p)'
              <3> SUFFICES ASSUME JGLis(P, m, p) PROVE JGLis(Hs, m, p)'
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
                    BY <3>1, <1>rs, <2>0
              <3>3. \A w, j : FulfillPast(P, m, u, w, j) => FulfillPast(Hs, m, u, w, j)'
                    <4> SUFFICES ASSUME NEW w, NEW j, FulfillPast(P, m, u, w, j)
                                 PROVE  FulfillPast(Hs, m, u, w, j)'
                        OBVIOUS
                    <4> DEFINE F == chan[<<w, u>>][j] X == DescOf(F.val)
                    <4>0. chan' = chan
                          BY <1>0 DEF DFF
                    <4>1. CASE /\ F.val.t \in {"export", "answer"}
                               /\ \/ \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                  \/ TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                          <5>1. CASE \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                <6>1. PICK i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                      BY <5>1
                                <6>2. PICK dd, XX, uu, ww : dd = chan[<<w, u>>][i].to /\ XX = X /\ uu = u /\ ww = w
                                      OBVIOUS
                                <6>3. SameWay(uu, ww, dd, XX)'
                                      BY <6>1, <6>2, <1>sw
                                <6> QED BY <6>1, <6>2, <6>3, <4>0, <4>1, <2>pv DEF FulfillPast, InChan, DescOf
                          <5>2. CASE TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                                <6>1. PICK XX, uu, ww : XX = X /\ uu = u /\ ww = w
                                      OBVIOUS
                                <6>2. TEx(uu, ww, XX)' /\ Tg(uu, ww, XX)' = Tg(uu, ww, XX) /\ PP(Hs, m, Tg(uu, ww, XX))
                                      BY <6>1, <5>2, <1>b, <1>pp
                                <6> QED BY <6>1, <6>2, <4>0, <4>1, <2>pv DEF FulfillPast, PP, DescOf
                          <5> QED BY <5>1, <5>2, <4>1
                    <4>2. CASE F.val.t \in {"import-object", "import-promise"} /\ F.val.pos \in CIds /\ PP(P, m, F.val.pos)
                          BY <4>2, <4>0, <1>b, <1>pp, <2>pv DEF FulfillPast, PP
                    <4>3. CASE F.val.t = "give" /\ PD(P, m, F.val.exporter, F.val.gift)
                          BY <4>3, <4>0, <1>pd, <2>pv DEF FulfillPast
                    <4>4. CASE /\ F.val.t = "answer" /\ ~TEx(u, w, X) /\ X.pos[1] = "g"
                               /\ PD(P, m, u, X.pos)
                          <5>1. PICK XX, uu, ww : XX = X /\ uu = u /\ ww = w
                                OBVIOUS
                          <5>2. ~TEx(uu, ww, XX)' /\ PD(Hs, m, uu, XX.pos)'
                                BY <5>1, <4>4, <1>b, <1>pd DEF DescOf
                          <5> QED BY <5>1, <5>2, <4>4, <4>0, <2>pv DEF FulfillPast, DescOf
                    <4> QED BY <4>1, <4>2, <4>3, <4>4 DEF FulfillPast
              <3>4. CASE \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                    <4>1. PICK e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                          BY <3>4
                    <4>2. CASE e2 # f
                          <5>1. cells'[e2] = cells[e2] /\ e2 \in CIds'
                                BY <4>1, <4>2, <1>c, <1>b
                          <5> QED BY <4>1, <5>1, <3>2, <2>pv, <1>pp DEF JGLis, PP
                    <4>3. CASE e2 = f
                          \* the listener moves to the mix task on fp
                          <5>1. <<"past", m, f>> \in Hs
                                BY <4>1, <4>3, <1>pp DEF PP
                          <5>2. <<"past", m, Len(cells) + 1>> \in Hs
                                BY <5>1, <1>pf
                          <5>3. cells[f].ls # {} /\ <<u, r>> \in cells[f].ls
                                BY <4>1, <4>3
                          <5>4. 1 \in 1..Len(work'[v]) /\ work'[v][1].t = "mix" /\ work'[v][1].c = Len(cells) + 1
                                /\ work'[v][1].ls = cells[f].ls
                                BY <5>3, <1>0 DEF DFF
                          <5> QED BY <5>2, <5>3, <5>4, <3>2, <2>pv DEF JGLis, PP
                    <4> QED BY <4>2, <4>3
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
                    <4>2. FulfillPast(Hs, m, u, w, j)' /\ chan' = chan
                          BY <4>1, <3>3, <1>0 DEF DFF
                    <4> QED BY <4>1, <4>2, <3>2, <2>pv DEF JGLis
              <3> QED BY <3>1, <3>4, <3>5, <3>6
        <2>5. JGWd(P, m, p) => JGWd(Hs, m, p)'
              BY <2>pv, <1>pd, <2>0 DEF JGWd, NmOf
        <2>6. JGFl(P, m, p) => JGFl(Hs, m, p)'
              <3> SUFFICES ASSUME JGFl(P, m, p) PROVE JGFl(Hs, m, p)'
                  OBVIOUS
              <3>1. NmOf(p)[1] = "fp"
                    BY DEF JGFl
              <3>0. PICK hh : hh = cells[p].vat
                    OBVIOUS
              <3>2. PICK fl2 \in FlOf(p) :
                      /\ cells[fl2].k = "flush"
                      /\ \/ \E i \in 1..Len(chan[<<hh, NmOf(fl2)[2]>>]) : InChan(m, <<hh, NmOf(fl2)[2]>>, i)
                               /\ TEx(NmOf(fl2)[2], hh, chan[<<hh, NmOf(fl2)[2]>>][i].to)
                               /\ Meet(Tg(NmOf(fl2)[2], hh, chan[<<hh, NmOf(fl2)[2]>>][i].to), cells[fl2].tgt)
                               /\ ConfBehind(fl2, hh, NmOf(fl2)[2], i)
                         \/ PP(P, m, cells[fl2].tgt)
                    BY <3>0 DEF JGFl
              <3>3. PICK ss : ss = NmOf(fl2)[2]
                    OBVIOUS
              <3>a. fl2 \in CIds /\ fl2 # f /\ cells'[fl2] = cells[fl2]
                    BY <3>2, <1>0, <1>c DEF DFF, FlOf
              <3>b. fl2 \in FlOf(p)' /\ NmOf(p)' = NmOf(p)
                    BY <3>a, <3>2, <2>0, <1>b, <2>pv DEF FlOf, NmOf
              <3>c. cells'[p].vat = hh /\ NmOf(fl2)'[2] = ss /\ cells'[fl2].k = "flush"
                    /\ cells'[fl2].tgt = cells[fl2].tgt /\ cells[fl2].tgt \in 0..Len(cells)
                    BY <3>0, <3>3, <3>a, <2>pv, <3>2, Basics DEF NmOf, CIds, CellT
              <3>4. CASE \E i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl2].tgt)
                               /\ ConfBehind(fl2, hh, ss, i)
                    <4>1. PICK i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl2].tgt)
                               /\ ConfBehind(fl2, hh, ss, i)
                          BY <3>4
                    <4>2. PICK tt, ft, dd : tt = Tg(ss, hh, chan[<<hh, ss>>][i].to) /\ ft = cells[fl2].tgt
                             /\ dd = chan[<<hh, ss>>][i].to
                          OBVIOUS
                    <4>3. Meet(tt, ft)'
                          <5>1. tt \in CIds
                                BY <4>1, <4>2, <1>tg
                          <5> QED BY <5>1, <4>1, <4>2, <3>c, <1>mt
                    <4>4. ConfBehind(fl2, hh, ss, i)'
                          <5>1. chan' = chan /\ cells'[fl2].rs = cells[fl2].rs
                                BY <3>a, <1>0 DEF DFF
                          <5>2. CASE \E j \in (i + 1)..Len(chan[<<hh, ss>>]) :
                                  chan[<<hh, ss>>][j].op = "fulfill" /\ chan[<<hh, ss>>][j].res = cells[fl2].rs
                                BY <5>1, <5>2 DEF ConfBehind
                          <5>3. CASE \E k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                  /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl2].rs
                                <6>1. PICK k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                        /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl2].rs
                                      BY <5>3
                                <6>2. k \in 1..Len(work'[hh]) /\ work'[hh][k] = work[hh][k]
                                      BY <6>1, <1>wk, <2>pv, <3>0
                                <6> QED BY <6>1, <6>2, <5>1 DEF ConfBehind
                          <5> QED BY <5>2, <5>3, <4>1 DEF ConfBehind
                    <4>5. TEx(ss, hh, dd)' /\ Tg(ss, hh, dd)' = tt /\ chan'[<<hh, ss>>] = chan[<<hh, ss>>]
                          BY <4>1, <4>2, <1>b, <1>0 DEF DFF
                    <4>6. (\E i2 \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i2)
                             /\ TEx(ss, hh, chan[<<hh, ss>>][i2].to)
                             /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i2].to), cells[fl2].tgt)
                             /\ ConfBehind(fl2, hh, ss, i2))'
                          BY <4>1, <4>2, <4>3, <4>4, <4>5, <3>c DEF InChan
                    <4> QED BY <4>6, <3>b, <3>c, <3>1 DEF JGFl
              <3>5. CASE PP(P, m, cells[fl2].tgt)
                    BY <3>5, <3>b, <3>c, <3>1, <1>pp DEF JGFl, PP
              <3> QED BY <3>2, <3>3, <3>4, <3>5
        <2>7. JGate(Hs, m, p)'
              BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF JGate
        <2> QED BY <2>7, <2>0, <1>2 DEF Just
  <1>3. CASE y[1] = "dgate"
        <2> DEFINE m == y[2] w == y[3] g == y[4]
        <2>0. m \in MsgIds /\ w \in Vats /\ g \in GiftIds /\ y = <<"dgate", m, w, g>>
              BY <1>3 DEF Args
        <2>1. JDGate(P, m, w, g)
              BY <1>3 DEF Just
        <2>2. JDDep(P, m, w, g) => JDDep(Hs, m, w, g)'
              BY <1>0, <1>pp DEF DFF, JDDep, PP
        <2>3. JDItem(P, m, w, g) => JDItem(Hs, m, w, g)'
              <3> SUFFICES ASSUME JDItem(P, m, w, g) PROVE JDItem(Hs, m, w, g)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(runq[w]) : runq[w][i].k = "deposit" /\ runq[w][i].gift = g
                       /\ PP(P, m, runq[w][i].cell)
                    BY DEF JDItem
              <3>2. w = v => i # 1
                    BY <3>1, <1>0 DEF DFF
              <3>3. PICK i2 \in 1..Len(runq'[w]) : runq'[w][i2] = runq[w][i]
                    BY <3>2, <2>0, <1>rq
              <3> QED BY <3>1, <3>3, <1>pp DEF JDItem, PP
        <2>4. JDChan(P, m, w, g) => JDChan(Hs, m, w, g)'
              <3> SUFFICES ASSUME JDChan(P, m, w, g) PROVE JDChan(Hs, m, w, g)'
                  OBVIOUS
              <3>0. chan' = chan
                    BY <1>0 DEF DFF
              <3>0a. PICK s2 \in Vats \ {w} : \E i \in 1..Len(chan[<<s2, w>>]) :
                      LET Dp == chan[<<s2, w>>][i] IN
                      /\ Dp.op = "deposit" /\ Dp.gift = g
                      /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s2, w>>, j)
                               /\ SameWay(w, s2, chan[<<s2, w>>][j].to, DescOf(Dp.val))
                         \/ TEx(w, s2, DescOf(Dp.val)) /\ PP(P, m, Tg(w, s2, DescOf(Dp.val)))
                         \/ /\ ~TEx(w, s2, DescOf(Dp.val)) /\ Dp.val.t = "answer" /\ Dp.val.pos[1] = "g"
                            /\ PD(P, m, w, Dp.val.pos)
                    BY DEF JDChan
              <3>1. PICK i \in 1..Len(chan[<<s2, w>>]) :
                      LET Dp == chan[<<s2, w>>][i] IN
                      /\ Dp.op = "deposit" /\ Dp.gift = g
                      /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s2, w>>, j)
                               /\ SameWay(w, s2, chan[<<s2, w>>][j].to, DescOf(Dp.val))
                         \/ TEx(w, s2, DescOf(Dp.val)) /\ PP(P, m, Tg(w, s2, DescOf(Dp.val)))
                         \/ /\ ~TEx(w, s2, DescOf(Dp.val)) /\ Dp.val.t = "answer" /\ Dp.val.pos[1] = "g"
                            /\ PD(P, m, w, Dp.val.pos)
                    BY <3>0a
              <3>2. PICK X : X = DescOf(chan[<<s2, w>>][i].val)
                    OBVIOUS
              <3>3. CASE \E j \in 1..(i - 1) : InChan(m, <<s2, w>>, j) /\ SameWay(w, s2, chan[<<s2, w>>][j].to, X)
                    <4>1. PICK j \in 1..(i - 1) : InChan(m, <<s2, w>>, j) /\ SameWay(w, s2, chan[<<s2, w>>][j].to, X)
                          BY <3>3
                    <4>2. PICK dd : dd = chan[<<s2, w>>][j].to
                          OBVIOUS
                    <4>3. SameWay(w, s2, dd, X)'
                          BY <4>1, <4>2, <1>sw
                    <4> QED BY <3>0, <3>1, <3>2, <4>1, <4>2, <4>3, <2>0, <1>b DEF JDChan, InChan, DescOf
              <3>4. CASE TEx(w, s2, X) /\ PP(P, m, Tg(w, s2, X))
                    <4>1. TEx(w, s2, X)' /\ Tg(w, s2, X)' = Tg(w, s2, X) /\ PP(Hs, m, Tg(w, s2, X))
                          BY <3>4, <1>b, <1>pp
                    <4> QED BY <4>1, <3>0, <3>1, <3>2, <2>0, <1>b DEF JDChan, PP, DescOf
              <3>5. CASE ~TEx(w, s2, X) /\ chan[<<s2, w>>][i].val.t = "answer"
                         /\ chan[<<s2, w>>][i].val.pos[1] = "g" /\ PD(P, m, w, chan[<<s2, w>>][i].val.pos)
                    <4>0. X.t = "answer"
                          BY <3>5, <3>2 DEF DescOf
                    <4>a. PICK gp : gp = chan[<<s2, w>>][i].val.pos
                          OBVIOUS
                    <4>1. ~TEx(w, s2, X)' /\ PD(Hs, m, w, gp)'
                          BY <3>5, <4>0, <4>a, <1>b, <1>pd
                    <4> QED BY <4>1, <4>a, <3>5, <3>0, <3>1, <3>2, <2>0 DEF JDChan, DescOf
              <3> QED BY <3>1, <3>2, <3>3, <3>4, <3>5
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>0 DEF Just, JDGate
  <1> QED BY <1>1, <1>2, <1>3 DEF Args

\* the special argument: a message past f before is past f after
LEMMA DF_PastF ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW Hs, Hs = HSet', NEW m \in MsgIds, JPRem((Hs \cap Args) \cup GOf(f), m, f)
  PROVE  <<"past", m, f>> \in Hs
  <1> DEFINE P == (Hs \cap Args) \cup GOf(f)
  <1>0. DFF(v, it, f, S, fl)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        /\ Len(cells) + 1 \in CIds' /\ Len(cells) + 1 \notin CIds
        /\ \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
        /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        /\ FwdOK' /\ FwdVat'
        BY <1>0, DF_Basic
  <1>p. PICK fp, tgt, D, T0 : fp = Len(cells) + 1 /\ tgt = cells[fl].tgt /\ D = cells[f].to
                              /\ T0 = Tg(S, v, D)
        OBVIOUS
  <1>f. /\ cells[f].vat = v /\ cells[f].peer = S /\ cells[f].k = "remote" /\ TEx(S, v, D)
        /\ InChain(T0, tgt) /\ T0 \in CIds /\ tgt \in CIds /\ f \in CIds
        /\ fl \in CIds /\ cells[fl].k = "flush" /\ fl # f /\ cells'[fl] = cells[fl]
        /\ NmOf(fl) = <<"fl", S, v, it.res>> /\ cells[fl].rs = it.confirm
        <2>1. cells[f].vat = v /\ cells[f].peer = S /\ cells[f].k = "remote" /\ TEx(S, v, D)
              /\ InChain(T0, tgt) /\ f \in CIds /\ fl \in CIds /\ cells[fl].k = "flush"
              /\ NmOf(fl) = <<"fl", S, v, it.res>> /\ cells[fl].rs = it.confirm
              BY <1>0, <1>p DEF DFF
        <2>2. T0 \in CIds
              BY <2>1, <1>p, TargetT, TIFacts DEF TEx, Tg, CIds
        <2>3. tgt \in CIds
              BY <2>1, <2>2, ChainIn
        <2>4. fl # f /\ cells'[fl] = cells[fl]
              BY <2>1, <1>0 DEF DFF
        <2> QED BY <2>1, <2>2, <2>3, <2>4
  <1>fp. /\ fp \in CIds' /\ cells'[fp].k = "pending" /\ cells'[fp].vat = v
         /\ NmOf(fp)' = <<"fp", v, it.res>>
         /\ cells'[f].k = "fwd" /\ cells'[f].nxt = fp
        BY <1>0, <1>p, <1>b DEF DFF, NmOf
  <1>fl. fl \in FlOf(fp)' /\ NmOf(fl)'[2] = S /\ cells'[fl].k = "flush" /\ cells'[fl].tgt = tgt
         /\ cells'[fl].rs = it.confirm
        BY <1>f, <1>fp, <1>p, <1>b DEF FlOf, NmOf
  \* from the flush clause for fp to the argument f
  <1>1. ASSUME JGFl(Hs, m, fp)' PROVE <<"past", m, f>> \in Hs
        <2>1. <<"gate", m, fp>> \in Args' /\ <<"past", m, fp>> \in Args' /\ <<"past", m, f>> \in Args'
              BY <1>fp, <1>f, <1>b DEF Args
        <2>2. JGFl(HSet, m, fp)'
              BY <1>1
        <2>3. Holds(<<"gate", m, fp>>)'
              <3>1. Just(HSet, <<"gate", m, fp>>)'
                    BY <2>2 DEF Just, JGate
              <3> QED BY <3>1, <2>1, LfpFoldP
        <2>4. Holds(<<"past", m, fp>>)'
              <3>1. JPPend(HSet, m, fp)'
                    BY <2>3, <2>1, <1>fp DEF JPPend, PG, HSet
              <3>2. Just(HSet, <<"past", m, fp>>)'
                    BY <3>1 DEF Just, JPast
              <3> QED BY <3>2, <2>1, LfpFoldP
        <2>5. Holds(<<"past", m, f>>)'
              <3>1. JPFwd(HSet, m, f)'
                    BY <2>4, <2>1, <1>fp DEF JPFwd, PP, HSet
              <3>2. Just(HSet, <<"past", m, f>>)'
                    BY <3>1 DEF Just, JPast
              <3> QED BY <3>2, <2>1, LfpFoldP
        <2> QED BY <2>5, <2>1 DEF HSet
  <1>2. CASE \E i \in 1..Len(chan[<<v, S>>]) :
               InChan(m, <<v, S>>, i) /\ SameWay(S, v, chan[<<v, S>>][i].to, D)
        <2>1. PICK i \in 1..Len(chan[<<v, S>>]) : InChan(m, <<v, S>>, i) /\ SameWay(S, v, chan[<<v, S>>][i].to, D)
              BY <1>2
        <2>2. PICK d, td : d = chan[<<v, S>>][i].to /\ td = Tg(S, v, d)
              OBVIOUS
        <2>3. TEx(S, v, d) /\ Meet(td, tgt) /\ td \in CIds
              <3>1. CASE d = D
                    <4>1. InChain(tgt, tgt)
                          BY <1>f, ChainRefl
                    <4> QED BY <3>1, <2>2, <1>p, <1>f, <4>1 DEF Meet
              <3>2. CASE TEx(S, v, d) /\ TEx(S, v, D) /\ Meet(td, T0)
                    <4>1. td \in CIds
                          BY <3>2, <2>2, TargetT, TIFacts DEF TEx, Tg, CIds
                    <4> QED BY <3>2, <4>1, <1>f, MeetChain
              <3> QED BY <2>1, <2>2, <3>1, <3>2, <1>p DEF SameWay
        <2>4. Meet(td, tgt)' /\ TEx(S, v, d)' /\ Tg(S, v, d)' = td
              <3>1. td \notin {Len(cells) + 1, Len(cells) + 2} /\ tgt \notin {Len(cells) + 1, Len(cells) + 2}
                    BY <2>3, <1>f, Basics DEF CIds
              <3> QED BY <3>1, <2>3, <2>2, <1>0, <1>b, DF_Meet
        <2>5. ConfBehind(fl, v, S, i)'
              <3>1. \E k \in 1..Len(work'[v]) : work'[v][k].t = "send" /\ work'[v][k].to = S
                       /\ work'[v][k].M.op = "fulfill" /\ work'[v][k].M.res = it.confirm
                    BY <1>0 DEF DFF
              <3> QED BY <3>1, <1>fl DEF ConfBehind
        <2>6. chan' = chan
              BY <1>0 DEF DFF
        <2>7. (\E i2 \in 1..Len(chan[<<v, S>>]) : InChan(m, <<v, S>>, i2)
                 /\ TEx(S, v, chan[<<v, S>>][i2].to)
                 /\ Meet(Tg(S, v, chan[<<v, S>>][i2].to), cells[fl].tgt)
                 /\ ConfBehind(fl, v, S, i2))'
              BY <2>1, <2>2, <2>4, <2>5, <2>6, <1>fl DEF InChan
        <2>8. JGFl(Hs, m, fp)'
              BY <2>7, <1>fl, <1>fp DEF JGFl
        <2> QED BY <2>8, <1>1
  <1>3. CASE TEx(S, v, D) /\ PP(P, m, T0)
        <2>1. <<"past", m, T0>> \in Hs
              BY <1>3 DEF PP, GOf
        <2>2. Holds(<<"past", m, T0>>)'
              BY <2>1 DEF HSet
        <2>3. InChain(T0, tgt)' /\ (T0 \in CIds)'
              <3>1. T0 \notin {Len(cells) + 1, Len(cells) + 2}
                    BY <1>f, Basics DEF CIds
              <3> QED BY <3>1, <1>f, <1>0, <1>b, DF_Chain
        <2>4. Holds(<<"past", m, tgt>>)'
              BY <2>2, <2>3, <1>b, PastChainP
        <2>5. <<"past", m, tgt>> \in Hs
              <3>1. <<"past", m, tgt>> \in Args'
                    BY <1>f, <1>b DEF Args
              <3> QED BY <2>4, <3>1 DEF HSet
        <2>6. JGFl(Hs, m, fp)'
              BY <2>5, <1>fl, <1>fp DEF JGFl, PP
        <2> QED BY <2>6, <1>1
  <1>4. CASE ~TEx(S, v, D)
        BY <1>4, <1>f
  <1> QED BY <1>2, <1>3, <1>4, <1>f, <1>p DEF JPRem

LEMMA DF_Holds ==
  ASSUME TI, FwdOK, FwdVat, NEW v \in Vats, NEW it, NEW f, NEW S, NEW fl, DFF(v, it, f, S, fl),
         NEW x \in Args, x \notin GOf(f), Holds(x)
  PROVE  Holds(x)'
  <1>0. PICK Hs : Hs = HSet'
        OBVIOUS
  <1>b. Args \subseteq Args' /\ f \in CIds
        BY DF_Basic DEF DFF
  <1>1. (Hs \cap Args) \cup GOf(f) \in SUBSET Args
        BY <1>b DEF GOf, Args
  <1>2. PreFixed((Hs \cap Args) \cup GOf(f))
        <2> SUFFICES ASSUME NEW y \in Args, Just((Hs \cap Args) \cup GOf(f), y)
                     PROVE  y \in (Hs \cap Args) \cup GOf(f)
            BY DEF PreFixed
        <2>1. CASE y \in GOf(f)
              BY <2>1
        <2>2. CASE \E mm : y = <<"past", mm, f>>
              <3>1. PICK mm : y = <<"past", mm, f>>
                    BY <2>2
              <3>2. mm \in MsgIds
                    BY <3>1 DEF Args
              <3>3. JPast((Hs \cap Args) \cup GOf(f), mm, f)
                    BY <3>1 DEF Just
              <3>4. ~JPWork(mm, f) /\ cells[f].k = "remote"
                    <4>1. cells[f].vat = v /\ work[v] = <<>> /\ cells[f].k = "remote"
                          BY DEF DFF
                    <4> QED BY <4>1 DEF JPWork, WKeys
              <3>5. JPRem((Hs \cap Args) \cup GOf(f), mm, f)
                    BY <3>3, <3>4 DEF JPast, JPFwd, JPObj, JPPend
              <3> QED BY <3>1, <3>2, <3>5, <1>0, DF_PastF
        <2>3. CASE y \notin GOf(f) /\ ~\E mm : y = <<"past", mm, f>>
              <3>1. Just(Hs, y)'
                    BY <2>3, <1>0, DF_Just
              <3>2. Just(HSet, y)'
                    BY <3>1, <1>0
              <3>3. Holds(y)'
                    BY <3>2, <1>b, LfpFoldP
              <3> QED BY <3>3, <1>0, <1>b DEF HSet
        <2> QED BY <2>1, <2>2, <2>3
  <1>3. x \in (Hs \cap Args) \cup GOf(f)
        BY <1>1, <1>2 DEF Holds
  <1> QED BY <1>3, <1>0, <1>b DEF HSet

\* OrdCore is kept by the Holder's flush turn
THEOREM DF_OrdCore ==
  ASSUME TI, FwdOK, FwdVat, FlushItem, OrdCore, NEW v \in Vats, DeliverFlush(v)
  PROVE  OrdCore'
  <1> PICK it, f, S, fl : DFF(v, it, f, S, fl)
      BY DF_Facts
  <1>0. DFF(v, it, f, S, fl)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        /\ Len(cells) + 1 \in CIds' /\ Len(cells) + 1 \notin CIds
        /\ \A c \in CIds : cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
        /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        BY <1>0, DF_Basic
  <1>s. Sent' = Sent /\ Sent \subseteq MsgIds
        <2>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
              BY DEF TI, TypeOK, TNm
        <2> QED BY <2>1, <1>0 DEF Sent, MsgIds, DFF
  <1>tg. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
        BY TargetT, TIFacts DEF TEx, Tg, CIds
  <1> SUFFICES ASSUME NEW m1 \in Sent, NEW m2 \in Sent, m1 < m2, SameStream(m1, m2)
               PROVE  Ahead(m1, m2)'
      BY <1>s, <1>0 DEF OrdCore, SameStream, DFF
  <1>4. Ahead(m1, m2) /\ m1 \in MsgIds /\ m2 \in MsgIds
        BY <1>s DEF OrdCore
  <1>5. AhDlv(m1, m2)'
        BY <1>4, <1>0 DEF Ahead, AhDlv, DFF
  <1>6. AhRunq(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in 1..Len(runq'[u]), InRunq(m2, u, i)'
                     PROVE  \/ dlv'[m1] # 0 /\ dobj'[m1] = cells'[runq'[u][i].obj].nm[2]
                            \/ \E j \in 1..(i - 1) : InRunq(m1, u, j)' /\ runq'[u][j].obj = runq'[u][i].obj
            BY DEF AhRunq, NmOf
        <2>0. runq[u] \in Seq(ItemT(Len(cells), nmsg))
              BY DEF TI, TypeOK, TRunq
        <2>1. CASE u = v
              <3>1. i + 1 \in 1..Len(runq[v]) /\ runq'[v][i] = runq[v][i + 1] /\ i \in Nat
                    BY <2>1, <1>0 DEF DFF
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
                                <6> QED BY <6>1, Basics DEF ItemT, CIds
                          <5> QED BY <5>1, <3>1, <2>1, <1>b DEF NmOf
                    <4> QED BY <3>4, <4>1, <1>0 DEF DFF
              <3>5. CASE \E j \in 1..(i + 1 - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                    <4>1. PICK j \in 1..i : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i + 1].obj
                          BY <3>5, <3>1
                    <4>2. j # 1
                          BY <4>1, <1>0 DEF DFF, InRunq
                    <4>3. j - 1 \in 1..(i - 1) /\ runq'[v][j - 1] = runq[v][j]
                          BY <4>1, <4>2, <3>1, <1>0 DEF DFF
                    <4> QED BY <4>1, <4>3, <3>1, <2>1 DEF InRunq
              <3> QED BY <3>3, <3>4, <3>5
        <2>2. CASE u # v
              <3>1. runq'[u] = runq[u]
                    BY <2>2, <1>0 DEF DFF
              <3>2. InRunq(m2, u, i) /\ i \in 1..Len(runq[u])
                    BY <3>1 DEF InRunq
              <3>3. \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[u][i].obj)[2]
                    \/ \E j \in 1..(i - 1) : InRunq(m1, u, j) /\ runq[u][j].obj = runq[u][i].obj
                    BY <3>2, <1>4 DEF Ahead, AhRunq
              <3>4. cells'[runq'[u][i].obj].nm = NmOf(runq[u][i].obj)
                    <4>1. runq[u][i].obj \in CIds
                          <5>1. runq[u][i] \in ItemT(Len(cells), nmsg) /\ runq[u][i].k = "app"
                                BY <3>2, <2>0 DEF InRunq
                          <5> QED BY <5>1, Basics DEF ItemT, CIds
                    <4> QED BY <4>1, <3>1, <1>b DEF NmOf
              <3> QED BY <3>1, <3>3, <3>4, <1>0 DEF DFF, InRunq
        <2> QED BY <2>1, <2>2
  <1>7. AhWork(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW k2, k2 \in WKeys(m2, u)'
                     PROVE  \/ \E k1 \in WKeys(m1, u)' : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))'
                            \/ Past(m1, WCell(u, k2))'
            BY DEF AhWork
        <2>1. \A mm : WKeys(mm, u)' = WKeys(mm, u) /\ \A key \in WKeys(mm, u) : WCell(u, key)' = WCell(u, key)
              <3>1. CASE u = v
                    <4>0. \A i \in 1..Len(work'[v]) : work'[v][i].t # "route" /\ (work'[v][i].t = "mix" => work'[v][i].q = <<>>)
                          BY <1>0 DEF DFF
                    <4>1. \A mm : WKeys(mm, v) = {} /\ WKeys(mm, v)' = {}
                          BY <4>0, <1>0 DEF DFF, WKeys
                    <4> QED BY <4>1, <3>1
              <3>2. CASE u # v
                    <4>1. work'[u] = work[u]
                          BY <3>2, <1>0 DEF DFF
                    <4> QED BY <4>1 DEF WKeys, WCell
              <3> QED BY <3>1, <3>2
        <2>2. k2 \in WKeys(m2, u) /\ WCell(u, k2)' = WCell(u, k2)
              BY <2>1
        <2>t. \A key \in WKeys(m1, u) \cup WKeys(m2, u) : WCell(u, key) \in 0..Len(cells)
              <3>1. work[u] \in Seq(TaskT(Len(cells), nmsg))
                    BY DEF TI, TypeOK, TWork
              <3> QED BY <3>1 DEF WKeys, WCell, TaskT, TaskR
        <2>3. \/ \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
              \/ Past(m1, WCell(u, k2))
              BY <2>2, <1>4 DEF Ahead, AhWork
        <2>4. CASE \E k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
              <3>1. PICK k1 \in WKeys(m1, u) : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))
                    BY <2>4
              <3>2. PICK a, b : a = WCell(u, k1) /\ b = WCell(u, k2)
                    OBVIOUS
              <3>3. Meet(a, b)'
                    <4>1. a \notin {Len(cells) + 1, Len(cells) + 2} /\ b \notin {Len(cells) + 1, Len(cells) + 2}
                          BY <3>1, <3>2, <2>2, <2>t, DF_Old
                    <4> QED BY <4>1, <3>1, <3>2, <1>0, DF_Meet
              <3>4. k1 \in WKeys(m1, u)' /\ WCell(u, k1)' = a /\ WCell(u, k2)' = b
                    BY <3>1, <3>2, <2>1, <2>2
              <3> QED BY <3>1, <3>3, <3>4
        <2>5. CASE Past(m1, WCell(u, k2))
              <3>1. PICK b : b = WCell(u, k2)
                    OBVIOUS
              <3>2. <<"past", m1, b>> \in Args /\ <<"past", m1, b>> \notin GOf(f)
                    BY <3>1, <2>5, HoldsArgs DEF Past, GOf
              <3>3. Past(m1, b)'
                    BY <3>1, <3>2, <2>5, <1>0, DF_Holds DEF Past
              <3> QED BY <3>1, <3>3, <2>2
        <2> QED BY <2>3, <2>4, <2>5
  <1>8. AhQ(m1, m2)'
        <2> SUFFICES ASSUME NEW p \in CIds', cells'[p].k = "pending", NEW i \in 1..Len(cells'[p].q),
                            cells'[p].q[i].msg = m2
                     PROVE  \/ \E j \in 1..(i - 1) : cells'[p].q[j].msg = m1
                            \/ Gate(m1, p)'
            BY DEF AhQ
        <2>1. p \in CIds /\ p # f /\ cells'[p] = cells[p]
              <3>0. Len(cells) \in Nat /\ Len(cells') = Len(cells) + 2 /\ p \in 1..(Len(cells) + 2)
                    BY <1>0 DEF DFF, CIds
              <3>1. p # Len(cells) + 1
                    <4>1. cells'[Len(cells) + 1].q = <<>>
                          BY <1>0 DEF DFF
                    <4> QED BY <4>1
              <3>2. p # Len(cells) + 2
                    BY <1>0 DEF DFF
              <3>3. p \in CIds
                    BY <3>0, <3>1, <3>2 DEF CIds
              <3>4. p # f
                    BY <1>0 DEF DFF
              <3> QED BY <3>3, <3>4, <1>0 DEF DFF
        <2>2. \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              \/ Gate(m1, p)
              BY <2>1, <1>4 DEF Ahead, AhQ
        <2>3. CASE \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              BY <2>3, <2>1
        <2>4. CASE Gate(m1, p)
              <3>1. <<"gate", m1, p>> \in Args /\ <<"gate", m1, p>> \notin GOf(f)
                    BY <2>1, <1>4 DEF Args, GOf
              <3> QED BY <3>1, <2>4, <1>0, DF_Holds DEF Gate
        <2> QED BY <2>2, <2>3, <2>4
  <1>9. AhChan(m1, m2)'
        <2>0. chan' = chan
              BY <1>0 DEF DFF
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
                    BY <3>0, <2>7, <1>tg
              <3>2. Past(m1, tg2)'
                    <4>1. <<"past", m1, tg2>> \in Args /\ <<"past", m1, tg2>> \notin GOf(f)
                          BY <3>1, <1>4 DEF Args, GOf
                    <4> QED BY <4>1, <3>1, <1>0, DF_Holds DEF Past
              <3>4. TEx(pr[2], pr[1], dd)' /\ Tg(pr[2], pr[1], dd)' = tg2 /\ chan'[pr][i].to = dd
                    BY <3>0, <1>b, <2>7, <2>0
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
                    BY <3>1, <3>a, <1>0, <1>b, DF_Holds DEF DGate
              <3>3. ~TEx(pr[2], pr[1], dd)' /\ chan'[pr][i].to = dd
                    BY <3>0, <2>8, <1>b, <2>0
              <3> QED BY <3>0, <3>2, <3>3, <2>8
        <2>9. CASE \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              <3>1. PICK j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
                    BY <2>9
              <3>2. PICK d1, d2 : d1 = chan[pr][j].to /\ d2 = chan[pr][i].to
                    OBVIOUS
              <3>3. SameWay(pr[2], pr[1], d1, d2)' /\ chan'[pr][j].to = d1 /\ chan'[pr][i].to = d2
                    /\ InChan(m1, pr, j)'
                    BY <3>1, <3>2, <1>0, <2>0, DF_SameWay DEF InChan
              <3> QED BY <3>1, <3>2, <3>3
        <2> QED BY <2>5, <2>7, <2>8, <2>9
  <1> QED BY <1>5, <1>6, <1>7, <1>8, <1>9 DEF Ahead
=============================================================================
