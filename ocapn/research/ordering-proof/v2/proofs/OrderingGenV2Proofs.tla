------------------------ MODULE OrderingGenV2Proofs ------------------------
(***************************************************************************)
(* TLAPS proofs about OrderingGenV2 (research spike, phase 2).  Every      *)
(* theorem and lemma here is checked by tlapm; nothing is OMITTED and no   *)
(* AXIOM is used.  What is not yet proved is listed in ../../README.md.    *)
(***************************************************************************)
EXTENDS OrderingGenV2, TLAPS

USE ConstOK

(***************************************************************************)
(* Type sets, by the number of cells N and the number of messages n.       *)
(***************************************************************************)
OptVat    == Vats \cup {NoVat}
MPos(n)   == {"m"} \X (0..n) \X Nat
Gift(N)   == {"g"} \X (0..N)
APos(N, n) == MPos(n) \cup Gift(N)
DescT(N, n) == [t : {"none", "export"}, pos : 0..N] \cup [t : {"answer"}, pos : APos(N, n)]
ValT(N, n) ==
  [t : {"none", "import-object", "import-promise", "export", "give"}, pos : 0..N,
   gift : Gift(N), exporter : OptVat]
  \cup [t : {"answer"}, pos : APos(N, n), gift : Gift(N), exporter : OptVat]
WireR(N, n) ==
  [op : {"none", "deliver", "listen", "fulfill", "deposit", "withdraw", "flush"},
   to : DescT(N, n), msg : 0..n, ans : MPos(n) \cup {None}, rm : 0..N, res : 0..N,
   val : ValT(N, n), gift : Gift(N), confirm : 0..N]
\* a deliver carries a message id that was sent
WireT(N, n) == {M \in WireR(N, n) : M.op = "deliver" => M.msg \in 1..n}
QEntT(N, n) == [msg : 1..n, ans : 0..N]
LisT(N) == OptVat \X (0..N)
TaskR(N, n) ==
  [t : {"none", "route", "mix", "notify", "conf", "resolve", "send"}, c : 0..N, m : 0..n,
   a : 0..N, ask : BOOLEAN, src : OptVat, q : Seq(QEntT(N, n)), ls : SUBSET LisT(N),
   l : LisT(N), p : 0..N, at : 0..N, to : OptVat, M : WireT(N, n)]
ItemR(N, n) ==
  [k : {"none", "app", "resolve", "deposit", "withdraw", "flush"}, obj : 0..N, msg : 0..n,
   ans : 0..N, res : 0..N, val : 0..N, gift : Gift(N), cell : 0..N, confirm : 0..N,
   from : OptVat]
\* a route task carries a sent message; an app item a sent message, to an object
TaskT(N, n) == {T \in TaskR(N, n) : T.t = "route" => T.m \in 1..n}
ItemT(N, n) == {I \in ItemR(N, n) : I.k = "app" => (I.msg \in 1..n /\ I.obj \in 1..NO)}
TagT(N, n) ==
  ({"obj"} \X Objs) \cup ({"res"} \X Vats \X (0..N)) \cup ({"imp"} \X Vats \X Vats \X (0..N))
  \cup ({"ans"} \X Vats \X Vats \X APos(N, n)) \cup ({"q"} \X Vats \X APos(N, n))
  \cup ({"fq"} \X Vats \X APos(N, n)) \cup ({"fl"} \X Vats \X OptVat \X (0..N))
  \cup ({"fp"} \X Vats \X (0..N))
CellT(N, n) ==
  [k : {"obj", "pending", "remote", "fwd", "res", "flush"}, vat : Vats, nm : TagT(N, n),
   q : Seq(QEntT(N, n)), ls : SUBSET LisT(N), peer : OptVat, to : DescT(N, n),
   isProm : BOOLEAN, listened : BOOLEAN, nxt : 0..N, for : 0..N, lis : LisT(N),
   tgt : 0..N, rs : 0..N]
BypT(N, n) == [v : Vats, f : 0..N, fl : 0..N, holder : OptVat, old : CellT(N, n)]
SentT(N) == [from : OptVat, ref : 0..N, fw : BOOLEAN]

\* the names of answer cells (an answer, or v's own question): positions <<"m", m, h>>
ATag(n) == ({"ans"} \X Vats \X Vats \X MPos(n)) \cup ({"q"} \X Vats \X MPos(n))

(***************************************************************************)
(* Monotonicity: every type grows with N and n.                            *)
(***************************************************************************)
LEMMA SeqMono == ASSUME NEW S, NEW T, S \subseteq T PROVE Seq(S) \subseteq Seq(T)
  OBVIOUS

LEMMA Mono ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW N2 \in Nat, NEW n2 \in Nat, N <= N2, n <= n2
  PROVE  /\ DescT(N, n) \subseteq DescT(N2, n2)
         /\ ValT(N, n) \subseteq ValT(N2, n2)
         /\ WireT(N, n) \subseteq WireT(N2, n2)
         /\ QEntT(N, n) \subseteq QEntT(N2, n2)
         /\ LisT(N) \subseteq LisT(N2)
         /\ TaskT(N, n) \subseteq TaskT(N2, n2)
         /\ ItemT(N, n) \subseteq ItemT(N2, n2)
         /\ TagT(N, n) \subseteq TagT(N2, n2)
         /\ CellT(N, n) \subseteq CellT(N2, n2)
         /\ BypT(N, n) \subseteq BypT(N2, n2)
         /\ SentT(N) \subseteq SentT(N2)
         /\ Gift(N) \subseteq Gift(N2)
         /\ ATag(n) \subseteq ATag(n2)
  <1>1. Gift(N) \subseteq Gift(N2) /\ MPos(n) \subseteq MPos(n2) /\ APos(N, n) \subseteq APos(N2, n2)
        BY DEF Gift, MPos, APos
  <1>2. DescT(N, n) \subseteq DescT(N2, n2) /\ ValT(N, n) \subseteq ValT(N2, n2)
        BY <1>1 DEF DescT, ValT
  <1>3. WireT(N, n) \subseteq WireT(N2, n2)
        BY <1>1, <1>2 DEF WireT, WireR
  <1>4. QEntT(N, n) \subseteq QEntT(N2, n2) /\ LisT(N) \subseteq LisT(N2)
        BY DEF QEntT, LisT
  <1>5. Seq(QEntT(N, n)) \subseteq Seq(QEntT(N2, n2))
        BY <1>4, SeqMono
  <1>6. TaskT(N, n) \subseteq TaskT(N2, n2)
        BY <1>1, <1>3, <1>4, <1>5 DEF TaskT, TaskR
  <1>7. ItemT(N, n) \subseteq ItemT(N2, n2)
        BY <1>1 DEF ItemT, ItemR
  <1>8. TagT(N, n) \subseteq TagT(N2, n2)
        BY <1>1 DEF TagT
  <1>9. CellT(N, n) \subseteq CellT(N2, n2)
        BY <1>2, <1>4, <1>5, <1>8 DEF CellT
  <1>10. BypT(N, n) \subseteq BypT(N2, n2) /\ SentT(N) \subseteq SentT(N2) /\ ATag(n) \subseteq ATag(n2)
        BY <1>1, <1>9 DEF BypT, SentT, ATag
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>6, <1>7, <1>8, <1>9, <1>10


(***************************************************************************)
(* Sequences.                                                              *)
(***************************************************************************)
Range(s) == {s[i] : i \in 1..Len(s)}

LEMMA AppendT ==
  ASSUME NEW S, NEW s \in Seq(S), NEW x \in S
  PROVE  /\ Append(s, x) \in Seq(S) /\ Len(Append(s, x)) = Len(s) + 1
         /\ \A i \in 1..Len(s) : Append(s, x)[i] = s[i]
         /\ Append(s, x)[Len(s) + 1] = x
         /\ Range(Append(s, x)) = Range(s) \cup {x}
  BY DEF Range

LEMMA TailT ==
  ASSUME NEW S, NEW s \in Seq(S), s # <<>>
  PROVE  /\ Tail(s) \in Seq(S) /\ Len(Tail(s)) = Len(s) - 1
         /\ \A i \in 1..(Len(s) - 1) : Tail(s)[i] = s[i + 1]
         /\ Head(s) = s[1] /\ Head(s) \in S /\ Len(s) >= 1
         /\ Range(Tail(s)) \subseteq Range(s) /\ Head(s) \in Range(s)
  BY DEF Range

LEMMA ExceptT ==
  ASSUME NEW S, NEW s \in Seq(S), NEW i \in 1..Len(s), NEW x \in S
  PROVE  /\ [s EXCEPT ![i] = x] \in Seq(S) /\ Len([s EXCEPT ![i] = x]) = Len(s)
         /\ \A j \in 1..Len(s) : j # i => [s EXCEPT ![i] = x][j] = s[j]
         /\ [s EXCEPT ![i] = x][i] = x
  OBVIOUS

LEMMA ConcatT ==
  ASSUME NEW S, NEW s \in Seq(S), NEW u \in Seq(S)
  PROVE  /\ s \o u \in Seq(S) /\ Len(s \o u) = Len(s) + Len(u)
         /\ Range(s \o u) = Range(s) \cup Range(u)
  <1>1. s \o u \in Seq(S) /\ Len(s \o u) = Len(s) + Len(u)
        OBVIOUS
  <1>2. \A i \in 1..Len(s) : (s \o u)[i] = s[i]
        OBVIOUS
  <1>3. \A i \in 1..Len(u) : (s \o u)[Len(s) + i] = u[i]
        OBVIOUS
  <1>4. Range(s \o u) \subseteq Range(s) \cup Range(u)
        <2> SUFFICES ASSUME NEW i \in 1..Len(s \o u) PROVE (s \o u)[i] \in Range(s) \cup Range(u)
            BY DEF Range
        <2>1. CASE i <= Len(s)
              BY <2>1, <1>2 DEF Range
        <2>2. CASE ~(i <= Len(s))
              <3>1. i - Len(s) \in 1..Len(u) /\ i = Len(s) + (i - Len(s))
                    BY <2>2, <1>1
              <3> QED BY <3>1, <1>3 DEF Range
        <2> QED BY <2>1, <2>2
  <1>5. Range(s) \cup Range(u) \subseteq Range(s \o u)
        <2>1. Range(s) \subseteq Range(s \o u)
              BY <1>1, <1>2 DEF Range
        <2>2. Range(u) \subseteq Range(s \o u)
              <3> SUFFICES ASSUME NEW j \in 1..Len(u) PROVE u[j] \in Range(s \o u)
                  BY DEF Range
              <3>1. Len(s) + j \in 1..Len(s \o u)
                    BY <1>1
              <3> QED BY <3>1, <1>3 DEF Range
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>1, <1>4, <1>5

LEMMA OneT ==
  ASSUME NEW S, NEW x \in S
  PROVE  <<x>> \in Seq(S) /\ Range(<<x>>) = {x} /\ Len(<<x>>) = 1 /\ <<x>>[1] = x
         /\ <<>> \in Seq(S) /\ Range(<<>>) = {}
  BY DEF Range

(***************************************************************************)
(* The record constructors build typed records.                            *)
(***************************************************************************)
Kinds == {"obj", "pending", "remote", "fwd", "res", "flush"}

LEMMA RecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW k \in Kinds, NEW v \in Vats, NEW nm \in TagT(N, n)
  PROVE  Rec(k, v, nm) \in CellT(N, n)
  <1>1. <<>> \in Seq(QEntT(N, n)) /\ NoD \in DescT(N, n) /\ NoLis \in LisT(N) /\ NoVat \in OptVat
        BY DEF NoD, DescT, NoLis, LisT, OptVat
  <1> QED BY <1>1 DEF Rec, CellT, Kinds

LEMMA RecFields ==
  ASSUME NEW k, NEW v, NEW nm
  PROVE  /\ Rec(k, v, nm).k = k /\ Rec(k, v, nm).vat = v /\ Rec(k, v, nm).nm = nm
         /\ Rec(k, v, nm).q = <<>> /\ Rec(k, v, nm).ls = {} /\ Rec(k, v, nm).rs = 0
         /\ Rec(k, v, nm).nxt = 0 /\ Rec(k, v, nm).for = 0 /\ Rec(k, v, nm).tgt = 0
  BY DEF Rec


LEMMA RemRecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW v \in Vats, NEW nm \in TagT(N, n), NEW w \in OptVat,
         NEW d \in DescT(N, n), NEW p \in BOOLEAN, NEW l \in BOOLEAN
  PROVE  /\ RemRec(v, nm, w, d, p, l) \in CellT(N, n)
         /\ RemRec(v, nm, w, d, p, l).k = "remote" /\ RemRec(v, nm, w, d, p, l).nm = nm
         /\ RemRec(v, nm, w, d, p, l).vat = v /\ RemRec(v, nm, w, d, p, l).q = <<>>
  <1>1. RemRec(v, nm, w, d, p, l) =
          [k |-> "remote", vat |-> v, nm |-> nm, q |-> <<>>, ls |-> {}, peer |-> w, to |-> d,
           isProm |-> p, listened |-> l, nxt |-> 0, for |-> 0, lis |-> NoLis, tgt |-> 0, rs |-> 0]
        BY DEF RemRec, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoLis \in LisT(N)
        BY DEF NoLis, LisT, OptVat
  <1> QED BY <1>1, <1>2 DEF CellT

LEMMA PendRecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW v \in Vats, NEW nm \in TagT(N, n), NEW L \in SUBSET LisT(N)
  PROVE  /\ PendRec(v, nm, L) \in CellT(N, n)
         /\ PendRec(v, nm, L).k = "pending" /\ PendRec(v, nm, L).nm = nm /\ PendRec(v, nm, L).vat = v
         /\ PendRec(v, nm, L).q = <<>> /\ PendRec(v, nm, L).ls = L /\ PendRec(v, nm, L).rs = 0
  <1>1. PendRec(v, nm, L) =
          [k |-> "pending", vat |-> v, nm |-> nm, q |-> <<>>, ls |-> L, peer |-> NoVat, to |-> NoD,
           isProm |-> FALSE, listened |-> FALSE, nxt |-> 0, for |-> 0, lis |-> NoLis, tgt |-> 0, rs |-> 0]
        BY DEF PendRec, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoLis \in LisT(N) /\ NoD \in DescT(N, n) /\ NoVat \in OptVat
        BY DEF NoLis, LisT, OptVat, NoD, DescT
  <1> QED BY <1>1, <1>2 DEF CellT

LEMMA ResRecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW v \in Vats, NEW nm \in TagT(N, n), NEW c \in 0..N
  PROVE  /\ ResRec(v, nm, c) \in CellT(N, n)
         /\ ResRec(v, nm, c).k = "res" /\ ResRec(v, nm, c).nm = nm /\ ResRec(v, nm, c).vat = v
         /\ ResRec(v, nm, c).for = c
  <1>1. ResRec(v, nm, c) =
          [k |-> "res", vat |-> v, nm |-> nm, q |-> <<>>, ls |-> {}, peer |-> NoVat, to |-> NoD,
           isProm |-> FALSE, listened |-> FALSE, nxt |-> 0, for |-> c, lis |-> NoLis, tgt |-> 0, rs |-> 0]
        BY DEF ResRec, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoLis \in LisT(N) /\ NoD \in DescT(N, n) /\ NoVat \in OptVat
        BY DEF NoLis, LisT, OptVat, NoD, DescT
  <1> QED BY <1>1, <1>2 DEF CellT

LEMMA FlRecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW v \in Vats, NEW nm \in TagT(N, n), NEW l \in LisT(N),
         NEW e \in 0..N
  PROVE  /\ FlRec(v, nm, l, e) \in CellT(N, n)
         /\ FlRec(v, nm, l, e).k = "flush" /\ FlRec(v, nm, l, e).nm = nm /\ FlRec(v, nm, l, e).vat = v
         /\ FlRec(v, nm, l, e).lis = l /\ FlRec(v, nm, l, e).tgt = e
  <1>1. FlRec(v, nm, l, e) =
          [k |-> "flush", vat |-> v, nm |-> nm, q |-> <<>>, ls |-> {}, peer |-> NoVat, to |-> NoD,
           isProm |-> FALSE, listened |-> FALSE, nxt |-> 0, for |-> 0, lis |-> l, tgt |-> e, rs |-> 0]
        BY DEF FlRec, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoD \in DescT(N, n) /\ NoVat \in OptVat
        BY DEF OptVat, NoD, DescT
  <1> QED BY <1>1, <1>2 DEF CellT

LEMMA FwdOfT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW ce \in CellT(N, n), NEW c \in 0..N
  PROVE  /\ FwdOf(ce, c) \in CellT(N, n)
         /\ FwdOf(ce, c).k = "fwd" /\ FwdOf(ce, c).nm = ce.nm /\ FwdOf(ce, c).vat = ce.vat
         /\ FwdOf(ce, c).nxt = c /\ FwdOf(ce, c).rs = ce.rs
  <1>1. FwdOf(ce, c) =
          [k |-> "fwd", vat |-> ce.vat, nm |-> ce.nm, q |-> <<>>, ls |-> {}, peer |-> NoVat, to |-> NoD,
           isProm |-> FALSE, listened |-> FALSE, nxt |-> c, for |-> 0, lis |-> NoLis, tgt |-> 0, rs |-> ce.rs]
        BY DEF FwdOf, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoLis \in LisT(N) /\ NoD \in DescT(N, n) /\ NoVat \in OptVat
        BY DEF NoLis, LisT, OptVat, NoD, DescT
  <1> QED BY <1>1, <1>2 DEF CellT

LEMMA ObjRecT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW o \in Objs, Home[o] \in Vats
  PROVE  /\ ObjRec(o) \in CellT(N, n) /\ ObjRec(o).k = "obj" /\ ObjRec(o).nm = <<"obj", o>>
         /\ ObjRec(o).vat = Home[o] /\ ObjRec(o).q = <<>>
  <1>1. ObjRec(o) =
          [k |-> "obj", vat |-> Home[o], nm |-> <<"obj", o>>, q |-> <<>>, ls |-> {}, peer |-> NoVat, to |-> NoD,
           isProm |-> FALSE, listened |-> FALSE, nxt |-> 0, for |-> 0, lis |-> NoLis, tgt |-> 0, rs |-> 0]
        BY DEF ObjRec, Rec
  <1>2. <<>> \in Seq(QEntT(N, n)) /\ NoLis \in LisT(N) /\ NoD \in DescT(N, n) /\ NoVat \in OptVat
        /\ <<"obj", o>> \in TagT(N, n)
        BY DEF NoLis, LisT, OptVat, NoD, DescT, TagT
  <1> QED BY <1>1, <1>2 DEF CellT

\* updating fields of a typed cell record with typed values keeps it typed
LEMMA CellUpd ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in CellT(N, n)
  PROVE  /\ \A x \in Kinds : [r EXCEPT !.k = x] \in CellT(N, n)
         /\ \A x \in Seq(QEntT(N, n)) : [r EXCEPT !.q = x] \in CellT(N, n)
         /\ \A x \in SUBSET LisT(N) : [r EXCEPT !.ls = x] \in CellT(N, n)
         /\ \A x \in OptVat : [r EXCEPT !.peer = x] \in CellT(N, n)
         /\ \A x \in DescT(N, n) : [r EXCEPT !.to = x] \in CellT(N, n)
         /\ \A x \in BOOLEAN : [r EXCEPT !.isProm = x] \in CellT(N, n)
         /\ \A x \in BOOLEAN : [r EXCEPT !.listened = x] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.nxt = x] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.for = x] \in CellT(N, n)
         /\ \A x \in LisT(N) : [r EXCEPT !.lis = x] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.tgt = x] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.rs = x] \in CellT(N, n)
  BY DEF CellT, Kinds


(***************************************************************************)
(* Typed constructors of values, wires, run-queue items and tasks.         *)
(***************************************************************************)
LEMMA VImpT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW tt \in {"import-object", "import-promise"}, NEW x \in 0..N
  PROVE  /\ VImp(tt, x) \in ValT(N, n)
         /\ VImp(tt, x) = [t |-> tt, pos |-> x, gift |-> NoGift, exporter |-> NoVat]
  <1>1. VImp(tt, x) = [t |-> tt, pos |-> x, gift |-> NoGift, exporter |-> NoVat]
        BY DEF VImp, NoVal
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ValT

LEMMA VDescT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW d \in DescT(N, n)
  PROVE  /\ VDesc(d) \in ValT(N, n)
         /\ VDesc(d) = [t |-> d.t, pos |-> d.pos, gift |-> NoGift, exporter |-> NoVat]
  <1>1. VDesc(d) = [t |-> d.t, pos |-> d.pos, gift |-> NoGift, exporter |-> NoVat]
        BY DEF VDesc, NoVal
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ValT, DescT

LEMMA VGiveT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW g \in Gift(N), NEW w \in OptVat
  PROVE  /\ VGive(g, w) \in ValT(N, n)
         /\ VGive(g, w) = [t |-> "give", pos |-> 0, gift |-> g, exporter |-> w]
  <1>1. VGive(g, w) = [t |-> "give", pos |-> 0, gift |-> g, exporter |-> w]
        BY DEF VGive, NoVal
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ValT

LEMMA MDeliverT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW d \in DescT(N, n), NEW m \in 1..n, NEW a \in MPos(n) \cup {None}, NEW rm \in 0..N
  PROVE  /\ MDeliver(d, m, a, rm) \in WireT(N, n)
         /\ MDeliver(d, m, a, rm) = [op |-> "deliver", to |-> d, msg |-> m, ans |-> a, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> NoGift, confirm |-> 0]
  <1>1. MDeliver(d, m, a, rm) = [op |-> "deliver", to |-> d, msg |-> m, ans |-> a, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> NoGift, confirm |-> 0]
        BY DEF MDeliver, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA MListenT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW d \in DescT(N, n), NEW rm \in 0..N
  PROVE  /\ MListen(d, rm) \in WireT(N, n)
         /\ MListen(d, rm) = [op |-> "listen", to |-> d, msg |-> 0, ans |-> None, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> NoGift, confirm |-> 0]
  <1>1. MListen(d, rm) = [op |-> "listen", to |-> d, msg |-> 0, ans |-> None, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> NoGift, confirm |-> 0]
        BY DEF MListen, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA MFulfillT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in 0..N, NEW x \in ValT(N, n)
  PROVE  /\ MFulfill(r, x) \in WireT(N, n)
         /\ MFulfill(r, x) = [op |-> "fulfill", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> r, val |-> x, gift |-> NoGift, confirm |-> 0]
  <1>1. MFulfill(r, x) = [op |-> "fulfill", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> r, val |-> x, gift |-> NoGift, confirm |-> 0]
        BY DEF MFulfill, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA MDepositT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW g \in Gift(N), NEW x \in ValT(N, n)
  PROVE  /\ MDeposit(g, x) \in WireT(N, n)
         /\ MDeposit(g, x) = [op |-> "deposit", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> 0, val |-> x, gift |-> g, confirm |-> 0]
  <1>1. MDeposit(g, x) = [op |-> "deposit", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> 0, val |-> x, gift |-> g, confirm |-> 0]
        BY DEF MDeposit, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA MWithdrawT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW g \in Gift(N), NEW rm \in 0..N
  PROVE  /\ MWithdraw(g, rm) \in WireT(N, n)
         /\ MWithdraw(g, rm) = [op |-> "withdraw", to |-> NoD, msg |-> 0, ans |-> None, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> g, confirm |-> 0]
  <1>1. MWithdraw(g, rm) = [op |-> "withdraw", to |-> NoD, msg |-> 0, ans |-> None, rm |-> rm, res |-> 0, val |-> NoVal, gift |-> g, confirm |-> 0]
        BY DEF MWithdraw, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA MFlushT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in 0..N, NEW cf \in 0..N
  PROVE  /\ MFlush(r, cf) \in WireT(N, n)
         /\ MFlush(r, cf) = [op |-> "flush", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> r, val |-> NoVal, gift |-> NoGift, confirm |-> cf]
  <1>1. MFlush(r, cf) = [op |-> "flush", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> r, val |-> NoVal, gift |-> NoGift, confirm |-> cf]
        BY DEF MFlush, W0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF WireT, WireR

