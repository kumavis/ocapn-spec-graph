------------------------- MODULE OrderingGenV2Inv --------------------------
(***************************************************************************)
(* The candidate inductive invariant of ../../check/OrderingGenInv.tla,    *)
(* ported to OrderingGenV2 (TLC).  Old cell ids are numbers; a test on the *)
(* shape of an old id reads the cell's name nm; a fulfill's resolver is    *)
(* the field res.  Nothing else changed.                                   *)
(***************************************************************************)
EXTENDS OrderingGenV2Props

Kd == MaxCells + 3
CIds == 1..Len(cells)

InRunq(m, v, i) == runq[v][i].k = "app" /\ runq[v][i].msg = m
InQ(m, p, i)    == cells[p].k = "pending" /\ cells[p].q[i].msg = m
InChan(m, pr, i) == chan[pr][i].op = "deliver" /\ chan[pr][i].msg = m
WKeys(m, v) ==
  {<<i, j>> \in (1..Len(work[v])) \X (0..MaxMsgs) :
      \/ j = 0 /\ work[v][i].t = "route" /\ work[v][i].m = m
      \/ j > 0 /\ work[v][i].t = "mix" /\ j <= Len(work[v][i].q) /\ work[v][i].q[j].msg = m}
LexLt(a, b) == a[1] < b[1] \/ (a[1] = b[1] /\ a[2] < b[2])
WCell(v, key) == work[v][key[1]].c

Places(m) ==
  UNION {{<<"runq", v, i>> : i \in {i \in 1..Len(runq[v]) : InRunq(m, v, i)}} : v \in Vats}
  \cup UNION {{<<"q", p, i>> : i \in {i \in 1..Len(cells[p].q) : cells[p].q[i].msg = m}}
               : p \in {p \in CIds : cells[p].k = "pending"}}
  \cup UNION {{<<"chan", pr, i>> : i \in {i \in 1..Len(chan[pr]) : InChan(m, pr, i)}} : pr \in Pairs}
  \cup UNION {{<<"work", v, k>> : k \in WKeys(m, v)} : v \in Vats}
Conservation == \A m \in MsgIds :
  IF m \in Sent /\ dlv[m] = 0 THEN Cardinality(Places(m)) = 1 ELSE Places(m) = {}

EndF[n \in 0..Kd, c \in CIds] ==
  IF n = 0 \/ cells[c].k # "fwd" THEN c ELSE EndF[n - 1, cells[c].nxt]
Kc == Len(cells)
Chain(c) == {EndF[n, c] : n \in 0..Kc}
Meet(a, b) == Chain(a) \cap Chain(b) # {}

TEx(w, v, D) == TExists(tbl, cells, w, v, D)
Tg(w, v, D)  == Target(tbl, w, v, D)
SameWay(w, v, D1, D2) ==
  \/ D1 = D2
  \/ TEx(w, v, D1) /\ TEx(w, v, D2) /\ Meet(Tg(w, v, D1), Tg(w, v, D2))

FlOf(fp) == {fl \in CIds : NmOf(fl)[1] = "fl" /\ NmOf(fl)[3] = NmOf(fp)[2] /\ NmOf(fl)[4] = NmOf(fp)[3]}

\* Phase 3: the Holder's confirmation of flush fl (a fulfill of fl's
\* resolver) is behind position i on H -> S, or still in H's work.
ConfBehind(fl, H, S, i) ==
  \/ \E j \in (i + 1)..Len(chan[<<H, S>>]) :
        chan[<<H, S>>][j].op = "fulfill" /\ chan[<<H, S>>][j].res = cells[fl].rs
  \/ \E k \in 1..Len(work[H]) : work[H][k].t = "send" /\ work[H][k].to = S
        /\ work[H][k].M.op = "fulfill" /\ work[H][k].M.res = cells[fl].rs
\* Phase 3: TRUE is the strengthened flush clause of Gate; a cfg may replace
\* it by FALSE (StrongFl <- FalseOp) to test the phase-2 clause.
StrongFl == TRUE
\* Phase 3: a fulfill or a deposit that carries a gift answer not yet made
\* at the receiver (its withdraw still on the way) is past m if m is past
\* the gift's deposit, as JPRem already allows for a reference that names it
\* (needed by the hand-off of WNotifyRemote; README, Phase 3).
GiftWait == TRUE
FalseOp == FALSE

