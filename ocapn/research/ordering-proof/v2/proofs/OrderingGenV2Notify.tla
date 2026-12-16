------------------------ MODULE OrderingGenV2Notify ------------------------
(***************************************************************************)
(* Phase 3: OrdCore is kept by WNotifyRemote (a notification reaching a    *)
(* remote reference) under the replacement rule.  A notify task either     *)
(* starts a flush (ORD-FL-1) or waits as a listener of the remote cell; a  *)
(* confirmation task hands the reference off to the Holder (ORD-RES-3/4).  *)
(* The task leaves the work stack, so a gate that rested on it must rest   *)
(* on what replaces it: the listener (C), the hand-off fulfill (A1) or the *)
(* deposit and its give (A2).  For a flush (B) the task served a remote    *)
(* reference, whose gate no clause reads.                                  *)
(* Hypotheses (not proved here; TLC: check/OrderingGenV2Inv.tla): FwdOK,   *)
(* ConfAlone, NVat, PeerOK, LisKind.                                       *)
(***************************************************************************)
EXTENDS OrderingGenV2Lfp

USE ConstOK

ConfAlone == \A v \in Vats : \A i \in 1..Len(work[v]) : work[v][i].t = "conf" => Len(work[v]) = 1
NVat == \A v \in Vats : \A i \in 1..Len(work[v]) :
          work[v][i].t \in {"notify", "conf"} =>
            (work[v][i].c \in CIds /\ cells[work[v][i].c].vat = v /\ work[v][i].l[1] \in Vats)
PeerOK == \A c \in CIds : cells[c].k = "remote" =>
            (cells[c].peer \in Vats /\ cells[c].peer # cells[c].vat /\ cells[c].to.t \in {"export", "answer"})
\* a cell's vat is the vat of its name; a flush record is not for its own vat
NmVat == \A c \in CIds : NmOf(c)[1] # "obj" => cells[c].vat = NmOf(c)[2]
FlDiff == \A fl \in CIds : NmOf(fl)[1] = "fl" => NmOf(fl)[2] # NmOf(fl)[3]
LisKind == \A v \in Vats : \A i \in 1..Len(work[v]) :
  (work[v][i].t = "notify" /\ work[v][i].l[1] # v /\ work[v][i].l[2] \in CIds) =>
     (cells[work[v][i].l[2]].k = "res" /\ cells[work[v][i].l[2]].for \in CIds
      /\ cells[cells[work[v][i].l[2]].for].k \in {"remote", "fwd"})

(***************************************************************************)
(* The step: what all its branches share, and what each adds.              *)
(***************************************************************************)
WNW(v, T) ==
  /\ work[v] # <<>> /\ T = work[v][1] /\ T.t \in {"notify", "conf"} /\ T.c \in CIds
  /\ cells[T.c].k = "remote" /\ cells[T.c].vat = v /\ T.l[1] \in Vats /\ T.l[1] # v
  /\ cells[T.c].peer \in Vats /\ cells[T.c].peer # v /\ cells[T.c].to.t \in {"export", "answer"}
  /\ (T.t = "notify" /\ T.l[2] \in CIds) => (cells[T.l[2]].for \in CIds /\ cells[cells[T.l[2]].for].k # "pending")
  /\ Len(work[v]) \in Nat /\ Len(work'[v]) = Len(work[v]) - 1
  /\ (\A i \in 1..(Len(work[v]) - 1) : work'[v][i] = work[v][i + 1])
  /\ \A u \in Vats : u # v => work'[u] = work[u]
  /\ runq' = runq /\ tbl' = tbl /\ deposits' = deposits
  /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
\* an old cell keeps all that the justification reads but its listeners, which grow
KeepCell(c, e) ==
  /\ cells'[c].k = cells[c].k /\ cells'[c].nxt = cells[c].nxt
  /\ cells'[c].vat = cells[c].vat /\ cells'[c].nm = cells[c].nm
  /\ cells'[c].peer = cells[c].peer /\ cells'[c].to = cells[c].to
  /\ cells'[c].q = cells[c].q /\ cells'[c].for = cells[c].for
  /\ cells'[c].tgt = cells[c].tgt /\ (c # e => cells'[c].rs = cells[c].rs)
  /\ cells[c].ls \subseteq cells'[c].ls
WNCe(v, T) ==
  /\ Len(cells) \in Nat /\ Len(cells') \in Nat /\ Len(cells) <= Len(cells')
  /\ \A c \in CIds : KeepCell(c, T.c)
  /\ \A c \in (Len(cells) + 1)..Len(cells') : cells'[c].k \in {"flush", "res"}
WNCh ==
  \A pr \in Pairs : /\ Len(chan[pr]) \in Nat /\ Len(chan[pr]) <= Len(chan'[pr]) /\ Len(chan'[pr]) \in Nat
                   /\ (\A i \in 1..Len(chan[pr]) : chan'[pr][i] = chan[pr][i])
                   /\ (\A i \in (Len(chan[pr]) + 1)..Len(chan'[pr]) : chan'[pr][i].op # "deliver")
WNC(v, T) == WNW(v, T) /\ WNCe(v, T) /\ WNCh

\* the hand-off to the Holder of a reference to the Holder itself
WNA1(v, T) ==
  LET u == T.l[1] ce == cells[T.c] IN
  /\ T.t = "conf" /\ ce.peer = u
  /\ Len(chan'[<<v, u>>]) = Len(chan[<<v, u>>]) + 1
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].op = "fulfill"
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].res = T.l[2]
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].val.t = ce.to.t
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].val.pos = ce.to.pos
  /\ ce.to.t \in {"export", "answer"}
\* the hand-off of a reference to a third vat: a deposit there, a give to the Holder
WNA2(v, T) ==
  LET u == T.l[1] ce == cells[T.c] w2 == ce.peer IN
  /\ T.t = "conf" /\ w2 # u
  /\ Len(chan'[<<v, w2>>]) = Len(chan[<<v, w2>>]) + 1
  /\ chan'[<<v, w2>>][Len(chan'[<<v, w2>>])].op = "deposit"
  /\ chan'[<<v, w2>>][Len(chan'[<<v, w2>>])].gift = <<"g", T.l[2]>>
  /\ chan'[<<v, w2>>][Len(chan'[<<v, w2>>])].val.t = ce.to.t
  /\ chan'[<<v, w2>>][Len(chan'[<<v, w2>>])].val.pos = ce.to.pos
  /\ Len(chan'[<<v, u>>]) = Len(chan[<<v, u>>]) + 1
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].op = "fulfill"
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].res = T.l[2]
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].val.t = "give"
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].val.gift = <<"g", T.l[2]>>
  /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])].val.exporter = w2
\* a flush: the task served a reference that is not a pending promise
WNB(v, T) ==
  /\ T.t = "notify" /\ T.l[2] \in CIds => cells[cells[T.l[2]].for].k # "pending"
  /\ T.t = "notify"
\* a listener added to the remote cell
WNC2(v, T) ==
  /\ T.t = "notify" /\ T.l \in cells'[T.c].ls

(***************************************************************************)
(* Facts about appending to a session, and about the step.                 *)
(***************************************************************************)
LEMMA SndF ==
  ASSUME NEW X, NEW ch \in [Pairs -> Seq(X)], NEW a, NEW b, <<a, b>> \in Pairs, NEW M
  PROVE  LET ch2 == Snd(ch, a, b, M) IN
         /\ ch2 \in [Pairs -> Seq(X \cup {M})]
         /\ Len(ch2[<<a, b>>]) = Len(ch[<<a, b>>]) + 1 /\ ch2[<<a, b>>][Len(ch2[<<a, b>>])] = M
         /\ \A pr \in Pairs : /\ Len(ch[pr]) <= Len(ch2[pr])
                              /\ (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
                              /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i] = M)
                              /\ pr # <<a, b>> => ch2[pr] = ch[pr]
  <1>1. ch[<<a, b>>] \in Seq(X)
        OBVIOUS
  <1>0. Seq(X) \subseteq Seq(X \cup {M})
        BY SeqMono
  <1>2. Append(ch[<<a, b>>], M) \in Seq(X \cup {M})
        BY <1>1, <1>0
  <1>3. \A pr \in Pairs : ch[pr] \in Seq(X \cup {M})
        BY <1>0
  <1> QED BY <1>1, <1>2, <1>3 DEF Snd