LEMMA IAppT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW o \in 1..NO, NEW m \in 1..n, NEW a \in 0..N, NO <= N, NO \in Nat
  PROVE  /\ IApp(o, m, a) \in ItemT(N, n)
         /\ IApp(o, m, a) = [k |-> "app", obj |-> o, msg |-> m, ans |-> a, res |-> 0, val |-> 0, gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
  <1>1. IApp(o, m, a) = [k |-> "app", obj |-> o, msg |-> m, ans |-> a, res |-> 0, val |-> 0, gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
        BY DEF IApp, I0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ItemT, ItemR

LEMMA IResolveT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in 0..N, NEW x \in 0..N
  PROVE  /\ IResolve(r, x) \in ItemT(N, n)
         /\ IResolve(r, x) = [k |-> "resolve", obj |-> 0, msg |-> 0, ans |-> 0, res |-> r, val |-> x, gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
  <1>1. IResolve(r, x) = [k |-> "resolve", obj |-> 0, msg |-> 0, ans |-> 0, res |-> r, val |-> x, gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
        BY DEF IResolve, I0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ItemT, ItemR

LEMMA IDepositT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW g \in Gift(N), NEW c \in 0..N
  PROVE  /\ IDeposit(g, c) \in ItemT(N, n)
         /\ IDeposit(g, c) = [k |-> "deposit", obj |-> 0, msg |-> 0, ans |-> 0, res |-> 0, val |-> 0, gift |-> g, cell |-> c, confirm |-> 0, from |-> NoVat]
  <1>1. IDeposit(g, c) = [k |-> "deposit", obj |-> 0, msg |-> 0, ans |-> 0, res |-> 0, val |-> 0, gift |-> g, cell |-> c, confirm |-> 0, from |-> NoVat]
        BY DEF IDeposit, I0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ItemT, ItemR

LEMMA IWithdrawT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW g \in Gift(N), NEW a \in 0..N
  PROVE  /\ IWithdraw(g, a) \in ItemT(N, n)
         /\ IWithdraw(g, a) = [k |-> "withdraw", obj |-> 0, msg |-> 0, ans |-> a, res |-> 0, val |-> 0, gift |-> g, cell |-> 0, confirm |-> 0, from |-> NoVat]
  <1>1. IWithdraw(g, a) = [k |-> "withdraw", obj |-> 0, msg |-> 0, ans |-> a, res |-> 0, val |-> 0, gift |-> g, cell |-> 0, confirm |-> 0, from |-> NoVat]
        BY DEF IWithdraw, I0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ItemT, ItemR

LEMMA IFlushT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in 0..N, NEW cf \in 0..N, NEW u \in OptVat
  PROVE  /\ IFlush(r, cf, u) \in ItemT(N, n)
         /\ IFlush(r, cf, u) = [k |-> "flush", obj |-> 0, msg |-> 0, ans |-> 0, res |-> r, val |-> 0, gift |-> NoGift, cell |-> 0, confirm |-> cf, from |-> u]
  <1>1. IFlush(r, cf, u) = [k |-> "flush", obj |-> 0, msg |-> 0, ans |-> 0, res |-> r, val |-> 0, gift |-> NoGift, cell |-> 0, confirm |-> cf, from |-> u]
        BY DEF IFlush, I0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF ItemT, ItemR

LEMMA TRouteT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW c \in 0..N, NEW m \in 1..n, NEW a \in 0..N, NEW ask \in BOOLEAN, NEW src \in OptVat
  PROVE  /\ TRoute(c, m, a, ask, src) \in TaskT(N, n)
         /\ TRoute(c, m, a, ask, src) = [t |-> "route", c |-> c, m |-> m, a |-> a, ask |-> ask, src |-> src, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
  <1>1. TRoute(c, m, a, ask, src) = [t |-> "route", c |-> c, m |-> m, a |-> a, ask |-> ask, src |-> src, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
        BY DEF TRoute, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

LEMMA TMixT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW c \in 0..N, NEW q \in Seq(QEntT(N, n)), NEW ls \in SUBSET LisT(N)
  PROVE  /\ TMix(c, q, ls) \in TaskT(N, n)
         /\ TMix(c, q, ls) = [t |-> "mix", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> q, ls |-> ls, l |-> NoLis, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
  <1>1. TMix(c, q, ls) = [t |-> "mix", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> q, ls |-> ls, l |-> NoLis, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
        BY DEF TMix, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

LEMMA TNotifyT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW l \in LisT(N), NEW c \in 0..N
  PROVE  /\ TNotify(l, c) \in TaskT(N, n)
         /\ TNotify(l, c) = [t |-> "notify", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> l, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
  <1>1. TNotify(l, c) = [t |-> "notify", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> l, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
        BY DEF TNotify, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

LEMMA TConfT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW l \in LisT(N), NEW c \in 0..N
  PROVE  /\ TConf(l, c) \in TaskT(N, n)
         /\ TConf(l, c) = [t |-> "conf", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> l, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
  <1>1. TConf(l, c) = [t |-> "conf", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> l, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
        BY DEF TConf, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

LEMMA TResolveT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW p \in 0..N, NEW c \in 0..N
  PROVE  /\ TResolve(p, c) \in TaskT(N, n)
         /\ TResolve(p, c) = [t |-> "resolve", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> p, at |-> c, to |-> NoVat, M |-> W0]
  <1>1. TResolve(p, c) = [t |-> "resolve", c |-> c, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> p, at |-> c, to |-> NoVat, M |-> W0]
        BY DEF TResolve, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

LEMMA TSendT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW w \in OptVat, NEW M \in WireT(N, n)
  PROVE  /\ TSend(w, M) \in TaskT(N, n)
         /\ TSend(w, M) = [t |-> "send", c |-> 0, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> 0, at |-> 0, to |-> w, M |-> M]
  <1>1. TSend(w, M) = [t |-> "send", c |-> 0, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat, q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> 0, at |-> 0, to |-> w, M |-> M]
        BY DEF TSend, T0
  <1>2. NoD \in DescT(N, n) /\ NoVal \in ValT(N, n) /\ NoGift \in Gift(N) /\ None \in MPos(n) \cup {None}
        /\ NoLis \in LisT(N) /\ NoVat \in OptVat /\ <<>> \in Seq(QEntT(N, n)) /\ W0 \in WireT(N, n)
        BY DEF NoD, DescT, NoVal, ValT, NoGift, Gift, None, MPos, NoLis, LisT, OptVat, W0, WireT, WireR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

(***************************************************************************)
(* 1. The type invariant (open item 1 of the README), with the object      *)
(* cells (ObjOK) and message ids.  N = Len(cells), n = nmsg.               *)
(***************************************************************************)
AnsOKc(cs, n, a) == a = 0 \/ (a \in 1..Len(cs) /\ cs[a].nm \in ATag(n))
AnsOK(a) == AnsOKc(cells, nmsg, a)

TNm    == nmsg \in 0..MaxMsgs
TCells == cells \in Seq(CellT(Len(cells), nmsg))
TChan  == chan \in [Pairs -> Seq(WireT(Len(cells), nmsg))]
TRunq  == runq \in [Vats -> Seq(ItemT(Len(cells), nmsg))]
TWork  == work \in [Vats -> Seq(TaskT(Len(cells), nmsg))]
TRefs  == /\ refs \in [Vats -> SUBSET (1..Len(cells))]
          /\ pend \in [Vats -> SUBSET (1..Len(cells))]
TGifts == /\ deposits \in [Vats -> SUBSET (Gift(Len(cells)) \X (0..Len(cells)))]
          /\ withdrawals \in [Vats -> SUBSET (Gift(Len(cells)) \X (0..Len(cells)))]
TByp   == byp \subseteq BypT(Len(cells), nmsg)
TTbl   == \A k \in DOMAIN tbl : tbl[k] \in 1..Len(cells)
THist  == /\ sent \in [MsgIds -> SentT(Len(cells))]
          /\ dlv \in [MsgIds -> Nat]
          /\ dobj \in [MsgIds -> Objs \cup {NoVat}]
          /\ clock \in Nat
TypeOK == TNm /\ TCells /\ TChan /\ TRunq /\ TWork /\ TRefs /\ TGifts /\ TByp /\ TTbl /\ THist

\* object cells: cells 1..NO are the objects and never change; no other
\* cell is an object (the old model's ObjOK)
ObjOK ==
  /\ NO <= Len(cells)
  /\ \A i \in 1..NO : cells[i] = ObjRec(ObjSeq[i])
  /\ \A c \in 1..Len(cells) : cells[c].k = "obj" => c \in 1..NO

\* the answer cell of a message being routed, queued or delivered is an
\* answer or a question of the vat's own, with a position <<"m", m, h>>
TaskAns(cs, n, T) ==
  /\ T.t = "route" => AnsOKc(cs, n, T.a)
  /\ T.t = "mix" => \A e \in Range(T.q) : AnsOKc(cs, n, e.ans)
ItemAns(cs, n, I) == I.k = "app" => AnsOKc(cs, n, I.ans)
CellAns(cs, n) == \A c \in 1..Len(cs) : \A e \in Range(cs[c].q) : AnsOKc(cs, n, e.ans)
WorkAns == \A v \in Vats : \A T \in Range(work[v]) : TaskAns(cells, nmsg, T)
RunqAns == \A v \in Vats : \A I \in Range(runq[v]) : ItemAns(cells, nmsg, I)
AnsInv == WorkAns /\ RunqAns /\ CellAns(cells, nmsg)

TI == TypeOK /\ ObjOK /\ AnsInv


\* everything typed for N cells and n messages is typed for more
LEMMA Frame ==
  ASSUME NEW N2 \in Nat, NEW n2 \in Nat, TNm, TCells, Len(cells) <= N2, nmsg <= n2
  PROVE  /\ TCells => cells \in Seq(CellT(N2, n2))
         /\ TChan => chan \in [Pairs -> Seq(WireT(N2, n2))]
         /\ TRunq => runq \in [Vats -> Seq(ItemT(N2, n2))]
         /\ TWork => work \in [Vats -> Seq(TaskT(N2, n2))]
         /\ TRefs => /\ refs \in [Vats -> SUBSET (1..N2)]
                     /\ pend \in [Vats -> SUBSET (1..N2)]
         /\ TGifts => /\ deposits \in [Vats -> SUBSET (Gift(N2) \X (0..N2))]
                      /\ withdrawals \in [Vats -> SUBSET (Gift(N2) \X (0..N2))]
         /\ TByp => byp \subseteq BypT(N2, n2)
         /\ TTbl => \A k \in DOMAIN tbl : tbl[k] \in 1..N2
         /\ THist => sent \in [MsgIds -> SentT(N2)]
  <1> DEFINE N == Len(cells) n == nmsg
  <1>0. N \in Nat /\ n \in Nat
        BY DEF TNm, TCells
  <1>1. Seq(CellT(N, n)) \subseteq Seq(CellT(N2, n2)) /\ Seq(WireT(N, n)) \subseteq Seq(WireT(N2, n2))
        /\ Seq(ItemT(N, n)) \subseteq Seq(ItemT(N2, n2)) /\ Seq(TaskT(N, n)) \subseteq Seq(TaskT(N2, n2))
        BY <1>0, Mono, SeqMono
  <1>2. Gift(N) \subseteq Gift(N2) /\ BypT(N, n) \subseteq BypT(N2, n2) /\ SentT(N) \subseteq SentT(N2)
        BY <1>0, Mono
  <1>3. TCells => cells \in Seq(CellT(N2, n2))
        BY <1>1 DEF TCells
  <1>4. TChan => chan \in [Pairs -> Seq(WireT(N2, n2))]
        BY <1>1 DEF TChan
  <1>5. TRunq => runq \in [Vats -> Seq(ItemT(N2, n2))]
        BY <1>1 DEF TRunq
  <1>6. TWork => work \in [Vats -> Seq(TaskT(N2, n2))]
        BY <1>1 DEF TWork
  <1>7. TRefs => (refs \in [Vats -> SUBSET (1..N2)] /\ pend \in [Vats -> SUBSET (1..N2)])
        BY <1>0 DEF TRefs
  <1>8. TGifts => (deposits \in [Vats -> SUBSET (Gift(N2) \X (0..N2))]
                   /\ withdrawals \in [Vats -> SUBSET (Gift(N2) \X (0..N2))])
        BY <1>0, <1>2 DEF TGifts
  <1>9. TByp => byp \subseteq BypT(N2, n2)
        BY <1>2 DEF TByp
  <1>10. TTbl => \A k \in DOMAIN tbl : tbl[k] \in 1..N2
        BY <1>0 DEF TTbl
  <1>11. THist => sent \in [MsgIds -> SentT(N2)]
        BY <1>2 DEF THist
  <1> QED BY <1>3, <1>4, <1>5, <1>6, <1>7, <1>8, <1>9, <1>10, <1>11

LEMMA ObjNumOK == ASSUME NEW o \in Objs PROVE ObjNum(o) \in 1..NO /\ ObjSeq[ObjNum(o)] = o
  BY ConstOK DEF Objs, ObjNum

LEMMA InitCellT ==
  ASSUME NEW i \in 1..(NO + NP)
  PROVE  /\ InitCell(i) \in CellT(NO + NP, 0)
         /\ i <= NO => InitCell(i) = ObjRec(ObjSeq[i])
         /\ ~(i <= NO) => InitCell(i).k = "remote"
         /\ InitCell(i).q = <<>>
  <1> USE ConstOK
  <1>0. NO \in Nat /\ NP \in Nat
        BY DEF NO, NP
  <1>1. CASE i <= NO
        <2>1. ObjSeq[i] \in Objs /\ Home[ObjSeq[i]] \in Vats
              BY <1>1, <1>0 DEF Objs, NO
        <2> QED BY <1>0, <1>1, <2>1, ObjRecT DEF InitCell
  <1>2. CASE ~(i <= NO)
        <2> DEFINE v == PresSeq[i - NO][1]
                   o == PresSeq[i - NO][2]
        <2>1. i - NO \in 1..NP
              BY <1>2, <1>0
        <2>2. v \in Vats /\ o \in Objs /\ Home[o] \in Vats
              BY <2>1 DEF NP
        <2>3. ObjNum(o) \in 1..NO
              BY <2>2, ObjNumOK
        <2>4. ImpKey(v, Home[o], ObjNum(o)) \in TagT(NO + NP, 0)
              BY <2>2, <2>3, <1>0 DEF ImpKey, TagT
        <2>6. ExD(ObjNum(o)) \in DescT(NO + NP, 0) /\ Home[o] \in OptVat
              BY <2>3, <2>2, <1>0 DEF ExD, DescT, OptVat
        <2>7. InitCell(i) = RemRec(v, ImpKey(v, Home[o], ObjNum(o)), Home[o], ExD(ObjNum(o)), FALSE, FALSE)
              BY <1>2 DEF InitCell
        <2>8. NO + NP \in Nat /\ FALSE \in BOOLEAN
              BY <1>0
        <2>9. LET X == RemRec(v, ImpKey(v, Home[o], ObjNum(o)), Home[o], ExD(ObjNum(o)), FALSE, FALSE)
              IN  X \in CellT(NO + NP, 0) /\ X.k = "remote" /\ X.q = <<>>
              BY <2>2, <2>4, <2>6, <2>8, RemRecT
        <2> QED BY <2>7, <2>9, <1>2
  <1> QED BY <1>1, <1>2

LEMMA InitTI == Init => TI
  <1> SUFFICES ASSUME Init PROVE TI
      OBVIOUS
  <1> USE ConstOK
  <1> DEFINE N == NO + NP
  <1>1. NO \in Nat /\ NP \in Nat /\ Len(cells) = N /\ cells = [i \in 1..N |-> InitCell(i)]
        BY DEF Init, NO, NP
  <1>2. \A i \in 1..N : InitCell(i) \in CellT(N, 0)
        BY InitCellT
  <1>3. TypeOK
        <2>1. cells \in Seq(CellT(N, 0))
              BY <1>1, <1>2
        <2>2. \A k \in DOMAIN tbl : tbl[k] \in 1..N
              <3> SUFFICES ASSUME NEW k \in DOMAIN tbl PROVE tbl[k] \in 1..N
                  OBVIOUS
              <3>1. \E i \in (NO + 1)..(NO + NP) : InitCell(i).nm = k
                    BY DEF Init, InitTbl
              <3>2. tbl[k] = CHOOSE i \in (NO + 1)..(NO + NP) : InitCell(i).nm = k
                    BY DEF Init, InitTbl
              <3>3. (CHOOSE i \in (NO + 1)..(NO + NP) : InitCell(i).nm = k) \in (NO + 1)..(NO + NP)
                    BY <3>1
              <3>4. \A x \in (NO + 1)..(NO + NP) : x \in 1..N
                    BY <1>1
              <3> QED BY <3>2, <3>3, <3>4
        <2>3. nmsg = 0 /\ 0 \in 0..MaxMsgs
              BY DEF Init
        <2>4. sent \in [MsgIds -> SentT(N)]
              BY <1>1 DEF Init, SentT, OptVat
        <2>5. refs \in [Vats -> SUBSET (1..N)]
              <3>1. \A v \in Vats : InitRefs(v) \subseteq 1..N
                    BY <1>1 DEF InitRefs
              <3> QED BY <3>1 DEF Init
        <2> QED BY <1>1, <2>1, <2>2, <2>3, <2>4, <2>5
                DEF Init, TypeOK, OptVat, TNm, TCells, TChan, TRunq, TWork, TRefs, TGifts, TByp, TTbl, THist
  <1>4. ObjOK
        <2>1. \A i \in 1..NO : cells[i] = ObjRec(ObjSeq[i])
              BY <1>1, InitCellT
        <2>2. \A c \in 1..Len(cells) : cells[c].k = "obj" => c \in 1..NO
              <3> SUFFICES ASSUME NEW c \in 1..Len(cells), cells[c].k = "obj" PROVE c \in 1..NO
                  OBVIOUS
              <3>1. CASE ~(c <= NO)
                    <4>1. cells[c] = InitCell(c) /\ c \in 1..(NO + NP)
                          BY <1>1
                    <4> QED BY <3>1, <4>1, InitCellT
              <3>2. CASE c <= NO
                    BY <3>2, <1>1
              <3> QED BY <3>1, <3>2
        <2> QED BY <2>1, <2>2, <1>1 DEF ObjOK
  <1>5. AnsInv
        <2>1. \A c \in 1..Len(cells) : cells[c].q = <<>>
              BY <1>1, InitCellT
        <2> QED BY <1>1, <2>1 DEF Init, AnsInv, WorkAns, RunqAns, CellAns, Range
  <1> QED BY <1>3, <1>4, <1>5 DEF TI

(***************************************************************************)
(* 2. Cells only grow (open item 2): a new cell is appended, so its number *)
(* is fresh (TypeOK: no reference in the state is larger than Len(cells)); *)
(* a cell keeps its name and vat; its kind changes only to "fwd"; and a    *)
(* resolved ("fwd"), object or resolver cell never changes (ORD-PROM-4).   *)
(***************************************************************************)
GrowFrom(cs, cs2) ==
  /\ Len(cs) \in Nat /\ Len(cs2) \in Nat /\ Len(cs) <= Len(cs2)
  /\ \A c \in 1..Len(cs) :
       /\ cs2[c].nm = cs[c].nm /\ cs2[c].vat = cs[c].vat
       /\ cs2[c].k = cs[c].k \/ cs2[c].k = "fwd"
       /\ cs[c].k \in {"fwd", "obj", "res"} => cs2[c] = cs[c]
  /\ \A c \in (Len(cs) + 1)..Len(cs2) : cs2[c].k # "obj"
Grow == GrowFrom(cells, cells') /\ nmsg \in Nat /\ nmsg' \in Nat /\ nmsg <= nmsg'

CT(cs, n) == cs \in Seq(CellT(Len(cs), n))

LEMMA GrowRefl == ASSUME NEW S, NEW cs \in Seq(S) PROVE GrowFrom(cs, cs)
  BY DEF GrowFrom

LEMMA GrowTrans ==
  ASSUME NEW a, NEW b, NEW c, GrowFrom(a, b), GrowFrom(b, c) PROVE GrowFrom(a, c)
  <1>1. Len(a) \in Nat /\ Len(c) \in Nat /\ Len(a) <= Len(c)
        BY DEF GrowFrom
  <1>2. \A x \in 1..Len(a) :
           /\ c[x].nm = a[x].nm /\ c[x].vat = a[x].vat
           /\ c[x].k = a[x].k \/ c[x].k = "fwd"
           /\ a[x].k \in {"fwd", "obj", "res"} => c[x] = a[x]
        <2> SUFFICES ASSUME NEW x \in 1..Len(a)
                     PROVE  /\ c[x].nm = a[x].nm /\ c[x].vat = a[x].vat
                            /\ c[x].k = a[x].k \/ c[x].k = "fwd"
                            /\ a[x].k \in {"fwd", "obj", "res"} => c[x] = a[x]
            OBVIOUS
        <2>1. x \in 1..Len(b)
              BY DEF GrowFrom
        <2> QED BY <2>1 DEF GrowFrom
  <1>3. \A x \in (Len(a) + 1)..Len(c) : c[x].k # "obj"
        <2> SUFFICES ASSUME NEW x \in (Len(a) + 1)..Len(c) PROVE c[x].k # "obj"
            OBVIOUS
        <2>1. CASE x \in 1..Len(b)
              <3>1. x \in (Len(a) + 1)..Len(b)
                    BY <2>1 DEF GrowFrom
              <3> QED BY <3>1, <2>1 DEF GrowFrom
        <2>2. CASE x \notin 1..Len(b)
              <3>1. x \in (Len(b) + 1)..Len(c)
                    BY <2>2 DEF GrowFrom
              <3> QED BY <3>1 DEF GrowFrom
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>1, <1>2, <1>3 DEF GrowFrom

LEMMA GrowApp ==
  ASSUME NEW S, NEW cs \in Seq(S), NEW r \in S, r.k # "obj"
  PROVE  GrowFrom(cs, Append(cs, r))
  BY DEF GrowFrom

LEMMA GrowExc ==
  ASSUME NEW S, NEW cs \in Seq(S), NEW f \in 1..Len(cs), NEW r,
         cs[f].k \notin {"fwd", "obj", "res"}, r.nm = cs[f].nm, r.vat = cs[f].vat,
         r.k = cs[f].k \/ r.k = "fwd"
  PROVE  GrowFrom(cs, [cs EXCEPT ![f] = r])
  BY DEF GrowFrom

LEMMA CTApp ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), NEW r \in CellT(Len(cs) + 1, n)
  PROVE  CT(Append(cs, r), n) /\ Len(Append(cs, r)) = Len(cs) + 1
  <1>1. Len(cs) \in Nat
        BY DEF CT
  <1>2. cs \in Seq(CellT(Len(cs) + 1, n))
        BY <1>1, Mono, SeqMono DEF CT
  <1> QED BY <1>2, AppendT DEF CT

LEMMA CTExc ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), NEW f \in 1..Len(cs), NEW r \in CellT(Len(cs), n)
  PROVE  CT([cs EXCEPT ![f] = r], n) /\ Len([cs EXCEPT ![f] = r]) = Len(cs)
  BY ExceptT DEF CT

LEMMA CTMono ==
  ASSUME NEW n \in Nat, NEW n2 \in Nat, n <= n2, NEW cs, CT(cs, n) PROVE CT(cs, n2)
  <1>1. Len(cs) \in Nat
        BY DEF CT
  <1> QED BY <1>1, Mono, SeqMono DEF CT

LEMMA AnsGrow ==
  ASSUME NEW cs, NEW cs2, GrowFrom(cs, cs2), NEW n \in Nat, NEW n2 \in Nat, n <= n2,
         NEW a, AnsOKc(cs, n, a)
  PROVE  AnsOKc(cs2, n2, a)
  <1>1. ATag(n) \subseteq ATag(n2)
        BY Mono
  <1> QED BY <1>1 DEF AnsOKc, GrowFrom

LEMMA TaskAnsGrow ==
  ASSUME NEW cs, NEW cs2, GrowFrom(cs, cs2), NEW n \in Nat, NEW n2 \in Nat, n <= n2,
         NEW T, TaskAns(cs, n, T)
  PROVE  TaskAns(cs2, n2, T)
  BY AnsGrow DEF TaskAns

LEMMA ItemAnsGrow ==
  ASSUME NEW cs, NEW cs2, GrowFrom(cs, cs2), NEW n \in Nat, NEW n2 \in Nat, n <= n2,
         NEW I, ItemAns(cs, n, I)
  PROVE  ItemAns(cs2, n2, I)
  BY AnsGrow DEF ItemAns

\* the queues of the cells: old queues kept, or new ones whose answers are fine
LEMMA CellAnsGrow ==
  ASSUME NEW cs, NEW cs2, GrowFrom(cs, cs2), NEW n \in Nat, NEW n2 \in Nat, n <= n2,
         CellAns(cs, n),
         \A c \in 1..Len(cs2) : \/ c \in 1..Len(cs) /\ cs2[c].q = cs[c].q
                                \/ \A e \in Range(cs2[c].q) : AnsOKc(cs2, n2, e.ans)
  PROVE  CellAns(cs2, n2)
  BY AnsGrow DEF CellAns

LEMMA AnsMono ==
  ASSUME TypeOK, Grow, NEW a, AnsOK(a) PROVE AnsOK(a)'
  BY AnsGrow DEF Grow, AnsOK

\* ObjOK after a step that grows the cells
LEMMA ObjStep ==
  ASSUME TypeOK, ObjOK, Grow PROVE ObjOK'
  <1>0. NO \in Nat
        BY DEF NO
  <1>1. NO <= Len(cells')
        BY <1>0 DEF ObjOK, Grow, GrowFrom
  <1>2. \A i \in 1..NO : cells'[i] = ObjRec(ObjSeq[i])
        <2> SUFFICES ASSUME NEW i \in 1..NO PROVE cells'[i] = ObjRec(ObjSeq[i])
            OBVIOUS
        <2>0. NO \in Nat /\ NO <= Len(cells)
              BY DEF NO, ObjOK
        <2>1. i \in 1..Len(cells) /\ cells[i] = ObjRec(ObjSeq[i])
              BY <2>0 DEF ObjOK, Grow, GrowFrom
        <2>2. ObjRec(ObjSeq[i]).k = "obj"
              BY DEF ObjRec, Rec
        <2> QED BY <2>1, <2>2 DEF Grow, GrowFrom
  <1>3. \A c \in 1..Len(cells') : cells'[c].k = "obj" => c \in 1..NO
        <2> SUFFICES ASSUME NEW c \in 1..Len(cells'), cells'[c].k = "obj" PROVE c \in 1..NO
            OBVIOUS
        <2>1. CASE c \in 1..Len(cells)
              BY <2>1 DEF Grow, GrowFrom, ObjOK
        <2>2. CASE c \notin 1..Len(cells)
              <3>1. c \in (Len(cells) + 1)..Len(cells')
                    BY <2>2 DEF Grow, GrowFrom
              <3> QED BY <3>1 DEF Grow, GrowFrom
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>1, <1>2, <1>3 DEF ObjOK

\* a step that leaves the cells and the count alone grows them
LEMMA GrowSame ==
  ASSUME TypeOK, cells' = cells, nmsg' = nmsg PROVE Grow
  BY DEF Grow, GrowFrom, TypeOK, TNm, TCells

(***************************************************************************)
(* Updating the sessions, run queues and work stacks.                      *)
(***************************************************************************)
ChT(ch, N, n) == ch \in [Pairs -> Seq(WireT(N, n))]

LEMMA SndT ==
  ASSUME NEW N, NEW n, NEW ch, ChT(ch, N, n), NEW u, NEW w, NEW M \in WireT(N, n)
  PROVE  /\ ChT(Snd(ch, u, w, M), N, n)
         /\ <<u, w>> \in Pairs => Snd(ch, u, w, M)[<<u, w>>] = Append(ch[<<u, w>>], M)
         /\ \A p \in Pairs : p # <<u, w>> => Snd(ch, u, w, M)[p] = ch[p]
  <1>1. CASE <<u, w>> \in Pairs
        BY <1>1, AppendT DEF ChT, Snd
  <1>2. CASE <<u, w>> \notin Pairs
        <2>1. Snd(ch, u, w, M) = ch
              BY <1>2 DEF ChT, Snd
        <2> QED BY <2>1, <1>2
  <1> QED BY <1>1, <1>2

LEMMA Ch0T ==
  ASSUME NEW N, NEW n, ChT(chan, N, n), NEW u, NEW w, <<u, w>> \in Pairs, chan[<<u, w>>] # <<>>
  PROVE  /\ ChT(Ch0(u, w), N, n)
         /\ Ch0(u, w)[<<u, w>>] = Tail(chan[<<u, w>>])
         /\ \A p \in Pairs : p # <<u, w>> => Ch0(u, w)[p] = chan[p]
         /\ HM(u, w) \in WireT(N, n)
  BY TailT DEF ChT, Ch0, HM

LEMMA ChMono ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW N2 \in Nat, NEW n2 \in Nat, N <= N2, n <= n2,
         NEW ch, ChT(ch, N, n)
  PROVE  ChT(ch, N2, n2)
  BY Mono, SeqMono DEF ChT

\* work stacks: set v's stack to s
LEMMA WorkSet ==
  ASSUME TypeOK, WorkAns, Grow, NEW v \in Vats,
         NEW s \in Seq(TaskT(Len(cells'), nmsg')), work' = [work EXCEPT ![v] = s],
         \A T \in Range(s) : TaskAns(cells', nmsg', T)
  PROVE  TWork' /\ WorkAns'
  <1>1. work \in [Vats -> Seq(TaskT(Len(cells'), nmsg'))]
        BY Frame DEF TypeOK, Grow, GrowFrom
  <1>2. TWork'
        BY <1>1 DEF TWork
  <1>3. WorkAns'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW T \in Range(work'[u]) PROVE TaskAns(cells', nmsg', T)
            BY DEF WorkAns
        <2>1. CASE u = v
              BY <2>1, <1>1
        <2>2. CASE u # v
              <3>1. T \in Range(work[u]) /\ TaskAns(cells, nmsg, T)
                    BY <2>2, <1>1 DEF WorkAns
              <3> QED BY <3>1, TaskAnsGrow DEF Grow, TypeOK, TNm
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>2, <1>3

LEMMA WorkSame ==
  ASSUME TypeOK, WorkAns, Grow, work' = work PROVE TWork' /\ WorkAns'
  <1>1. work \in [Vats -> Seq(TaskT(Len(cells'), nmsg'))]
        BY Frame DEF TypeOK, Grow, GrowFrom
  <1> QED BY <1>1, TaskAnsGrow DEF TWork, WorkAns, Grow, TypeOK, TNm

\* run queues: append I to v's queue, or drop its head
LEMMA RunqApp ==
  ASSUME TypeOK, RunqAns, Grow, NEW v \in Vats, NEW I \in ItemT(Len(cells'), nmsg'),
         runq' = [runq EXCEPT ![v] = Append(@, I)], ItemAns(cells', nmsg', I)
  PROVE  TRunq' /\ RunqAns'
  <1>1. runq \in [Vats -> Seq(ItemT(Len(cells'), nmsg'))]
        BY Frame DEF TypeOK, Grow, GrowFrom
  <1>2. TRunq'
        BY <1>1, AppendT DEF TRunq
  <1>3. RunqAns'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW I2 \in Range(runq'[u]) PROVE ItemAns(cells', nmsg', I2)
            BY DEF RunqAns
        <2>1. CASE u = v
              <3>1. I2 \in Range(runq[v]) \/ I2 = I
                    BY <2>1, <1>1, AppendT
              <3> QED BY <3>1, ItemAnsGrow DEF RunqAns, Grow, TypeOK, TNm
        <2>2. CASE u # v
              BY <2>2, <1>1, ItemAnsGrow DEF RunqAns, Grow, TypeOK, TNm
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>2, <1>3

LEMMA RunqTail ==
  ASSUME TypeOK, RunqAns, Grow, NEW v \in Vats, runq[v] # <<>>,
         runq' = [runq EXCEPT ![v] = Tail(@)]
  PROVE  TRunq' /\ RunqAns' /\ Head(runq[v]) \in ItemT(Len(cells), nmsg)
         /\ ItemAns(cells, nmsg, Head(runq[v]))
  <1>1. runq \in [Vats -> Seq(ItemT(Len(cells'), nmsg'))]
        BY Frame DEF TypeOK, Grow, GrowFrom
  <1>2. TRunq'
        BY <1>1, TailT DEF TRunq
  <1>3. RunqAns'
        <2> SUFFICES ASSUME NEW u \in Vats, NEW I2 \in Range(runq'[u]) PROVE ItemAns(cells', nmsg', I2)
            BY DEF RunqAns
        <2>1. I2 \in Range(runq[u])
              <3>1. CASE u = v
                    BY <3>1, <1>1, TailT
              <3>2. CASE u # v
                    BY <3>2, <1>1
              <3> QED BY <3>1, <3>2
        <2> QED BY <2>1, ItemAnsGrow DEF RunqAns, Grow, TypeOK, TNm
  <1>4. Head(runq[v]) \in ItemT(Len(cells), nmsg) /\ ItemAns(cells, nmsg, Head(runq[v]))
        BY TailT DEF TypeOK, TRunq, RunqAns
  <1> QED BY <1>2, <1>3, <1>4

LEMMA RunqSame ==
  ASSUME TypeOK, RunqAns, Grow, runq' = runq PROVE TRunq' /\ RunqAns'
  <1>1. runq \in [Vats -> Seq(ItemT(Len(cells'), nmsg'))]
        BY Frame DEF TypeOK, Grow, GrowFrom
  <1> QED BY <1>1, ItemAnsGrow DEF TRunq, RunqAns, Grow, TypeOK, TNm

\* the head task of a busy vat
LEMMA HeadTask ==
  ASSUME TypeOK, WorkAns, NEW v \in Vats, work[v] # <<>>
  PROVE  /\ HT(v) \in TaskT(Len(cells), nmsg) /\ TaskAns(cells, nmsg, HT(v))
         /\ Rest(v) \in Seq(TaskT(Len(cells), nmsg))
         /\ \A T \in Range(Rest(v)) : TaskAns(cells, nmsg, T)
  BY TailT DEF TypeOK, TWork, WorkAns, HT, Rest

\* the parts of TypeOK that a step leaves alone, after growth
LEMMA KeepT ==
  ASSUME TypeOK, Grow
  PROVE  /\ chan' = chan => TChan'
         /\ (refs' = refs /\ pend' = pend) => TRefs'
         /\ (deposits' = deposits /\ withdrawals' = withdrawals) => TGifts'
         /\ byp' = byp => TByp'
         /\ tbl' = tbl => TTbl'
         /\ (sent' = sent /\ dlv' = dlv /\ dobj' = dobj /\ clock' = clock) => THist'
         /\ nmsg' = nmsg => TNm'
  <1>1. Len(cells) <= Len(cells') /\ nmsg <= nmsg' /\ Len(cells') \in Nat /\ nmsg' \in Nat
        BY DEF Grow, GrowFrom
  <1> QED BY <1>1, Frame DEF TypeOK, TChan, TRefs, TGifts, TByp, TTbl, THist, TNm


LEMMA TaskUpd ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW T \in TaskT(N, n)
  PROVE  /\ \A x \in 0..N : [T EXCEPT !.c = x] \in TaskT(N, n) /\ [T EXCEPT !.c = x].t = T.t
                            /\ [T EXCEPT !.c = x].a = T.a
         /\ \A x \in 0..N : [T EXCEPT !.at = x] \in TaskT(N, n) /\ [T EXCEPT !.at = x].t = T.t
         /\ T.q # <<>> => /\ [T EXCEPT !.q = Tail(@)] \in TaskT(N, n)
                          /\ [T EXCEPT !.q = Tail(@)].t = T.t
                          /\ Range([T EXCEPT !.q = Tail(@)].q) \subseteq Range(T.q)
                          /\ Head(T.q) \in QEntT(N, n) /\ Head(T.q) \in Range(T.q)
         /\ \A l \in T.ls : [T EXCEPT !.ls = @ \ {l}] \in TaskT(N, n)
                            /\ [T EXCEPT !.ls = @ \ {l}].t = T.t
                            /\ [T EXCEPT !.ls = @ \ {l}].q = T.q
                            /\ l \in LisT(N)
  <1>1. T \in TaskR(N, n) /\ (T.t = "route" => T.m \in 1..n)
        BY DEF TaskT
  <1>2. T.q # <<>> => (Tail(T.q) \in Seq(QEntT(N, n)) /\ Range(Tail(T.q)) \subseteq Range(T.q)
                       /\ Head(T.q) \in QEntT(N, n) /\ Head(T.q) \in Range(T.q))
        BY <1>1, TailT DEF TaskR
  <1> QED BY <1>1, <1>2 DEF TaskT, TaskR

\* closing a step: the parts of TI after it
LEMMA Finish ==
  ASSUME TI, Grow, TNm', TCells', TChan', TRunq', TWork', TRefs', TGifts', TByp', TTbl', THist',
         WorkAns', RunqAns', CellAns(cells', nmsg')
  PROVE  TI' /\ Grow
  BY ObjStep DEF TI, TypeOK, AnsInv

\* a step that leaves the cells and the count alone
LEMMA CellsSame ==
  ASSUME TI, cells' = cells, nmsg' = nmsg
  PROVE  Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = Len(cells)
  <1>1. Grow
        BY GrowSame DEF TI
  <1> QED BY <1>1, CellAnsGrow DEF TI, TypeOK, TNm, TCells, AnsInv, Grow

LEMMA Basics ==
  ASSUME TI
  PROVE  /\ Len(cells) \in Nat /\ nmsg \in Nat /\ NO \in Nat /\ NO <= Len(cells)
         /\ \A c \in 1..Len(cells) : cells[c] \in CellT(Len(cells), nmsg)
         /\ \A c \in 1..Len(cells) : cells[c].k = "obj" => c \in 1..NO
         /\ \A c \in 1..NO : cells[c].nm = <<"obj", ObjSeq[c]>> /\ ObjSeq[c] \in Objs
         /\ \A v \in Vats : refs[v] \subseteq 1..Len(cells) /\ pend[v] \subseteq 1..Len(cells)
         /\ ChT(chan, Len(cells), nmsg)
  <1>1. \A c \in 1..NO : cells[c].nm = <<"obj", ObjSeq[c]>> /\ ObjSeq[c] \in Objs
        BY DEF TI, ObjOK, ObjRec, Rec, Objs, NO
  <1> QED BY <1>1 DEF TI, TypeOK, TNm, TCells, TRefs, TChan, ObjOK, NO, ChT


\* work stacks: push s on top of v's stack after popping its head, or just pop
LEMMA WorkPush ==
  ASSUME TI, Grow, NEW v \in Vats, work[v] # <<>>,
         NEW s \in Seq(TaskT(Len(cells'), nmsg')), work' = [work EXCEPT ![v] = s \o Rest(v)],
         \A T \in Range(s) : TaskAns(cells', nmsg', T)
  PROVE  TWork' /\ WorkAns'
  <1>0. TypeOK /\ WorkAns
        BY DEF TI, AnsInv
  <1>1. Rest(v) \in Seq(TaskT(Len(cells), nmsg)) /\ \A T \in Range(Rest(v)) : TaskAns(cells, nmsg, T)
        BY <1>0, HeadTask
  <1>2. Len(cells) \in Nat /\ nmsg \in Nat /\ Len(cells') \in Nat /\ nmsg' \in Nat
        /\ Len(cells) <= Len(cells') /\ nmsg <= nmsg'
        BY DEF Grow, GrowFrom
  <1>3. Rest(v) \in Seq(TaskT(Len(cells'), nmsg'))
        BY <1>1, <1>2, Mono, SeqMono
  <1>4. \A T \in Range(Rest(v)) : TaskAns(cells', nmsg', T)
        BY <1>1, <1>2, TaskAnsGrow DEF Grow
  <1>5. s \o Rest(v) \in Seq(TaskT(Len(cells'), nmsg'))
        /\ Range(s \o Rest(v)) = Range(s) \cup Range(Rest(v))
        BY <1>3, ConcatT
  <1> QED BY <1>0, <1>4, <1>5, WorkSet

LEMMA WorkPop ==
  ASSUME TI, Grow, NEW v \in Vats, work[v] # <<>>, work' = [work EXCEPT ![v] = Rest(v)]
  PROVE  TWork' /\ WorkAns'
  <1>0. TypeOK /\ WorkAns
        BY DEF TI, AnsInv
  <1>1. Rest(v) \in Seq(TaskT(Len(cells), nmsg)) /\ \A T \in Range(Rest(v)) : TaskAns(cells, nmsg, T)
        BY <1>0, HeadTask
  <1>2. Len(cells) \in Nat /\ nmsg \in Nat /\ Len(cells') \in Nat /\ nmsg' \in Nat
        /\ Len(cells) <= Len(cells') /\ nmsg <= nmsg'
        BY DEF Grow, GrowFrom
  <1>3. Rest(v) \in Seq(TaskT(Len(cells'), nmsg'))
        BY <1>1, <1>2, Mono, SeqMono
  <1>4. \A T \in Range(Rest(v)) : TaskAns(cells', nmsg', T)
        BY <1>1, <1>2, TaskAnsGrow DEF Grow
  <1> QED BY <1>0, <1>3, <1>4, WorkSet

\* facts about the head task of a busy vat
LEMMA HTFacts ==
  ASSUME TI, NEW v \in Vats, work[v] # <<>>
  PROVE  /\ HT(v) \in TaskT(Len(cells), nmsg) /\ TaskAns(cells, nmsg, HT(v))
         /\ HT(v).c \in 0..Len(cells) /\ HT(v).at \in 0..Len(cells) /\ HT(v).a \in 0..Len(cells)
         /\ HT(v).p \in 0..Len(cells) /\ HT(v).l \in LisT(Len(cells)) /\ HT(v).M \in WireT(Len(cells), nmsg)
         /\ HT(v).to \in OptVat /\ HT(v).q \in Seq(QEntT(Len(cells), nmsg))
         /\ HT(v).ls \in SUBSET LisT(Len(cells))
         /\ (HT(v).t = "route" => HT(v).m \in 1..nmsg)
         /\ HT(v).l[1] \in OptVat /\ HT(v).l[2] \in 0..Len(cells)
  <1>1. HT(v) \in TaskT(Len(cells), nmsg) /\ TaskAns(cells, nmsg, HT(v))
        BY HeadTask DEF TI, AnsInv
  <1> QED BY <1>1 DEF TaskT, TaskR, LisT


(***************************************************************************)
(* The cell-building operators keep the cells typed, grow them, and keep   *)
(* the answers of the queues.                                              *)
(***************************************************************************)
OKFrom(cs, cs2, n) == CT(cs2, n) /\ GrowFrom(cs, cs2) /\ CellAns(cs2, n)

LEMMA OKTrans ==
  ASSUME NEW a, NEW b, NEW c, NEW n, OKFrom(a, b, n), OKFrom(b, c, n) PROVE OKFrom(a, c, n)
  BY GrowTrans DEF OKFrom

LEMMA OKRefl ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n) PROVE OKFrom(cs, cs, n)
  BY GrowRefl DEF OKFrom, CT

LEMMA OKApp ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW L \in Nat, Len(cs) + 1 <= L,
         NEW r \in CellT(L, n), r.k # "obj", r.q = <<>>
  PROVE  /\ Append(cs, r) \in Seq(CellT(L, n)) /\ GrowFrom(cs, Append(cs, r))
         /\ CellAns(Append(cs, r), n)
         /\ Len(Append(cs, r)) = Len(cs) + 1 /\ Append(cs, r)[Len(cs) + 1] = r
         /\ \A c \in 1..Len(cs) : Append(cs, r)[c] = cs[c]
  <1>0. Len(cs) \in Nat
        BY DEF CT
  <1>1. cs \in Seq(CellT(L, n))
        BY <1>0, Mono, SeqMono DEF CT
  <1>2. Append(cs, r) \in Seq(CellT(L, n)) /\ Len(Append(cs, r)) = Len(cs) + 1
        /\ (\A c \in 1..Len(cs) : Append(cs, r)[c] = cs[c]) /\ Append(cs, r)[Len(cs) + 1] = r
        BY <1>1, AppendT
  <1>3. GrowFrom(cs, Append(cs, r))
        BY <1>1, GrowApp
  <1>4. CellAns(Append(cs, r), n)
        <2>1. \A c \in 1..Len(Append(cs, r)) :
                 \/ c \in 1..Len(cs) /\ Append(cs, r)[c].q = cs[c].q
                 \/ \A e \in Range(Append(cs, r)[c].q) : AnsOKc(Append(cs, r), n, e.ans)
              BY <1>0, <1>2 DEF Range
        <2> QED BY <2>1, <1>3, CellAnsGrow
  <1> QED BY <1>2, <1>3, <1>4

LEMMA OKExc ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW f \in 1..Len(cs),
         cs[f].k \notin {"fwd", "obj", "res"}, NEW r \in CellT(Len(cs), n),
         r.nm = cs[f].nm, r.vat = cs[f].vat, r.k = cs[f].k \/ r.k = "fwd",
         r.q = cs[f].q \/ \A e \in Range(r.q) : AnsOKc(cs, n, e.ans)
  PROVE  /\ OKFrom(cs, [cs EXCEPT ![f] = r], n) /\ Len([cs EXCEPT ![f] = r]) = Len(cs)
         /\ [cs EXCEPT ![f] = r][f] = r
         /\ \A c \in 1..Len(cs) : c # f => [cs EXCEPT ![f] = r][c] = cs[c]
  <1> DEFINE cs2 == [cs EXCEPT ![f] = r]
  <1>1. CT(cs2, n) /\ Len(cs2) = Len(cs) /\ cs2[f] = r /\ (\A c \in 1..Len(cs) : c # f => cs2[c] = cs[c])
        BY CTExc, ExceptT DEF CT
  <1>2. GrowFrom(cs, cs2)
        BY GrowExc DEF CT
  <1>3. CellAns(cs2, n)
        <2>1. \A c \in 1..Len(cs2) :
                 \/ c \in 1..Len(cs) /\ cs2[c].q = cs[c].q
                 \/ \A e \in Range(cs2[c].q) : AnsOKc(cs2, n, e.ans)
              BY <1>1, <1>2, AnsGrow DEF CT
        <2> QED BY <2>1, <1>2, CellAnsGrow DEF CT
  <1> QED BY <1>1, <1>2, <1>3 DEF OKFrom

\* a cell record with some fields updated
LEMMA CellUpd2 ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in CellT(N, n)
  PROVE  /\ \A L \in SUBSET LisT(N) : [r EXCEPT !.ls = L] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.listened = TRUE, !.rs = x] \in CellT(N, n)
         /\ \A x \in 0..N : [r EXCEPT !.rs = x] \in CellT(N, n)
         /\ \A x \in Seq(QEntT(N, n)) : [r EXCEPT !.q = x] \in CellT(N, n)
  BY DEF CellT

LEMMA QcRec ==
  ASSUME NEW v, NEW nm, NEW w, NEW d, NEW p, NEW l, NEW x
  PROVE  [RemRec(v, nm, w, d, p, l) EXCEPT !.rs = x] =
           [k |-> "remote", vat |-> v, nm |-> nm, q |-> <<>>, ls |-> {}, peer |-> w, to |-> d,
            isProm |-> p, listened |-> l, nxt |-> 0, for |-> 0, lis |-> NoLis, tgt |-> 0, rs |-> x]
  BY DEF RemRec, Rec

LEMMA RecKeep ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW r \in CellT(N, n), NEW x, NEW y
  PROVE  /\ [r EXCEPT !.rs = x].k = r.k /\ [r EXCEPT !.rs = x].nm = r.nm
         /\ [r EXCEPT !.rs = x].vat = r.vat /\ [r EXCEPT !.rs = x].q = r.q
         /\ [r EXCEPT !.ls = x].k = r.k /\ [r EXCEPT !.ls = x].nm = r.nm
         /\ [r EXCEPT !.ls = x].vat = r.vat /\ [r EXCEPT !.ls = x].q = r.q
         /\ [r EXCEPT !.listened = y, !.rs = x].k = r.k /\ [r EXCEPT !.listened = y, !.rs = x].nm = r.nm
         /\ [r EXCEPT !.listened = y, !.rs = x].vat = r.vat /\ [r EXCEPT !.listened = y, !.rs = x].q = r.q
         /\ [r EXCEPT !.q = x].k = r.k /\ [r EXCEPT !.q = x].nm = r.nm /\ [r EXCEPT !.q = x].vat = r.vat
  BY DEF CellT

LEMMA LisMono == ASSUME NEW N \in Nat, NEW N2 \in Nat, N <= N2 PROVE LisT(N) \subseteq LisT(N2)
  BY DEF LisT

\* two new cells
LEMMA OKApp2 ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n),
         NEW r1 \in CellT(Len(cs) + 2, n), NEW r2 \in CellT(Len(cs) + 2, n),
         r1.k # "obj", r2.k # "obj", r1.q = <<>>, r2.q = <<>>
  PROVE  /\ OKFrom(cs, Append(Append(cs, r1), r2), n)
         /\ Len(Append(Append(cs, r1), r2)) = Len(cs) + 2
         /\ Append(Append(cs, r1), r2)[Len(cs) + 1] = r1
         /\ Append(Append(cs, r1), r2)[Len(cs) + 2] = r2
         /\ \A c \in 1..Len(cs) : Append(Append(cs, r1), r2)[c] = cs[c]
  <1>0. Len(cs) \in Nat
        BY DEF CT
  <1>1. Append(cs, r1) \in Seq(CellT(Len(cs) + 2, n)) /\ GrowFrom(cs, Append(cs, r1))
        /\ CellAns(Append(cs, r1), n) /\ Len(Append(cs, r1)) = Len(cs) + 1
        /\ Append(cs, r1)[Len(cs) + 1] = r1 /\ (\A c \in 1..Len(cs) : Append(cs, r1)[c] = cs[c])
        BY <1>0, OKApp
  <1>2. CT(Append(cs, r1), n) \/ TRUE
        OBVIOUS
  <1>3. Append(Append(cs, r1), r2) \in Seq(CellT(Len(cs) + 2, n))
        /\ GrowFrom(Append(cs, r1), Append(Append(cs, r1), r2))
        /\ Len(Append(Append(cs, r1), r2)) = Len(cs) + 2
        /\ Append(Append(cs, r1), r2)[Len(cs) + 2] = r2
        /\ \A c \in 1..(Len(cs) + 1) : Append(Append(cs, r1), r2)[c] = Append(cs, r1)[c]
        BY <1>0, <1>1, AppendT, GrowApp
  <1>4. GrowFrom(cs, Append(Append(cs, r1), r2))
        BY <1>1, <1>3, GrowTrans
  <1>5. CellAns(Append(Append(cs, r1), r2), n)
        <2> DEFINE cs2 == Append(Append(cs, r1), r2)
        <2>1. \A c \in 1..Len(cs2) :
                 \/ c \in 1..Len(cs) /\ cs2[c].q = cs[c].q
                 \/ \A e \in Range(cs2[c].q) : AnsOKc(cs2, n, e.ans)
              <3> SUFFICES ASSUME NEW c \in 1..Len(cs2)
                           PROVE  \/ c \in 1..Len(cs) /\ cs2[c].q = cs[c].q
                                  \/ \A e \in Range(cs2[c].q) : AnsOKc(cs2, n, e.ans)
                  OBVIOUS
              <3>1. CASE c \in 1..Len(cs)
                    BY <3>1, <1>1, <1>3, <1>0
              <3>2. CASE c = Len(cs) + 1
                    BY <3>2, <1>1, <1>3, <1>0 DEF Range
              <3>3. CASE c = Len(cs) + 2
                    BY <3>3, <1>3 DEF Range
              <3> QED BY <3>1, <3>2, <3>3, <1>0, <1>3
        <2> QED BY <2>1, <1>4, CellAnsGrow
  <1> QED BY <1>1, <1>3, <1>4, <1>5 DEF OKFrom, CT

LEMMA QuestionOK ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW v \in Vats,
         NEW nm \in TagT(Len(cs), n), NEW w \in OptVat, NEW pos \in APos(Len(cs), n), NEW rm \in BOOLEAN
  PROVE  /\ OKFrom(cs, Question(cs, v, nm, w, pos, rm), n)
         /\ Len(Question(cs, v, nm, w, pos, rm)) = Len(cs) + (IF rm THEN 2 ELSE 1)
         /\ Question(cs, v, nm, w, pos, rm)[Len(cs) + 1].nm = nm
         /\ QRm(cs, rm) \in 0..Len(Question(cs, v, nm, w, pos, rm))
         /\ Len(cs) + 1 \in 1..Len(Question(cs, v, nm, w, pos, rm))
  <1> DEFINE L == Len(cs) k == Len(cs) + 1
             qc == [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = IF rm THEN k + 1 ELSE 0]
  <1>0. L \in Nat /\ L + 1 \in Nat /\ L + 2 \in Nat /\ TRUE \in BOOLEAN /\ k \in 0..(L + 2)
        /\ k + 1 \in 0..(L + 2) /\ 0 \in 0..(L + 1)
        BY DEF CT
  <1>1. CASE rm
        <2>1. nm \in TagT(L + 2, n) /\ AnsD(pos) \in DescT(L + 2, n) /\ <<"res", v, k>> \in TagT(L + 2, n)
              BY <1>0, Mono DEF AnsD, DescT, TagT
        <2>2. RemRec(v, nm, w, AnsD(pos), TRUE, rm) \in CellT(L + 2, n)
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).k = "remote"
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).q = <<>>
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).nm = nm
              BY <1>0, <2>1, RemRecT
        <2>3. qc \in CellT(L + 2, n) /\ qc.k = "remote" /\ qc.q = <<>> /\ qc.nm = nm
              <3>1. qc = [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = k + 1]
                    BY <1>1
              <3>2. [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = k + 1] \in CellT(L + 2, n)
                    BY <1>0, <2>2, CellUpd2
              <3> QED BY <3>1, <3>2, <2>2, <1>0, RecKeep
        <2>4. ResRec(v, <<"res", v, k>>, k) \in CellT(L + 2, n) /\ ResRec(v, <<"res", v, k>>, k).k = "res"
              /\ ResRec(v, <<"res", v, k>>, k).q = <<>>
              BY <1>0, <2>1, ResRecT DEF ResRec, Rec
        <2>5. Question(cs, v, nm, w, pos, rm) = Append(Append(cs, qc), ResRec(v, <<"res", v, k>>, k))
              BY <1>1 DEF Question
        <2> QED BY <1>0, <1>1, <2>3, <2>4, <2>5, OKApp2 DEF QRm
  <1>2. CASE ~rm
        <2>1. nm \in TagT(L + 1, n) /\ AnsD(pos) \in DescT(L + 1, n)
              BY <1>0, Mono DEF AnsD, DescT
        <2>2. RemRec(v, nm, w, AnsD(pos), TRUE, rm) \in CellT(L + 1, n)
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).k = "remote"
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).q = <<>>
              /\ RemRec(v, nm, w, AnsD(pos), TRUE, rm).nm = nm
              BY <1>0, <2>1, RemRecT
        <2>3. qc \in CellT(L + 1, n) /\ qc.k = "remote" /\ qc.q = <<>> /\ qc.nm = nm
              <3>1. qc = [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = 0]
                    BY <1>2
              <3>2. [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = 0] \in CellT(L + 1, n)
                    BY <1>0, <2>2, CellUpd2
              <3>3. LET X == [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = 0]
                    IN  X.k = "remote" /\ X.q = <<>> /\ X.nm = nm
                    BY QcRec
              <3> QED BY <3>1, <3>2, <3>3
        <2>5. Question(cs, v, nm, w, pos, rm) = Append(cs, qc)
              BY <1>2 DEF Question
        <2> QED BY <1>0, <1>2, <2>3, <2>5, OKApp DEF QRm, OKFrom, CT
  <1> QED BY <1>1, <1>2

LEMMA AddLisOK ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW e \in 1..Len(cs),
         cs[e].k \in {"pending", "remote"}, NEW l \in LisT(Len(cs))
  PROVE  /\ OKFrom(cs, AddLisCells(cs, e, l), n)
         /\ Len(AddLisCells(cs, e, l)) = IF NeedListen(cs, e) THEN Len(cs) + 1 ELSE Len(cs)
  <1> DEFINE L == Len(cs) cs1 == [cs EXCEPT ![e].ls = @ \cup {l}]
  <1>0. L \in Nat /\ cs[e] \in CellT(L, n)
        BY DEF CT
  <1>1. cs1 = [cs EXCEPT ![e] = [cs[e] EXCEPT !.ls = @ \cup {l}]]
        OBVIOUS
  <1>2. [cs[e] EXCEPT !.ls = @ \cup {l}] \in CellT(L, n)
        BY <1>0, CellUpd2 DEF CellT
  <1>2a. LET r == [cs[e] EXCEPT !.ls = @ \cup {l}]
         IN  r.nm = cs[e].nm /\ r.vat = cs[e].vat /\ r.k = cs[e].k /\ r.q = cs[e].q
        BY <1>0 DEF CellT
  <1>3. OKFrom(cs, cs1, n) /\ Len(cs1) = L /\ cs1[e] = [cs[e] EXCEPT !.ls = @ \cup {l}]
        /\ (\A c \in 1..L : c # e => cs1[c] = cs[c])
        BY <1>0, <1>1, <1>2, <1>2a, OKExc
  <1>4. CASE ~NeedListen(cs, e)
        BY <1>3, <1>4 DEF AddLisCells
  <1>5. CASE NeedListen(cs, e)
        <2> DEFINE r1 == [cs1[e] EXCEPT !.listened = TRUE, !.rs = L + 1]
                   cs2 == [cs1 EXCEPT ![e] = r1]
                   rr == ResRec(cs[e].vat, <<"res", cs[e].vat, e>>, e)
        <2>1. AddLisCells(cs, e, l) = Append(cs2, rr)
              BY <1>5 DEF AddLisCells
        <2>2. cs1 \in Seq(CellT(L + 1, n)) /\ CellAns(cs1, n)
              <3>1. cs1 \in Seq(CellT(L, n)) /\ CellAns(cs1, n)
                    BY <1>3 DEF OKFrom, CT
              <3>2. CellT(L, n) \subseteq CellT(L + 1, n)
                    BY <1>0, Mono
              <3> QED BY <3>1, <3>2, SeqMono
        <2>3. r1 \in CellT(L + 1, n) /\ r1.k = cs1[e].k /\ r1.nm = cs1[e].nm /\ r1.vat = cs1[e].vat
              /\ r1.q = cs1[e].q
              <3>1. cs1[e] \in CellT(L + 1, n)
                    BY <1>0, <2>2
              <3>2. L + 1 \in Nat /\ L + 1 \in 0..(L + 1)
                    BY <1>0
              <3>3. r1 \in CellT(L + 1, n)
                    BY <3>1, <3>2, CellUpd2
              <3>4. r1.k = cs1[e].k /\ r1.nm = cs1[e].nm /\ r1.vat = cs1[e].vat /\ r1.q = cs1[e].q
                    BY <3>1 DEF CellT
              <3> QED BY <3>3, <3>4
        <2>4. cs2 \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs1, cs2) /\ Len(cs2) = L
              /\ (\A c \in 1..L : cs2[c].q = cs1[c].q)
              <3>1. e \in 1..Len(cs1) /\ Len(cs1) = L
                    BY <1>3
              <3>2. cs2 \in Seq(CellT(L + 1, n)) /\ Len(cs2) = L /\ cs2[e] = r1
                    /\ (\A c \in 1..L : c # e => cs2[c] = cs1[c])
                    BY <3>1, <2>2, <2>3, ExceptT
              <3>3. cs1[e].k = "remote"
                    BY <1>3, <1>2a, <1>5 DEF NeedListen
              <3>4. GrowFrom(cs1, cs2)
                    BY <3>1, <3>3, <2>2, <2>3, GrowExc
              <3> QED BY <3>2, <3>4, <2>3
        <2>5. rr \in CellT(L + 1, n) /\ rr.k = "res" /\ rr.q = <<>>
              <3>1. cs[e].vat \in Vats /\ <<"res", cs[e].vat, e>> \in TagT(L + 1, n) /\ e \in 0..(L + 1)
                    BY <1>0 DEF CellT, TagT
              <3> QED BY <3>1, <1>0, ResRecT DEF ResRec, Rec
        <2>6. Append(cs2, rr) \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs2, Append(cs2, rr))
              /\ Len(Append(cs2, rr)) = L + 1 /\ (\A c \in 1..L : Append(cs2, rr)[c] = cs2[c])
              /\ Append(cs2, rr)[L + 1] = rr
              BY <2>4, <2>5, AppendT, GrowApp
        <2>7. GrowFrom(cs, Append(cs2, rr))
              BY <1>3, <2>4, <2>6, GrowTrans DEF OKFrom
        <2>8. CellAns(Append(cs2, rr), n)
              <3>1. \A c \in 1..Len(Append(cs2, rr)) :
                       \/ c \in 1..L /\ Append(cs2, rr)[c].q = cs1[c].q
                       \/ \A x \in Range(Append(cs2, rr)[c].q) : AnsOKc(Append(cs2, rr), n, x.ans)
                    BY <1>0, <2>4, <2>5, <2>6 DEF Range
              <3>2. GrowFrom(cs1, Append(cs2, rr))
                    BY <2>4, <2>6, GrowTrans
              <3> QED BY <3>1, <3>2, <2>2, <1>0, RecKeep, <1>3, CellAnsGrow
        <2> QED BY <2>1, <2>6, <2>7, <2>8, <1>5 DEF OKFrom, CT
  <1> QED BY <1>4, <1>5


LEMMA MarkOK ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW e \in 1..Len(cs), cs[e].k = "remote"
  PROVE  LET cs2 == Append([cs EXCEPT ![e].listened = TRUE, ![e].rs = Len(cs) + 1],
                           ResRec(cs[e].vat, <<"res", cs[e].vat, e>>, e))
         IN  OKFrom(cs, cs2, n) /\ Len(cs2) = Len(cs) + 1
  <1> DEFINE L == Len(cs) r1 == [cs[e] EXCEPT !.listened = TRUE, !.rs = L + 1]
             cs1 == [cs EXCEPT ![e] = r1] rr == ResRec(cs[e].vat, <<"res", cs[e].vat, e>>, e)
  <1>0. L \in Nat /\ cs[e] \in CellT(L, n) /\ cs \in Seq(CellT(L + 1, n))
        <2>1. L \in Nat /\ cs[e] \in CellT(L, n)
              BY DEF CT
        <2>2. CellT(L, n) \subseteq CellT(L + 1, n)
              BY <2>1, Mono
        <2> QED BY <2>1, <2>2, SeqMono DEF CT
  <1>1. [cs EXCEPT ![e].listened = TRUE, ![e].rs = L + 1] = cs1
        OBVIOUS
  <1>2. r1 \in CellT(L + 1, n) /\ r1.k = cs[e].k /\ r1.nm = cs[e].nm /\ r1.vat = cs[e].vat /\ r1.q = cs[e].q
        <2>1. cs[e] \in CellT(L + 1, n)
              BY <1>0, Mono
        <2>2. r1 \in CellT(L + 1, n)
              BY <2>1, <1>0, CellUpd2
        <2>3. r1.k = cs[e].k /\ r1.nm = cs[e].nm /\ r1.vat = cs[e].vat /\ r1.q = cs[e].q
              BY <2>1 DEF CellT
        <2> QED BY <2>2, <2>3
  <1>3. cs1 \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs, cs1) /\ Len(cs1) = L
        /\ (\A c \in 1..L : cs1[c].q = cs[c].q)
        BY <1>0, <1>2, ExceptT, GrowExc
  <1>4. rr \in CellT(L + 1, n) /\ rr.k = "res" /\ rr.q = <<>>
        <2>1. cs[e].vat \in Vats /\ <<"res", cs[e].vat, e>> \in TagT(L + 1, n) /\ e \in 0..(L + 1)
              BY <1>0 DEF CellT, TagT
        <2> QED BY <2>1, <1>0, ResRecT DEF ResRec, Rec
  <1>5. Append(cs1, rr) \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs1, Append(cs1, rr))
        /\ Len(Append(cs1, rr)) = L + 1 /\ (\A c \in 1..L : Append(cs1, rr)[c] = cs1[c])
        /\ Append(cs1, rr)[L + 1] = rr
        BY <1>3, <1>4, AppendT, GrowApp
  <1>6. GrowFrom(cs, Append(cs1, rr))
        BY <1>3, <1>5, GrowTrans
  <1>7. CellAns(Append(cs1, rr), n)
        <2>1. \A c \in 1..Len(Append(cs1, rr)) :
                 \/ c \in 1..L /\ Append(cs1, rr)[c].q = cs[c].q
                 \/ \A x \in Range(Append(cs1, rr)[c].q) : AnsOKc(Append(cs1, rr), n, x.ans)
              BY <1>0, <1>3, <1>4, <1>5 DEF Range
        <2> QED BY <2>1, <1>6, CellAnsGrow
  <1> QED BY <1>1, <1>5, <1>6, <1>7 DEF OKFrom, CT

LEMMA FlushOK ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW v \in Vats, NEW u \in OptVat,
         NEW r \in 0..Len(cs), NEW e \in 0..Len(cs)
  PROVE  /\ OKFrom(cs, FlushCells(cs, v, u, r, e), n)
         /\ Len(FlushCells(cs, v, u, r, e)) = Len(cs) + 2
  <1> DEFINE L == Len(cs) fr == [FlRec(v, <<"fl", v, u, r>>, <<u, r>>, e) EXCEPT !.rs = L + 2]
             rr == ResRec(v, <<"res", v, L + 1>>, L + 1)
  <1>0. L \in Nat /\ L + 2 \in Nat /\ r \in 0..(L + 2) /\ e \in 0..(L + 2) /\ L + 1 \in 0..(L + 2)
        /\ L + 2 \in 0..(L + 2)
        BY DEF CT
  <1>1. <<"fl", v, u, r>> \in TagT(L + 2, n) /\ <<u, r>> \in LisT(L + 2) /\ <<"res", v, L + 1>> \in TagT(L + 2, n)
        BY <1>0 DEF TagT, LisT
  <1>2. FlRec(v, <<"fl", v, u, r>>, <<u, r>>, e) \in CellT(L + 2, n)
        /\ FlRec(v, <<"fl", v, u, r>>, <<u, r>>, e).k = "flush"
        /\ FlRec(v, <<"fl", v, u, r>>, <<u, r>>, e).q = <<>>
        BY <1>0, <1>1, FlRecT DEF FlRec, Rec
  <1>3. fr \in CellT(L + 2, n) /\ fr.k = "flush" /\ fr.q = <<>>
        BY <1>0, <1>2, CellUpd2, RecKeep
  <1>4. rr \in CellT(L + 2, n) /\ rr.k = "res" /\ rr.q = <<>>
        BY <1>0, <1>1, ResRecT DEF ResRec, Rec
  <1>5. FlushCells(cs, v, u, r, e) = Append(Append(cs, fr), rr)
        BY <1>0 DEF FlushCells
  <1> QED BY <1>3, <1>4, <1>5, OKApp2

LEMMA HoldOK ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW v \in Vats, NEW p \in 1..Len(cs),
         cs[p].k = "pending"
  PROVE  /\ OKFrom(cs, HoldCells(cs, v, p), n)
         /\ HoldRes(cs, p) \in 0..Len(HoldCells(cs, v, p))
         /\ Len(HoldCells(cs, v, p)) \in {Len(cs), Len(cs) + 1}
         /\ \A c \in 1..Len(cs) : HoldCells(cs, v, p)[c].k = cs[c].k
  <1> DEFINE L == Len(cs)
  <1>0. L \in Nat /\ cs[p] \in CellT(L, n)
        BY DEF CT
  <1>1. CASE cs[p].rs # 0
        <2>1. HoldCells(cs, v, p) = cs /\ HoldRes(cs, p) = cs[p].rs
              BY <1>1 DEF HoldCells, HoldRes
        <2> QED BY <1>0, <2>1, OKRefl DEF CellT
  <1>2. CASE cs[p].rs = 0
        <2> DEFINE r1 == [cs[p] EXCEPT !.rs = L + 1] cs1 == [cs EXCEPT ![p] = r1]
                   rr == ResRec(v, <<"res", v, p>>, p)
        <2>1. HoldCells(cs, v, p) = Append(cs1, rr) /\ HoldRes(cs, p) = L + 1
              BY <1>2 DEF HoldCells, HoldRes
        <2>2. cs \in Seq(CellT(L + 1, n)) /\ cs[p] \in CellT(L + 1, n)
              <3>1. CellT(L, n) \subseteq CellT(L + 1, n)
                    BY <1>0, Mono
              <3> QED BY <3>1, <1>0, SeqMono DEF CT
        <2>3. r1 \in CellT(L + 1, n) /\ r1.k = cs[p].k /\ r1.nm = cs[p].nm /\ r1.vat = cs[p].vat /\ r1.q = cs[p].q
              <3>0. L + 1 \in Nat /\ L + 1 \in 0..(L + 1)
                    BY <1>0
              <3>1. r1 \in CellT(L + 1, n)
                    BY <2>2, <3>0, CellUpd2
              <3>2. r1.k = cs[p].k /\ r1.nm = cs[p].nm /\ r1.vat = cs[p].vat /\ r1.q = cs[p].q
                    BY <2>2 DEF CellT
              <3> QED BY <3>1, <3>2
        <2>4. cs1 \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs, cs1) /\ Len(cs1) = L
              /\ (\A c \in 1..L : cs1[c].q = cs[c].q /\ cs1[c].k = cs[c].k)
              BY <2>2, <2>3, ExceptT, GrowExc
        <2>5. rr \in CellT(L + 1, n) /\ rr.k = "res" /\ rr.q = <<>>
              <3>1. <<"res", v, p>> \in TagT(L + 1, n) /\ p \in 0..(L + 1)
                    BY <1>0 DEF TagT
              <3> QED BY <3>1, <1>0, ResRecT DEF ResRec, Rec
        <2>6. Append(cs1, rr) \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs1, Append(cs1, rr))
              /\ Len(Append(cs1, rr)) = L + 1 /\ (\A c \in 1..L : Append(cs1, rr)[c] = cs1[c])
              /\ Append(cs1, rr)[L + 1] = rr
              BY <2>4, <2>5, AppendT, GrowApp
        <2>7. GrowFrom(cs, Append(cs1, rr))
              BY <2>4, <2>6, GrowTrans
        <2>8. CellAns(Append(cs1, rr), n)
              <3>1. \A c \in 1..Len(Append(cs1, rr)) :
                       \/ c \in 1..L /\ Append(cs1, rr)[c].q = cs[c].q
                       \/ \A x \in Range(Append(cs1, rr)[c].q) : AnsOKc(Append(cs1, rr), n, x.ans)
                    BY <1>0, <2>4, <2>5, <2>6 DEF Range
              <3> QED BY <3>1, <2>7, CellAnsGrow
        <2> QED BY <2>1, <2>4, <2>6, <2>7, <2>8, <1>0 DEF OKFrom, CT
  <1> QED BY <1>1, <1>2

\* the decoding of a value
TbOK(tb, cs) == \A k \in DOMAIN tb : tb[k] \in 1..Len(cs)

LEMMA InsT ==
  ASSUME NEW tb, NEW cs, NEW cs2, TbOK(tb, cs), Len(cs) \in Nat, Len(cs2) \in Nat, Len(cs) <= Len(cs2),
         NEW k, NEW x \in 1..Len(cs2)
  PROVE  TbOK(Ins(tb, k, x), cs2) /\ Ins(tb, k, x)[k] = x
  BY DEF TbOK, Ins

LEMMA TbGrow ==
  ASSUME NEW tb, NEW cs, NEW cs2, TbOK(tb, cs), Len(cs) \in Nat, Len(cs2) \in Nat, Len(cs) <= Len(cs2)
  PROVE  TbOK(tb, cs2)
  BY DEF TbOK

LEMMA DecAll ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), CellAns(cs, n), NEW tb, TbOK(tb, cs), NEW v \in Vats,
         NEW u \in Vats, NEW x \in ValT(Len(cs), n), NEW rm \in BOOLEAN, DecOK(tb, cs, v, u, x)
  PROVE  /\ OKFrom(cs, DecCells(tb, cs, v, u, x, rm), n)
         /\ DecCell(tb, cs, v, u, x) \in 1..Len(DecCells(tb, cs, v, u, x, rm))
         /\ TbOK(DecTbl(tb, cs, v, u, x), DecCells(tb, cs, v, u, x, rm))
         /\ x.t = "give" => /\ QRm(cs, rm) \in 0..Len(DecCells(tb, cs, v, u, x, rm))
                            /\ x.gift \in Gift(Len(cs))
  <1> DEFINE L == Len(cs) cs2 == DecCells(tb, cs, v, u, x, rm) key == ImpKey(v, u, x.pos)
  <1>0. L \in Nat
        BY DEF CT
  <1>1. CASE IsImpT(x)
        <2>0. x.pos \in 0..L
              BY <1>1 DEF ValT, IsImpT
        <2>1. CASE key \in DOMAIN tb
              <3>1. cs2 = cs /\ DecCell(tb, cs, v, u, x) = tb[key] /\ DecTbl(tb, cs, v, u, x) = tb
                    BY <1>1, <2>1 DEF DecCells, DecCell, DecTbl, IsImpT
              <3> QED BY <3>1, <2>1, <1>1, OKRefl DEF TbOK, IsImpT
        <2>2. CASE key \notin DOMAIN tb
              <3> DEFINE rec == RemRec(v, key, u, ExD(x.pos), x.t = "import-promise", FALSE)
              <3>1. cs2 = Append(cs, rec) /\ DecCell(tb, cs, v, u, x) = L + 1
                    /\ DecTbl(tb, cs, v, u, x) = Ins(tb, key, L + 1)
                    BY <1>1, <2>2 DEF DecCells, DecCell, DecTbl, IsImpT
              <3>2. key \in TagT(L + 1, n) /\ ExD(x.pos) \in DescT(L + 1, n) /\ u \in OptVat
                    /\ (x.t = "import-promise") \in BOOLEAN /\ FALSE \in BOOLEAN /\ L + 1 \in Nat
                    BY <1>0, <2>0 DEF ImpKey, TagT, ExD, DescT, OptVat
              <3>3. rec \in CellT(L + 1, n) /\ rec.k = "remote" /\ rec.q = <<>>
                    BY <3>2, RemRecT
              <3>4. Append(cs, rec) \in Seq(CellT(L + 1, n)) /\ GrowFrom(cs, Append(cs, rec))
                    /\ CellAns(Append(cs, rec), n) /\ Len(Append(cs, rec)) = L + 1
                    BY <1>0, <3>3, OKApp
              <3>5. TbOK(Ins(tb, key, L + 1), Append(cs, rec))
                    BY <1>0, <3>4, InsT
              <3> QED BY <3>1, <3>4, <3>5, <1>1 DEF OKFrom, CT, IsImpT
        <2> QED BY <2>1, <2>2
  <1>2. CASE x.t = "export"
        <2>1. cs2 = cs /\ DecCell(tb, cs, v, u, x) = x.pos /\ DecTbl(tb, cs, v, u, x) = tb /\ x.pos \in 1..L
              BY <1>2 DEF DecCells, DecCell, DecTbl, DecOK, IsImpT
        <2> QED BY <1>2, <2>1, OKRefl
  <1>3. CASE x.t = "answer"
        <2>1. cs2 = cs /\ DecCell(tb, cs, v, u, x) = tb[AnsKey(v, u, x.pos)] /\ DecTbl(tb, cs, v, u, x) = tb
              /\ AnsKey(v, u, x.pos) \in DOMAIN tb
              BY <1>3 DEF DecCells, DecCell, DecTbl, DecOK, IsImpT
        <2> QED BY <1>3, <2>1, OKRefl DEF TbOK
  <1>4. CASE x.t = "give"
        <2>1. cs2 = Question(cs, v, <<"q", v, x.gift>>, x.exporter, x.gift, rm)
              /\ DecCell(tb, cs, v, u, x) = L + 1 /\ DecTbl(tb, cs, v, u, x) = tb
              BY <1>4 DEF DecCells, DecCell, DecTbl, IsImpT
        <2>2. x.gift \in Gift(L) /\ x.exporter \in OptVat
              BY <1>4 DEF ValT
        <2>3. <<"q", v, x.gift>> \in TagT(L, n) /\ x.gift \in APos(L, n)
              BY <2>2 DEF TagT, APos
        <2>4. OKFrom(cs, cs2, n) /\ L + 1 \in 1..Len(cs2) /\ QRm(cs, rm) \in 0..Len(cs2) /\ Len(cs2) >= L
              BY <2>1, <2>2, <2>3, QuestionOK, <1>0
        <2>5. TbOK(tb, cs2)
              BY <2>4, <1>0, TbGrow DEF OKFrom, CT
        <2> QED BY <2>1, <2>2, <2>4, <2>5
  <1> QED BY <1>1, <1>2, <1>3, <1>4 DEF DecOK

LEMMA HandOffT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW ch, ChT(ch, N, n), NEW v, NEW u, NEW r \in 0..N,
         NEW ce \in CellT(N, n)
  PROVE  ChT(HandOffChan(ch, v, u, r, ce), N, n)
  <1>1. VDesc(ce.to) \in ValT(N, n) /\ <<"g", r>> \in Gift(N) /\ ce.peer \in OptVat
        BY VDescT DEF CellT, Gift
  <1>2. VGive(<<"g", r>>, ce.peer) \in ValT(N, n)
        BY <1>1, VGiveT
  <1>3. MFulfill(r, VDesc(ce.to)) \in WireT(N, n) /\ MFulfill(r, VGive(<<"g", r>>, ce.peer)) \in WireT(N, n)
        /\ MDeposit(<<"g", r>>, VDesc(ce.to)) \in WireT(N, n)
        BY <1>1, <1>2, MFulfillT, MDepositT
  <1> QED BY <1>3, SndT DEF HandOffChan, Fulfill

LEMMA AddLisChanT ==
  ASSUME NEW n \in Nat, NEW cs, CT(cs, n), NEW e \in 1..Len(cs), NEW ch, ChT(ch, Len(cs) + 1, n)
  PROVE  ChT(AddLisChan(cs, ch, e), Len(cs) + 1, n)
  <1>0. Len(cs) \in Nat /\ cs[e] \in CellT(Len(cs), n)
        BY DEF CT
  <1>1. cs[e].to \in DescT(Len(cs) + 1, n) /\ Len(cs) + 1 \in 0..(Len(cs) + 1)
        BY <1>0, Mono DEF CellT
  <1>2. MListen(cs[e].to, Len(cs) + 1) \in WireT(Len(cs) + 1, n)
        BY <1>0, <1>1, MListenT
  <1> QED BY <1>2, SndT DEF AddLisChan

LEMMA TargetT ==
  ASSUME NEW tb, NEW cs, TbOK(tb, cs), NEW v, NEW u, NEW d, TExists(tb, cs, v, u, d)
  PROVE  Target(tb, v, u, d) \in 1..Len(cs)
  BY DEF TbOK, TExists, Target


LEMMA CellsOKStep ==
  ASSUME TI, OKFrom(cells, cells', nmsg), nmsg' = nmsg
  PROVE  Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells) <= Len(cells')
         /\ Len(cells') \in Nat
  BY DEF TI, TypeOK, TNm, TCells, OKFrom, CT, Grow, GrowFrom

LEMMA TIFacts ==
  ASSUME TI
  PROVE  /\ CT(cells, nmsg) /\ CellAns(cells, nmsg) /\ TbOK(tbl, cells) /\ nmsg \in Nat
         /\ Len(cells) \in Nat /\ ChT(chan, Len(cells), nmsg)
  BY DEF TI, TypeOK, TCells, AnsInv, TTbl, TbOK, TNm, CT, TChan, ChT

\* parts of TypeOK for the new length (when the cells grew)
LEMMA KeepT2 ==
  ASSUME TI, Grow
  PROVE  /\ ChT(chan, Len(cells'), nmsg')
         /\ TbOK(tbl, cells')
         /\ byp \subseteq BypT(Len(cells'), nmsg')
         /\ refs \in [Vats -> SUBSET (1..Len(cells'))] /\ pend \in [Vats -> SUBSET (1..Len(cells'))]
  <1>1. Len(cells) <= Len(cells') /\ nmsg <= nmsg' /\ Len(cells') \in Nat /\ nmsg' \in Nat
        BY DEF Grow, GrowFrom
  <1> QED BY <1>1, Frame DEF TI, TypeOK, ChT, TbOK

(***************************************************************************)
(* The steps.                                                              *)
(***************************************************************************)
LEMMA AppSendStep ==
  ASSUME TI, NEW v \in Vats, NEW r \in refs[v], NEW ask \in BOOLEAN, AppSend(v, r, ask)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg
  <1>0. TypeOK /\ ObjOK /\ AnsInv
        BY DEF TI
  <1>1. n \in Nat /\ N \in Nat /\ r \in 1..N
        BY <1>0 DEF TypeOK, TNm, TCells, TRefs
  <1>2. cells' = cells /\ nmsg' = n + 1 /\ n + 1 \in MsgIds
        BY <1>1 DEF AppSend, MsgIds
  <1>3. Grow
        BY <1>0, <1>1, <1>2 DEF Grow, GrowFrom, TypeOK, TCells
  <1>4. TRoute(r, n + 1, 0, ask, NoVat) \in TaskT(N, n + 1) /\ TRoute(r, n + 1, 0, ask, NoVat).a = 0
        /\ TRoute(r, n + 1, 0, ask, NoVat).t = "route"
        <2>1. n + 1 \in Nat /\ n + 1 \in 1..(n + 1) /\ 0 \in 0..N /\ r \in 0..N /\ NoVat \in OptVat
              BY <1>1 DEF OptVat
        <2> QED BY <1>1, <2>1, TRouteT
  <1>5. TWork' /\ WorkAns'
        <2>1. <<TRoute(r, n + 1, 0, ask, NoVat)>> \in Seq(TaskT(N, n + 1))
              /\ Range(<<TRoute(r, n + 1, 0, ask, NoVat)>>) = {TRoute(r, n + 1, 0, ask, NoVat)}
              BY <1>4, OneT
        <2>2. TaskAns(cells', nmsg', TRoute(r, n + 1, 0, ask, NoVat))
              BY <1>4 DEF TaskAns, AnsOKc
        <2> QED BY <1>0, <1>2, <1>3, <2>1, <2>2, WorkSet DEF AppSend, AnsInv
  <1>6. THist'
        BY <1>0, <1>1, <1>2 DEF AppSend, TypeOK, THist, SentT, OptVat
  <1>7. TNm' /\ TCells'
        <2>1. cells \in Seq(CellT(N, n + 1))
              BY <1>0, <1>1, Frame DEF TypeOK
        <2>2. nmsg < MaxMsgs
              BY DEF AppSend
        <2> QED BY <2>1, <2>2, <1>1, <1>2 DEF TCells, TNm
  <1>8. TypeOK'
        BY <1>0, <1>3, <1>5, <1>6, <1>7, KeepT, RunqSame DEF AppSend, TypeOK, AnsInv
  <1>9. AnsInv'
        <2>1. RunqAns'
              BY <1>0, <1>3, RunqSame DEF AppSend, AnsInv
        <2>2. CellAns(cells, nmsg) => CellAns(cells', nmsg')
              BY <1>1, <1>2, <1>3, CellAnsGrow DEF Grow
        <2> QED BY <1>0, <1>5, <2>1, <2>2 DEF AnsInv
  <1> QED BY <1>0, <1>3, <1>8, <1>9, ObjStep DEF TI

LEMMA AppResolveStep ==
  ASSUME TI, NEW v \in Vats, NEW a \in pend[v], NEW r \in refs[v], AppResolve(v, a, r)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg
  <1>0. TypeOK /\ ObjOK /\ AnsInv
        BY DEF TI
  <1>1. N \in Nat /\ n \in Nat /\ a \in 1..N /\ r \in 1..N
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF AppResolve, Hist
  <1>3. TResolve(a, r) \in TaskT(N, n) /\ TResolve(a, r).t = "resolve"
        <2>1. a \in 0..N /\ r \in 0..N
              BY <1>1
        <2> QED BY <1>1, <2>1, TResolveT
  <1>4. TWork' /\ WorkAns'
        <2>1. TaskAns(cells', nmsg', TResolve(a, r))
              BY <1>3 DEF TaskAns
        <2> QED BY <1>0, <1>2, <1>3, <2>1, OneT, WorkSet DEF AppResolve, AnsInv
  <1>5. TRefs'
        BY <1>0, <1>2 DEF AppResolve, TypeOK, TRefs
  <1> QED BY <1>0, <1>2, <1>4, <1>5, KeepT, RunqSame, Finish DEF AppResolve, Hist, AnsInv

LEMMA RecvFlushStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvFlush(u, v)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v)
  <1>0. TypeOK /\ ObjOK /\ AnsInv /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>>
        BY DEF TI, RecvFlush, RecvPre
  <1>1. N \in Nat /\ n \in Nat /\ ChT(chan, N, n)
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF RecvFlush, Hist
  <1>3. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n)
        BY <1>0, <1>1, Ch0T
  <1>4. IFlush(M.res, M.confirm, u) \in ItemT(N, n) /\ IFlush(M.res, M.confirm, u).k = "flush"
        BY <1>1, <1>3, IFlushT DEF WireT, WireR, OptVat
  <1>5. TRunq' /\ RunqAns'
        BY <1>0, <1>2, <1>4, RunqApp DEF RecvFlush, AnsInv, ItemAns
  <1>6. TChan'
        BY <1>2, <1>3 DEF RecvFlush, TChan, ChT
  <1> QED BY <1>0, <1>2, <1>5, <1>6, KeepT, WorkSame, Finish DEF RecvFlush, Hist, AnsInv

LEMMA DeliverAppStep ==
  ASSUME TI, NEW v \in Vats, DeliverApp(v)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v)
  <1>0. TypeOK /\ ObjOK /\ AnsInv /\ runq[v] # <<>> /\ it.k = "app"
        BY DEF TI, DeliverApp, DlvPre, HI
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF DeliverApp
  <1>3. TRunq' /\ RunqAns' /\ it \in ItemT(N, n)
        BY <1>0, <1>2, RunqTail DEF DeliverApp, AnsInv, HI, Rq0
  <1>4. it.msg \in 1..n /\ it.obj \in 1..NO /\ it.ans \in 0..N /\ n <= MaxMsgs
        BY <1>0, <1>3 DEF ItemT, ItemR, TypeOK, TNm
  <1>5. cells[it.obj].nm[2] \in Objs
        BY <1>4, Basics
  <1>6. THist'
        BY <1>0, <1>4, <1>5 DEF DeliverApp, TypeOK, THist, MsgIds
  <1>7. TRefs'
        BY <1>0, <1>2, <1>4 DEF DeliverApp, TypeOK, TRefs
  <1> QED BY <1>0, <1>2, <1>3, <1>6, <1>7, KeepT, WorkSame, Finish DEF DeliverApp, AnsInv

LEMMA DeliverResolvePendingStep ==
  ASSUME TI, NEW v \in Vats, DeliverResolvePending(v)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) f == cells[it.res].for
  <1>0. TypeOK /\ ObjOK /\ AnsInv /\ runq[v] # <<>> /\ it.res \in 1..N
        BY DEF TI, DeliverResolvePending, DlvPre, HI, Cell
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF DeliverResolvePending, Hist
  <1>3. TRunq' /\ RunqAns' /\ it \in ItemT(N, n)
        BY <1>0, <1>2, RunqTail DEF DeliverResolvePending, AnsInv, HI, Rq0
  <1>4. f \in 0..N /\ it.val \in 0..N
        BY <1>0, <1>3, Basics DEF ItemT, ItemR, CellT
  <1>5. TResolve(f, it.val) \in TaskT(N, n) /\ TResolve(f, it.val).t = "resolve"
        BY <1>1, <1>4, TResolveT
  <1>6. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>5, OneT, WorkSet DEF DeliverResolvePending, AnsInv, TaskAns, HI
  <1> QED BY <1>0, <1>2, <1>3, <1>6, KeepT, Finish DEF DeliverResolvePending, Hist, AnsInv

LEMMA DeliverDepositStep ==
  ASSUME TI, NEW v \in Vats, DeliverDeposit(v)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) W == {w \in withdrawals[v] : w[1] = it.gift}
  <1>0. TypeOK /\ ObjOK /\ AnsInv /\ runq[v] # <<>>
        BY DEF TI, DeliverDeposit, DlvPre, HI
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF DeliverDeposit, Hist
  <1>3. TRunq' /\ RunqAns' /\ it \in ItemT(N, n)
        BY <1>0, <1>2, RunqTail DEF DeliverDeposit, AnsInv, HI, Rq0
  <1>4. it.gift \in Gift(N) /\ it.cell \in 0..N
        BY <1>3 DEF ItemT, ItemR
  <1>5. TGifts'
        BY <1>0, <1>2, <1>4 DEF DeliverDeposit, TypeOK, TGifts
  <1>6. TWork' /\ WorkAns'
        <2>1. CASE W = {}
              BY <2>1, <1>0, <1>2, WorkSame DEF DeliverDeposit, AnsInv
        <2>2. CASE W # {}
              <3>1. (CHOOSE w \in W : TRUE)[2] \in 0..N
                    BY <2>2, <1>0 DEF TypeOK, TGifts
              <3>2. TResolve((CHOOSE w \in W : TRUE)[2], it.cell) \in TaskT(N, n)
                    /\ TResolve((CHOOSE w \in W : TRUE)[2], it.cell).t = "resolve"
                    BY <1>1, <1>4, <3>1, TResolveT
              <3> QED BY <2>2, <1>0, <1>2, <3>2, OneT, WorkSet DEF DeliverDeposit, AnsInv, TaskAns
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>0, <1>2, <1>3, <1>5, <1>6, KeepT, Finish DEF DeliverDeposit, Hist, AnsInv

LEMMA DeliverWithdrawStep ==
  ASSUME TI, NEW v \in Vats, DeliverWithdraw(v)
  PROVE  TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) D == {d \in deposits[v] : d[1] = it.gift}
  <1>0. TypeOK /\ ObjOK /\ AnsInv /\ runq[v] # <<>>
        BY DEF TI, DeliverWithdraw, DlvPre, HI
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF DeliverWithdraw, Hist
  <1>3. TRunq' /\ RunqAns' /\ it \in ItemT(N, n)
        BY <1>0, <1>2, RunqTail DEF DeliverWithdraw, AnsInv, HI, Rq0
  <1>4. it.gift \in Gift(N) /\ it.ans \in 0..N
        BY <1>3 DEF ItemT, ItemR
  <1>5. TGifts'
        BY <1>0, <1>2, <1>4 DEF DeliverWithdraw, TypeOK, TGifts
  <1>6. TWork' /\ WorkAns'
        <2>1. CASE D = {}
              BY <2>1, <1>0, <1>2, WorkSame DEF DeliverWithdraw, AnsInv
        <2>2. CASE D # {}
              <3>1. (CHOOSE d \in D : TRUE)[2] \in 0..N
                    BY <2>2, <1>0 DEF TypeOK, TGifts
              <3>2. TResolve(it.ans, (CHOOSE d \in D : TRUE)[2]) \in TaskT(N, n)
                    /\ TResolve(it.ans, (CHOOSE d \in D : TRUE)[2]).t = "resolve"
                    BY <1>1, <1>4, <3>1, TResolveT
              <3> QED BY <2>2, <1>0, <1>2, <3>2, OneT, WorkSet DEF DeliverWithdraw, AnsInv, TaskAns
        <2> QED BY <2>1, <2>2
  <1> QED BY <1>0, <1>2, <1>3, <1>5, <1>6, KeepT, Finish DEF DeliverWithdraw, Hist, AnsInv
LEMMA WRouteHopStep ==
  ASSUME TI, NEW v \in Vats, WRouteHop(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t = "route" /\ T.c \in 1..N
        BY DEF TI, WRouteHop, WPre, HT, TCell, Cell
  <1>1. N \in Nat /\ n \in Nat /\ cells[T.c].nxt \in 0..N
        BY <1>0, Basics DEF CellT
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WRouteHop, Hist
  <1>3. [T EXCEPT !.c = cells[T.c].nxt] \in TaskT(N, n) /\ TaskAns(cells, n, [T EXCEPT !.c = cells[T.c].nxt])
        BY <1>0, <1>1, HTFacts, TaskUpd DEF TaskAns
  <1>4. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>3, OneT, WorkPush DEF WRouteHop, SetWork
  <1> QED BY <1>0, <1>2, <1>4, KeepT, RunqSame, Finish DEF WRouteHop, Hist, AnsInv

LEMMA WNotifyHopStep ==
  ASSUME TI, NEW v \in Vats, WNotifyHop(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t \in {"notify", "conf"} /\ T.c \in 1..N
        BY DEF TI, WNotifyHop, NPre, HT, TCell, Cell
  <1>1. N \in Nat /\ n \in Nat /\ cells[T.c].nxt \in 0..N
        BY <1>0, Basics DEF CellT
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WNotifyHop, Hist
  <1>3. [T EXCEPT !.c = cells[T.c].nxt] \in TaskT(N, n) /\ [T EXCEPT !.c = cells[T.c].nxt].t = T.t
        BY <1>0, <1>1, HTFacts, TaskUpd
  <1>3a. TaskAns(cells, n, [T EXCEPT !.c = cells[T.c].nxt])
        BY <1>0, <1>3 DEF TaskAns
  <1>4. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>3, <1>3a, OneT, WorkPush DEF WNotifyHop, SetWork
  <1> QED BY <1>0, <1>2, <1>4, KeepT, RunqSame, Finish DEF WNotifyHop, Hist, AnsInv

LEMMA WResolveHopStep ==
  ASSUME TI, NEW v \in Vats, WResolveHop(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t = "resolve" /\ T.at \in 1..N
        BY DEF TI, WResolveHop, WPre, HT, TCell, Cell
  <1>1. N \in Nat /\ n \in Nat /\ cells[T.at].nxt \in 0..N
        BY <1>0, Basics DEF CellT
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WResolveHop, Hist
  <1>3. [T EXCEPT !.at = cells[T.at].nxt] \in TaskT(N, n)
        /\ TaskAns(cells, n, [T EXCEPT !.at = cells[T.at].nxt])
        BY <1>0, <1>1, HTFacts, TaskUpd DEF TaskAns
  <1>4. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>3, OneT, WorkPush DEF WResolveHop, SetWork
  <1> QED BY <1>0, <1>2, <1>4, KeepT, RunqSame, Finish DEF WResolveHop, Hist, AnsInv

LEMMA WMixRouteStep ==
  ASSUME TI, NEW v \in Vats, WMixRoute(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v) H == Head(T.q)
             R == TRoute(T.c, H.msg, H.ans, FALSE, NoVat) T2 == [T EXCEPT !.q = Tail(@)]
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t = "mix" /\ T.q # <<>>
        BY DEF TI, WMixRoute, WPre, HT
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WMixRoute, Hist
  <1>3. T \in TaskT(N, n) /\ TaskAns(cells, n, T) /\ T.c \in 0..N
        BY <1>0, HTFacts
  <1>4. H \in QEntT(N, n) /\ H \in Range(T.q) /\ T2 \in TaskT(N, n) /\ T2.t = "mix"
        /\ Range(T2.q) \subseteq Range(T.q)
        BY <1>0, <1>1, <1>3, TaskUpd
  <1>5. R \in TaskT(N, n) /\ R.t = "route" /\ R.a = H.ans
        BY <1>1, <1>3, <1>4, TRouteT DEF QEntT, OptVat
  <1>6. TaskAns(cells, n, R) /\ TaskAns(cells, n, T2)
        BY <1>0, <1>3, <1>4, <1>5 DEF TaskAns
  <1>7. <<R, T2>> \in Seq(TaskT(N, n)) /\ Range(<<R, T2>>) = {R, T2}
        BY <1>5, <1>4 DEF Range
  <1>8. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>6, <1>7, WorkPush DEF WMixRoute, SetWork
  <1> QED BY <1>0, <1>2, <1>8, KeepT, RunqSame, Finish DEF WMixRoute, Hist, AnsInv

LEMMA WMixNotifyStep ==
  ASSUME TI, NEW v \in Vats, WMixNotify(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t = "mix"
        BY DEF TI, WMixNotify, WPre, HT
  <1>1. N \in Nat /\ n \in Nat
        BY Basics
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WMixNotify, Hist
  <1>3. T \in TaskT(N, n) /\ TaskAns(cells, n, T) /\ T.c \in 0..N
        BY <1>0, HTFacts
  <1>4. PICK l \in T.ls : work' = [work EXCEPT ![v] = <<TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]>> \o Rest(v)]
        BY DEF WMixNotify, SetWork, HT
  <1>5. [T EXCEPT !.ls = @ \ {l}] \in TaskT(N, n) /\ [T EXCEPT !.ls = @ \ {l}].t = "mix"
        /\ [T EXCEPT !.ls = @ \ {l}].q = T.q /\ l \in LisT(N)
        BY <1>0, <1>1, <1>3, TaskUpd
  <1>6. TNotify(l, T.c) \in TaskT(N, n) /\ TNotify(l, T.c).t = "notify"
        BY <1>1, <1>3, <1>5, TNotifyT
  <1>7. TaskAns(cells, n, TNotify(l, T.c)) /\ TaskAns(cells, n, [T EXCEPT !.ls = @ \ {l}])
        BY <1>0, <1>3, <1>5, <1>6 DEF TaskAns
  <1>8. <<TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]>> \in Seq(TaskT(N, n))
        /\ Range(<<TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]>>) = {TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]}
        BY <1>5, <1>6 DEF Range
  <1>9. TWork' /\ WorkAns'
        BY <1>0, <1>2, <1>4, <1>7, <1>8, WorkPush DEF WMixNotify, Hist
  <1> QED BY <1>0, <1>2, <1>9, KeepT, RunqSame, Finish DEF WMixNotify, Hist, AnsInv

LEMMA WMixEndStep ==
  ASSUME TI, NEW v \in Vats, WMixEnd(v) PROVE TI' /\ Grow
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>>
        BY DEF TI, WMixEnd, WPre
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY CellsSame DEF WMixEnd, Hist
  <1>4. TWork' /\ WorkAns'
        BY <1>0, <1>2, WorkPop DEF WMixEnd, SetWork
  <1> QED BY <1>0, <1>2, <1>4, KeepT, RunqSame, Finish DEF WMixEnd, Hist, AnsInv

LEMMA WSendStep ==
  ASSUME TI, NEW v \in Vats, WSend(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>>
        BY DEF TI, WSend, WPre
  <1>1. N \in Nat /\ n \in Nat /\ ChT(chan, N, n) /\ T.M \in WireT(N, n)
        BY <1>0, Basics, HTFacts
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WSend, Hist
  <1>3. TChan'
        BY <1>1, <1>2, SndT DEF WSend, TChan, ChT, HT
  <1>4. TWork' /\ WorkAns'
        BY <1>0, <1>2, WorkPop DEF WSend, SetWork
  <1> QED BY <1>0, <1>2, <1>3, <1>4, KeepT, RunqSame, Finish DEF WSend, Hist, AnsInv

LEMMA WNotifyOwnStep ==
  ASSUME TI, NEW v \in Vats, WNotifyOwn(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>> /\ T.t \in {"notify", "conf"}
        BY DEF TI, WNotifyOwn, NPre, HT
  <1>1. N \in Nat /\ n \in Nat /\ T.c \in 0..N /\ T.l[2] \in 0..N
        BY <1>0, Basics, HTFacts
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WNotifyOwn, Hist
  <1>3. IResolve(T.l[2], T.c) \in ItemT(N, n) /\ IResolve(T.l[2], T.c).k = "resolve"
        BY <1>1, IResolveT
  <1>4. TRunq' /\ RunqAns'
        BY <1>0, <1>2, <1>3, RunqApp DEF WNotifyOwn, AnsInv, ItemAns, HT
  <1>5. TWork' /\ WorkAns'
        BY <1>0, <1>2, WorkPop DEF WNotifyOwn, SetWork
  <1> QED BY <1>0, <1>2, <1>4, <1>5, KeepT, Finish DEF WNotifyOwn, Hist, AnsInv

LEMMA WNotifyObjStep ==
  ASSUME TI, NEW v \in Vats, WNotifyObj(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. TypeOK /\ AnsInv /\ work[v] # <<>>
        BY DEF TI, WNotifyObj, NPre
  <1>1. N \in Nat /\ n \in Nat /\ T.c \in 0..N /\ T.l[2] \in 0..N /\ ChT(chan, N, n)
        BY <1>0, Basics, HTFacts
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N /\ nmsg' = n
        BY CellsSame DEF WNotifyObj, Hist
  <1>3. MFulfill(T.l[2], VImp("import-object", T.c)) \in WireT(N, n)
        BY <1>1, VImpT, MFulfillT
  <1>4. TChan'
        BY <1>1, <1>2, <1>3, SndT DEF WNotifyObj, Fulfill, TChan, ChT, HT
  <1>5. TWork' /\ WorkAns'
        BY <1>0, <1>2, WorkPop DEF WNotifyObj, SetWork
  <1> QED BY <1>0, <1>2, <1>4, <1>5, KeepT, RunqSame, Finish DEF WNotifyObj, Hist, AnsInv
LEMMA ListenStep ==
  ASSUME TI, NEW v \in Vats, NEW c \in 1..Len(cells), Listen(v, c) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ cells[c].k = "remote"
        /\ cells[c].vat = v /\ ChT(chan, N, n)
        BY TIFacts DEF Listen
  <1>1. OKFrom(cells, cells', n) /\ Len(cells') = N + 1
        BY <1>0, MarkOK DEF Listen
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>1, CellsOKStep DEF Listen, Hist
  <1>3. cells[c].to \in DescT(N + 1, n) /\ N + 1 \in 0..(N + 1)
        BY <1>0, Mono DEF CT, CellT
  <1>4. TChan'
        <2>1. ChT(chan, N + 1, n)
              BY <1>0, ChMono
        <2>2. MListen(cells[c].to, N + 1) \in WireT(N + 1, n)
              BY <1>0, <1>3, MListenT
        <2>3. nmsg' = n
              BY DEF Listen, Hist
        <2> QED BY <2>1, <2>2, <2>3, <1>1, SndT DEF Listen, TChan, ChT
  <1> QED BY <1>2, <1>4, KeepT, RunqSame, WorkSame, Finish DEF Listen, Hist, TI, AnsInv

LEMMA RecvDeliverStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvDeliver(u, v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v) t == Target(tbl, v, u, M.to)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ TbOK(tbl, cells) /\ ChT(chan, N, n)
        /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>> /\ M.op = "deliver"
        BY TIFacts DEF RecvDeliver, RecvPre, HM
  <1>1. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n) /\ M.msg \in 1..n /\ M.rm \in 0..N
        /\ M.ans \in MPos(n) \cup {None}
        BY <1>0, Ch0T DEF WireT, WireR
  <1>2. t \in 1..N
        BY <1>0, TargetT DEF RecvDeliver
  <1>3. CASE M.ans = None
        <2>1. cells' = cells /\ tbl' = tbl /\ nmsg' = nmsg
              BY <1>3 DEF RecvDeliver, Hist
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <2>1, CellsSame
        <2>3. TRoute(t, M.msg, 0, FALSE, u) \in TaskT(N, n) /\ TRoute(t, M.msg, 0, FALSE, u).t = "route"
              /\ TRoute(t, M.msg, 0, FALSE, u).a = 0
              <3>1. t \in 0..N /\ 0 \in 0..N /\ u \in OptVat /\ FALSE \in BOOLEAN
                    BY <1>0, <1>2 DEF OptVat
              <3> QED BY <3>1, <1>0, <1>1, TRouteT
        <2>4. TWork' /\ WorkAns'
              <3>1. work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, 0, FALSE, u)>>]
                    BY <1>3 DEF RecvDeliver
              <3>2. TaskAns(cells', nmsg', TRoute(t, M.msg, 0, FALSE, u))
                    BY <2>3 DEF TaskAns, AnsOKc
              <3>3. <<TRoute(t, M.msg, 0, FALSE, u)>> \in Seq(TaskT(Len(cells'), nmsg'))
                    /\ Range(<<TRoute(t, M.msg, 0, FALSE, u)>>) = {TRoute(t, M.msg, 0, FALSE, u)}
                    BY <2>1, <2>2, <2>3, OneT
              <3> QED BY <3>1, <3>2, <3>3, <2>2, WorkSet DEF TI, AnsInv
        <2>5. TChan'
              BY <1>1, <2>1, <2>2 DEF RecvDeliver, TChan, ChT
        <2> QED BY <2>1, <2>2, <2>4, <2>5, KeepT, RunqSame, Finish DEF RecvDeliver, Hist, TI, AnsInv
  <1>4. CASE M.ans # None
        <2> DEFINE key == AnsKey(v, u, M.ans) L == IF M.rm # 0 THEN {<<u, M.rm>>} ELSE {}
                   rec == PendRec(v, key, L)
        <2>1. cells' = Append(cells, rec) /\ tbl' = Ins(tbl, key, N + 1) /\ nmsg' = nmsg
              /\ work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, N + 1, FALSE, u)>>]
              BY <1>4 DEF RecvDeliver, Hist
        <2>2. M.ans \in MPos(n) /\ key \in TagT(N + 1, n) /\ key \in ATag(n) /\ L \in SUBSET LisT(N + 1)
              BY <1>1, <1>4, <1>0 DEF AnsKey, TagT, ATag, APos, LisT, OptVat
        <2>3. rec \in CellT(N + 1, n) /\ rec.k = "pending" /\ rec.q = <<>> /\ rec.nm = key
              BY <1>0, <2>2, PendRecT
        <2>4. OKFrom(cells, cells', n) /\ Len(cells') = N + 1 /\ cells'[N + 1] = rec
              BY <1>0, <2>1, <2>3, OKApp DEF OKFrom, CT
        <2>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, <2>4, CellsOKStep
        <2>6. TRoute(t, M.msg, N + 1, FALSE, u) \in TaskT(N + 1, n)
              /\ TRoute(t, M.msg, N + 1, FALSE, u).t = "route" /\ TRoute(t, M.msg, N + 1, FALSE, u).a = N + 1
              <3>1. t \in 0..(N + 1) /\ N + 1 \in 0..(N + 1) /\ u \in OptVat /\ FALSE \in BOOLEAN
                    /\ N + 1 \in Nat /\ M.msg \in 1..n
                    BY <1>0, <1>1, <1>2 DEF OptVat
              <3> QED BY <3>1, <1>0, TRouteT
        <2>7. TWork' /\ WorkAns'
              <3>1. cells'[N + 1].nm = key /\ N + 1 \in 1..Len(cells') /\ nmsg' = n
                    BY <2>1, <2>3, <2>4, <1>0
              <3>2. TaskAns(cells', nmsg', TRoute(t, M.msg, N + 1, FALSE, u))
                    BY <3>1, <2>2, <2>6 DEF TaskAns, AnsOKc
              <3>3. <<TRoute(t, M.msg, N + 1, FALSE, u)>> \in Seq(TaskT(Len(cells'), nmsg'))
                    /\ Range(<<TRoute(t, M.msg, N + 1, FALSE, u)>>) = {TRoute(t, M.msg, N + 1, FALSE, u)}
                    BY <2>4, <2>6, <3>1, OneT
              <3> QED BY <2>1, <2>5, <3>2, <3>3, WorkSet DEF TI, AnsInv
        <2>8. TChan' /\ TTbl'
              <3>0. N + 1 \in Nat /\ N <= N + 1
                    BY <1>0
              <3>1. ChT(Ch0(u, v), N + 1, n)
                    BY <3>0, <1>0, <1>1, ChMono
              <3>2. TbOK(Ins(tbl, key, N + 1), cells')
                    <4>1. Len(cells') \in Nat /\ N <= Len(cells') /\ N + 1 \in 1..Len(cells')
                          BY <2>4, <1>0
                    <4> QED BY <4>1, <1>0, InsT
              <3> QED BY <3>1, <3>2, <2>1, <2>4 DEF RecvDeliver, TChan, ChT, TTbl, TbOK
        <2> QED BY <2>1, <2>5, <2>7, <2>8, KeepT, RunqSame, Finish DEF RecvDeliver, Hist, TI, AnsInv
  <1> QED BY <1>3, <1>4

LEMMA RecvWithdrawStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvWithdraw(u, v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v) key == AnsKey(v, u, M.gift)
             L == IF M.rm # 0 THEN {<<u, M.rm>>} ELSE {} rec == PendRec(v, key, L)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ TbOK(tbl, cells) /\ ChT(chan, N, n)
        /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>>
        BY TIFacts DEF RecvWithdraw, RecvPre, HM
  <1>1. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n) /\ M.rm \in 0..N /\ M.gift \in Gift(N)
        BY <1>0, Ch0T DEF WireT, WireR
  <1>2. cells' = Append(cells, rec) /\ tbl' = Ins(tbl, key, N + 1) /\ nmsg' = nmsg
        /\ runq' = [runq EXCEPT ![v] = Append(@, IWithdraw(M.gift, N + 1))]
        BY DEF RecvWithdraw, Hist
  <1>3. key \in TagT(N + 1, n) /\ L \in SUBSET LisT(N + 1) /\ M.gift \in Gift(N + 1)
        BY <1>1, <1>0 DEF AnsKey, TagT, APos, LisT, OptVat, Gift
  <1>4. rec \in CellT(N + 1, n) /\ rec.k = "pending" /\ rec.q = <<>>
        BY <1>0, <1>3, PendRecT
  <1>5. OKFrom(cells, cells', n) /\ Len(cells') = N + 1
        BY <1>0, <1>2, <1>4, OKApp DEF OKFrom, CT
  <1>6. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>2, <1>5, CellsOKStep
  <1>7. IWithdraw(M.gift, N + 1) \in ItemT(N + 1, n) /\ IWithdraw(M.gift, N + 1).k = "withdraw"
        BY <1>0, <1>3, IWithdrawT
  <1>8. TRunq' /\ RunqAns'
        BY <1>2, <1>5, <1>6, <1>7, RunqApp DEF TI, AnsInv, ItemAns
  <1>9. TChan' /\ TTbl'
        <2>0. N + 1 \in Nat /\ N <= N + 1
              BY <1>0
        <2>1. ChT(Ch0(u, v), N + 1, n)
              BY <2>0, <1>0, <1>1, ChMono
        <2>2. TbOK(Ins(tbl, key, N + 1), cells')
              <3>1. Len(cells') \in Nat /\ N <= Len(cells') /\ N + 1 \in 1..Len(cells')
                    BY <1>5, <1>0
              <3> QED BY <3>1, <1>0, InsT
        <2> QED BY <2>1, <2>2, <1>2, <1>5 DEF RecvWithdraw, TChan, ChT, TTbl, TbOK
  <1> QED BY <1>2, <1>6, <1>8, <1>9, KeepT, WorkSame, Finish DEF RecvWithdraw, Hist, TI, AnsInv

LEMMA RecvFulfillStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvFulfill(u, v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ TbOK(tbl, cells) /\ ChT(chan, N, n)
        /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>>
        BY TIFacts DEF RecvFulfill, RecvPre, HM
  <1>1. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n) /\ M.res \in 0..N /\ M.val \in ValT(N, n)
        BY <1>0, Ch0T DEF WireT, WireR
  <1>2. PICK rm \in RmChoices(M.val) :
          /\ cells' = DecCells(tbl, cells, v, u, M.val, rm)
          /\ tbl'   = DecTbl(tbl, cells, v, u, M.val)
          /\ chan'  = DecChan(cells, Ch0(u, v), v, u, M.val, rm)
          /\ runq'  = [runq EXCEPT ![v] = Append(@, IResolve(M.res, DecCell(tbl, cells, v, u, M.val)))]
        BY DEF RecvFulfill
  <1>3. rm \in BOOLEAN /\ DecOK(tbl, cells, v, u, M.val) /\ nmsg' = nmsg
        BY DEF RmChoices, RecvFulfill, Hist
  <1>4. OKFrom(cells, cells', n) /\ DecCell(tbl, cells, v, u, M.val) \in 1..Len(cells')
        /\ TbOK(tbl', cells')
        /\ (M.val.t = "give" => (QRm(cells, rm) \in 0..Len(cells') /\ M.val.gift \in Gift(N)))
        BY <1>0, <1>1, <1>2, <1>3, DecAll
  <1>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ N <= Len(cells') /\ Len(cells') \in Nat
        BY <1>3, <1>4, CellsOKStep
  <1>6. IResolve(M.res, DecCell(tbl, cells, v, u, M.val)) \in ItemT(Len(cells'), n)
        /\ IResolve(M.res, DecCell(tbl, cells, v, u, M.val)).k = "resolve"
        <2>1. M.res \in 0..Len(cells') /\ DecCell(tbl, cells, v, u, M.val) \in 0..Len(cells')
              BY <1>0, <1>1, <1>4, <1>5
        <2> QED BY <2>1, <1>0, <1>5, IResolveT
  <1>7. TRunq' /\ RunqAns'
        BY <1>2, <1>3, <1>5, <1>6, RunqApp DEF TI, AnsInv, ItemAns
  <1>8. TChan'
        <2>1. ChT(Ch0(u, v), Len(cells'), n)
              BY <1>0, <1>1, <1>5, ChMono
        <2>2. CASE M.val.t = "give"
              <3>0. Gift(N) \subseteq Gift(Len(cells'))
                    BY <1>0, <1>5, Mono
              <3>1. M.val.gift \in Gift(Len(cells')) /\ QRm(cells, rm) \in 0..Len(cells')
                    BY <3>0, <2>2, <1>4
              <3>2. MWithdraw(M.val.gift, QRm(cells, rm)) \in WireT(Len(cells'), n)
                    BY <3>1, <1>0, <1>5, MWithdrawT
              <3> QED BY <2>1, <2>2, <3>2, <1>2, <1>3, SndT DEF DecChan, TChan, ChT
        <2>3. CASE M.val.t # "give"
              BY <2>1, <2>3, <1>2, <1>3 DEF DecChan, TChan, ChT
        <2> QED BY <2>2, <2>3
  <1>9. TTbl'
        BY <1>4 DEF TTbl, TbOK
  <1> QED BY <1>2, <1>3, <1>5, <1>7, <1>8, <1>9, KeepT, WorkSame, Finish DEF RecvFulfill, Hist, TI, AnsInv

LEMMA RecvDepositStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvDeposit(u, v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ TbOK(tbl, cells) /\ ChT(chan, N, n)
        /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>>
        BY TIFacts DEF RecvDeposit, RecvPre, HM
  <1>1. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n) /\ M.gift \in Gift(N) /\ M.val \in ValT(N, n)
        BY <1>0, Ch0T DEF WireT, WireR
  <1>2. cells' = DecCells(tbl, cells, v, u, M.val, FALSE) /\ tbl' = DecTbl(tbl, cells, v, u, M.val)
        /\ runq' = [runq EXCEPT ![v] = Append(@, IDeposit(M.gift, DecCell(tbl, cells, v, u, M.val)))]
        /\ chan' = Ch0(u, v) /\ nmsg' = nmsg /\ DecOK(tbl, cells, v, u, M.val)
        BY DEF RecvDeposit, Hist
  <1>4. OKFrom(cells, cells', n) /\ DecCell(tbl, cells, v, u, M.val) \in 1..Len(cells')
        /\ TbOK(tbl', cells')
        BY <1>0, <1>1, <1>2, DecAll
  <1>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ N <= Len(cells') /\ Len(cells') \in Nat
        BY <1>2, <1>4, CellsOKStep
  <1>6. IDeposit(M.gift, DecCell(tbl, cells, v, u, M.val)) \in ItemT(Len(cells'), n)
        /\ IDeposit(M.gift, DecCell(tbl, cells, v, u, M.val)).k = "deposit"
        <2>0. Gift(N) \subseteq Gift(Len(cells'))
              BY <1>0, <1>5, Mono
        <2>1. M.gift \in Gift(Len(cells')) /\ DecCell(tbl, cells, v, u, M.val) \in 0..Len(cells')
              BY <2>0, <1>1, <1>4
        <2> QED BY <2>1, <1>0, <1>5, IDepositT
  <1>7. TRunq' /\ RunqAns'
        BY <1>2, <1>5, <1>6, RunqApp DEF TI, AnsInv, ItemAns
  <1>8. TChan'
        <2>1. ChT(Ch0(u, v), Len(cells'), n)
              BY <1>0, <1>1, <1>5, ChMono
        <2> QED BY <2>1, <1>2 DEF TChan, ChT
  <1>9. TTbl'
        BY <1>4 DEF TTbl, TbOK
  <1> QED BY <1>2, <1>5, <1>7, <1>8, <1>9, KeepT, WorkSame, Finish DEF RecvDeposit, Hist, TI, AnsInv
LEMMA RecvListenStep ==
  ASSUME TI, NEW u \in Vats, NEW v \in Vats, RecvListen(u, v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg M == HM(u, v) t == Target(tbl, v, u, M.to) l == <<u, M.rm>>
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ TbOK(tbl, cells) /\ ChT(chan, N, n)
        /\ <<u, v>> \in Pairs /\ chan[<<u, v>>] # <<>>
        BY TIFacts DEF RecvListen, RecvPre, HM
  <1>1. M \in WireT(N, n) /\ ChT(Ch0(u, v), N, n) /\ M.rm \in 0..N
        BY <1>0, Ch0T DEF WireT, WireR
  <1>2. t \in 1..N /\ l \in LisT(N)
        BY <1>0, <1>1, TargetT DEF RecvListen, LisT, OptVat
  <1>3. CASE cells[t].k = "fwd"
        <2>1. cells' = cells /\ nmsg' = nmsg /\ work' = [work EXCEPT ![v] = <<TNotify(l, t)>>]
              /\ chan' = Ch0(u, v)
              BY <1>3 DEF RecvListen, Hist
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <2>1, CellsSame
        <2>3. TNotify(l, t) \in TaskT(N, n) /\ TNotify(l, t).t = "notify"
              BY <1>0, <1>2, TNotifyT
        <2>4. TWork' /\ WorkAns'
              BY <2>1, <2>2, <2>3, OneT, WorkSet DEF TI, AnsInv, TaskAns
        <2>5. TChan'
              BY <1>1, <2>1, <2>2 DEF TChan, ChT
        <2> QED BY <2>1, <2>2, <2>4, <2>5, KeepT, RunqSame, Finish DEF RecvListen, Hist, TI, AnsInv
  <1>4. CASE cells[t].k # "fwd"
        <2>1. cells[t].k \in {"pending", "remote"} /\ cells' = AddLisCells(cells, t, l)
              /\ chan' = AddLisChan(cells, Ch0(u, v), t) /\ nmsg' = nmsg /\ work' = work
              BY <1>4 DEF RecvListen, Hist
        <2>2. OKFrom(cells, cells', n) /\ Len(cells') \in {N, N + 1}
              BY <1>0, <1>2, <2>1, AddLisOK
        <2>3. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ N <= Len(cells')
              BY <2>1, <2>2, CellsOKStep
        <2>4. TChan'
              <3>0. N + 1 \in Nat /\ N <= N + 1
                    BY <1>0
              <3>1. ChT(Ch0(u, v), N + 1, n)
                    BY <3>0, <1>0, <1>1, ChMono
              <3>2. ChT(AddLisChan(cells, Ch0(u, v), t), N + 1, n)
                    BY <3>1, <1>0, <1>2, AddLisChanT
              <3>3. CASE NeedListen(cells, t)
                    <4>1. Len(cells') = N + 1
                          BY <3>3, <1>0, <1>2, <2>1, AddLisOK
                    <4> QED BY <4>1, <3>2, <2>1 DEF TChan, ChT
              <3>4. CASE ~NeedListen(cells, t)
                    <4>1. Len(cells') = N /\ chan' = Ch0(u, v) /\ nmsg' = n
                          BY <3>4, <1>0, <1>2, <2>1, AddLisOK DEF AddLisChan
                    <4> QED BY <4>1, <1>1 DEF TChan, ChT
              <3> QED BY <3>3, <3>4
        <2> QED BY <2>1, <2>3, <2>4, KeepT, RunqSame, WorkSame, Finish DEF RecvListen, Hist, TI, AnsInv
  <1> QED BY <1>3, <1>4

LEMMA DeliverResolveRemoteStep ==
  ASSUME TI, NEW v \in Vats, DeliverResolveRemote(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) f == cells[it.res].for
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ runq[v] # <<>>
        /\ it.res \in 1..N /\ f \in 1..N /\ cells[f].k = "remote"
        BY TIFacts DEF DeliverResolveRemote, DlvPre, HI, Cell
  <1>1. it \in ItemT(N, n) /\ it.val \in 0..N /\ cells[f] \in CellT(N, n)
        <2>1. it \in ItemT(N, n)
              BY <1>0, TailT DEF TI, TypeOK, TRunq, HI
        <2> QED BY <2>1, <1>0 DEF ItemT, ItemR, CT
  <1>2. FwdOf(cells[f], it.val) \in CellT(N, n) /\ FwdOf(cells[f], it.val).k = "fwd"
        /\ FwdOf(cells[f], it.val).nm = cells[f].nm /\ FwdOf(cells[f], it.val).vat = cells[f].vat
        /\ FwdOf(cells[f], it.val).q = <<>>
        BY <1>0, <1>1, FwdOfT DEF FwdOf, Rec
  <1>3. OKFrom(cells, cells', n) /\ Len(cells') = N
        BY <1>0, <1>2, OKExc DEF DeliverResolveRemote, Range
  <1>4. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>3, CellsOKStep DEF DeliverResolveRemote, Hist
  <1>5. TRunq' /\ RunqAns'
        BY <1>0, <1>4, RunqTail DEF DeliverResolveRemote, TI, AnsInv, Rq0
  <1>6. TWork' /\ WorkAns'
        <2>1. MixOrNone(it.val, <<>>, cells[f].ls) \in Seq(TaskT(N, n))
              /\ \A T \in Range(MixOrNone(it.val, <<>>, cells[f].ls)) : TaskAns(cells', nmsg', T)
              <3>0. <<>> \in Seq(QEntT(N, n)) /\ cells[f].ls \in SUBSET LisT(N)
                    BY <1>1 DEF CellT
              <3>1. TMix(it.val, <<>>, cells[f].ls) \in TaskT(N, n) /\ TMix(it.val, <<>>, cells[f].ls).q = <<>>
                    /\ TMix(it.val, <<>>, cells[f].ls).t = "mix"
                    BY <3>0, <1>0, <1>1, TMixT
              <3> QED BY <3>1, OneT DEF MixOrNone, TaskAns, Range
        <2>2. nmsg' = n
              BY DEF DeliverResolveRemote, Hist
        <2> QED BY <2>1, <2>2, <1>3, <1>4, WorkSet DEF DeliverResolveRemote, TI, AnsInv
  <1> QED BY <1>4, <1>5, <1>6, KeepT, Finish DEF DeliverResolveRemote, Hist, TI, AnsInv

LEMMA WResolveFwdStep ==
  ASSUME TI, NEW v \in Vats, WResolveFwd(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>>
        /\ T.p \in 1..N /\ cells[T.p].k = "pending"
        BY TIFacts DEF WResolveFwd, WPre, HT, Cell
  <1>1. T \in TaskT(N, n) /\ T.c \in 0..N /\ cells[T.p] \in CellT(N, n)
        BY <1>0, HTFacts DEF CT
  <1>2. FwdOf(cells[T.p], T.c) \in CellT(N, n) /\ FwdOf(cells[T.p], T.c).k = "fwd"
        /\ FwdOf(cells[T.p], T.c).nm = cells[T.p].nm /\ FwdOf(cells[T.p], T.c).vat = cells[T.p].vat
        /\ FwdOf(cells[T.p], T.c).q = <<>>
        BY <1>0, <1>1, FwdOfT DEF FwdOf, Rec
  <1>3. OKFrom(cells, cells', n) /\ Len(cells') = N
        BY <1>0, <1>2, OKExc DEF WResolveFwd, Range
  <1>4. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>3, CellsOKStep DEF WResolveFwd, Hist
  <1>5. TWork' /\ WorkAns'
        <2> DEFINE s == MixOrNone(T.c, cells[T.p].q, cells[T.p].ls)
        <2>1. cells[T.p].q \in Seq(QEntT(N, n)) /\ cells[T.p].ls \in SUBSET LisT(N)
              /\ \A e \in Range(cells[T.p].q) : AnsOKc(cells, n, e.ans)
              BY <1>0, <1>1 DEF CellT, CellAns
        <2>2. \A e \in Range(cells[T.p].q) : AnsOKc(cells', nmsg', e.ans)
              BY <2>1, <1>3, <1>4, AnsGrow DEF OKFrom, Grow
        <2>3. TMix(T.c, cells[T.p].q, cells[T.p].ls) \in TaskT(N, n)
              /\ TMix(T.c, cells[T.p].q, cells[T.p].ls).q = cells[T.p].q
              /\ TMix(T.c, cells[T.p].q, cells[T.p].ls).t = "mix"
              BY <1>0, <1>1, <2>1, TMixT
        <2>4. s \in Seq(TaskT(N, n)) /\ \A X \in Range(s) : TaskAns(cells', nmsg', X)
              BY <2>2, <2>3, OneT DEF MixOrNone, TaskAns, Range
        <2>5. nmsg' = n
              BY DEF WResolveFwd, Hist
        <2> QED BY <2>4, <2>5, <1>0, <1>3, <1>4, WorkPush DEF WResolveFwd, SetWork
  <1> QED BY <1>4, <1>5, KeepT, RunqSame, Finish DEF WResolveFwd, Hist, TI, AnsInv

LEMMA WRouteObjStep ==
  ASSUME TI, NEW v \in Vats, WRouteObj(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>>
        /\ T.t = "route" /\ T.c \in 1..N /\ cells[T.c].k = "obj" /\ NO \in Nat /\ NO <= N
        BY TIFacts, Basics DEF WRouteObj, WPre, HT, TCell, Cell
  <1>1. T \in TaskT(N, n) /\ TaskAns(cells, n, T) /\ T.m \in 1..n /\ T.a \in 0..N /\ T.c \in 1..NO
        BY <1>0, HTFacts, Basics
  <1>2. CASE T.ask
        <2> DEFINE rec == PendRec(v, QC(v, T.m), {})
        <2>1. cells' = Append(cells, rec) /\ refs' = [refs EXCEPT ![v] = @ \cup {N + 1}]
              /\ runq' = [runq EXCEPT ![v] = Append(@, IApp(T.c, T.m, N + 1))] /\ nmsg' = nmsg
              BY <1>2 DEF WRouteObj, Hist
        <2>2. QC(v, T.m) \in TagT(N + 1, n) /\ QC(v, T.m) \in ATag(n) /\ {} \in SUBSET LisT(N + 1)
              BY <1>1 DEF QC, Pos, TagT, ATag, APos, MPos
        <2>3. rec \in CellT(N + 1, n) /\ rec.k = "pending" /\ rec.q = <<>> /\ rec.nm = QC(v, T.m)
              BY <1>0, <2>2, PendRecT
        <2>4. OKFrom(cells, cells', n) /\ Len(cells') = N + 1 /\ cells'[N + 1] = rec
              BY <1>0, <2>1, <2>3, OKApp DEF OKFrom, CT
        <2>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, <2>4, CellsOKStep
        <2>6. IApp(T.c, T.m, N + 1) \in ItemT(N + 1, n) /\ IApp(T.c, T.m, N + 1).k = "app"
              /\ IApp(T.c, T.m, N + 1).ans = N + 1
              <3>1. N + 1 \in Nat /\ NO <= N + 1 /\ N + 1 \in 0..(N + 1) /\ NO \in Nat
                    /\ T.c \in 1..NO /\ T.m \in 1..n /\ n \in Nat
                    BY <1>0, <1>1
              <3>2. IApp(T.c, T.m, N + 1) =
                      [k |-> "app", obj |-> T.c, msg |-> T.m, ans |-> N + 1, res |-> 0, val |-> 0,
                       gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
                    BY DEF IApp, I0
              <3>3. IApp(T.c, T.m, N + 1) \in ItemT(N + 1, n)
                    BY <3>1, IAppT
              <3> QED BY <3>2, <3>3
        <2>7. TRunq' /\ RunqAns'
              <3>0. N + 1 \in 1..Len(cells') /\ cells'[N + 1].nm \in ATag(nmsg')
                    BY <2>1, <2>2, <2>3, <2>4, <1>0
              <3>1. ItemAns(cells', nmsg', IApp(T.c, T.m, N + 1))
                    BY <3>0, <2>6 DEF ItemAns, AnsOKc
              <3> QED BY <3>1, <2>1, <2>4, <2>5, <2>6, RunqApp DEF TI, AnsInv
        <2>8. TRefs'
              <3>1. refs \in [Vats -> SUBSET (1..Len(cells'))] /\ pend \in [Vats -> SUBSET (1..Len(cells'))]
                    BY <2>5, KeepT2
              <3>2. N + 1 \in 1..Len(cells') /\ pend' = pend
                    BY <2>4, <1>0 DEF WRouteObj
              <3> QED BY <3>1, <3>2, <2>1 DEF TRefs
        <2>9. TWork' /\ WorkAns'
              BY <1>0, <2>5, WorkPop DEF WRouteObj, SetWork
        <2> QED BY <2>1, <2>5, <2>7, <2>8, <2>9, KeepT, Finish DEF WRouteObj, Hist, TI, AnsInv
  <1>3. CASE ~T.ask
        <2>1. cells' = cells /\ refs' = refs /\ nmsg' = nmsg
              /\ runq' = [runq EXCEPT ![v] = Append(@, IApp(T.c, T.m, T.a))]
              BY <1>3 DEF WRouteObj, Hist
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <2>1, CellsSame
        <2>3. IApp(T.c, T.m, T.a) \in ItemT(N, n) /\ IApp(T.c, T.m, T.a).k = "app" /\ IApp(T.c, T.m, T.a).ans = T.a
              BY <1>0, <1>1, IAppT
        <2>4. TRunq' /\ RunqAns'
              <3>1. ItemAns(cells', nmsg', IApp(T.c, T.m, T.a))
                    BY <1>0, <1>1, <2>1, <2>3 DEF ItemAns, TaskAns
              <3> QED BY <3>1, <2>1, <2>2, <2>3, RunqApp DEF TI, AnsInv
        <2>5. TWork' /\ WorkAns'
              BY <1>0, <2>2, WorkPop DEF WRouteObj, SetWork
        <2> QED BY <2>1, <2>2, <2>4, <2>5, KeepT, Finish DEF WRouteObj, Hist, TI, AnsInv
  <1> QED BY <1>2, <1>3

LEMMA WRoutePendStep ==
  ASSUME TI, NEW v \in Vats, WRoutePend(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>>
        /\ T.t = "route" /\ T.c \in 1..N /\ cells[T.c].k = "pending"
        BY TIFacts DEF WRoutePend, WPre, HT, TCell, Cell
  <1>1. T \in TaskT(N, n) /\ TaskAns(cells, n, T) /\ T.m \in 1..n /\ T.a \in 0..N
        BY <1>0, HTFacts
  <1>2. CASE T.ask
        <2> DEFINE rec == PendRec(v, QC(v, T.m), {}) cs1 == Append(cells, rec)
                   r2 == [cs1[T.c] EXCEPT !.q = Append(@, QE(T.m, N + 1))]
        <2>1. cells' = [cs1 EXCEPT ![T.c] = r2] /\ refs' = [refs EXCEPT ![v] = @ \cup {N + 1}]
              /\ nmsg' = nmsg /\ runq' = runq
              BY <1>2 DEF WRoutePend, Hist
        <2>2. QC(v, T.m) \in TagT(N + 1, n) /\ QC(v, T.m) \in ATag(n) /\ {} \in SUBSET LisT(N + 1)
              BY <1>1 DEF QC, Pos, TagT, ATag, APos, MPos
        <2>3. rec \in CellT(N + 1, n) /\ rec.k = "pending" /\ rec.q = <<>> /\ rec.nm = QC(v, T.m)
              BY <1>0, <2>2, PendRecT
        <2>4. OKFrom(cells, cs1, n) /\ Len(cs1) = N + 1 /\ cs1[N + 1] = rec /\ cs1[T.c] = cells[T.c]
              BY <1>0, <2>3, OKApp DEF OKFrom, CT
        <2>5. cs1[T.c] \in CellT(N + 1, n) /\ cs1[T.c].q \in Seq(QEntT(N + 1, n))
              <3>1. cs1 \in Seq(CellT(N + 1, n)) /\ T.c \in 1..Len(cs1)
                    BY <2>4, <1>0 DEF OKFrom, CT
              <3> QED BY <3>1 DEF CellT
        <2>6. QE(T.m, N + 1) \in QEntT(N + 1, n) /\ AnsOKc(cs1, n, N + 1)
              <3>1. N + 1 \in 1..Len(cs1) /\ cs1[N + 1].nm \in ATag(n)
                    BY <1>0, <2>2, <2>3, <2>4
              <3>2. QE(T.m, N + 1) \in QEntT(N + 1, n)
                    BY <1>0, <1>1 DEF QE, QEntT
              <3> QED BY <3>1, <3>2 DEF AnsOKc
        <2>7. r2 \in CellT(N + 1, n) /\ r2.k = cs1[T.c].k /\ r2.nm = cs1[T.c].nm /\ r2.vat = cs1[T.c].vat
              /\ Range(r2.q) = Range(cs1[T.c].q) \cup {QE(T.m, N + 1)}
              <3>1. Append(cs1[T.c].q, QE(T.m, N + 1)) \in Seq(QEntT(N + 1, n))
                    /\ Range(Append(cs1[T.c].q, QE(T.m, N + 1))) = Range(cs1[T.c].q) \cup {QE(T.m, N + 1)}
                    BY <2>5, <2>6, AppendT
              <3> QED BY <3>1, <2>5, <1>0, CellUpd2 DEF CellT
        <2>8. \A e \in Range(r2.q) : AnsOKc(cs1, n, e.ans)
              <3>1. \A e \in Range(cs1[T.c].q) : AnsOKc(cs1, n, e.ans)
                    BY <2>4, <1>0 DEF OKFrom, CellAns
              <3> QED BY <3>1, <2>6, <2>7 DEF QE
        <2>9. OKFrom(cs1, cells', n) /\ Len(cells') = N + 1
              BY <2>1, <2>4, <2>7, <2>8, <1>0, OKExc DEF OKFrom, CT
        <2>10. OKFrom(cells, cells', n)
              BY <2>4, <2>9, OKTrans
        <2>11. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, <2>10, CellsOKStep
        <2>12. TRefs'
              <3>1. refs \in [Vats -> SUBSET (1..Len(cells'))] /\ pend \in [Vats -> SUBSET (1..Len(cells'))]
                    BY <2>11, KeepT2
              <3>2. N + 1 \in 1..Len(cells') /\ pend' = pend
                    BY <2>9, <1>0 DEF WRoutePend
              <3> QED BY <3>1, <3>2, <2>1 DEF TRefs
        <2>13. TWork' /\ WorkAns'
              BY <1>0, <2>11, WorkPop DEF WRoutePend, SetWork
        <2> QED BY <2>1, <2>11, <2>12, <2>13, KeepT, RunqSame, Finish DEF WRoutePend, Hist, TI, AnsInv
  <1>3. CASE ~T.ask
        <2> DEFINE r2 == [cells[T.c] EXCEPT !.q = Append(@, QE(T.m, T.a))]
        <2>1. cells' = [cells EXCEPT ![T.c] = r2] /\ refs' = refs /\ nmsg' = nmsg /\ runq' = runq
              BY <1>3 DEF WRoutePend, Hist
        <2>5. cells[T.c] \in CellT(N, n) /\ cells[T.c].q \in Seq(QEntT(N, n))
              BY <1>0 DEF CT, CellT
        <2>6. QE(T.m, T.a) \in QEntT(N, n) /\ AnsOKc(cells, n, T.a)
              BY <1>0, <1>1 DEF QE, QEntT, TaskAns, AnsOK
        <2>7. r2 \in CellT(N, n) /\ r2.k = cells[T.c].k /\ r2.nm = cells[T.c].nm /\ r2.vat = cells[T.c].vat
              /\ Range(r2.q) = Range(cells[T.c].q) \cup {QE(T.m, T.a)}
              <3>1. Append(cells[T.c].q, QE(T.m, T.a)) \in Seq(QEntT(N, n))
                    /\ Range(Append(cells[T.c].q, QE(T.m, T.a))) = Range(cells[T.c].q) \cup {QE(T.m, T.a)}
                    BY <2>5, <2>6, AppendT
              <3> QED BY <3>1, <2>5, <1>0, CellUpd2 DEF CellT
        <2>8. \A e \in Range(r2.q) : AnsOKc(cells, n, e.ans)
              BY <1>0, <2>6, <2>7 DEF CellAns, QE
        <2>9. OKFrom(cells, cells', n)
              BY <2>1, <2>7, <2>8, <1>0, OKExc
        <2>11. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, <2>9, CellsOKStep
        <2>13. TWork' /\ WorkAns'
              BY <1>0, <2>11, WorkPop DEF WRoutePend, SetWork
        <2> QED BY <2>1, <2>11, <2>13, KeepT, RunqSame, Finish DEF WRoutePend, Hist, TI, AnsInv
  <1> QED BY <1>2, <1>3

LEMMA ImpTagT ==
  ASSUME NEW N \in Nat, NEW n \in Nat, NEW nm \in TagT(N, n), nm[1] = "imp" PROVE nm[4] \in 0..N
  BY DEF TagT

LEMMA NextPosT ==
  ASSUME NEW cs, NEW n \in Nat, NEW a, a # 0, AnsOKc(cs, n, a)
  PROVE  NextPos(cs, a) \in MPos(n)
  BY DEF NextPos, PosOf, AnsOKc, ATag, MPos, Pos

LEMMA WRouteRemoteStep ==
  ASSUME TI, NEW v \in Vats, WRouteRemote(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v) B == ActiveByp(v, T)
             ce == IF B # {} THEN (CHOOSE b \in B : TRUE).old ELSE cells[T.c]
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>> /\ ChT(chan, N, n)
        /\ T.t = "route" /\ T.c \in 1..N
        BY TIFacts DEF WRouteRemote, WPre, HT, TCell, Cell
  <1>1. T \in TaskT(N, n) /\ TaskAns(cells, n, T) /\ T.m \in 1..n /\ T.a \in 0..N
        BY <1>0, HTFacts
  <1>2. ce \in CellT(N, n) /\ ce.peer \in OptVat /\ ce.to \in DescT(N, n)
        <2>1. CASE B # {}
              <3>1. (CHOOSE b \in B : TRUE) \in byp
                    BY <2>1 DEF ActiveByp
              <3>2. (CHOOSE b \in B : TRUE).old \in CellT(N, n)
                    BY <3>1 DEF TI, TypeOK, TByp, BypT
              <3> QED BY <2>1, <3>2 DEF CellT
        <2>2. CASE B = {}
              BY <2>2, <1>0 DEF CT, CellT
        <2> QED BY <2>1, <2>2
  <1>3. CASE T.ask
        <2>1. PICK rm \in BOOLEAN :
                /\ cells' = Question(cells, v, QC(v, T.m), ce.peer, Pos(T.m, 0), rm)
                /\ refs' = [refs EXCEPT ![v] = @ \cup {N + 1}]
                /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, Pos(T.m, 0), QRm(cells, rm)))
                /\ work' = [work EXCEPT ![v] = Rest(v)]
              BY <1>3 DEF WRouteRemote, SetWork
        <2>2. QC(v, T.m) \in TagT(N, n) /\ Pos(T.m, 0) \in APos(N, n) /\ Pos(T.m, 0) \in MPos(n)
              BY <1>1 DEF QC, Pos, TagT, APos, MPos
        <2>3. OKFrom(cells, cells', n) /\ QRm(cells, rm) \in 0..Len(cells') /\ N + 1 \in 1..Len(cells')
              BY <1>0, <1>2, <2>1, <2>2, QuestionOK
        <2>4. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ N <= Len(cells') /\ Len(cells') \in Nat
              BY <2>3, CellsOKStep DEF WRouteRemote, Hist
        <2>5. TChan'
              <3>1. ChT(chan, Len(cells'), n) /\ ce.to \in DescT(Len(cells'), n)
                    BY <1>0, <1>2, <2>4, ChMono, Mono
              <3>2. MDeliver(ce.to, T.m, Pos(T.m, 0), QRm(cells, rm)) \in WireT(Len(cells'), n)
                    <4>1. Pos(T.m, 0) \in MPos(n) \cup {None} /\ QRm(cells, rm) \in 0..Len(cells')
                          /\ Len(cells') \in Nat /\ T.m \in 1..n
                          BY <2>2, <2>3, <2>4, <1>1
                    <4> QED BY <4>1, <3>1, <1>0, MDeliverT
              <3> QED BY <3>1, <3>2, <2>1, SndT DEF TChan, ChT, WRouteRemote, Hist
        <2>6. TRefs'
              BY <2>1, <2>3, <2>4, KeepT2 DEF TRefs, WRouteRemote
        <2>7. TWork' /\ WorkAns'
              BY <1>0, <2>1, <2>4, WorkPop DEF TI
        <2> QED BY <2>1, <2>4, <2>5, <2>6, <2>7, KeepT, RunqSame, Finish DEF WRouteRemote, Hist, TI, AnsInv
  <1>4. CASE ~T.ask /\ T.a = 0
        <2>1. cells' = cells /\ refs' = refs /\ nmsg' = nmsg /\ work' = [work EXCEPT ![v] = Rest(v)]
              /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, None, 0))
              BY <1>4 DEF WRouteRemote, SetWork, Hist
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <2>1, CellsSame
        <2>3. TChan'
              <3>1. MDeliver(ce.to, T.m, None, 0) \in WireT(N, n)
                    BY <1>0, <1>1, <1>2, MDeliverT
              <3> QED BY <3>1, <1>0, <2>1, <2>2, SndT DEF TChan, ChT
        <2>4. TWork' /\ WorkAns'
              BY <1>0, <2>1, <2>2, WorkPop DEF TI
        <2> QED BY <2>1, <2>2, <2>3, <2>4, KeepT, RunqSame, Finish DEF WRouteRemote, Hist, TI, AnsInv
  <1>5. CASE ~T.ask /\ T.a # 0
        <2> DEFINE np == NextPos(cells, T.a)
        <2>1. PICK rm \in BOOLEAN :
                /\ cells' = Question(cells, v, <<"fq", v, np>>, ce.peer, np, rm)
                /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, np, QRm(cells, rm)))
                /\ work' = [work EXCEPT ![v] = <<TResolve(T.a, N + 1)>> \o Rest(v)]
                /\ refs' = refs
              BY <1>5 DEF WRouteRemote, SetWork
        <2>2. np \in MPos(n) /\ <<"fq", v, np>> \in TagT(N, n) /\ np \in APos(N, n)
              <3>1. AnsOKc(cells, n, T.a)
                    BY <1>0, <1>1 DEF TaskAns
              <3>2. np \in MPos(n)
                    BY <3>1, <1>5, <1>0, NextPosT
              <3> QED BY <3>2 DEF TagT, APos
        <2>3. OKFrom(cells, cells', n) /\ QRm(cells, rm) \in 0..Len(cells') /\ N + 1 \in 1..Len(cells')
              BY <1>0, <1>2, <2>1, <2>2, QuestionOK
        <2>4. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ N <= Len(cells') /\ Len(cells') \in Nat
              BY <2>3, CellsOKStep DEF WRouteRemote, Hist
        <2>5. TChan'
              <3>1. ChT(chan, Len(cells'), n) /\ ce.to \in DescT(Len(cells'), n)
                    BY <1>0, <1>2, <2>4, ChMono, Mono
              <3>2. MDeliver(ce.to, T.m, np, QRm(cells, rm)) \in WireT(Len(cells'), n)
                    <4>1. np \in MPos(n) \cup {None} /\ QRm(cells, rm) \in 0..Len(cells')
                          /\ Len(cells') \in Nat /\ T.m \in 1..n
                          BY <2>2, <2>3, <2>4, <1>1
                    <4> QED BY <4>1, <3>1, <1>0, MDeliverT
              <3> QED BY <3>1, <3>2, <2>1, SndT DEF TChan, ChT, WRouteRemote, Hist
        <2>6. TWork' /\ WorkAns'
              <3>1. TResolve(T.a, N + 1) \in TaskT(Len(cells'), n) /\ TResolve(T.a, N + 1).t = "resolve"
                    <4>1. T.a \in 0..Len(cells') /\ N + 1 \in 0..Len(cells')
                          BY <1>0, <1>1, <2>3, <2>4
                    <4> QED BY <4>1, <2>4, <1>0, TResolveT
              <3>2. <<TResolve(T.a, N + 1)>> \in Seq(TaskT(Len(cells'), n))
                    /\ \A X \in Range(<<TResolve(T.a, N + 1)>>) : TaskAns(cells', nmsg', X)
                    BY <3>1, OneT DEF TaskAns
              <3> QED BY <3>2, <2>1, <2>4, <1>0, WorkPush DEF WRouteRemote, Hist
        <2> QED BY <2>1, <2>4, <2>5, <2>6, KeepT, RunqSame, Finish DEF WRouteRemote, Hist, TI, AnsInv
  <1> QED BY <1>3, <1>4, <1>5

LEMMA WNotifyPendStep ==
  ASSUME TI, NEW v \in Vats, WNotifyPend(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v)
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>> /\ ChT(chan, N, n)
        /\ T.c \in 1..N /\ cells[T.c].k = "pending"
        BY TIFacts DEF WNotifyPend, NPre, HT, TCell, Cell
  <1>1. T \in TaskT(N, n) /\ T.l \in LisT(N) /\ T.l[2] \in 0..N
        BY <1>0, HTFacts
  <1>2. CASE chan' = Fulfill(chan, v, T.l[1], T.l[2], VImp("import-promise", T.c)) /\ cells' = cells
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <1>2, CellsSame DEF WNotifyPend, Hist
        <2>3. TChan'
              <3>1. MFulfill(T.l[2], VImp("import-promise", T.c)) \in WireT(N, n)
                    BY <1>0, <1>1, VImpT, MFulfillT
              <3>2. nmsg' = n
                    BY DEF WNotifyPend, Hist
              <3> QED BY <3>1, <3>2, <1>0, <1>2, <2>2, SndT DEF TChan, ChT, Fulfill
        <2>4. TWork' /\ WorkAns'
              BY <1>0, <2>2, WorkPop DEF TI, WNotifyPend, SetWork
        <2> QED BY <1>2, <2>2, <2>3, <2>4, KeepT, RunqSame, Finish DEF WNotifyPend, Hist, TI, AnsInv
  <1>3. CASE cells' = [cells EXCEPT ![T.c].ls = @ \cup {T.l}] /\ chan' = chan
        <2> DEFINE r2 == [cells[T.c] EXCEPT !.ls = @ \cup {T.l}]
        <2>1. cells' = [cells EXCEPT ![T.c] = r2]
              BY <1>3
        <2>2. r2 \in CellT(N, n) /\ r2.k = cells[T.c].k /\ r2.nm = cells[T.c].nm /\ r2.vat = cells[T.c].vat
              /\ r2.q = cells[T.c].q
              <3>1. cells[T.c] \in CellT(N, n)
                    BY <1>0 DEF CT
              <3>2. r2 \in CellT(N, n)
                    <4>1. cells[T.c].ls \cup {T.l} \in SUBSET LisT(N)
                          BY <3>1, <1>1 DEF CellT
                    <4> QED BY <4>1, <3>1 DEF CellT
              <3>3. r2.k = cells[T.c].k /\ r2.nm = cells[T.c].nm /\ r2.vat = cells[T.c].vat /\ r2.q = cells[T.c].q
                    BY <3>1 DEF CellT
              <3> QED BY <3>2, <3>3
        <2>3. OKFrom(cells, cells', n)
              BY <2>1, <2>2, <1>0, OKExc
        <2>4. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <2>3, CellsOKStep, ExceptT DEF WNotifyPend, Hist, OKFrom, CT
        <2>5. TChan'
              <3>1. nmsg' = n
                    BY DEF WNotifyPend, Hist
              <3> QED BY <3>1, <1>0, <1>3, <2>4 DEF TChan, ChT
        <2>6. TWork' /\ WorkAns'
              BY <1>0, <2>4, WorkPop DEF TI, WNotifyPend, SetWork
        <2> QED BY <1>3, <2>4, <2>5, <2>6, KeepT, RunqSame, Finish DEF WNotifyPend, Hist, TI, AnsInv
  <1> QED BY <1>2, <1>3 DEF WNotifyPend

LEMMA WNotifyRemoteStep ==
  ASSUME TI, NEW v \in Vats, WNotifyRemote(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v) ce == cells[T.c] u == T.l[1] r == T.l[2]
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>> /\ ChT(chan, N, n)
        /\ T.c \in 1..N /\ ce.k = "remote"
        BY TIFacts DEF WNotifyRemote, NPre, HT, TCell, Cell
  <1>1. T \in TaskT(N, n) /\ T.l \in LisT(N) /\ r \in 0..N /\ u \in OptVat /\ ce \in CellT(N, n)
        BY <1>0, HTFacts DEF CT
  <1>a. TWork' /\ WorkAns' <=> TWork' /\ WorkAns'
        OBVIOUS
  <1>2. CASE chan' = HandOffChan(chan, v, u, r, ce) /\ cells' = cells
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg') /\ Len(cells') = N
              BY <1>2, CellsSame DEF WNotifyRemote, Hist
        <2>3. TChan'
              <3>1. nmsg' = n
                    BY DEF WNotifyRemote, Hist
              <3>2. ChT(HandOffChan(chan, v, u, r, ce), N, n)
                    BY <1>0, <1>1, HandOffT
              <3> QED BY <3>1, <3>2, <1>2, <2>2 DEF TChan, ChT
        <2>4. TWork' /\ WorkAns'
              BY <1>0, <2>2, WorkPop DEF TI, WNotifyRemote, SetWork
        <2> QED BY <1>2, <2>2, <2>3, <2>4, KeepT, RunqSame, Finish DEF WNotifyRemote, Hist, TI, AnsInv
  <1>3. CASE cells' = FlushCells(cells, v, u, r, T.c) /\ chan' = FlushChan(cells, chan, v, u, r)
        <2>1. OKFrom(cells, cells', n) /\ Len(cells') = N + 2
              BY <1>0, <1>1, <1>3, FlushOK
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, CellsOKStep DEF WNotifyRemote, Hist
        <2>3. TChan'
              <3>1. ChT(chan, N + 2, n) /\ r \in 0..(N + 2) /\ N + 2 \in 0..(N + 2)
                    BY <1>0, <1>1, ChMono
              <3>2. MFlush(r, N + 2) \in WireT(N + 2, n)
                    BY <3>1, <1>0, MFlushT
              <3>3. nmsg' = n
                    BY DEF WNotifyRemote, Hist
              <3>4. ChT(FlushChan(cells, chan, v, u, r), N + 2, n)
                    BY <3>1, <3>2, SndT DEF FlushChan
              <3> QED BY <3>3, <3>4, <2>1, <1>3 DEF TChan, ChT
        <2>4. TWork' /\ WorkAns'
              BY <1>0, <2>2, WorkPop DEF TI, WNotifyRemote, SetWork
        <2> QED BY <1>3, <2>2, <2>3, <2>4, KeepT, RunqSame, Finish DEF WNotifyRemote, Hist, TI, AnsInv
  <1>4. CASE cells' = AddLisCells(cells, T.c, T.l) /\ chan' = AddLisChan(cells, chan, T.c)
        <2>1. OKFrom(cells, cells', n) /\ Len(cells') = IF NeedListen(cells, T.c) THEN N + 1 ELSE N
              BY <1>0, <1>1, <1>4, AddLisOK
        <2>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
              BY <2>1, CellsOKStep DEF WNotifyRemote, Hist
        <2>3. TChan'
              <3>0. N + 1 \in Nat /\ N <= N + 1 /\ nmsg' = n
                    BY <1>0 DEF WNotifyRemote, Hist
              <3>1. ChT(chan, N + 1, n)
                    BY <3>0, <1>0, ChMono
              <3>2. ChT(AddLisChan(cells, chan, T.c), N + 1, n)
                    BY <3>1, <1>0, AddLisChanT
              <3>3. CASE NeedListen(cells, T.c)
                    <4>1. Len(cells') = N + 1
                          BY <3>3, <2>1
                    <4> QED BY <4>1, <3>0, <3>2, <1>4 DEF TChan, ChT
              <3>4. CASE ~NeedListen(cells, T.c)
                    <4>1. Len(cells') = N /\ chan' = chan
                          BY <3>4, <2>1, <1>4 DEF AddLisChan
                    <4> QED BY <4>1, <3>0, <1>0 DEF TChan, ChT
              <3> QED BY <3>3, <3>4
        <2>4. TWork' /\ WorkAns'
              BY <1>0, <2>2, WorkPop DEF TI, WNotifyRemote, SetWork
        <2> QED BY <1>4, <2>2, <2>3, <2>4, KeepT, RunqSame, Finish DEF WNotifyRemote, Hist, TI, AnsInv
  <1> QED BY <1>2, <1>3, <1>4 DEF WNotifyRemote

LEMMA WResolveHoldStep ==
  ASSUME TI, NEW v \in Vats, WResolveHold(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg T == HT(v) cs0 == HoldCells(cells, v, T.p)
             l == <<v, HoldRes(cells, T.p)>>
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ work[v] # <<>> /\ ChT(chan, N, n)
        /\ T.at \in 1..N /\ T.p \in 1..N /\ cells[T.p].k = "pending" /\ Unresolved(cells[T.at])
        BY TIFacts DEF WResolveHold, WPre, HT, TCell, Cell
  <1>1. OKFrom(cells, cs0, n) /\ HoldRes(cells, T.p) \in 0..Len(cs0) /\ Len(cs0) \in {N, N + 1}
        /\ cs0[T.at].k = cells[T.at].k
        BY <1>0, HoldOK
  <1>2. CT(cs0, n) /\ CellAns(cs0, n) /\ Len(cs0) \in Nat /\ T.at \in 1..Len(cs0)
        /\ cs0[T.at].k \in {"pending", "remote"} /\ l \in LisT(Len(cs0))
        BY <1>0, <1>1 DEF OKFrom, CT, Unresolved, LisT, OptVat
  <1>3. OKFrom(cs0, cells', n)
        /\ Len(cells') = IF NeedListen(cs0, T.at) THEN Len(cs0) + 1 ELSE Len(cs0)
        <2>1. cells' = AddLisCells(cs0, T.at, l)
              BY DEF WResolveHold
        <2> QED BY <2>1, <1>0, <1>2, AddLisOK
  <1>4. OKFrom(cells, cells', n)
        BY <1>1, <1>3, OKTrans
  <1>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>4, CellsOKStep DEF WResolveHold, Hist
  <1>6. TChan'
        <2>1. ChT(chan, Len(cs0) + 1, n)
              BY <1>0, <1>1, <1>2, ChMono
        <2>2. ChT(AddLisChan(cs0, chan, T.at), Len(cs0) + 1, n)
              BY <2>1, <1>0, <1>2, AddLisChanT
        <2>0. nmsg' = n /\ chan' = AddLisChan(cs0, chan, T.at)
              BY DEF WResolveHold, Hist
        <2>3. CASE NeedListen(cs0, T.at)
              <3>1. Len(cells') = Len(cs0) + 1
                    BY <2>3, <1>3
              <3> QED BY <3>1, <2>0, <2>2 DEF TChan, ChT
        <2>4. CASE ~NeedListen(cs0, T.at)
              <3>1. ChT(chan, Len(cells'), n)
                    BY <1>0, <1>5, ChMono DEF Grow, GrowFrom
              <3>2. chan' = chan
                    BY <2>4, <2>0 DEF AddLisChan
              <3> QED BY <3>1, <3>2, <2>0 DEF TChan, ChT
        <2> QED BY <2>3, <2>4
  <1>7. TWork' /\ WorkAns'
        BY <1>0, <1>5, WorkPop DEF TI, WResolveHold, SetWork
  <1> QED BY <1>5, <1>6, <1>7, KeepT, RunqSame, Finish DEF WResolveHold, Hist, TI, AnsInv

LEMMA DeliverConfirmStep ==
  ASSUME TI, NEW v \in Vats, DeliverConfirm(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) f == cells[it.res].for old == cells[f]
             l == <<old.lis[1], ImpPos(it.val)>>
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ runq[v] # <<>> /\ ChT(chan, N, n)
        /\ it.res \in 1..N /\ f \in 1..N /\ it.val \in 1..N /\ old.k = "flush"
        BY TIFacts DEF DeliverConfirm, DlvPre, HI, Cell
  <1>1. old \in CellT(N, n) /\ old.lis \in LisT(N) /\ old.tgt \in 0..N /\ cells[it.val] \in CellT(N, n)
        BY <1>0 DEF CT, CellT
  <1>2. ImpPos(it.val) \in 0..N /\ l \in LisT(N)
        <2>1. cells[it.val].nm \in TagT(N, n)
              BY <1>1 DEF CellT
        <2>2. ImpPos(it.val) \in 0..N
              BY <2>1, <1>0, ImpTagT DEF ImpPos
        <2> QED BY <2>2, <1>1 DEF LisT
  <1>3. FwdOf(old, it.val) \in CellT(N, n) /\ FwdOf(old, it.val).k = "fwd"
        /\ FwdOf(old, it.val).nm = old.nm /\ FwdOf(old, it.val).vat = old.vat /\ FwdOf(old, it.val).q = <<>>
        BY <1>0, <1>1, FwdOfT DEF FwdOf, Rec
  <1>4. OKFrom(cells, cells', n) /\ Len(cells') = N
        BY <1>0, <1>3, OKExc DEF DeliverConfirm, Range
  <1>5. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>4, CellsOKStep DEF DeliverConfirm, Hist
  <1>6. TRunq' /\ RunqAns'
        BY <1>0, <1>5, RunqTail DEF DeliverConfirm, TI, AnsInv, Rq0
  <1>7. CASE Rule = "pr277" /\ BypFor(v, old.tgt) # {}
        <2>1. (CHOOSE b \in BypFor(v, old.tgt) : TRUE) \in byp
              BY <1>7 DEF BypFor
        <2>2. (CHOOSE b \in BypFor(v, old.tgt) : TRUE).old \in CellT(N, n)
              BY <2>1 DEF TI, TypeOK, TByp, BypT
        <2>3. TChan'
              <3>1. nmsg' = n /\ l[2] \in 0..N
                    BY <1>2 DEF DeliverConfirm, Hist, LisT
              <3>2. ChT(HandOffChan(chan, v, l[1], l[2], (CHOOSE b \in BypFor(v, old.tgt) : TRUE).old), N, n)
                    BY <3>1, <1>0, <2>2, HandOffT
              <3> QED BY <3>1, <3>2, <1>4, <1>7 DEF DeliverConfirm, TChan, ChT
        <2>4. TWork' /\ WorkAns'
              BY <1>5, <1>7, WorkSame DEF DeliverConfirm, TI, AnsInv
        <2> QED BY <1>5, <1>6, <2>3, <2>4, KeepT, Finish DEF DeliverConfirm, Hist, TI, AnsInv
  <1>8. CASE ~(Rule = "pr277" /\ BypFor(v, old.tgt) # {})
        <2>1. TConf(l, old.tgt) \in TaskT(N, n) /\ TConf(l, old.tgt).t = "conf"
              BY <1>0, <1>1, <1>2, TConfT
        <2>0. nmsg' = n /\ work' = [work EXCEPT ![v] = <<TConf(l, old.tgt)>>]
              BY <1>8 DEF DeliverConfirm, Hist, HI
        <2>2. TWork' /\ WorkAns'
              <3>1. <<TConf(l, old.tgt)>> \in Seq(TaskT(Len(cells'), nmsg'))
                    /\ \A X \in Range(<<TConf(l, old.tgt)>>) : TaskAns(cells', nmsg', X)
                    BY <2>0, <2>1, <1>4, OneT DEF TaskAns
              <3> QED BY <3>1, <2>0, <1>5, WorkSet DEF TI, AnsInv
        <2>3. TChan'
              <3>1. nmsg' = n /\ chan' = chan
                    BY <1>8 DEF DeliverConfirm, Hist
              <3> QED BY <3>1, <1>0, <1>4 DEF TChan, ChT
        <2> QED BY <1>5, <1>6, <2>2, <2>3, KeepT, Finish DEF DeliverConfirm, Hist, TI, AnsInv
  <1> QED BY <1>7, <1>8

LEMMA DeliverFlushStep ==
  ASSUME TI, NEW v \in Vats, DeliverFlush(v) PROVE TI' /\ Grow
  <1> DEFINE N == Len(cells) n == nmsg it == HI(v) r == it.res f == cells[r].for fp == N + 1
             pr == [PendRec(v, <<"fp", v, r>>, {}) EXCEPT !.rs = fp + 1]
             rr == ResRec(v, <<"res", v, fp>>, fp)
             cs1 == Append(Append(cells, pr), rr)
             snd == TSend(it.from, MFulfill(it.confirm, VImp("import-object", fp + 1)))
  <1>0. CT(cells, n) /\ CellAns(cells, n) /\ N \in Nat /\ n \in Nat /\ runq[v] # <<>> /\ ChT(chan, N, n)
        /\ r \in 1..N /\ f \in 1..N /\ cells[f].k = "remote"
        BY TIFacts DEF DeliverFlush, DlvPre, HI, Cell
  <1>h. nmsg' = n
        BY DEF DeliverFlush, Hist
  <1>1. it \in ItemT(N, n) /\ it.from \in OptVat /\ it.confirm \in 0..N /\ cells[f] \in CellT(N, n)
        <2>1. it \in ItemT(N, n)
              BY <1>0, TailT DEF TI, TypeOK, TRunq, HI
        <2> QED BY <2>1, <1>0 DEF ItemT, ItemR, CT
  <1>2. <<"fp", v, r>> \in TagT(N + 2, n) /\ <<"res", v, fp>> \in TagT(N + 2, n) /\ fp \in 0..(N + 2)
        /\ fp + 1 \in 0..(N + 2) /\ N + 2 \in Nat /\ {} \in SUBSET LisT(N + 2) /\ r \in 0..(N + 2)
        BY <1>0 DEF TagT
  <1>3. pr \in CellT(N + 2, n) /\ pr.k = "pending" /\ pr.q = <<>>
        <2>1. PendRec(v, <<"fp", v, r>>, {}) \in CellT(N + 2, n) /\ PendRec(v, <<"fp", v, r>>, {}).k = "pending"
              /\ PendRec(v, <<"fp", v, r>>, {}).q = <<>>
              BY <1>0, <1>2, PendRecT
        <2>2. pr \in CellT(N + 2, n)
              BY <2>1, <1>2, <1>0, CellUpd2
        <2>3. pr.k = "pending" /\ pr.q = <<>>
              BY <2>1 DEF CellT
        <2> QED BY <2>2, <2>3
  <1>4. rr \in CellT(N + 2, n) /\ rr.k = "res" /\ rr.q = <<>>
        <2>1. rr \in CellT(N + 2, n) /\ rr.k = "res"
              BY <1>0, <1>2, ResRecT
        <2>2. rr.q = <<>>
              BY DEF ResRec, Rec
        <2> QED BY <2>1, <2>2
  <1>5. OKFrom(cells, cs1, n) /\ Len(cs1) = N + 2 /\ (\A c \in 1..N : cs1[c] = cells[c])
        BY <1>0, <1>3, <1>4, OKApp2
  <1>6. FwdOf(cells[f], fp) \in CellT(N + 2, n) /\ FwdOf(cells[f], fp).k = "fwd"
        /\ FwdOf(cells[f], fp).nm = cells[f].nm /\ FwdOf(cells[f], fp).vat = cells[f].vat
        /\ FwdOf(cells[f], fp).q = <<>>
        <2>1. CellT(N, n) \subseteq CellT(N + 2, n)
              BY <1>0, <1>2, Mono
        <2>2. cells[f] \in CellT(N + 2, n)
              BY <2>1, <1>1
        <2>3. FwdOf(cells[f], fp) \in CellT(N + 2, n) /\ FwdOf(cells[f], fp).k = "fwd"
              /\ FwdOf(cells[f], fp).nm = cells[f].nm /\ FwdOf(cells[f], fp).vat = cells[f].vat
              BY <2>2, <1>2, <1>0, FwdOfT
        <2>4. FwdOf(cells[f], fp).q = <<>>
              BY DEF FwdOf, Rec
        <2> QED BY <2>3, <2>4
  <1>7. cells' = [cs1 EXCEPT ![f] = FwdOf(cells[f], fp)]
        BY DEF DeliverFlush
  <1>8. OKFrom(cs1, cells', n) /\ Len(cells') = N + 2
        <2>1. CT(cs1, n) /\ CellAns(cs1, n) /\ f \in 1..Len(cs1) /\ cs1[f] = cells[f]
              BY <1>5, <1>0 DEF OKFrom
        <2>2. \A e \in Range(FwdOf(cells[f], fp).q) : AnsOKc(cs1, n, e.ans)
              BY <1>6 DEF Range
        <2> QED BY <2>1, <2>2, <1>5, <1>6, <1>7, <1>0, OKExc
  <1>9. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        <2>1. OKFrom(cells, cells', n)
              BY <1>5, <1>8, OKTrans
        <2> QED BY <2>1, <1>h, CellsOKStep
  <1>10. TRunq' /\ RunqAns'
        BY <1>0, <1>9, RunqTail DEF DeliverFlush, TI, AnsInv, Rq0
  <1>11. TWork' /\ WorkAns'
        <2>1. snd \in TaskT(N + 2, n) /\ snd.t = "send"
              <3>1. VImp("import-object", fp + 1) \in ValT(N + 2, n) /\ it.confirm \in 0..(N + 2)
                    <4>1. VImp("import-object", fp + 1) \in ValT(N + 2, n)
                          BY <1>2, <1>0, VImpT
                    <4> QED BY <4>1, <1>1, <1>0
              <3>2. MFulfill(it.confirm, VImp("import-object", fp + 1)) \in WireT(N + 2, n)
                    BY <3>1, <1>2, <1>0, MFulfillT
              <3> QED BY <3>2, <1>1, <1>2, <1>0, TSendT
        <2>2. MixOrNone(fp, <<>>, cells[f].ls) \in Seq(TaskT(N + 2, n))
              /\ \A X \in Range(MixOrNone(fp, <<>>, cells[f].ls)) : TaskAns(cells', nmsg', X)
              <3>1. cells[f].ls \in SUBSET LisT(N + 2) /\ <<>> \in Seq(QEntT(N + 2, n))
                    <4>1. LisT(N) \subseteq LisT(N + 2)
                          BY <1>0, <1>2, LisMono
                    <4> QED BY <4>1, <1>1 DEF CellT
              <3>2. TMix(fp, <<>>, cells[f].ls) \in TaskT(N + 2, n) /\ TMix(fp, <<>>, cells[f].ls).q = <<>>
                    /\ TMix(fp, <<>>, cells[f].ls).t = "mix"
                    BY <3>1, <1>2, <1>0, TMixT
              <3> QED BY <3>2, OneT DEF MixOrNone, TaskAns, Range
        <2>3. <<snd>> \in Seq(TaskT(N + 2, n)) /\ Range(<<snd>>) = {snd}
              BY <2>1, OneT
        <2>4. MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>> \in Seq(TaskT(N + 2, n))
              /\ \A X \in Range(MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>>) : TaskAns(cells', nmsg', X)
              <3>1. Range(MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>>) = Range(MixOrNone(fp, <<>>, cells[f].ls)) \cup {snd}
                    /\ MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>> \in Seq(TaskT(N + 2, n))
                    BY <2>2, <2>3, ConcatT
              <3> QED BY <3>1, <2>1, <2>2 DEF TaskAns
        <2>5. work' = [work EXCEPT ![v] = MixOrNone(fp, <<>>, cells[f].ls) \o <<snd>>]
              BY DEF DeliverFlush, HI
        <2> QED BY <2>4, <2>5, <1>8, <1>9, <1>h, WorkSet DEF TI, AnsInv
  <1>12. TByp'
        <2>0. byp \subseteq BypT(N + 2, n)
              BY <1>8, <1>9, <1>h, KeepT2
        <2>1. CASE Rule = "pr277"
              <3>1. \A fl \in OutFlushes(v) : fl \in 0..(N + 2) /\ cells[fl].lis[1] \in OptVat
                    BY <1>0 DEF OutFlushes, CT, CellT, LisT
              <3>2. [cells[f] EXCEPT !.ls = {}] \in CellT(N + 2, n) /\ f \in 0..(N + 2)
                    <4>1. CellT(N, n) \subseteq CellT(N + 2, n)
                          BY <1>0, <1>2, Mono
                    <4>2. cells[f] \in CellT(N + 2, n)
                          BY <4>1, <1>1
                    <4>3. f \in 0..(N + 2)
                          BY <1>0
                    <4> QED BY <4>2, <4>3, <1>2 DEF CellT
              <3>3. byp' = byp \cup {[v |-> v, f |-> f, fl |-> fl, holder |-> cells[fl].lis[1],
                                     old |-> [cells[f] EXCEPT !.ls = {}]] : fl \in OutFlushes(v)}
                    BY <2>1 DEF DeliverFlush, HI
              <3> QED BY <3>1, <3>2, <3>3, <2>0, <1>8, <1>h DEF TByp, BypT
        <2>2. CASE Rule # "pr277"
              BY <2>0, <2>2, <1>8, <1>h DEF DeliverFlush, TByp
        <2> QED BY <2>1, <2>2
  <1>13. TChan'
        <2>1. chan' = chan
              BY DEF DeliverFlush
        <2>2. N + 2 \in Nat /\ N <= N + 2
              BY <1>0
        <2>3. ChT(chan, N + 2, n)
              BY <2>2, <1>0, ChMono
        <2> QED BY <2>1, <2>3, <1>8, <1>h DEF TChan, ChT
  <1> QED BY <1>9, <1>10, <1>11, <1>12, <1>13, KeepT, Finish DEF DeliverFlush, Hist, TI, AnsInv

LEMMA TermStep ==
  ASSUME TI, Terminating \/ UNCHANGED vars PROVE TI' /\ Grow
  <1>1. UNCHANGED vars
        BY DEF Terminating
  <1>2. Grow /\ TNm' /\ TCells' /\ CellAns(cells', nmsg')
        BY <1>1, CellsSame DEF vars
  <1> QED BY <1>1, <1>2, KeepT, RunqSame, WorkSame, Finish DEF vars, TI, AnsInv, TypeOK, TWork, TRunq

(***************************************************************************)
(* The theorems of items 1 and 2.                                          *)
(***************************************************************************)
LEMMA StepTI == TI /\ [Next]_vars => TI' /\ Grow
  <1> SUFFICES ASSUME TI, [Next]_vars PROVE TI' /\ Grow
      OBVIOUS
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1, AppSendStep
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2, AppResolveStep
  <1>3. CASE \E v \in Vats : \E c \in 1..Len(cells) : Listen(v, c)
        BY <1>3, ListenStep
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        <2> PICK p \in Pairs : Receive(p[1], p[2])
            BY <1>4
        <2> p[1] \in Vats /\ p[2] \in Vats
            BY DEF Pairs
        <2> QED BY RecvDeliverStep, RecvFulfillStep, RecvListenStep, RecvDepositStep,
                   RecvWithdrawStep, RecvFlushStep DEF Receive
  <1>5. CASE \E v \in Vats : Deliver(v)
        BY <1>5, DeliverAppStep, DeliverResolvePendingStep, DeliverResolveRemoteStep,
           DeliverConfirmStep, DeliverDepositStep, DeliverWithdrawStep, DeliverFlushStep DEF Deliver
  <1>6. CASE \E v \in Vats : Work(v)
        BY <1>6, WRouteHopStep, WRouteObjStep, WRoutePendStep, WRouteRemoteStep, WMixRouteStep,
           WMixNotifyStep, WMixEndStep, WNotifyHopStep, WNotifyOwnStep, WNotifyObjStep,
           WNotifyPendStep, WNotifyRemoteStep, WResolveHopStep, WResolveFwdStep,
           WResolveHoldStep, WSendStep DEF Work
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7, TermStep
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

\* Item 1: the type invariant, with the object cells and the message ids
THEOREM TypeInvariant == Spec => []TI
  BY InitTI, StepTI, PTL DEF Spec

\* Item 2: cells only grow; names and vats are kept; kinds change only to
\* "fwd"; a resolved, object or resolver cell never changes (ORD-PROM-4).
THEOREM CellsGrow == Spec => [][Grow]_vars
  <1>1. TI /\ [Next]_vars => [Grow]_vars
        BY StepTI
  <1> QED BY <1>1, TypeInvariant, PTL DEF Spec

\* ORD-REF-4 and ORD-PROM-4, as stated in the old model
THEOREM FwdStable == Spec => [][\A c \in 1..Len(cells) : cells[c].k = "fwd" => cells'[c] = cells[c]]_vars
  <1>1. Grow => \A c \in 1..Len(cells) : cells[c].k = "fwd" => cells'[c] = cells[c]
        BY DEF Grow, GrowFrom
  <1> QED BY <1>1, CellsGrow, PTL
(***************************************************************************)
(* Delivery stamps (ported from ../../proofs/OrderingGenProofs.tla).       *)
(***************************************************************************)
StampsOK ==
  /\ clock \in Nat
  /\ dlv \in [MsgIds -> Nat]
  /\ \A m \in MsgIds : dlv[m] <= clock
  /\ \A m1, m2 \in MsgIds : (m1 # m2 /\ dlv[m1] # 0) => dlv[m1] # dlv[m2]

LEMMA StampsInit == Init => StampsOK
  BY DEF Init, StampsOK

LEMMA KeepDlv ==
  ASSUME [Next]_vars, ~\E v \in Vats : DeliverApp(v)
  PROVE  dlv' = dlv /\ clock' = clock
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve, Hist
  <1>3. CASE \E v \in Vats : \E c \in 1..Len(cells) : Listen(v, c)
        BY <1>3 DEF Listen, Hist
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        BY <1>4 DEF Receive, RecvDeliver, RecvFulfill, RecvListen, RecvDeposit,
                    RecvWithdraw, RecvFlush, Hist
  <1>5. CASE \E v \in Vats : Deliver(v)
        BY <1>5 DEF Deliver, DeliverResolvePending, DeliverResolveRemote,
                    DeliverConfirm, DeliverDeposit, DeliverWithdraw, DeliverFlush, Hist
  <1>6. CASE \E v \in Vats : Work(v)
        BY <1>6 DEF Work, WRouteHop, WRouteObj, WRoutePend, WRouteRemote,
                    WMixRoute, WMixNotify, WMixEnd, WNotifyHop, WNotifyOwn,
                    WNotifyObj, WNotifyPend, WNotifyRemote, WResolveHop,
                    WResolveFwd, WResolveHold, WSend, Hist
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7 DEF Terminating, vars
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

LEMMA StampsStep == StampsOK /\ [Next]_vars => StampsOK'
  <1> SUFFICES ASSUME StampsOK, [Next]_vars PROVE StampsOK'
      OBVIOUS
  <1>1. CASE \E v \in Vats : DeliverApp(v)
        <2> PICK v \in Vats : DeliverApp(v)
            BY <1>1
        <2> DEFINE x == Head(runq[v]).msg
        <2>1. dlv' = [dlv EXCEPT ![x] = clock + 1] /\ clock' = clock + 1
              BY DEF DeliverApp, HI
        <2> QED BY <2>1 DEF StampsOK
  <1>2. CASE ~\E v \in Vats : DeliverApp(v)
        BY <1>2, KeepDlv DEF StampsOK
  <1> QED BY <1>1, <1>2

THEOREM StampsInvariant == Spec => []StampsOK
  BY StampsInit, StampsStep, PTL DEF Spec
=============================================================================