GiftIds == {"g"} \X CIds
Args == ({"past"} \X MsgIds \X CIds) \cup ({"gate"} \X MsgIds \X CIds)
        \cup ({"dgate"} \X MsgIds \X Vats \X GiftIds)
DescOf(x) == [t |-> x.t, pos |-> x.pos]

Rf[n \in 0..Kd, x \in Args] ==
  LET Past(k, m, c)     == Rf[k, <<"past", m, c>>]
      Gate(k, m, p)     == Rf[k, <<"gate", m, p>>]
      DGate(k, m, w, g) == IF g \in GiftIds THEN Rf[k, <<"dgate", m, w, g>>] ELSE FALSE
  IN
  IF n = 0 THEN FALSE
  ELSE CASE x[1] = "past" ->
    LET m == x[2] c == x[3] v == cells[c].vat ce == cells[c] IN
    \/ \E key \in WKeys(m, v) : WCell(v, key) \in CIds /\ Meet(WCell(v, key), c)
    \/ ce.k = "fwd" /\ Past(n - 1, m, ce.nxt)
    \/ /\ ce.k = "obj"
       /\ \/ \E i \in 1..Len(runq[v]) : (InRunq(m, v, i) /\ runq[v][i].obj = c)
          \/ dlv[m] # 0 /\ dobj[m] = NmOf(c)[2]
    \/ /\ ce.k = "pending"
       /\ \/ \E i \in 1..Len(ce.q) : ce.q[i].msg = m
          \/ Gate(n - 1, m, c)
    \/ ce.k = "remote" /\
         \/ \E i \in 1..Len(chan[<<v, ce.peer>>]) :
               InChan(m, <<v, ce.peer>>, i) /\ SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to)
         \/ TEx(ce.peer, v, ce.to) /\ Past(n - 1, m, Tg(ce.peer, v, ce.to))
         \/ /\ ~TEx(ce.peer, v, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
            /\ DGate(n - 1, m, ce.peer, ce.to.pos)
  [] x[1] = "gate" ->
    LET m == x[2] p == x[3] v == cells[p].vat
        RS == {r \in CIds : cells[r].k = "res" /\ cells[r].for = p}
        FulfillPast(u, j) ==
          LET F == chan[<<u, v>>][j] X == DescOf(F.val) IN
          \/ /\ F.val.t \in {"export", "answer"}
             /\ \/ \E i \in 1..(j - 1) : InChan(m, <<u, v>>, i) /\ SameWay(v, u, chan[<<u, v>>][i].to, X)
                \/ TEx(v, u, X) /\ Past(n - 1, m, Tg(v, u, X))
          \/ /\ F.val.t \in {"import-object", "import-promise"}
             /\ F.val.pos \in CIds /\ Past(n - 1, m, F.val.pos)
          \/ F.val.t = "give" /\ DGate(n - 1, m, F.val.exporter, F.val.gift)
          \/ /\ GiftWait /\ F.val.t = "answer" /\ ~TEx(v, u, X) /\ X.pos[1] = "g"
             /\ DGate(n - 1, m, v, X.pos)
    IN
    \/ \E i \in 1..Len(work[v]) : work[v][i].t = "resolve" /\ work[v][i].p = p
          /\ Past(n - 1, m, work[v][i].c)
    \/ \E i \in 1..Len(runq[v]) : runq[v][i].k = "resolve" /\ runq[v][i].res \in RS
          /\ runq[v][i].val \in CIds /\ Past(n - 1, m, runq[v][i].val)
    \/ \E r \in RS :
         \/ \E e2 \in CIds : cells[e2].k \in {"pending", "remote"}
               /\ <<v, r>> \in cells[e2].ls /\ Past(n - 1, m, e2)
         \/ \E w \in Vats : \E i \in 1..Len(work[w]) :
               \/ work[w][i].t = "mix" /\ <<v, r>> \in work[w][i].ls /\ Past(n - 1, m, work[w][i].c)
               \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<v, r>>
                  /\ Past(n - 1, m, work[w][i].c)
         \/ \E u \in Vats \ {v} : \E j \in 1..Len(chan[<<u, v>>]) :
               chan[<<u, v>>][j].op = "fulfill" /\ chan[<<u, v>>][j].res = r /\ FulfillPast(u, j)
    \/ NmOf(p)[1] = "ans" /\ NmOf(p)[4][1] = "g" /\ DGate(n - 1, m, v, NmOf(p)[4])
    \/ NmOf(p)[1] = "fp" /\ \E fl \in FlOf(p) :
         LET S == NmOf(fl)[2] H == v IN
         /\ cells[fl].k = "flush"
         /\ \/ \E i \in 1..Len(chan[<<H, S>>]) : InChan(m, <<H, S>>, i)
                  /\ TEx(S, H, chan[<<H, S>>][i].to)
                  /\ Meet(Tg(S, H, chan[<<H, S>>][i].to), cells[fl].tgt)
                  /\ (StrongFl => ConfBehind(fl, H, S, i))
            \/ Past(n - 1, m, cells[fl].tgt)
  [] x[1] = "dgate" ->
    LET m == x[2] w == x[3] g == x[4] IN
    \/ \E d \in deposits[w] : d[1] = g /\ Past(n - 1, m, d[2])
    \/ \E i \in 1..Len(runq[w]) : runq[w][i].k = "deposit" /\ runq[w][i].gift = g
          /\ Past(n - 1, m, runq[w][i].cell)
    \/ \E s \in Vats \ {w} : \E i \in 1..Len(chan[<<s, w>>]) :
          LET Dp == chan[<<s, w>>][i] IN
          /\ Dp.op = "deposit" /\ Dp.gift = g
          /\ \/ \E j \in 1..(i - 1) : InChan(m, <<s, w>>, j)
                  /\ SameWay(w, s, chan[<<s, w>>][j].to, DescOf(Dp.val))
             \/ /\ TEx(w, s, DescOf(Dp.val))
                /\ Past(n - 1, m, Tg(w, s, DescOf(Dp.val)))
             \/ /\ GiftWait /\ ~TEx(w, s, DescOf(Dp.val)) /\ Dp.val.t = "answer"
                /\ Dp.val.pos[1] = "g" /\ DGate(n - 1, m, w, Dp.val.pos)

Past(m, c)     == Rf[Kd, <<"past", m, c>>]
Gate(m, p)     == Rf[Kd, <<"gate", m, p>>]
DGate(m, w, g) == IF g \in GiftIds THEN Rf[Kd, <<"dgate", m, w, g>>] ELSE FALSE

Ahead(m1, m2) ==
  /\ dlv[m2] # 0 => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) : InRunq(m2, v, i) =>
        \/ dlv[m1] # 0 /\ dobj[m1] = NmOf(runq[v][i].obj)[2]
        \/ \E j \in 1..(i - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i].obj
  /\ \A v \in Vats : \A k2 \in WKeys(m2, v) :
        \/ \E k1 \in WKeys(m1, v) : LexLt(k1, k2) /\ Meet(WCell(v, k1), WCell(v, k2))
        \/ Past(m1, WCell(v, k2))
  /\ \A p \in CIds : cells[p].k = "pending" => \A i \in 1..Len(cells[p].q) :
        cells[p].q[i].msg = m2 =>
          \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
          \/ Gate(m1, p)
  /\ \A pr \in Pairs : \A i \in 1..Len(chan[pr]) : InChan(m2, pr, i) =>
        LET D == chan[pr][i].to w == pr[2] u == pr[1] IN
        \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
        \/ TEx(w, u, D) /\ Past(m1, Tg(w, u, D))
        \/ ~TEx(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)

OrdCore == \A m1, m2 \in Sent : (m1 < m2 /\ SameStream(m1, m2)) => Ahead(m1, m2)

Gift3 == \A a \in CIds : (NmOf(a)[1] = "ans" /\ NmOf(a)[4][1] = "g" /\ cells[a].k = "fwd")
           => \E d \in deposits[NmOf(a)[2]] : d[1] = NmOf(a)[4]
FlushStruct ==
  /\ \A fp \in CIds : NmOf(fp)[1] = "fp" => FlOf(fp) # {}
  /\ \A fl \in CIds : NmOf(fl)[1] = "fl" =>
       /\ cells[fl].vat = NmOf(fl)[2] /\ cells[fl].k \in {"flush", "fwd"}
       /\ \E r \in CIds : NmOf(r) = <<"res", NmOf(fl)[2], fl>>
       /\ cells[fl].k = "flush" => (cells[fl].lis = <<NmOf(fl)[3], NmOf(fl)[4]>> /\ cells[fl].tgt \in CIds
                                     /\ cells[cells[fl].tgt].vat = NmOf(fl)[2])

\* Phase 3 additions to FlushStruct.  For a flush record fl of S with
\* listener <<H, r>>: r is H's resolver for its remote cell f on S; while f
\* is remote, f's target at S exists and its chain holds fl's committed
\* target (FlushChain).  The confirmation names H's resolver of fp
\* (ConfName, which contains ConfImp), and once it is in S's run queue it is
\* nowhere else (ConfOnce).
FlRes(fl) == cells[fl].lis[2]
FlushChain == \A fl \in CIds : cells[fl].k = "flush" =>
  LET S == cells[fl].vat H == cells[fl].lis[1] r == FlRes(fl) IN
  /\ H \in Vats \ {S} /\ r \in CIds /\ cells[r].k = "res" /\ cells[r].vat = H
  /\ cells[r].for \in CIds
  /\ LET f == cells[r].for IN
     /\ cells[f].vat = H /\ cells[f].k \in {"remote", "fwd"}
     /\ cells[f].k = "remote" => (cells[f].peer = S /\ TEx(S, H, cells[f].to) /\ cells[fl].tgt \in Chain(Tg(S, H, cells[f].to)))
     /\ cells[f].k = "fwd" => (cells[f].nxt \in CIds /\ NmOf(cells[f].nxt) = <<"fp", H, r>>)
FpOf(H, r) == {fp \in CIds : NmOf(fp) = <<"fp", H, r>>}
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
ConfOnce == \A fl \in CIds : cells[fl].k = "flush" =>
  LET S == cells[fl].vat H == cells[fl].lis[1] IN
  (\E i \in 1..Len(runq[S]) : runq[S][i].k = "resolve" /\ runq[S][i].res = cells[fl].rs) =>
    /\ ~\E j \in 1..Len(chan[<<H, S>>]) :
          chan[<<H, S>>][j].op = "fulfill" /\ chan[<<H, S>>][j].res = cells[fl].rs
    /\ ~\E k \in 1..Len(work[H]) : work[H][k].t = "send" /\ work[H][k].to = S
          /\ work[H][k].M.op = "fulfill" /\ work[H][k].M.res = cells[fl].rs
\* Phase 3: typing-like facts the core proofs need (README, Phase 2, D)
\* Phase 3 (what FlushChain needs at WNotifyRemote): a remote listener
\* <<u, r>> waiting at cell c of v, for u's still-remote reference f to v,
\* waits on the chain of f's target at v.
LisAt(v, l, c) ==
  \/ cells[c].vat = v /\ cells[c].k \in {"pending", "remote"} /\ l \in cells[c].ls
  \/ \E i \in 1..Len(work[v]) :
        \/ work[v][i].t = "mix" /\ work[v][i].c = c /\ l \in work[v][i].ls
        \/ work[v][i].t \in {"notify", "conf"} /\ work[v][i].c = c /\ work[v][i].l = l
LisSound == \A v \in Vats : \A c \in CIds : \A u \in Vats \ {v} : \A r \in CIds :
  (LisAt(v, <<u, r>>, c) /\ cells[r].k = "res" /\ cells[r].for \in CIds
   /\ cells[cells[r].for].k = "remote") =>
     LET f == cells[r].for IN
     /\ cells[f].vat = u /\ cells[f].peer = v /\ TEx(v, u, cells[f].to)
     /\ c \in Chain(Tg(v, u, cells[f].to))
\* Phase 3 (what DeliverFlush needs): a flush item in H's run queue names
\* the outstanding flush record at S; while H's reference f is remote, f's
\* target at S exists and its chain holds the record's committed target.
FlushItem == \A v \in Vats : \A i \in 1..Len(runq[v]) : runq[v][i].k = "flush" =>
  LET it == runq[v][i] S == it.from r == it.res IN
  /\ S \in Vats \ {v} /\ r \in CIds /\ cells[r].for \in CIds
  /\ \E fl \in CIds :
       /\ cells[fl].k = "flush" /\ cells[fl].vat = S /\ NmOf(fl) = <<"fl", S, v, r>>
       /\ cells[fl].rs = it.confirm /\ cells[fl].lis = <<v, r>>
       /\ LET f == cells[r].for IN
          cells[f].k = "remote" =>
            /\ cells[f].vat = v /\ cells[f].peer = S /\ TEx(S, v, cells[f].to)
            /\ cells[fl].tgt \in Chain(Tg(S, v, cells[f].to))
\* Phase 3 (what WNotifyRemote needs): a confirmation task is alone in its
\* work stack; a notify or conf task sits on a cell of its own vat; a remote
\* reference points to another vat; a notify task for a remote listener
\* serves a reference that is not a pending promise.
ConfAlone == \A v \in Vats : \A i \in 1..Len(work[v]) : work[v][i].t = "conf" => Len(work[v]) = 1
NVat == \A v \in Vats : \A i \in 1..Len(work[v]) :
          work[v][i].t \in {"notify", "conf"} =>
            (work[v][i].c \in CIds /\ cells[work[v][i].c].vat = v /\ work[v][i].l[1] \in Vats)
PeerOK == \A c \in CIds : cells[c].k = "remote" =>
            (cells[c].peer \in Vats /\ cells[c].peer # cells[c].vat /\ cells[c].to.t \in {"export", "answer"})
LisKind == \A v \in Vats : \A i \in 1..Len(work[v]) :
  (work[v][i].t = "notify" /\ work[v][i].l[1] # v /\ work[v][i].l[2] \in CIds) =>
     (cells[work[v][i].l[2]].k = "res" /\ cells[work[v][i].l[2]].for \in CIds
      /\ cells[cells[work[v][i].l[2]].for].k \in {"remote", "fwd"})
\* a flush record is never for a listener of its own vat (WNotifyRemote's proof)
FlDiff == \A fl \in CIds : NmOf(fl)[1] = "fl" => NmOf(fl)[2] # NmOf(fl)[3]
\* a cell's vat is the vat in its name (every name but an object's has one)
NmVat == \A c \in CIds : NmOf(c)[1] # "obj" => cells[c].vat = NmOf(c)[2]
InvExtra == FwdVat /\ WVat /\ FlushChain /\ ConfName /\ ConfOnce /\ NmVat /\ LisSound /\ FlushItem
            /\ ConfAlone /\ NVat /\ PeerOK /\ LisKind /\ FlDiff

SendAhead == \A m \in Sent : sent[m].ref \in CIds /\ Past(m, sent[m].ref)

RemRes(v, r) == r \in CIds /\ cells[r].k = "res" /\ cells[r].vat = v
                /\ cells[cells[r].for].k = "remote"
ResolveSound ==
  /\ \A pr \in Pairs : \A i \in 1..Len(chan[pr]) :
       LET F == chan[pr][i] u == pr[1] v == pr[2] IN
       (F.op = "fulfill" /\ RemRes(v, F.res)) =>
         LET f == cells[F.res].for IN
         /\ cells[f].peer = u
         /\ F.val.t \in {"import-object", "import-promise"}
         /\ TEx(u, v, cells[f].to) /\ F.val.pos \in CIds
         /\ F.val.pos \in Chain(Tg(u, v, cells[f].to))
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) :
       LET it == runq[v][i] IN
       (it.k = "resolve" /\ RemRes(v, it.res)) =>
         LET f == cells[it.res].for u == cells[f].peer IN
         /\ it.val \in CIds
         /\ NmOf(it.val)[1] = "imp" /\ NmOf(it.val)[2] = v /\ NmOf(it.val)[3] = u
         /\ TEx(u, v, cells[f].to) /\ NmOf(it.val)[4] \in CIds
         /\ NmOf(it.val)[4] \in Chain(Tg(u, v, cells[f].to))

IsConfirm(M, h, fp) == M.op = "fulfill" /\ M.val = ConfirmVal(fp)
FLG3s == \A fp \in CIds : NmOf(fp)[1] = "fp" =>
  LET h == NmOf(fp)[2] f == cells[NmOf(fp)[3]].for D == FlushedDesc(f) IN
  \A s \in Vats \ {h} : \A j \in 1..Len(chan[<<h, s>>]) :
    (chan[<<h, s>>][j].op = "deliver" /\ chan[<<h, s>>][j].to = D) =>
      \/ \E i \in (j + 1)..Len(chan[<<h, s>>]) : IsConfirm(chan[<<h, s>>][i], h, fp)
      \/ \E i \in 1..Len(work[h]) : work[h][i].t = "send" /\ work[h][i].to = s
            /\ IsConfirm(work[h][i].M, h, fp)

Inv == /\ Shapes /\ Conservation /\ Gift3 /\ FlushStruct /\ FLG3s /\ ResolveSound
       /\ SendAhead /\ OrdCore /\ E2E /\ InvExtra

\* Phase 3 witness (TLC must violate it): a flush is outstanding and a deliver
\* addressed to an answer (not the flushed import) is on H -> S ahead of the
\* confirmation, with a message of the same stream already in fp's queue.
NotFlBehind == ~\E fl \in CIds, fp \in CIds :
  LET S == cells[fl].vat H == cells[fl].lis[1] IN
  /\ cells[fl].k = "flush" /\ H \in Vats /\ NmOf(fp) = <<"fp", H, FlRes(fl)>>
  /\ cells[fp].k = "pending" /\ cells[fp].q # <<>>
  /\ \E i \in 1..Len(chan[<<H, S>>]) : chan[<<H, S>>][i].op = "deliver"
        /\ chan[<<H, S>>][i].to.t = "answer" /\ ConfBehind(fl, H, S, i)
        /\ SameStream(chan[<<H, S>>][i].msg, cells[fp].q[1].msg)

\* Phase 3 witness: a confirmation task hands off a gift question to the Holder itself
NotConfBack == ~\E v \in Vats : work[v] # <<>> /\ Head(work[v]).t = "conf"
  /\ Head(work[v]).c \in CIds /\ cells[Head(work[v]).c].k = "remote"
  /\ cells[Head(work[v]).c].peer = Head(work[v]).l[1]
  /\ cells[Head(work[v]).c].to.t = "answer" /\ cells[Head(work[v]).c].to.pos[1] = "g"

InvBounds == Bounds /\ Inv
RuleSpecific ==
  \E v \in Vats :
    \/ /\ Rule = "none" /\ work[v] # <<>> /\ Head(work[v]).t = "notify"
       /\ cells[Head(work[v]).c].k = "remote" /\ Head(work[v]).l[1] # v
       /\ cells' = cells /\ work'[v] = Tail(work[v])
    \/ /\ Rule = "pr277" /\ work[v] # <<>> /\ Head(work[v]).t = "route"
       /\ Head(work[v]).c \in CIds /\ ActiveByp(v, Head(work[v])) # {}
    \/ /\ Rule = "pr277" /\ runq[v] # <<>> /\ HI(v).k = "resolve"
       /\ HI(v).res \in CIds /\ cells[HI(v).res].k = "res"
       /\ cells[cells[HI(v).res].for].k = "flush"
       /\ BypFor(v, cells[cells[HI(v).res].for].tgt) # {}
InvParts == <<Shapes, Conservation, Gift3, FlushStruct, FLG3s, ResolveSound, SendAhead, OrdCore, E2E,
              FwdVat, WVat, FlushChain, ConfName, ConfOnce, NmVat, LisSound, FlushItem,
              ConfAlone, NVat, PeerOK, LisKind, FlDiff>>
InvStepCommon == [][(Inv /\ ~RuleSpecific) =>
                      (Inv' \/ (PrintT(<<"CTI: parts after", InvParts'>>) /\ FALSE))]_vars
=============================================================================