\* appending to one session keeps WNCh
LEMMA SndCh ==
  ASSUME NEW X, NEW ch \in [Pairs -> Seq(X)], NEW a, NEW b, <<a, b>> \in Pairs, NEW M, M.op # "deliver",
         NEW ch2, ch2 = Snd(ch, a, b, M)
  PROVE  \A pr \in Pairs : /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch2[pr]) /\ Len(ch2[pr]) \in Nat
                           /\ (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
                           /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver")
  <1>1. ch2 \in [Pairs -> Seq(X \cup {M})]
        BY SndF
  <1> QED BY <1>1, SndF

\* composing two append-only changes of the sessions
LEMMA Compose ==
  ASSUME NEW ch, NEW ch1, NEW ch2,
         \A pr \in Pairs : /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch1[pr])
                          /\ (\A i \in 1..Len(ch[pr]) : ch1[pr][i] = ch[pr][i])
                          /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch1[pr]) : ch1[pr][i].op # "deliver"),
         \A pr \in Pairs : /\ Len(ch1[pr]) \in Nat /\ Len(ch1[pr]) <= Len(ch2[pr])
                          /\ (\A i \in 1..Len(ch1[pr]) : ch2[pr][i] = ch1[pr][i])
                          /\ (\A i \in (Len(ch1[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver"),
         \A pr \in Pairs : Len(ch2[pr]) \in Nat
  PROVE  \A pr \in Pairs : /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch2[pr]) /\ Len(ch2[pr]) \in Nat
                           /\ (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
                           /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver")
  <1> SUFFICES ASSUME NEW pr \in Pairs
               PROVE  /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch2[pr]) /\ Len(ch2[pr]) \in Nat
                      /\ (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
                      /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver")
      OBVIOUS
  <1>0. Len(ch[pr]) \in Nat /\ Len(ch1[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch1[pr]) /\ Len(ch1[pr]) <= Len(ch2[pr])
        /\ Len(ch2[pr]) \in Nat
        OBVIOUS
  <1>1. \A k0 \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][k0].op # "deliver"
        <2> SUFFICES ASSUME NEW k0 \in (Len(ch[pr]) + 1)..Len(ch2[pr]) PROVE ch2[pr][k0].op # "deliver"
            OBVIOUS
        <2>1. CASE k0 <= Len(ch1[pr])
              <3>1. k0 \in 1..Len(ch1[pr]) /\ k0 \in (Len(ch[pr]) + 1)..Len(ch1[pr])
                    BY <2>1, <1>0
              <3> QED BY <3>1
        <2>2. CASE ~(k0 <= Len(ch1[pr]))
              <3>1. k0 \in (Len(ch1[pr]) + 1)..Len(ch2[pr])
                    BY <2>2, <1>0
              <3> QED BY <3>1
        <2> QED BY <2>1, <2>2
  <1>2. \A k0 \in 1..Len(ch[pr]) : ch2[pr][k0] = ch[pr][k0]
        <2> SUFFICES ASSUME NEW k0 \in 1..Len(ch[pr]) PROVE ch2[pr][k0] = ch[pr][k0]
            OBVIOUS
        <2>1. k0 \in 1..Len(ch1[pr])
              BY <1>0
        <2> QED BY <2>1
  <1>3. Len(ch[pr]) <= Len(ch2[pr])
        BY <1>0
  <1>4. (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
        /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver")
        BY <1>1, <1>2
  <1> QED BY <1>0, <1>3, <1>4

\* appending to two sessions in turn keeps WNCh
LEMMA SndCh2 ==
  ASSUME NEW X, NEW ch \in [Pairs -> Seq(X)], NEW a, NEW b, <<a, b>> \in Pairs, NEW M1, M1.op # "deliver",
         NEW c, NEW d, <<c, d>> \in Pairs, NEW M2, M2.op # "deliver"
  PROVE  LET ch2 == Snd(Snd(ch, a, b, M1), c, d, M2) IN
         \A pr \in Pairs : /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(ch2[pr]) /\ Len(ch2[pr]) \in Nat
                          /\ (\A i \in 1..Len(ch[pr]) : ch2[pr][i] = ch[pr][i])
                          /\ (\A i \in (Len(ch[pr]) + 1)..Len(ch2[pr]) : ch2[pr][i].op # "deliver")
  <1>1. Snd(ch, a, b, M1) \in [Pairs -> Seq(X \cup {M1})]
        BY SndF
  <1>1b. Snd(Snd(ch, a, b, M1), c, d, M2) \in [Pairs -> Seq((X \cup {M1}) \cup {M2})]
        BY <1>1, SndF
  <1>1c. \A pr \in Pairs : Len(Snd(Snd(ch, a, b, M1), c, d, M2)[pr]) \in Nat
        BY <1>1b
  <1>2. \A pr \in Pairs : /\ Len(ch[pr]) \in Nat /\ Len(ch[pr]) <= Len(Snd(ch, a, b, M1)[pr])
                         /\ (\A i \in 1..Len(ch[pr]) : Snd(ch, a, b, M1)[pr][i] = ch[pr][i])
                         /\ (\A i \in (Len(ch[pr]) + 1)..Len(Snd(ch, a, b, M1)[pr]) :
                                Snd(ch, a, b, M1)[pr][i].op # "deliver")
        BY SndCh
  <1>3. \A pr \in Pairs : /\ Len(Snd(ch, a, b, M1)[pr]) \in Nat
                         /\ Len(Snd(ch, a, b, M1)[pr]) <= Len(Snd(Snd(ch, a, b, M1), c, d, M2)[pr])
                         /\ (\A i \in 1..Len(Snd(ch, a, b, M1)[pr]) :
                                Snd(Snd(ch, a, b, M1), c, d, M2)[pr][i] = Snd(ch, a, b, M1)[pr][i])
                         /\ (\A i \in (Len(Snd(ch, a, b, M1)[pr]) + 1)..Len(Snd(Snd(ch, a, b, M1), c, d, M2)[pr]) :
                                Snd(Snd(ch, a, b, M1), c, d, M2)[pr][i].op # "deliver")
        BY <1>1, SndCh
  <1> QED BY <1>1c, <1>2, <1>3, Compose

LEMMA WN_Work ==
  ASSUME TI, NVat, PeerOK, LisKind, NEW v \in Vats, WNotifyRemote(v)
  PROVE  WNW(v, Head(work[v]))
  <1> DEFINE N == Len(cells) n == nmsg T == Head(work[v]) ce == cells[T.c] u == T.l[1]
  <1>0. work[v] # <<>> /\ T.c \in CIds /\ ce.k = "remote" /\ u # v /\ T.t \in {"notify", "conf"}
        BY DEF WNotifyRemote, NPre, HT, TCell, Cell, CIds
  <1>1. work \in [Vats -> Seq(TaskT(N, n))] /\ work[v] \in Seq(TaskT(N, n))
        BY DEF TI, TypeOK, TWork
  <1>2. T = work[v][1] /\ Len(Tail(work[v])) = Len(work[v]) - 1 /\ Len(work[v]) \in Nat
        /\ (\A i \in 1..(Len(work[v]) - 1) : Tail(work[v])[i] = work[v][i + 1]) /\ Len(work[v]) >= 1
        BY <1>0, <1>1, TailT
  <1>3. ce.vat = v /\ u \in Vats /\ ce.peer \in Vats /\ ce.peer # v /\ ce.to.t \in {"export", "answer"}
        <2>1. 1 \in 1..Len(work[v]) /\ work[v][1].t \in {"notify", "conf"}
              BY <1>0, <1>2
        <2>2. work[v][1].c \in CIds /\ cells[work[v][1].c].vat = v /\ work[v][1].l[1] \in Vats
              BY <2>1 DEF NVat
        <2>3. ce.peer \in Vats /\ ce.peer # ce.vat /\ ce.to.t \in {"export", "answer"}
              BY <1>0 DEF PeerOK
        <2> QED BY <2>2, <2>3, <1>2
  <1>4. work' = [work EXCEPT ![v] = Tail(work[v])]
        BY DEF WNotifyRemote, SetWork, Rest
  <1>5. Len(work'[v]) = Len(work[v]) - 1 /\ (\A i \in 1..(Len(work[v]) - 1) : work'[v][i] = work[v][i + 1])
        /\ \A w \in Vats : w # v => work'[w] = work[w]
        BY <1>1, <1>2, <1>4
  <1>6. runq' = runq /\ tbl' = tbl /\ deposits' = deposits
        /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
        BY DEF WNotifyRemote, Hist
  <1>7. (T.t = "notify" /\ T.l[2] \in CIds) => (cells[T.l[2]].for \in CIds /\ cells[cells[T.l[2]].for].k # "pending")
        <2>1. 1 \in 1..Len(work[v]) /\ work[v][1] = T
              BY <1>0, <1>2
        <2> QED BY <2>1, <1>0 DEF LisKind
  <1> QED BY <1>0, <1>2, <1>3, <1>5, <1>6, <1>7 DEF WNW

\* the three ways the step can go under the replacement rule
LEMMA WN_Ways ==
  ASSUME Rule = "replace", NEW v \in Vats, WNotifyRemote(v)
  PROVE  LET T == Head(work[v]) ce == cells[T.c] u == T.l[1] r == T.l[2] IN
         \/ T.t = "conf" /\ chan' = HandOffChan(chan, v, u, r, ce) /\ cells' = cells
         \/ T.t = "notify" /\ cells' = FlushCells(cells, v, u, r, T.c) /\ chan' = FlushChan(cells, chan, v, u, r)
         \/ T.t = "notify" /\ cells' = AddLisCells(cells, T.c, T.l) /\ chan' = AddLisChan(cells, chan, T.c)
  <1>1. Flushing
        BY DEF Flushing
  <1> QED BY <1>1 DEF WNotifyRemote, HT

LEMMA WN_A ==
  ASSUME TI, NVat, PeerOK, NEW v \in Vats, WNotifyRemote(v), WNW(v, Head(work[v])),
         LET T == Head(work[v]) IN
         Head(work[v]).t = "conf" /\ chan' = HandOffChan(chan, v, T.l[1], T.l[2], cells[T.c]) /\ cells' = cells
  PROVE  /\ WNC(v, Head(work[v]))
         /\ WNA1(v, Head(work[v])) \/ WNA2(v, Head(work[v]))
  <1> PICK T : T = Head(work[v])
      OBVIOUS
  <1> PICK ce, u, r : ce = cells[T.c] /\ u = T.l[1] /\ r = T.l[2]
      OBVIOUS
  <1>0. WNW(v, T) /\ T.t = "conf" /\ chan' = HandOffChan(chan, v, u, r, ce) /\ cells' = cells
        OBVIOUS
  <1>1. T.c \in CIds /\ ce.vat = v /\ u \in Vats /\ u # v /\ ce.peer \in Vats /\ ce.peer # v
        /\ ce.to.t \in {"export", "answer"}
        BY <1>0 DEF WNW
  <1>7. chan \in [Pairs -> Seq(WireT(Len(cells), nmsg))]
        BY DEF TI, TypeOK, TChan
  <1>e. WNCe(v, T)
        BY <1>0, Basics DEF WNCe, KeepCell
  <1>2. CASE ce.peer = u
        <2> PICK Fm : Fm = MFulfill(r, VDesc(ce.to))
            OBVIOUS
        <2>1. chan' = Snd(chan, v, u, Fm)
              BY <1>0, <1>2 DEF HandOffChan, Fulfill
        <2>2. <<v, u>> \in Pairs
              BY <1>1 DEF Pairs
        <2>3. Fm.op = "fulfill" /\ Fm.res = r /\ Fm.val.t = ce.to.t /\ Fm.val.pos = ce.to.pos
              BY DEF MFulfill, W0, VDesc, NoVal
        <2>4. Len(chan'[<<v, u>>]) = Len(chan[<<v, u>>]) + 1 /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])] = Fm
              BY <2>1, <2>2, <1>7, SndF
        <2>5. WNCh
              BY <2>1, <2>2, <2>3, <1>7, SndCh DEF WNCh
        <2>6. WNA1(v, T)
              BY <2>3, <2>4, <1>0, <1>1, <1>2 DEF WNA1
        <2> QED BY <2>5, <2>6, <1>e, <1>0 DEF WNC
  <1>3. CASE ce.peer # u
        <2> PICK w2, Dp, Fm : w2 = ce.peer /\ Dp = MDeposit(<<"g", r>>, VDesc(ce.to))
                            /\ Fm = MFulfill(r, VGive(<<"g", r>>, ce.peer))
            OBVIOUS
        <2> PICK ch1 : ch1 = Snd(chan, v, w2, Dp)
            OBVIOUS
        <2>1. chan' = Snd(ch1, v, u, Fm)
              BY <1>0, <1>3 DEF HandOffChan, Fulfill
        <2>2. <<v, u>> \in Pairs /\ <<v, w2>> \in Pairs /\ <<v, u>> # <<v, w2>>
              BY <1>1, <1>3 DEF Pairs
        <2>3. Dp.op = "deposit" /\ Dp.gift = <<"g", r>> /\ Dp.val.t = ce.to.t /\ Dp.val.pos = ce.to.pos
              /\ Fm.op = "fulfill" /\ Fm.res = r /\ Fm.val.t = "give" /\ Fm.val.gift = <<"g", r>>
              /\ Fm.val.exporter = w2
              BY DEF MDeposit, MFulfill, W0, VDesc, VGive, NoVal
        <2>4. ch1 \in [Pairs -> Seq(WireT(Len(cells), nmsg) \cup {Dp})]
              /\ Len(ch1[<<v, w2>>]) = Len(chan[<<v, w2>>]) + 1 /\ ch1[<<v, w2>>][Len(ch1[<<v, w2>>])] = Dp
              /\ ch1[<<v, u>>] = chan[<<v, u>>]
              BY <2>2, <1>7, SndF
        <2>5. Len(chan'[<<v, u>>]) = Len(ch1[<<v, u>>]) + 1 /\ chan'[<<v, u>>][Len(chan'[<<v, u>>])] = Fm
              /\ chan'[<<v, w2>>] = ch1[<<v, w2>>]
              BY <2>1, <2>2, <2>4, SndF
        <2>8. WNCh
              <3>1. \A pr \in Pairs : /\ Len(chan[pr]) \in Nat /\ Len(chan[pr]) <= Len(chan'[pr]) /\ Len(chan'[pr]) \in Nat
                                     /\ (\A i \in 1..Len(chan[pr]) : chan'[pr][i] = chan[pr][i])
                                     /\ (\A i \in (Len(chan[pr]) + 1)..Len(chan'[pr]) : chan'[pr][i].op # "deliver")
                    BY <2>1, <2>2, <2>3, <1>7, SndCh2
              <3> QED BY <3>1 DEF WNCh
        <2>9. WNA2(v, T)
              BY <2>3, <2>4, <2>5, <1>0, <1>3 DEF WNA2
        <2> QED BY <2>8, <2>9, <1>e, <1>0 DEF WNC
  <1> QED BY <1>2, <1>3

LEMMA WN_B ==
  ASSUME TI, NVat, PeerOK, LisKind, NEW v \in Vats, WNotifyRemote(v), WNW(v, Head(work[v])),
         LET T == Head(work[v]) IN
         Head(work[v]).t = "notify" /\ cells' = FlushCells(cells, v, T.l[1], T.l[2], T.c)
         /\ chan' = FlushChan(cells, chan, v, T.l[1], T.l[2])
  PROVE  WNC(v, Head(work[v])) /\ WNB(v, Head(work[v]))
  <1> PICK T : T = Head(work[v])
      OBVIOUS
  <1> PICK u, r, N : u = T.l[1] /\ r = T.l[2] /\ N = Len(cells)
      OBVIOUS
  <1>0. WNW(v, T) /\ T.t = "notify" /\ cells' = FlushCells(cells, v, u, r, T.c) /\ chan' = FlushChan(cells, chan, v, u, r)
        OBVIOUS
  <1>1. T.c \in CIds /\ u \in Vats /\ u # v /\ N \in Nat /\ cells \in Seq(CellT(N, nmsg))
        BY <1>0, Basics DEF WNW, TI, TypeOK, TCells
  <1>7. chan \in [Pairs -> Seq(WireT(Len(cells), nmsg))]
        BY DEF TI, TypeOK, TChan
  <1> PICK fr, rr : fr = [FlRec(v, <<"fl", v, u, r>>, <<u, r>>, T.c) EXCEPT !.rs = N + 2]
                   /\ rr = ResRec(v, <<"res", v, N + 1>>, N + 1)
      OBVIOUS
  <1>2. cells' = Append(Append(cells, fr), rr)
        BY <1>0, <1>1 DEF FlushCells
  <1>3. fr.k = "flush" /\ rr.k = "res"
        BY DEF FlRec, ResRec, Rec
  <1>4. Len(cells') = N + 2 /\ (\A c \in CIds : cells'[c] = cells[c]) /\ cells'[N + 1] = fr /\ cells'[N + 2] = rr
        <2> PICK X : X = CellT(N, nmsg) \cup {fr, rr}
            OBVIOUS
        <2>1. cells \in Seq(X) /\ fr \in X /\ rr \in X
              BY <1>1
        <2>2. Append(cells, fr) \in Seq(X) /\ Len(Append(cells, fr)) = N + 1
              /\ (\A i \in 1..N : Append(cells, fr)[i] = cells[i]) /\ Append(cells, fr)[N + 1] = fr
              BY <2>1, <1>1, AppendT
        <2>3. Len(Append(Append(cells, fr), rr)) = N + 2
              /\ (\A i \in 1..(N + 1) : Append(Append(cells, fr), rr)[i] = Append(cells, fr)[i])
              /\ Append(Append(cells, fr), rr)[N + 2] = rr
              BY <2>1, <2>2, <1>1, AppendT
        <2> QED BY <2>2, <2>3, <1>2, <1>1 DEF CIds
  <1>5. WNCe(v, T)
        <2>1. \A c \in (N + 1)..(N + 2) : c = N + 1 \/ c = N + 2
              BY <1>1
        <2>2. \A c \in CIds : KeepCell(c, T.c)
              BY <1>4 DEF KeepCell
        <2> QED BY <2>1, <2>2, <1>3, <1>4, <1>1 DEF WNCe
  <1>6. WNCh
        <2>1. chan' = Snd(chan, v, u, MFlush(r, N + 2)) /\ MFlush(r, N + 2).op = "flush"
              BY <1>0, <1>1 DEF FlushChan, MFlush, W0
        <2>2. <<v, u>> \in Pairs
              BY <1>1 DEF Pairs
        <2> QED BY <2>1, <2>2, <1>7, SndCh DEF WNCh
  <1>8. WNB(v, T)
        <2>1. r \in CIds => cells[cells[r].for].k # "pending"
              <3>0. work[v] \in Seq(TaskT(Len(cells), nmsg))
                    BY DEF TI, TypeOK, TWork
              <3>1. 1 \in 1..Len(work[v]) /\ work[v][1] = T /\ T.t = "notify" /\ T.l[1] # v
                    BY <3>0, <1>0, <1>1 DEF WNW
              <3> QED BY <3>1 DEF LisKind
        <2> QED BY <2>1, <1>0 DEF WNB
  <1> QED BY <1>5, <1>6, <1>8, <1>0 DEF WNC

LEMMA WN_C ==
  ASSUME TI, NVat, PeerOK, NEW v \in Vats, WNotifyRemote(v), WNW(v, Head(work[v])),
         LET T == Head(work[v]) IN
         Head(work[v]).t = "notify" /\ cells' = AddLisCells(cells, T.c, T.l) /\ chan' = AddLisChan(cells, chan, T.c)
  PROVE  WNC(v, Head(work[v])) /\ WNC2(v, Head(work[v]))
  <1> PICK T : T = Head(work[v])
      OBVIOUS
  <1> PICK e, l, N, n : e = T.c /\ l = T.l /\ N = Len(cells) /\ n = nmsg
      OBVIOUS
  <1>0. WNW(v, T) /\ T.t = "notify" /\ cells' = AddLisCells(cells, e, l) /\ chan' = AddLisChan(cells, chan, e)
        OBVIOUS
  <1>1. e \in 1..N /\ N \in Nat /\ n \in Nat /\ cells \in Seq(CellT(N, n)) /\ cells[e] \in CellT(N, n)
        /\ l \in LisT(N) /\ cells[e].k = "remote" /\ cells[e].vat = v /\ cells[e].peer \in Vats
        /\ cells[e].peer # v
        <2>1. work[v] # <<>>
              BY <1>0 DEF WNW
        <2>2. T \in TaskT(N, n) /\ T.l \in LisT(N)
              BY <2>1, HTFacts DEF HT
        <2> QED BY <2>2, <1>0, Basics DEF WNW, CIds, TI, TypeOK, TCells
  <1>7. chan \in [Pairs -> Seq(WireT(Len(cells), nmsg))]
        BY DEF TI, TypeOK, TChan
  <1> PICK x0 : x0 = [cells[e] EXCEPT !.ls = cells[e].ls \cup {l}]
      OBVIOUS
  <1>2. x0 \in CellT(N, n) /\ x0.ls = cells[e].ls \cup {l}
        /\ x0.k = cells[e].k /\ x0.nxt = cells[e].nxt /\ x0.vat = cells[e].vat /\ x0.nm = cells[e].nm
        /\ x0.peer = cells[e].peer /\ x0.to = cells[e].to /\ x0.q = cells[e].q /\ x0.for = cells[e].for
        /\ x0.tgt = cells[e].tgt
        <2>1. cells[e].ls \cup {l} \in SUBSET LisT(N)
              BY <1>1 DEF CellT
        <2> QED BY <2>1, <1>1, CellUpd2 DEF CellT
  <1> PICK cs1 : cs1 = [cells EXCEPT ![e] = x0]
      OBVIOUS
  <1>3. cs1 = [cells EXCEPT ![e].ls = @ \cup {l}]
        BY <1>1
  <1>4. cs1 \in Seq(CellT(N, n)) /\ Len(cs1) = N /\ (\A c \in 1..N : c # e => cs1[c] = cells[c]) /\ cs1[e] = x0
        BY <1>1, <1>2, ExceptT
  <1>5. CASE ~NeedListen(cells, e)
        <2>1. cells' = cs1 /\ chan' = chan
              BY <1>5, <1>0, <1>3 DEF AddLisCells, AddLisChan
        <2>2. WNCe(v, T)
              <3>1. \A c \in CIds : KeepCell(c, T.c)
                    BY <2>1, <1>4, <1>2 DEF KeepCell, CIds
              <3> QED BY <3>1, <2>1, <1>4, <1>1 DEF WNCe
        <2>3. WNCh
              BY <2>1, <1>7 DEF WNCh
        <2>4. WNC2(v, T)
              BY <2>1, <1>4, <1>2, <1>0 DEF WNC2
        <2> QED BY <2>2, <2>3, <2>4, <1>0 DEF WNC
  <1>6. CASE NeedListen(cells, e)
        <2> PICK r1, rr : r1 = [cs1[e] EXCEPT !.listened = TRUE, !.rs = N + 1]
                       /\ rr = ResRec(cells[e].vat, <<"res", cells[e].vat, e>>, e)
            OBVIOUS
        <2> PICK cs2 : cs2 = [cs1 EXCEPT ![e] = r1]
            OBVIOUS
        <2>1. cells' = Append(cs2, rr)
              /\ chan' = Snd(chan, cells[e].vat, cells[e].peer, MListen(cells[e].to, N + 1))
              BY <1>6, <1>0, <1>3 DEF AddLisCells, AddLisChan
        <2>2. r1 \in CellT(N + 1, n) /\ r1.ls = cells[e].ls \cup {l}
              /\ r1.k = cells[e].k /\ r1.nxt = cells[e].nxt /\ r1.vat = cells[e].vat /\ r1.nm = cells[e].nm
              /\ r1.peer = cells[e].peer /\ r1.to = cells[e].to /\ r1.q = cells[e].q /\ r1.for = cells[e].for
              /\ r1.tgt = cells[e].tgt
              <3>0. CellT(N, n) \subseteq CellT(N + 1, n) /\ N + 1 \in Nat
                    BY <1>1, Mono
              <3>a. x0 \in CellT(N + 1, n) /\ N + 1 \in 0..(N + 1)
                    BY <1>2, <1>1, <3>0
              <3>b. [x0 EXCEPT !.listened = TRUE, !.rs = N + 1] \in CellT(N + 1, n)
                    BY <3>a, <1>1, CellUpd2
              <3> QED BY <3>b, <1>2, <1>4 DEF CellT
        <2>3. cs1 \in Seq(CellT(N + 1, n))
              <3>1. CellT(N, n) \subseteq CellT(N + 1, n) /\ N + 1 \in Nat
                    BY <1>1, Mono
              <3>2. Seq(CellT(N, n)) \subseteq Seq(CellT(N + 1, n))
                    BY <3>1, SeqMono
              <3> QED BY <3>2, <1>4
        <2>4. cs2 \in Seq(CellT(N + 1, n)) /\ Len(cs2) = N /\ (\A c \in 1..N : c # e => cs2[c] = cells[c])
              /\ cs2[e] = r1
              BY <2>2, <2>3, <1>4, <1>1, ExceptT
        <2>5. rr \in CellT(N + 1, n) /\ rr.k = "res"
              <3>1. <<"res", cells[e].vat, e>> \in TagT(N + 1, n) /\ e \in 0..(N + 1) /\ cells[e].vat \in Vats
                    BY <1>1 DEF TagT, CellT
              <3> QED BY <3>1, <1>1, ResRecT
        <2>6. Len(cells') = N + 1 /\ (\A c \in 1..N : c # e => cells'[c] = cells[c]) /\ cells'[e] = r1
              /\ cells'[N + 1] = rr
              <3>1. Len(Append(cs2, rr)) = Len(cs2) + 1 /\ (\A i \in 1..Len(cs2) : Append(cs2, rr)[i] = cs2[i])
                    /\ Append(cs2, rr)[Len(cs2) + 1] = rr
                    BY <2>4, <2>5, AppendT
              <3> QED BY <3>1, <2>1, <2>4, <1>1
        <2>7. WNCe(v, T)
              <3>1. \A c \in CIds : KeepCell(c, T.c)
                    BY <2>6, <2>2 DEF KeepCell, CIds
              <3>2. \A c \in (N + 1)..(N + 1) : c = N + 1
                    BY <1>1
              <3> QED BY <3>1, <3>2, <2>5, <2>6, <1>1 DEF WNCe
        <2>8. WNCh
              <3>1. <<cells[e].vat, cells[e].peer>> \in Pairs /\ MListen(cells[e].to, N + 1).op = "listen"
                    BY <1>1 DEF Pairs, MListen, W0
              <3> QED BY <3>1, <2>1, <1>7, SndCh DEF WNCh
        <2>9. WNC2(v, T)
              BY <2>6, <2>2, <1>0 DEF WNC2
        <2> QED BY <2>7, <2>8, <2>9, <1>0 DEF WNC
  <1> QED BY <1>5, <1>6

LEMMA WN_Facts ==
  ASSUME TI, Rule = "replace", NVat, PeerOK, LisKind, NEW v \in Vats, WNotifyRemote(v)
  PROVE  \E T : WNC(v, T) /\ (WNA1(v, T) \/ WNA2(v, T) \/ WNB(v, T) \/ WNC2(v, T))
  <1>1. WNW(v, Head(work[v]))
        BY WN_Work
  <1>2. LET T == Head(work[v]) ce == cells[T.c] u == T.l[1] r == T.l[2] IN
         \/ T.t = "conf" /\ chan' = HandOffChan(chan, v, u, r, ce) /\ cells' = cells
         \/ T.t = "notify" /\ cells' = FlushCells(cells, v, u, r, T.c) /\ chan' = FlushChan(cells, chan, v, u, r)
         \/ T.t = "notify" /\ cells' = AddLisCells(cells, T.c, T.l) /\ chan' = AddLisChan(cells, chan, T.c)
        BY WN_Ways
  <1> QED BY <1>1, <1>2, WN_A, WN_B, WN_C

(***************************************************************************)
(* What the step keeps.                                                    *)
(***************************************************************************)
WAny(v, T) == WNA1(v, T) \/ WNA2(v, T) \/ WNB(v, T) \/ WNC2(v, T)
\* the gates that may be lost: those of the reference a flush notification served
GW(T) == IF T.t = "notify" /\ T.l[2] \in CIds
         THEN {<<"gate", m, cells[T.l[2]].for>> : m \in MsgIds} \cap Args ELSE {}

LEMMA WN_Basic ==
  ASSUME TI, FwdOK, NEW v \in Vats, NEW T, WNC(v, T)
  PROVE  /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
         /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
         /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
         /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
         /\ \A c \in CIds : KeepCell(c, T.c)
         /\ \A c \in CIds' \ CIds : cells'[c].k \in {"flush", "res"}
         /\ \A a, x : a \in 0..Len(cells) /\ InChain(a, x) => InChain(a, x)'
         /\ \A a, b : a \in 0..Len(cells) /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
  <1>0. WNC(v, T)
        OBVIOUS
  <1>1. CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds' /\ Len(cells) \in Nat
        /\ Len(cells') \in Nat /\ Len(cells) <= Len(cells')
        BY <1>0 DEF WNC, WNCe, CIds, Args, GiftIds
  <1>2. \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        BY <1>0, <1>1 DEF WNC, WNW, TEx, TExists, CIds
  <1>3. \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        BY <1>0 DEF WNC, WNW, TEx, TExists
  <1>4. \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        BY <1>0 DEF WNC, WNW, Tg, Target
  <1>5. \A c \in CIds : KeepCell(c, T.c)
        BY <1>0 DEF WNC, WNCe
  <1>6. \A c \in CIds' \ CIds : cells'[c].k \in {"flush", "res"}
        BY <1>0, <1>1 DEF WNC, WNCe, CIds
  <1>7. \A a, x : a \in 0..Len(cells) /\ InChain(a, x) => InChain(a, x)'
        <2> SUFFICES ASSUME NEW a \in 0..Len(cells), NEW x, InChain(a, x),
                            NEW S0 \in SUBSET CIds', a \in S0, FwdClosed(S0)'
                     PROVE  x \in S0
            BY DEF InChain
        <2>1. a \in CIds
              BY <1>1 DEF CIds
        <2>2. FwdClosed(S0 \cap CIds)
              <3> SUFFICES ASSUME NEW y \in S0 \cap CIds, cells[y].k = "fwd" PROVE cells[y].nxt \in S0 \cap CIds
                  BY DEF FwdClosed
              <3>1. cells'[y].k = "fwd" /\ cells'[y].nxt = cells[y].nxt
                    BY <1>5 DEF KeepCell
              <3>2. cells[y].nxt \in S0
                    BY <3>1 DEF FwdClosed
              <3>3. cells[y].nxt \in CIds
                    BY DEF FwdOK
              <3> QED BY <3>2, <3>3
        <2> QED BY <2>1, <2>2 DEF InChain
  <1>8. \A a, b : a \in 0..Len(cells) /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
        <2> SUFFICES ASSUME NEW a \in 0..Len(cells), NEW b \in 0..Len(cells), Meet(a, b) PROVE Meet(a, b)'
            OBVIOUS
        <2>1. PICK x \in CIds : InChain(a, x) /\ InChain(b, x)
              BY DEF Meet
        <2> QED BY <2>1, <1>7, <1>1 DEF Meet
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7, <1>8

LEMMA WN_SameWay ==
  ASSUME TI, FwdOK, NEW v \in Vats, NEW T, WNC(v, T), NEW w, NEW u, NEW D1, NEW D2, SameWay(w, u, D1, D2)
  PROVE  SameWay(w, u, D1, D2)'
  <1>0. /\ \A w2, u2, D : TEx(w2, u2, D) => TEx(w2, u2, D)'
        /\ \A w2, u2, D : Tg(w2, u2, D)' = Tg(w2, u2, D)
        /\ \A a, b : a \in 0..Len(cells) /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
        BY WN_Basic
  <1>1. CASE D1 = D2
        BY <1>1 DEF SameWay
  <1>2. CASE TEx(w, u, D1) /\ TEx(w, u, D2) /\ Meet(Tg(w, u, D1), Tg(w, u, D2))
        <2>1. PICK t1, t2 : t1 = Tg(w, u, D1) /\ t2 = Tg(w, u, D2)
              OBVIOUS
        <2>2. t1 \in 1..Len(cells) /\ t2 \in 1..Len(cells)
              BY <1>2, <2>1, TargetT, TIFacts DEF TEx, Tg
        <2>3. Meet(t1, t2)'
              BY <2>1, <2>2, <1>2, <1>0
        <2>4. TEx(w, u, D1)' /\ TEx(w, u, D2)' /\ Tg(w, u, D1)' = t1 /\ Tg(w, u, D2)' = t2
              BY <2>1, <1>2, <1>0
        <2> QED BY <2>3, <2>4 DEF SameWay
  <1> QED BY <1>1, <1>2 DEF SameWay

\* the work stack of v loses its head, a notify or conf task
LEMMA WN_WKeys ==
  ASSUME TI, NEW v \in Vats, NEW T, WNC(v, T), NEW u \in Vats, NEW m
  PROVE  /\ \A key \in WKeys(m, u) : /\ (IF u = v THEN <<key[1] - 1, key[2]>> ELSE key) \in WKeys(m, u)'
                                    /\ WCell(u, IF u = v THEN <<key[1] - 1, key[2]>> ELSE key)' = WCell(u, key)
         /\ \A key \in WKeys(m, u)' : /\ (IF u = v THEN <<key[1] + 1, key[2]>> ELSE key) \in WKeys(m, u)
                                     /\ WCell(u, key)' = WCell(u, IF u = v THEN <<key[1] + 1, key[2]>> ELSE key)
  <1>0. WNC(v, T)
        OBVIOUS
  <1>1. CASE u # v
        <2>1. work'[u] = work[u]
              BY <1>1, <1>0 DEF WNC, WNW
        <2> QED BY <2>1, <1>1 DEF WKeys, WCell
  <1>2. CASE u = v
        <2>0. Len(work[v]) \in Nat /\ Len(work'[v]) = Len(work[v]) - 1
              /\ (\A i \in 1..(Len(work[v]) - 1) : work'[v][i] = work[v][i + 1])
              /\ work[v][1].t \in {"notify", "conf"} /\ work[v] # <<>>
              BY <1>0 DEF WNC, WNW
        <2>1. \A key \in WKeys(m, v) : key[1] # 1
              BY <2>0 DEF WKeys
        <2>2. \A key \in WKeys(m, v) : <<key[1] - 1, key[2]>> \in WKeys(m, v)'
                 /\ WCell(v, <<key[1] - 1, key[2]>>)' = WCell(v, key)
              BY <2>0, <2>1 DEF WKeys, WCell
        <2>3. \A key \in WKeys(m, v)' : <<key[1] + 1, key[2]>> \in WKeys(m, v)
                 /\ WCell(v, key)' = WCell(v, <<key[1] + 1, key[2]>>)
              BY <2>0 DEF WKeys, WCell
        <2> QED BY <2>2, <2>3, <1>2
  <1> QED BY <1>1, <1>2

(***************************************************************************)
(* The head task's justification, after the step.                          *)
(***************************************************************************)
\* a hand-off (A1, A2): a message past the handed-off cell is past the new
\* fulfill, or (A2) past its deposit
LEMMA WN_HandOff ==
  ASSUME TI, FwdOK, ConfAlone, NEW v \in Vats, NEW T, WNC(v, T), WNA1(v, T) \/ WNA2(v, T),
         NEW Hs, Hs = HSet', NEW m \in MsgIds, <<"past", m, T.c>> \in Hs, T.l[2] \in CIds
  PROVE  \E j \in 1..Len(chan'[<<v, T.l[1]>>]) : /\ chan'[<<v, T.l[1]>>][j].op = "fulfill"
                                                 /\ chan'[<<v, T.l[1]>>][j].res = T.l[2]
                                                 /\ FulfillPast(Hs, m, T.l[1], v, j)'
  <1>0. WNC(v, T)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ GiftIds \subseteq GiftIds' /\ Args \subseteq Args'
        /\ \A c \in CIds : KeepCell(c, T.c)
        BY <1>0, WN_Basic
  <1> PICK u, ce, c0, r : u = T.l[1] /\ ce = cells[T.c] /\ c0 = T.c /\ r = T.l[2]
      OBVIOUS
  <1>1. /\ T.t = "conf" /\ c0 \in CIds /\ ce.k = "remote" /\ ce.vat = v /\ u \in Vats /\ u # v
        /\ ce.peer \in Vats /\ ce.peer # v /\ ce.to.t \in {"export", "answer"}
        /\ cells'[c0].k = "remote" /\ cells'[c0].vat = v /\ cells'[c0].peer = ce.peer /\ cells'[c0].to = ce.to
        BY <1>0, <1>b DEF WNC, WNW, WNA1, WNA2, KeepCell
  <1>2. Len(work'[v]) = 0
        <2>1. 1 \in 1..Len(work[v]) /\ work[v][1].t = "conf"
              BY <1>0, <1>1, Basics DEF WNC, WNW, TI, TypeOK, TWork
        <2>2. Len(work[v]) = 1
              BY <2>1 DEF ConfAlone
        <2> QED BY <2>2, <1>0 DEF WNC, WNW
  <1>3. JPast(HSet, m, c0)'
        <2>1. Holds(<<"past", m, c0>>)'
              BY <1>1 DEF HSet
        <2>2. Just(HSet, <<"past", m, c0>>)'
              BY <2>1, LfpUnfoldP
        <2> QED BY <2>2 DEF Just
  <1>4. ~JPWork(m, c0)'
        BY <1>1, <1>2 DEF JPWork, WKeys
  <1>5. JPRem(HSet, m, c0)'
        BY <1>3, <1>4, <1>1 DEF JPast, JPFwd, JPObj, JPPend
  <1>6. [t |-> ce.to.t, pos |-> ce.to.pos] = ce.to
        <2>1. ce \in CellT(Len(cells), nmsg)
              BY <1>1, Basics DEF CIds
        <2>2. ce.to \in DescT(Len(cells), nmsg)
              BY <2>1 DEF CellT
        <2> QED BY <2>2 DEF DescT
  \* the three ways a message is past c0 after the step
  <1>7. \/ \E i \in 1..Len(chan'[<<v, ce.peer>>]) :
              InChan(m, <<v, ce.peer>>, i)' /\ (SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to))'
        \/ TEx(ce.peer, v, ce.to)' /\ <<"past", m, Tg(ce.peer, v, ce.to)'>> \in Hs
        \/ /\ ~TEx(ce.peer, v, ce.to)' /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
           /\ ce.to.pos \in GiftIds' /\ <<"dgate", m, ce.peer, ce.to.pos>> \in Hs
        BY <1>5, <1>1 DEF JPRem, PP, PD
  <1>8. CASE WNA1(v, T)
        <2> PICK jn : jn = Len(chan'[<<v, u>>])
            OBVIOUS
        <2>1. ce.peer = u /\ jn \in 1..Len(chan'[<<v, u>>]) /\ chan'[<<v, u>>][jn].op = "fulfill"
              /\ chan'[<<v, u>>][jn].res = r /\ chan'[<<v, u>>][jn].val.t = ce.to.t
              /\ chan'[<<v, u>>][jn].val.pos = ce.to.pos /\ jn \in Nat
              <3>1. <<v, u>> \in Pairs
                    BY <1>1 DEF Pairs
              <3>2. Len(chan[<<v, u>>]) \in Nat
                    BY <3>1, <1>0 DEF WNC, WNCh
              <3> QED BY <3>1, <3>2, <1>8, <1>1 DEF WNA1
        <2>2. DescOf(chan'[<<v, u>>][jn].val) = ce.to
              BY <2>1, <1>6 DEF DescOf
        <2>3. FulfillPast(Hs, m, u, v, jn)'
              <3>1. CASE \E i \in 1..Len(chan'[<<v, ce.peer>>]) :
                          InChan(m, <<v, ce.peer>>, i)' /\ (SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to))'
                    <4>1. PICK i \in 1..Len(chan'[<<v, u>>]) :
                            InChan(m, <<v, u>>, i)' /\ (SameWay(u, v, chan[<<v, u>>][i].to, ce.to))'
                          BY <3>1, <2>1
                    <4>2. i # jn
                          BY <4>1, <2>1 DEF InChan
                    <4>3. i \in 1..(jn - 1)
                          BY <4>1, <4>2, <2>1
                    <4> QED BY <4>1, <4>3, <2>1, <2>2, <1>1 DEF FulfillPast
              <3>2. CASE TEx(ce.peer, v, ce.to)' /\ <<"past", m, Tg(ce.peer, v, ce.to)'>> \in Hs
                    BY <3>2, <2>1, <2>2, <1>1 DEF FulfillPast, PP
              <3>3. CASE /\ ~TEx(ce.peer, v, ce.to)' /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
                         /\ ce.to.pos \in GiftIds' /\ <<"dgate", m, ce.peer, ce.to.pos>> \in Hs
                    BY <3>3, <2>1, <2>2 DEF FulfillPast, PD
              <3> QED BY <1>7, <3>1, <3>2, <3>3
        <2> QED BY <2>1, <2>3
  <1>9. CASE WNA2(v, T)
        <2> PICK jn, jd, w2, gid : jn = Len(chan'[<<v, u>>]) /\ jd = Len(chan'[<<v, ce.peer>>])
                                 /\ w2 = ce.peer /\ gid = <<"g", r>>
            OBVIOUS
        <2>1. /\ w2 # u /\ w2 \in Vats /\ w2 # v
              /\ jn \in 1..Len(chan'[<<v, u>>]) /\ chan'[<<v, u>>][jn].op = "fulfill"
              /\ chan'[<<v, u>>][jn].res = r /\ chan'[<<v, u>>][jn].val.t = "give"
              /\ chan'[<<v, u>>][jn].val.gift = gid /\ chan'[<<v, u>>][jn].val.exporter = w2
              /\ jd \in 1..Len(chan'[<<v, w2>>]) /\ chan'[<<v, w2>>][jd].op = "deposit"
              /\ chan'[<<v, w2>>][jd].gift = gid /\ chan'[<<v, w2>>][jd].val.t = ce.to.t
              /\ chan'[<<v, w2>>][jd].val.pos = ce.to.pos /\ jd \in Nat
              <3>1. <<v, u>> \in Pairs /\ <<v, w2>> \in Pairs /\ w2 # u
                    BY <1>1, <1>9 DEF Pairs, WNA2
              <3>2. Len(chan[<<v, u>>]) \in Nat /\ Len(chan[<<v, w2>>]) \in Nat
                    BY <3>1, <1>0 DEF WNC, WNCh
              <3> QED BY <3>1, <3>2, <1>9, <1>1 DEF WNA2
        <2>2. DescOf(chan'[<<v, w2>>][jd].val) = ce.to
              BY <2>1, <1>6 DEF DescOf
        <2>3. gid \in GiftIds' /\ <<"dgate", m, w2, gid>> \in Args'
              BY <1>b, <1>1 DEF GiftIds, Args, CIds
        \* the deposit is behind every message past c0 on v -> w2
        <2>4. JDChan(HSet, m, w2, gid)'
              <3>1. v \in Vats \ {w2}
                    BY <2>1
              <3>2. CASE \E i \in 1..Len(chan'[<<v, ce.peer>>]) :
                          InChan(m, <<v, ce.peer>>, i)' /\ (SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to))'
                    <4>1. PICK i \in 1..Len(chan'[<<v, w2>>]) :
                            InChan(m, <<v, w2>>, i)' /\ (SameWay(w2, v, chan[<<v, w2>>][i].to, ce.to))'
                          BY <3>2
                    <4>2. i # jd
                          BY <4>1, <2>1 DEF InChan
                    <4>3. i \in 1..(jd - 1)
                          BY <4>1, <4>2, <2>1
                    <4> QED BY <4>1, <4>3, <3>1, <2>1, <2>2 DEF JDChan
              <3>3. CASE TEx(ce.peer, v, ce.to)' /\ <<"past", m, Tg(ce.peer, v, ce.to)'>> \in Hs
                    BY <3>3, <3>1, <2>1, <2>2 DEF JDChan, PP
              <3>4. CASE /\ ~TEx(ce.peer, v, ce.to)' /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
                         /\ ce.to.pos \in GiftIds' /\ <<"dgate", m, ce.peer, ce.to.pos>> \in Hs
                    BY <3>4, <3>1, <2>1, <2>2 DEF JDChan, PD
              <3> QED BY <1>7, <3>2, <3>3, <3>4
        <2>5. Holds(<<"dgate", m, w2, gid>>)'
              <3>1. Just(HSet, <<"dgate", m, w2, gid>>)'
                    BY <2>4 DEF Just, JDGate
              <3> QED BY <3>1, <2>3, LfpFoldP
        <2>6. <<"dgate", m, w2, gid>> \in Hs
              BY <2>5, <2>3 DEF HSet
        <2>7. FulfillPast(Hs, m, u, v, jn)'
              BY <2>1, <2>3, <2>6 DEF FulfillPast, PD
        <2> QED BY <2>1, <2>7
  <1> QED BY <1>8, <1>9

(***************************************************************************)
(* Clause by clause.                                                       *)
(***************************************************************************)
LEMMA WN_Just ==
  ASSUME TI, FwdOK, ConfAlone, PeerOK, NmVat, FlDiff, NEW v \in Vats, NEW T, WNC(v, T), WAny(v, T),
         NEW Hs, Hs = HSet',
         NEW y \in Args, y \notin GW(T), Just((Hs \cap Args) \cup GW(T), y)
  PROVE  Just(Hs, y)'
  <1> DEFINE P == (Hs \cap Args) \cup GW(T)
  <1>0. WNC(v, T)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        /\ \A c \in CIds : KeepCell(c, T.c)
        /\ \A c \in CIds' \ CIds : cells'[c].k \in {"flush", "res"}
        /\ \A a, b : a \in 0..Len(cells) /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
        BY <1>0, WN_Basic
  <1>pp. \A m, c : PP(P, m, c) => PP(Hs, m, c)
        BY DEF PP, GW
  <1>pd. \A m, w, g : PD(P, m, w, g) => PD(Hs, m, w, g)'
        BY <1>b DEF PD, GW
  <1>tg. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
        BY TargetT, TIFacts DEF TEx, Tg, CIds
  <1>rs. \A p \in CIds : \A r \in RS(p) : r \in RS(p)'
        BY <1>b DEF RS, KeepCell
  <1>sw. \A w, u, D1, D2 : SameWay(w, u, D1, D2) => SameWay(w, u, D1, D2)'
        BY <1>0, WN_SameWay
  <1>ch. \A pr \in Pairs : /\ Len(chan[pr]) \in Nat /\ Len(chan[pr]) <= Len(chan'[pr]) /\ Len(chan'[pr]) \in Nat
                          /\ (\A i \in 1..Len(chan[pr]) : chan'[pr][i] = chan[pr][i])
        BY <1>0 DEF WNC, WNCh
  <1>wk. \A u \in Vats : \A i \in 1..Len(work[u]) : (u = v => i # 1) =>
           /\ (IF u = v THEN i - 1 ELSE i) \in 1..Len(work'[u])
           /\ work'[u][IF u = v THEN i - 1 ELSE i] = work[u][i]
        BY <1>0 DEF WNC, WNW
  <1>hd. work[v] # <<>> /\ work[v][1] = T /\ T.t \in {"notify", "conf"} /\ T.c \in CIds
        BY <1>0 DEF WNC, WNW
  <1>1. CASE y[1] = "past"
        <2> DEFINE m == y[2] c == y[3]
        <2>0. m \in MsgIds /\ c \in CIds /\ y = <<"past", m, c>>
              BY <1>1 DEF Args
        <2>1. JPast(P, m, c)
              BY <1>1 DEF Just
        <2>v. KeepCell(c, T.c) /\ cells[c].vat \in Vats
              BY <2>0, <1>b, Basics DEF CIds, CellT
        <2>2. JPWork(m, c) => JPWork(m, c)'
              <3> SUFFICES ASSUME JPWork(m, c) PROVE JPWork(m, c)'
                  OBVIOUS
              <3>0. PICK u : u = cells[c].vat
                    OBVIOUS
              <3>1. PICK key \in WKeys(m, u) : WCell(u, key) \in CIds /\ Meet(WCell(u, key), c)
                    BY <3>0 DEF JPWork
              <3>2. PICK key2, wc : key2 = (IF u = v THEN <<key[1] - 1, key[2]>> ELSE key) /\ wc = WCell(u, key)
                    OBVIOUS
              <3>3. key2 \in WKeys(m, u)' /\ WCell(u, key2)' = wc
                    BY <3>1, <3>2, <2>v, <3>0, <1>0, WN_WKeys
              <3>4. Meet(wc, c)' /\ wc \in CIds'
                    <4>1. wc \in 0..Len(cells) /\ c \in 0..Len(cells) /\ Meet(wc, c) /\ wc \in CIds
                          BY <3>1, <3>2, <2>0 DEF CIds
                    <4> QED BY <4>1, <1>b
              <3>5. cells'[c].vat = u
                    BY <2>v, <3>0 DEF KeepCell
              <3> QED BY <3>3, <3>4, <3>5 DEF JPWork
        <2>3. JPFwd(P, m, c) => JPFwd(Hs, m, c)'
              BY <2>v, <1>pp DEF JPFwd, PP, KeepCell
        <2>4. JPObj(m, c) => JPObj(m, c)'
              <3> SUFFICES ASSUME JPObj(m, c) PROVE JPObj(m, c)'
                  OBVIOUS
              <3>1. runq' = runq /\ dlv' = dlv /\ dobj' = dobj
                    BY <1>0 DEF WNC, WNW
              <3> QED BY <3>1, <2>v DEF JPObj, InRunq, NmOf, KeepCell
        <2>5. JPPend(P, m, c) => JPPend(Hs, m, c)'
              <3> SUFFICES ASSUME JPPend(P, m, c) PROVE JPPend(Hs, m, c)'
                  OBVIOUS
              <3>0. cells[c].k = "pending"
                    BY DEF JPPend
              <3>1. (T.t = "notify" /\ T.l[2] \in CIds) => c # cells[T.l[2]].for
                    BY <3>0, <1>0 DEF WNC, WNW
              <3>2. PG(P, m, c) => PG(Hs, m, c)
                    BY <3>1, <2>0 DEF PG, GW
              <3> QED BY <3>2, <2>v DEF JPPend, KeepCell
        <2>6. JPRem(P, m, c) => JPRem(Hs, m, c)'
              <3> SUFFICES ASSUME JPRem(P, m, c) PROVE JPRem(Hs, m, c)'
                  OBVIOUS
              <3> DEFINE ce == cells[c] u == ce.vat
              <3>1. ce.k = "remote" /\ cells'[c].k = "remote" /\ cells'[c].vat = u /\ cells'[c].peer = ce.peer
                    /\ cells'[c].to = ce.to
                    BY <2>v DEF JPRem, KeepCell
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
                    <4>4. <<u, ce.peer>> \in Pairs
                          BY <3>1, <2>0, <2>v DEF PeerOK, Pairs
                    <4>5. i \in 1..Len(chan'[<<w, pe>>]) /\ chan'[<<w, pe>>][i] = chan[<<w, pe>>][i]
                          BY <4>1, <4>2, <4>4, <1>ch
                    <4> QED BY <4>1, <4>2, <4>3, <4>5, <3>1 DEF JPRem, InChan
              <3>3. CASE TEx(ce.peer, u, ce.to) /\ PP(P, m, Tg(ce.peer, u, ce.to))
                    <4>1. PICK pe, w, cto : pe = ce.peer /\ w = u /\ cto = ce.to
                          OBVIOUS
                    <4>2. TEx(pe, w, cto)' /\ Tg(pe, w, cto)' = Tg(pe, w, cto) /\ PP(Hs, m, Tg(pe, w, cto))
                          BY <4>1, <3>3, <1>b, <1>pp
                    <4> QED BY <4>1, <4>2, <3>1 DEF JPRem, PP
              <3>4. CASE ~TEx(ce.peer, u, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
                         /\ PD(P, m, ce.peer, ce.to.pos)
                    <4>1. PICK pe, w, cto : pe = ce.peer /\ w = u /\ cto = ce.to
                          OBVIOUS
                    <4>2. ~TEx(pe, w, cto)' /\ PD(Hs, m, pe, cto.pos)'
                          BY <4>1, <3>4, <1>b, <1>pd
                    <4> QED BY <4>1, <4>2, <3>4, <3>1 DEF JPRem
              <3> QED BY <3>2, <3>3, <3>4 DEF JPRem
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6, <2>0 DEF Just, JPast
  <1>2. CASE y[1] = "gate"
        <2> DEFINE m == y[2] p == y[3]
        <2>0. m \in MsgIds /\ p \in CIds /\ y = <<"gate", m, p>>
              BY <1>2 DEF Args
        <2>1. JGate(P, m, p)
              BY <1>2 DEF Just
        <2>pv. KeepCell(p, T.c) /\ cells[p].vat \in Vats
              BY <2>0, <1>b, Basics DEF CIds, CellT
        <2>pv2. cells'[p].vat = cells[p].vat /\ cells'[p].nm = cells[p].nm
              BY <2>pv DEF KeepCell
        <2>2. JGTask(P, m, p) => JGTask(Hs, m, p)'
              <3> SUFFICES ASSUME JGTask(P, m, p) PROVE JGTask(Hs, m, p)'
                  OBVIOUS
              <3>1. PICK i \in 1..Len(work[cells[p].vat]) : work[cells[p].vat][i].t = "resolve"
                       /\ work[cells[p].vat][i].p = p /\ PP(P, m, work[cells[p].vat][i].c)
                    BY DEF JGTask
              <3>2. cells[p].vat = v => i # 1
                    BY <3>1, <1>hd
              <3>3. PICK i2 : i2 = IF cells[p].vat = v THEN i - 1 ELSE i
                    OBVIOUS
              <3>4. i2 \in 1..Len(work'[cells[p].vat]) /\ work'[cells[p].vat][i2] = work[cells[p].vat][i]
                    BY <3>1, <3>2, <3>3, <2>pv, <1>wk
              <3> QED BY <3>1, <3>4, <2>pv2, <1>pp DEF JGTask, PP
        <2>3. JGItem(P, m, p) => JGItem(Hs, m, p)'
              <3> SUFFICES ASSUME JGItem(P, m, p) PROVE JGItem(Hs, m, p)'
                  OBVIOUS
              <3>0. runq' = runq
                    BY <1>0 DEF WNC, WNW
              <3>1. PICK i \in 1..Len(runq[cells[p].vat]) : runq[cells[p].vat][i].k = "resolve"
                       /\ runq[cells[p].vat][i].res \in RS(p)
                       /\ runq[cells[p].vat][i].val \in CIds /\ PP(P, m, runq[cells[p].vat][i].val)
                    BY DEF JGItem
              <3>2. runq[cells[p].vat][i].res \in RS(p)' /\ runq[cells[p].vat][i].val \in CIds'
                    BY <3>1, <1>rs, <1>b, <2>0
              <3> QED BY <3>0, <3>1, <3>2, <2>pv2, <1>pp DEF JGItem, PP
        <2>4. JGLis(P, m, p) => JGLis(Hs, m, p)'
              <3> SUFFICES ASSUME JGLis(P, m, p) PROVE JGLis(Hs, m, p)'
                  OBVIOUS
              <3>0. PICK u : u = cells[p].vat
                    OBVIOUS
              <3>1. PICK r \in RS(p) :
                     \/ \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                     \/ \E w \in Vats : \E i \in 1..Len(work[w]) :
                           \/ work[w][i].t = "mix" /\ <<u, r>> \in work[w][i].ls /\ PP(P, m, work[w][i].c)
                           \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<u, r>> /\ PP(P, m, work[w][i].c)
                     \/ \E w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                    BY <3>0 DEF JGLis
              <3>2. r \in RS(p)' /\ r \in CIds /\ cells[r].for = p
                    BY <3>1, <1>rs, <2>0 DEF RS
              <3>u. cells'[p].vat = u /\ u \in Vats
                    BY <3>0, <2>pv, <2>pv2
              <3>3. \A w, j : (w \in Vats \ {u} /\ j \in 1..Len(chan[<<w, u>>])) =>
                       (FulfillPast(P, m, u, w, j) => FulfillPast(Hs, m, u, w, j)')
                    <4> SUFFICES ASSUME NEW w \in Vats \ {u}, NEW j \in 1..Len(chan[<<w, u>>]),
                                        FulfillPast(P, m, u, w, j)
                                 PROVE  FulfillPast(Hs, m, u, w, j)'
                        OBVIOUS
                    <4>p. <<w, u>> \in Pairs
                          BY <3>u DEF Pairs
                    <4>q. \A i \in 1..Len(chan[<<w, u>>]) : chan'[<<w, u>>][i] = chan[<<w, u>>][i]
                          BY <4>p, <1>ch
                    <4> PICK F, X : F = chan[<<w, u>>][j] /\ X = DescOf(F.val)
                        OBVIOUS
                    <4>0. chan'[<<w, u>>][j] = F
                          BY <4>q
                    <4>1. CASE /\ F.val.t \in {"export", "answer"}
                               /\ \/ \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                  \/ TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                          <5>1. CASE \E i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                <6>1. PICK i \in 1..(j - 1) : InChan(m, <<w, u>>, i) /\ SameWay(u, w, chan[<<w, u>>][i].to, X)
                                      BY <5>1
                                <6>2. PICK dd : dd = chan[<<w, u>>][i].to
                                      OBVIOUS
                                <6>a. Len(chan[<<w, u>>]) \in Nat /\ i \in 1..Len(chan[<<w, u>>])
                                      BY <6>1, <4>p, <1>ch
                                <6>b. chan'[<<w, u>>][i] = chan[<<w, u>>][i]
                                      BY <6>a, <4>q
                                <6>c. SameWay(u, w, dd, X)'
                                      BY <6>1, <6>2, <1>sw
                                <6>3. SameWay(u, w, dd, X)' /\ chan'[<<w, u>>][i] = chan[<<w, u>>][i]
                                      BY <6>b, <6>c
                                <6> QED BY <6>1, <6>2, <6>3, <4>0, <4>1 DEF FulfillPast, InChan
                          <5>2. CASE TEx(u, w, X) /\ PP(P, m, Tg(u, w, X))
                                <6>1. TEx(u, w, X)' /\ Tg(u, w, X)' = Tg(u, w, X) /\ PP(Hs, m, Tg(u, w, X))
                                      BY <5>2, <1>b, <1>pp
                                <6> QED BY <6>1, <4>0, <4>1 DEF FulfillPast, PP
                          <5> QED BY <5>1, <5>2, <4>1
                    <4>2. CASE F.val.t \in {"import-object", "import-promise"} /\ F.val.pos \in CIds /\ PP(P, m, F.val.pos)
                          BY <4>2, <4>0, <1>b, <1>pp DEF FulfillPast, PP
                    <4>3. CASE F.val.t = "give" /\ PD(P, m, F.val.exporter, F.val.gift)
                          BY <4>3, <4>0, <1>pd DEF FulfillPast
                    <4>4. CASE /\ F.val.t = "answer" /\ ~TEx(u, w, X) /\ X.pos[1] = "g"
                               /\ PD(P, m, u, X.pos)
                          <5>0. X.t = "answer"
                                BY <4>4 DEF DescOf
                          <5>1. ~TEx(u, w, X)' /\ PD(Hs, m, u, X.pos)'
                                BY <5>0, <4>4, <1>b, <1>pd
                          <5> QED BY <5>1, <4>4, <4>0 DEF FulfillPast
                    <4> QED BY <4>1, <4>2, <4>3, <4>4 DEF FulfillPast
              <3>4. CASE \E e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                    <4>1. PICK e2 \in CIds : cells[e2].k \in {"pending", "remote"} /\ <<u, r>> \in cells[e2].ls /\ PP(P, m, e2)
                          BY <3>4
                    <4>2. KeepCell(e2, T.c) /\ e2 \in CIds'
                          BY <4>1, <1>b
                    <4> QED BY <4>1, <4>2, <3>2, <3>u, <1>pp DEF JGLis, PP, KeepCell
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
                    <4>2. CASE ~(w = v /\ i = 1)
                          <5>1. PICK i2 : i2 = IF w = v THEN i - 1 ELSE i
                                OBVIOUS
                          <5>2. i2 \in 1..Len(work'[w]) /\ work'[w][i2] = work[w][i]
                                BY <4>2, <5>1, <1>wk
                          <5> QED BY <4>1, <5>2, <3>2, <3>u, <1>pp DEF JGLis, PP
                    <4>3. CASE w = v /\ i = 1
                          \* the head task: a confirmation hand-off (a notify task's gate is in GW)
                          <5>1. T.l = <<u, r>> /\ PP(P, m, T.c) /\ T.t \in {"notify", "conf"}
                                BY <4>1, <4>3, <1>hd
                          <5>2. T.t = "conf"
                                <6>1. CASE T.t = "notify"
                                      <7>1. y \in GW(T)
                                            BY <6>1, <5>1, <3>2, <2>0, <1>2 DEF GW
                                      <7> QED BY <7>1
                                <6> QED BY <6>1, <5>1
                          <5>3. WNA1(v, T) \/ WNA2(v, T)
                                BY <5>2 DEF WAny, WNB, WNC2
                          <5>4. <<"past", m, T.c>> \in Hs /\ T.l[2] \in CIds /\ T.l[1] = u /\ T.l[2] = r
                                BY <5>1, <3>2, <1>pp DEF PP
                          <5>5. \E j \in 1..Len(chan'[<<v, T.l[1]>>]) : /\ chan'[<<v, T.l[1]>>][j].op = "fulfill"
                                                                       /\ chan'[<<v, T.l[1]>>][j].res = T.l[2]
                                                                       /\ FulfillPast(Hs, m, T.l[1], v, j)'
                                BY <5>3, <5>4, <1>0, <2>0, WN_HandOff
                          <5>6. v \in Vats \ {u}
                                BY <5>4, <1>0 DEF WNC, WNW
                          <5> QED BY <5>4, <5>5, <5>6, <3>2, <3>u DEF JGLis
                    <4> QED BY <4>2, <4>3
              <3>6. CASE \E w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                    <4>0. PICK w \in Vats \ {u} : \E j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                          BY <3>6
                    <4>1. PICK j \in 1..Len(chan[<<w, u>>]) :
                           chan[<<w, u>>][j].op = "fulfill" /\ chan[<<w, u>>][j].res = r /\ FulfillPast(P, m, u, w, j)
                          BY <4>0
                    <4>p. <<w, u>> \in Pairs
                          BY <3>u DEF Pairs
                    <4>2. FulfillPast(Hs, m, u, w, j)' /\ j \in 1..Len(chan'[<<w, u>>]) /\ chan'[<<w, u>>][j] = chan[<<w, u>>][j]
                          BY <4>1, <4>p, <3>3, <1>ch
                    <4> QED BY <4>1, <4>2, <3>2, <3>u DEF JGLis
              <3> QED BY <3>1, <3>4, <3>5, <3>6
        <2>5. JGWd(P, m, p) => JGWd(Hs, m, p)'
              BY <2>pv2, <1>pd, <2>0 DEF JGWd, NmOf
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
              <3>a. fl2 \in CIds /\ KeepCell(fl2, T.c) /\ fl2 # T.c
                    BY <3>2, <1>b, <1>hd, <1>0 DEF FlOf, WNC, WNW
              <3>b. fl2 \in FlOf(p)' /\ NmOf(p)' = NmOf(p)
                    BY <3>a, <3>2, <2>0, <1>b, <2>pv2 DEF FlOf, NmOf, KeepCell
              <3>c. cells'[p].vat = hh /\ NmOf(fl2)'[2] = ss /\ cells'[fl2].k = "flush"
                    /\ cells'[fl2].tgt = cells[fl2].tgt /\ cells[fl2].tgt \in 0..Len(cells)
                    /\ cells'[fl2].rs = cells[fl2].rs
                    BY <3>0, <3>3, <3>a, <2>pv2, <3>2, Basics DEF NmOf, CIds, CellT, KeepCell
              <3>4. CASE \E i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl2].tgt)
                               /\ ConfBehind(fl2, hh, ss, i)
                    <4>1. PICK i \in 1..Len(chan[<<hh, ss>>]) : InChan(m, <<hh, ss>>, i)
                               /\ TEx(ss, hh, chan[<<hh, ss>>][i].to)
                               /\ Meet(Tg(ss, hh, chan[<<hh, ss>>][i].to), cells[fl2].tgt)
                               /\ ConfBehind(fl2, hh, ss, i)
                          BY <3>4
                    <4>p. <<hh, ss>> \in Pairs
                          <5>1. NmOf(fl2)[1] = "fl" /\ NmOf(fl2)[3] = NmOf(p)[2] /\ fl2 \in CIds
                                BY <3>2 DEF FlOf
                          <5>2. hh = NmOf(p)[2]
                                BY <3>0, <3>1, <2>0 DEF NmVat
                          <5>3. ss \in Vats
                                <6>1. NmOf(fl2) \in TagT(Len(cells), nmsg)
                                      BY <5>1, Basics DEF NmOf, CIds, CellT
                                <6> QED BY <6>1, <5>1, <3>3 DEF TagT
                          <5> QED BY <5>1, <5>2, <5>3, <3>3, <2>pv, <3>0 DEF FlDiff, Pairs
                    <4>2. PICK tt, ft, dd : tt = Tg(ss, hh, chan[<<hh, ss>>][i].to) /\ ft = cells[fl2].tgt
                             /\ dd = chan[<<hh, ss>>][i].to
                          OBVIOUS
                    <4>3. Meet(tt, ft)'
                          <5>1. tt \in CIds
                                BY <4>1, <4>2, <1>tg
                          <5> QED BY <5>1, <4>1, <4>2, <3>c, <1>b DEF CIds
                    <4>4. ConfBehind(fl2, hh, ss, i)'
                          <5>0. \A j \in 1..Len(chan[<<hh, ss>>]) : chan'[<<hh, ss>>][j] = chan[<<hh, ss>>][j]
                                /\ Len(chan[<<hh, ss>>]) \in Nat /\ Len(chan'[<<hh, ss>>]) \in Nat
                                /\ Len(chan[<<hh, ss>>]) <= Len(chan'[<<hh, ss>>])
                                BY <4>p, <1>ch
                          <5>2. CASE \E j \in (i + 1)..Len(chan[<<hh, ss>>]) :
                                  chan[<<hh, ss>>][j].op = "fulfill" /\ chan[<<hh, ss>>][j].res = cells[fl2].rs
                                <6>1. PICK j \in (i + 1)..Len(chan[<<hh, ss>>]) :
                                        chan[<<hh, ss>>][j].op = "fulfill" /\ chan[<<hh, ss>>][j].res = cells[fl2].rs
                                      BY <5>2
                                <6>2. j \in (i + 1)..Len(chan'[<<hh, ss>>]) /\ chan'[<<hh, ss>>][j] = chan[<<hh, ss>>][j]
                                      BY <6>1, <5>0
                                <6> QED BY <6>1, <6>2, <3>c DEF ConfBehind
                          <5>3. CASE \E k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                  /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl2].rs
                                <6>1. PICK k \in 1..Len(work[hh]) : work[hh][k].t = "send" /\ work[hh][k].to = ss
                                        /\ work[hh][k].M.op = "fulfill" /\ work[hh][k].M.res = cells[fl2].rs
                                      BY <5>3
                                <6>2. hh = v => k # 1
                                      BY <6>1, <1>hd
                                <6>3. PICK k2 : k2 = IF hh = v THEN k - 1 ELSE k
                                      OBVIOUS
                                <6>4. k2 \in 1..Len(work'[hh]) /\ work'[hh][k2] = work[hh][k]
                                      BY <6>1, <6>2, <6>3, <2>pv, <3>0, <1>wk
                                <6> QED BY <6>1, <6>4, <3>c DEF ConfBehind
                          <5> QED BY <5>2, <5>3, <4>1 DEF ConfBehind
                    <4>5. TEx(ss, hh, dd)' /\ Tg(ss, hh, dd)' = tt /\ i \in 1..Len(chan'[<<hh, ss>>])
                          /\ chan'[<<hh, ss>>][i] = chan[<<hh, ss>>][i]
                          BY <4>1, <4>2, <1>b, <4>p, <1>ch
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
              BY <1>0, <1>pp DEF WNC, WNW, JDDep, PP
        <2>3. JDItem(P, m, w, g) => JDItem(Hs, m, w, g)'
              BY <1>0, <1>pp DEF WNC, WNW, JDItem, PP
        <2>4. JDChan(P, m, w, g) => JDChan(Hs, m, w, g)'
              <3> SUFFICES ASSUME JDChan(P, m, w, g) PROVE JDChan(Hs, m, w, g)'
                  OBVIOUS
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
              <3>p. <<s2, w>> \in Pairs
                    BY <2>0 DEF Pairs
              <3>0. \A j \in 1..Len(chan[<<s2, w>>]) : chan'[<<s2, w>>][j] = chan[<<s2, w>>][j]
                    /\ Len(chan[<<s2, w>>]) \in Nat /\ Len(chan'[<<s2, w>>]) \in Nat
                    /\ Len(chan[<<s2, w>>]) <= Len(chan'[<<s2, w>>])
                    BY <3>p, <1>ch
              <3>2. PICK X, Dq : Dq = chan[<<s2, w>>][i] /\ X = DescOf(Dq.val)
                    OBVIOUS
              <3>q. i \in 1..Len(chan'[<<s2, w>>]) /\ chan'[<<s2, w>>][i] = Dq
                    BY <3>0, <3>2
              <3>3. CASE \E j \in 1..(i - 1) : InChan(m, <<s2, w>>, j) /\ SameWay(w, s2, chan[<<s2, w>>][j].to, X)
                    <4>1. PICK j \in 1..(i - 1) : InChan(m, <<s2, w>>, j) /\ SameWay(w, s2, chan[<<s2, w>>][j].to, X)
                          BY <3>3
                    <4>2. PICK dd : dd = chan[<<s2, w>>][j].to
                          OBVIOUS
                    <4>3. SameWay(w, s2, dd, X)' /\ chan'[<<s2, w>>][j] = chan[<<s2, w>>][j]
                          BY <4>1, <4>2, <1>sw, <3>0
                    <4> QED BY <3>q, <3>1, <3>2, <4>1, <4>2, <4>3, <2>0 DEF JDChan, InChan
              <3>4. CASE TEx(w, s2, X) /\ PP(P, m, Tg(w, s2, X))
                    <4>1. TEx(w, s2, X)' /\ Tg(w, s2, X)' = Tg(w, s2, X) /\ PP(Hs, m, Tg(w, s2, X))
                          BY <3>4, <1>b, <1>pp
                    <4> QED BY <4>1, <3>q, <3>1, <3>2, <2>0 DEF JDChan, PP
              <3>5. CASE ~TEx(w, s2, X) /\ Dq.val.t = "answer" /\ Dq.val.pos[1] = "g" /\ PD(P, m, w, Dq.val.pos)
                    <4>0. X.t = "answer"
                          BY <3>5, <3>2 DEF DescOf
                    <4>a. PICK gp : gp = Dq.val.pos
                          OBVIOUS
                    <4>1. ~TEx(w, s2, X)' /\ PD(Hs, m, w, gp)'
                          BY <3>5, <4>0, <4>a, <1>b, <1>pd
                    <4> QED BY <4>1, <4>a, <3>5, <3>q, <3>1, <3>2, <2>0 DEF JDChan
              <3> QED BY <3>1, <3>2, <3>3, <3>4, <3>5
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>0 DEF Just, JDGate
  <1> QED BY <1>1, <1>2, <1>3 DEF Args

LEMMA WN_Holds ==
  ASSUME TI, FwdOK, ConfAlone, PeerOK, NmVat, FlDiff, NEW v \in Vats, NEW T, WNC(v, T), WAny(v, T),
         NEW x \in Args, x \notin GW(T), Holds(x)
  PROVE  Holds(x)'
  <1>0. PICK Hs : Hs = HSet'
        OBVIOUS
  <1>b. Args \subseteq Args'
        BY WN_Basic
  <1>1. (Hs \cap Args) \cup GW(T) \in SUBSET Args
        BY DEF GW
  <1>2. PreFixed((Hs \cap Args) \cup GW(T))
        <2> SUFFICES ASSUME NEW y \in Args, Just((Hs \cap Args) \cup GW(T), y)
                     PROVE  y \in (Hs \cap Args) \cup GW(T)
            BY DEF PreFixed
        <2>1. CASE y \in GW(T)
              BY <2>1
        <2>2. CASE y \notin GW(T)
              <3>1. Just(Hs, y)'
                    BY <2>2, <1>0, WN_Just
              <3>2. Just(HSet, y)'
                    BY <3>1, <1>0
              <3>3. Holds(y)'
                    BY <3>2, <1>b, LfpFoldP
              <3> QED BY <3>3, <1>0, <1>b DEF HSet
        <2> QED BY <2>1, <2>2
  <1>3. x \in (Hs \cap Args) \cup GW(T)
        BY <1>1, <1>2 DEF Holds
  <1> QED BY <1>3, <1>0, <1>b DEF HSet

\* OrdCore is kept by a notification at a remote reference (replacement rule)
THEOREM WN_OrdCore ==
  ASSUME TI, Rule = "replace", FwdOK, ConfAlone, NVat, PeerOK, LisKind, NmVat, FlDiff, OrdCore,
         NEW v \in Vats, WNotifyRemote(v)
  PROVE  OrdCore'
  <1> PICK T : WNC(v, T) /\ WAny(v, T)
      BY WN_Facts DEF WAny
  <1>0. WNC(v, T) /\ WAny(v, T)
        OBVIOUS
  <1>b. /\ CIds \subseteq CIds' /\ Args \subseteq Args' /\ GiftIds \subseteq GiftIds'
        /\ \A w, u, D : TEx(w, u, D) => TEx(w, u, D)'
        /\ \A w, u, D : D.t = "answer" => TEx(w, u, D)' = TEx(w, u, D)
        /\ \A w, u, D : Tg(w, u, D)' = Tg(w, u, D)
        /\ \A c \in CIds : KeepCell(c, T.c)
        /\ \A c \in CIds' \ CIds : cells'[c].k \in {"flush", "res"}
        /\ \A a, b : a \in 0..Len(cells) /\ b \in 0..Len(cells) /\ Meet(a, b) => Meet(a, b)'
        BY <1>0, WN_Basic
  <1>w. /\ runq' = runq /\ dlv' = dlv /\ dobj' = dobj /\ sent' = sent /\ nmsg' = nmsg
        /\ (T.t = "notify" /\ T.l[2] \in CIds) => (cells[T.l[2]].for \in CIds /\ cells[cells[T.l[2]].for].k # "pending")
        BY <1>0 DEF WNC, WNW
  <1>s. Sent' = Sent /\ Sent \subseteq MsgIds
        <2>1. nmsg \in 0..MaxMsgs /\ MaxMsgs \in Nat
              BY DEF TI, TypeOK, TNm
        <2> QED BY <2>1, <1>w DEF Sent, MsgIds
  <1>tg. \A w, u, D : TEx(w, u, D) => Tg(w, u, D) \in CIds
        BY TargetT, TIFacts DEF TEx, Tg, CIds
  <1>ch. \A pr \in Pairs : /\ Len(chan[pr]) \in Nat /\ Len(chan[pr]) <= Len(chan'[pr]) /\ Len(chan'[pr]) \in Nat
                          /\ (\A i \in 1..Len(chan[pr]) : chan'[pr][i] = chan[pr][i])
                          /\ (\A i \in (Len(chan[pr]) + 1)..Len(chan'[pr]) : chan'[pr][i].op # "deliver")
        BY <1>0 DEF WNC, WNCh
  <1>h. \A m \in MsgIds : /\ \A c \in CIds : Past(m, c) => Past(m, c)'
                         /\ \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
        <2> SUFFICES ASSUME NEW m \in MsgIds
                     PROVE  /\ \A c \in CIds : Past(m, c) => Past(m, c)'
                            /\ \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
            OBVIOUS
        <2>1. \A c \in CIds : Past(m, c) => Past(m, c)'
              <3> SUFFICES ASSUME NEW c \in CIds, Past(m, c) PROVE Past(m, c)'
                  OBVIOUS
              <3>1. <<"past", m, c>> \in Args /\ <<"past", m, c>> \notin GW(T)
                    BY DEF Args, GW
              <3> QED BY <3>1, <1>0, WN_Holds DEF Past
        <2>2. \A w \in Vats, g \in GiftIds : DGate(m, w, g) => DGate(m, w, g)'
              <3> SUFFICES ASSUME NEW w \in Vats, NEW g \in GiftIds, DGate(m, w, g) PROVE DGate(m, w, g)'
                  OBVIOUS
              <3>1. <<"dgate", m, w, g>> \in Args /\ <<"dgate", m, w, g>> \notin GW(T)
                    BY DEF Args, GW
              <3> QED BY <3>1, <1>0, <1>b, WN_Holds DEF DGate
        <2> QED BY <2>1, <2>2
  <1> SUFFICES ASSUME NEW m1 \in Sent, NEW m2 \in Sent, m1 < m2, SameStream(m1, m2)
               PROVE  Ahead(m1, m2)'
      BY <1>s, <1>w DEF OrdCore, SameStream
  <1>4. Ahead(m1, m2) /\ m1 \in MsgIds /\ m2 \in MsgIds
        BY <1>s DEF OrdCore
  <1>5. AhDlv(m1, m2)'
        BY <1>4, <1>w DEF Ahead, AhDlv
  <1>6. AhRunq(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW i \in 1..Len(runq[u]), InRunq(m2, u, i)
                     PROVE  \/ dlv[m1] # 0 /\ dobj[m1] = cells'[runq[u][i].obj].nm[2]
                            \/ \E j \in 1..(i - 1) : InRunq(m1, u, j) /\ runq[u][j].obj = runq[u][i].obj
            BY <1>w DEF AhRunq, NmOf, InRunq
        <2>1. runq[u][i].obj \in CIds
              <3>1. runq[u] \in Seq(ItemT(Len(cells), nmsg)) /\ runq[u][i].k = "app"
                    BY DEF TI, TypeOK, TRunq, InRunq
              <3> QED BY <3>1, Basics DEF ItemT, CIds
        <2>2. cells'[runq[u][i].obj].nm = NmOf(runq[u][i].obj)
              BY <2>1, <1>b DEF KeepCell, NmOf
        <2> QED BY <2>2, <1>4 DEF Ahead, AhRunq
  <1>7. AhWork(m1, m2)'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW k2, k2 \in WKeys(m2, u)'
                     PROVE  \/ \E k1 \in WKeys(m1, u)' : LexLt(k1, k2) /\ Meet(WCell(u, k1), WCell(u, k2))'
                            \/ Past(m1, WCell(u, k2))'
            BY DEF AhWork
        <2>0. PICK k2b : k2b = IF u = v THEN <<k2[1] + 1, k2[2]>> ELSE k2
              OBVIOUS
        <2>1. k2b \in WKeys(m2, u) /\ WCell(u, k2)' = WCell(u, k2b)
              BY <2>0, <1>0, WN_WKeys
        <2>t. \A key \in WKeys(m1, u) \cup WKeys(m2, u) : WCell(u, key) \in 0..Len(cells)
              <3>1. work[u] \in Seq(TaskT(Len(cells), nmsg))
                    BY DEF TI, TypeOK, TWork
              <3> QED BY <3>1 DEF WKeys, WCell, TaskT, TaskR
        <2>3. \/ \E k1 \in WKeys(m1, u) : LexLt(k1, k2b) /\ Meet(WCell(u, k1), WCell(u, k2b))
              \/ Past(m1, WCell(u, k2b))
              BY <2>1, <1>4 DEF Ahead, AhWork
        <2>4. CASE \E k1 \in WKeys(m1, u) : LexLt(k1, k2b) /\ Meet(WCell(u, k1), WCell(u, k2b))
              <3>1. PICK k1 \in WKeys(m1, u) : LexLt(k1, k2b) /\ Meet(WCell(u, k1), WCell(u, k2b))
                    BY <2>4
              <3>2. PICK k1s, a, b : k1s = (IF u = v THEN <<k1[1] - 1, k1[2]>> ELSE k1)
                                    /\ a = WCell(u, k1) /\ b = WCell(u, k2b)
                    OBVIOUS
              <3>3. k1s \in WKeys(m1, u)' /\ WCell(u, k1s)' = a
                    BY <3>1, <3>2, <1>0, WN_WKeys
              <3>4. LexLt(k1s, k2)
                    <4>1. k2 \in WKeys(m2, u)' /\ k1 \in WKeys(m1, u)
                          OBVIOUS
                    <4>2. k2 = (IF u = v THEN <<k2b[1] - 1, k2b[2]>> ELSE k2b)
                          <5>1. k2[1] \in Nat /\ k2 = <<k2[1], k2[2]>>
                                BY <4>1 DEF WKeys
                          <5> QED BY <5>1, <2>0
                    <4>3. k1[1] \in Nat /\ k2b[1] \in Nat /\ k1 = <<k1[1], k1[2]>> /\ k2b = <<k2b[1], k2b[2]>>
                          BY <4>1, <2>1 DEF WKeys
                    <4> QED BY <4>2, <4>3, <3>1, <3>2 DEF LexLt
              <3>5. Meet(a, b)'
                    BY <3>1, <3>2, <2>1, <2>t, <1>b
              <3> QED BY <3>3, <3>4, <3>5, <3>2, <2>1
        <2>5. CASE Past(m1, WCell(u, k2b))
              <3>1. PICK b : b = WCell(u, k2b)
                    OBVIOUS
              <3>2. b \in CIds
                    BY <3>1, <2>5, HoldsArgs DEF Past, Args
              <3>3. Past(m1, b)'
                    BY <3>1, <3>2, <2>5, <1>h, <1>4
              <3> QED BY <3>1, <3>3, <2>1
        <2> QED BY <2>3, <2>4, <2>5
  <1>8. AhQ(m1, m2)'
        <2> SUFFICES ASSUME NEW p \in CIds', cells'[p].k = "pending", NEW i \in 1..Len(cells'[p].q),
                            cells'[p].q[i].msg = m2
                     PROVE  \/ \E j \in 1..(i - 1) : cells'[p].q[j].msg = m1
                            \/ Gate(m1, p)'
            BY DEF AhQ
        <2>1. p \in CIds /\ cells'[p].q = cells[p].q /\ cells[p].k = "pending"
              BY <1>b DEF KeepCell
        <2>2. \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              \/ Gate(m1, p)
              BY <2>1, <1>4 DEF Ahead, AhQ
        <2>3. CASE \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
              BY <2>3, <2>1
        <2>4. CASE Gate(m1, p)
              <3>1. <<"gate", m1, p>> \in Args /\ <<"gate", m1, p>> \notin GW(T)
                    BY <2>1, <1>4, <1>w DEF Args, GW
              <3> QED BY <3>1, <2>4, <1>0, WN_Holds DEF Gate
        <2> QED BY <2>2, <2>3, <2>4
  <1>9. AhChan(m1, m2)'
        <2> SUFFICES ASSUME NEW pr \in Pairs, NEW i \in 1..Len(chan'[pr]), InChan(m2, pr, i)'
                     PROVE  \/ \E j \in 1..(i - 1) : InChan(m1, pr, j)' /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)'
                            \/ TEx(pr[2], pr[1], chan[pr][i].to)' /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))'
                            \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to)' /\ chan'[pr][i].to.t = "answer"
                               /\ chan'[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)'
            BY DEF AhChan
        <2>0. i \in 1..Len(chan[pr]) /\ chan'[pr][i] = chan[pr][i] /\ InChan(m2, pr, i)
              /\ \A j \in 1..Len(chan[pr]) : chan'[pr][j] = chan[pr][j]
              <3>1. ~(i > Len(chan[pr]))
                    BY <1>ch DEF InChan
              <3> QED BY <3>1, <1>ch DEF InChan
        <2>4. pr[2] \in Vats
              BY DEF Pairs
        <2>5. \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              \/ TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              \/ /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                 /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              BY <2>0, <1>4 DEF Ahead, AhChan
        <2>7. CASE TEx(pr[2], pr[1], chan[pr][i].to) /\ Past(m1, Tg(pr[2], pr[1], chan[pr][i].to))
              <3>0. PICK tg2, dd : tg2 = Tg(pr[2], pr[1], chan[pr][i].to) /\ dd = chan[pr][i].to
                    OBVIOUS
              <3>1. tg2 \in CIds /\ Past(m1, tg2)
                    BY <3>0, <2>7, <1>tg
              <3>2. Past(m1, tg2)'
                    BY <3>1, <1>h, <1>4
              <3>4. TEx(pr[2], pr[1], dd)' /\ Tg(pr[2], pr[1], dd)' = tg2
                    BY <3>0, <1>b, <2>7
              <3>5. chan'[pr][i].to = dd
                    BY <3>0, <2>0
              <3> QED BY <3>2, <3>4, <3>5, <3>0
        <2>8. CASE /\ ~TEx(pr[2], pr[1], chan[pr][i].to) /\ chan[pr][i].to.t = "answer"
                   /\ chan[pr][i].to.pos[1] = "g" /\ DGate(m1, pr[2], chan[pr][i].to.pos)
              <3>0. PICK dd : dd = chan[pr][i].to
                    OBVIOUS
              <3>1. dd.pos \in GiftIds /\ DGate(m1, pr[2], dd.pos)
                    BY <3>0, <2>8 DEF DGate
              <3>2. DGate(m1, pr[2], dd.pos)'
                    BY <3>1, <1>h, <2>4, <1>4
              <3>3. ~TEx(pr[2], pr[1], dd)'
                    BY <3>0, <2>8, <1>b
              <3> QED BY <3>0, <3>2, <3>3, <2>8, <2>0
        <2>9. CASE \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
              <3>1. PICK j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(pr[2], pr[1], chan[pr][j].to, chan[pr][i].to)
                    BY <2>9
              <3>2. PICK d1, d2 : d1 = chan[pr][j].to /\ d2 = chan[pr][i].to
                    OBVIOUS
              <3>a. j \in 1..Len(chan[pr])
                    BY <3>1, <2>0, <1>ch
              <3>b. chan'[pr][j] = chan[pr][j] /\ chan'[pr][i] = chan[pr][i]
                    BY <3>a, <2>0
              <3>c. SameWay(pr[2], pr[1], d1, d2)'
                    BY <3>1, <3>2, <1>0, WN_SameWay
              <3>d. InChan(m1, pr, j)' /\ chan'[pr][j].to = d1 /\ chan'[pr][i].to = d2
                    BY <3>b, <3>1, <3>2 DEF InChan
              <3> QED BY <3>1, <3>c, <3>d
        <2> QED BY <2>5, <2>7, <2>8, <2>9
  <1> QED BY <1>5, <1>6, <1>7, <1>8, <1>9 DEF Ahead
=============================================================================

