--------------------------- MODULE OrderingGenV2 ---------------------------
(***************************************************************************)
(* The general ordering model of ../OrderingGen.tla, refactored for the    *)
(* prover (research spike, phase 2).  The rules, the free application,     *)
(* one hop per step and the constant Rule are those of ../OrderingGen.tla. *)
(* What changed, and why (see ../README.md, "Phase 2"):                    *)
(*                                                                         *)
(*   1. Cells are numbered.  `cells` is a sequence; a cell id is an index  *)
(*      1..Len(cells), and a new cell is appended.  So a new id is always  *)
(*      fresh ("the counter only grows") and no step can overwrite a cell  *)
(*      by creating one.                                                   *)
(*   2. Every cell record has the same fields (Rec), every wire message,   *)
(*      run-queue item and task too, so typing is set membership.          *)
(*   3. The old structured id of a cell is kept as an immutable field `nm` *)
(*      (with the nested ids replaced by numbers).  Only two lookups by    *)
(*      name remain in the rules, and they go through a function `tbl`:    *)
(*      the import table (<<"imp", v, u, pos>>) and the answer table       *)
(*      (<<"ans", v, u, pos>>).  A cell's resolver is the field `rs`.      *)
(*   4. Constants: the objects and the initial presences are given as      *)
(*      sequences (ObjSeq, PresSeq) so that the initial cells have         *)
(*      numbers.  Objs and Holds are derived.                              *)
(*   5. A receipt whose value names a cell that does not exist (an answer  *)
(*      not yet made, an export position out of range) is not enabled,    *)
(*      where the old model took it and then could not route it (a stuck  *)
(*      work stack).  NoStuck shows that neither happens in the runs.      *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Vats,     \* a set of vat names
          ObjSeq,   \* the objects, as a sequence without repetition
          Home,     \* [Objs -> Vats]
          PresSeq,  \* the initial presences <<v, o>> (Home[o] # v), without repetition
          MaxMsgs,  \* bound on the number of application messages
          Rule      \* "none", "pr277" or "replace"

NO   == Len(ObjSeq)
NP   == Len(PresSeq)
Objs == {ObjSeq[i] : i \in 1..NO}
NoVat == "-"

ASSUME ConstOK ==
  /\ MaxMsgs \in Nat
  /\ Rule \in {"none", "pr277", "replace"}
  /\ NoVat \notin Vats
  /\ ObjSeq \in Seq(STRING)
  /\ \A i, j \in 1..NO : ObjSeq[i] = ObjSeq[j] => i = j
  /\ Home \in [Objs -> Vats]
  /\ PresSeq \in Seq(Vats \X Objs)
  /\ \A i, j \in 1..NP : PresSeq[i] = PresSeq[j] => i = j
  /\ \A i \in 1..NP : Home[PresSeq[i][2]] # PresSeq[i][1]

None    == <<"none">>          \* no answer position
Pos(m, h) == <<"m", m, h>>
MsgIds  == 1..MaxMsgs
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
Flushing == Rule # "none"
ObjNum(o) == CHOOSE i \in 1..NO : ObjSeq[i] = o
Holds == [v \in Vats |-> {PresSeq[i][2] : i \in {j \in 1..NP : PresSeq[j][1] = v}}]

VARIABLES
  chan,        \* [Pairs -> Seq(Wire)]   sessions, FIFO
  runq,        \* [Vats -> Seq(Item)]    run queues
  cells,       \* Seq(Cell)              every reference as one vat holds it
  work,        \* [Vats -> Seq(Task)]    the rest of the vat's current step
  refs,        \* [Vats -> SUBSET Nat]   references the application can name
  pend,        \* [Vats -> SUBSET Nat]   answers the application must resolve
  deposits,    \* [Vats -> SUBSET (GiftId \X Nat)]
  withdrawals, \* [Vats -> SUBSET (GiftId \X Nat)]
  byp,         \* PR #277 forwarding records (empty unless Rule = "pr277")
  tbl,         \* import and answer tables: name -> cell
  nmsg,        \* number of messages sent so far
  sent,        \* [MsgIds -> [from, ref, fw]] history
  dlv,         \* [MsgIds -> Nat] history: delivery stamp, 0 = not yet
  dobj,        \* [MsgIds -> Objs \cup {NoVat}] history: object delivered to
  clock        \* number of deliveries so far

vars == <<chan, runq, cells, work, refs, pend, deposits, withdrawals, byp, tbl,
          nmsg, sent, dlv, dobj, clock>>

(***************************************************************************)
(* Values.  All records of one kind have the same fields.                  *)
(***************************************************************************)
NoD     == [t |-> "none", pos |-> 0]          \* no descriptor
NoLis   == <<NoVat, 0>>
NoGift  == <<"g", 0>>
ExD(x)  == [t |-> "export", pos |-> x]
AnsD(n) == [t |-> "answer", pos |-> n]

\* cells
Rec(k, v, nm) ==
  [k |-> k, vat |-> v, nm |-> nm, q |-> <<>>, ls |-> {}, peer |-> NoVat, to |-> NoD,
   isProm |-> FALSE, listened |-> FALSE, nxt |-> 0, for |-> 0, lis |-> NoLis,
   tgt |-> 0, rs |-> 0]
ObjRec(o)          == Rec("obj", Home[o], <<"obj", o>>)
PendRec(v, nm, L)  == [Rec("pending", v, nm) EXCEPT !.ls = L]
ResRec(v, nm, c)   == [Rec("res", v, nm) EXCEPT !.for = c]
RemRec(v, nm, w, d, p, l) ==
  [Rec("remote", v, nm) EXCEPT !.peer = w, !.to = d, !.isProm = p, !.listened = l]
FlRec(v, nm, l, e) == [Rec("flush", v, nm) EXCEPT !.lis = l, !.tgt = e]
\* a cell resolved to c: its kind, vat, name and resolver stay
FwdOf(ce, c)       == [Rec("fwd", ce.vat, ce.nm) EXCEPT !.nxt = c, !.rs = ce.rs]

\* wire messages
NoVal == [t |-> "none", pos |-> 0, gift |-> NoGift, exporter |-> NoVat]
VImp(t, x)   == [NoVal EXCEPT !.t = t, !.pos = x]
VDesc(d)     == [NoVal EXCEPT !.t = d.t, !.pos = d.pos]
VGive(g, w)  == [NoVal EXCEPT !.t = "give", !.gift = g, !.exporter = w]
W0 == [op |-> "none", to |-> NoD, msg |-> 0, ans |-> None, rm |-> 0, res |-> 0,
       val |-> NoVal, gift |-> NoGift, confirm |-> 0]
MDeliver(d, m, a, rm) == [W0 EXCEPT !.op = "deliver", !.to = d, !.msg = m, !.ans = a, !.rm = rm]
MListen(d, rm)        == [W0 EXCEPT !.op = "listen", !.to = d, !.rm = rm]
MFulfill(r, x)        == [W0 EXCEPT !.op = "fulfill", !.res = r, !.val = x]
MDeposit(g, x)        == [W0 EXCEPT !.op = "deposit", !.gift = g, !.val = x]
MWithdraw(g, rm)      == [W0 EXCEPT !.op = "withdraw", !.gift = g, !.rm = rm]
MFlush(r, cf)         == [W0 EXCEPT !.op = "flush", !.res = r, !.confirm = cf]

\* run-queue items
I0 == [k |-> "none", obj |-> 0, msg |-> 0, ans |-> 0, res |-> 0, val |-> 0,
       gift |-> NoGift, cell |-> 0, confirm |-> 0, from |-> NoVat]
IApp(o, m, a)        == [I0 EXCEPT !.k = "app", !.obj = o, !.msg = m, !.ans = a]
IResolve(r, x)       == [I0 EXCEPT !.k = "resolve", !.res = r, !.val = x]
IDeposit(g, c)       == [I0 EXCEPT !.k = "deposit", !.gift = g, !.cell = c]
IWithdraw(g, a)      == [I0 EXCEPT !.k = "withdraw", !.gift = g, !.ans = a]
IFlush(r, cf, u)     == [I0 EXCEPT !.k = "flush", !.res = r, !.confirm = cf, !.from = u]

\* tasks of a work stack
T0 == [t |-> "none", c |-> 0, m |-> 0, a |-> 0, ask |-> FALSE, src |-> NoVat,
       q |-> <<>>, ls |-> {}, l |-> NoLis, p |-> 0, at |-> 0, to |-> NoVat, M |-> W0]
TRoute(c, m, a, ask, src) ==
  [T0 EXCEPT !.t = "route", !.c = c, !.m = m, !.a = a, !.ask = ask, !.src = src]
TMix(c, q, ls)    == [T0 EXCEPT !.t = "mix", !.c = c, !.q = q, !.ls = ls]
TNotify(l, c)     == [T0 EXCEPT !.t = "notify", !.l = l, !.c = c]
TConf(l, c)       == [T0 EXCEPT !.t = "conf", !.l = l, !.c = c]
TResolve(p, c)    == [T0 EXCEPT !.t = "resolve", !.p = p, !.c = c, !.at = c]
TSend(w, M)       == [T0 EXCEPT !.t = "send", !.to = w, !.M = M]
MixOrNone(c, q, ls) == IF q = <<>> /\ ls = {} THEN <<>> ELSE <<TMix(c, q, ls)>>
QE(m, a) == [msg |-> m, ans |-> a]     \* an entry of a pending cell's queue

Snd(ch, u, v, M) == [ch EXCEPT ![<<u, v>>] = Append(@, M)]
Ins(f, k, x) == [y \in DOMAIN f \cup {k} |-> IF y = k THEN x ELSE f[y]]
Cell(c) == c \in 1..Len(cells)

Unresolved(ce) == ce.k = "pending" \/ (ce.k = "remote" /\ ce.isProm)

ImpKey(v, u, x) == <<"imp", v, u, x>>
AnsKey(v, u, x) == <<"ans", v, u, x>>
QC(v, m) == <<"q", v, Pos(m, 0)>>          \* the name of v's question for m

\* the answer position carried by a pending answer cell (an "ans" or a "q")
PosOf(cs, a) == IF cs[a].nm[1] = "ans" THEN cs[a].nm[4] ELSE cs[a].nm[3]
NextPos(cs, a) == Pos(PosOf(cs, a)[2], PosOf(cs, a)[3] + 1)

\* ORD-SEND-3, ORD-REF-6, ORD-RES-5: a new question (cell Len(cs) + 1) of v
\* toward w, with its resolver (cell Len(cs) + 2) if rm
Question(cs, v, nm, w, pos, rm) ==
  LET n  == Len(cs) + 1
      qc == [RemRec(v, nm, w, AnsD(pos), TRUE, rm) EXCEPT !.rs = IF rm THEN n + 1 ELSE 0]
  IN IF rm THEN Append(Append(cs, qc), ResRec(v, <<"res", v, n>>, n))
     ELSE Append(cs, qc)
QRm(cs, rm) == IF rm THEN Len(cs) + 2 ELSE 0

\* ORD-LSN-3: add listener l to e's listeners, listening on e if needed
NeedListen(cs, e) == cs[e].k = "remote" /\ ~cs[e].listened
AddLisCells(cs, e, l) ==
  LET cs1 == [cs EXCEPT ![e].ls = @ \cup {l}]
  IN IF NeedListen(cs, e)
     THEN Append([cs1 EXCEPT ![e].listened = TRUE, ![e].rs = Len(cs) + 1],
                 ResRec(cs[e].vat, <<"res", cs[e].vat, e>>, e))
     ELSE cs1
AddLisChan(cs, ch, e) ==
  IF NeedListen(cs, e)
  THEN Snd(ch, cs[e].vat, cs[e].peer, MListen(cs[e].to, Len(cs) + 1))
  ELSE ch

\* ORD-RES-5: decoding a value x at v received from u
IsImpT(x) == x.t \in {"import-object", "import-promise"}
DecOK(tb, cs, v, u, x) ==
  CASE IsImpT(x)          -> TRUE
    [] x.t = "export"     -> x.pos \in 1..Len(cs)
    [] x.t = "answer"     -> AnsKey(v, u, x.pos) \in DOMAIN tb
    [] x.t = "give"       -> TRUE
    [] OTHER              -> FALSE
DecCell(tb, cs, v, u, x) ==
  CASE IsImpT(x) -> IF ImpKey(v, u, x.pos) \in DOMAIN tb THEN tb[ImpKey(v, u, x.pos)]
                    ELSE Len(cs) + 1
    [] x.t = "export" -> x.pos
    [] x.t = "answer" -> tb[AnsKey(v, u, x.pos)]
    [] OTHER          -> Len(cs) + 1
RmChoices(x) == IF x.t = "give" THEN BOOLEAN ELSE {FALSE}
DecCells(tb, cs, v, u, x, rm) ==
  CASE IsImpT(x) ->
         IF ImpKey(v, u, x.pos) \in DOMAIN tb THEN cs
         ELSE Append(cs, RemRec(v, ImpKey(v, u, x.pos), u, ExD(x.pos),
                                x.t = "import-promise", FALSE))
    [] x.t = "give" -> Question(cs, v, <<"q", v, x.gift>>, x.exporter, x.gift, rm)
    [] OTHER -> cs
DecTbl(tb, cs, v, u, x) ==
  IF IsImpT(x) /\ ImpKey(v, u, x.pos) \notin DOMAIN tb
  THEN Ins(tb, ImpKey(v, u, x.pos), Len(cs) + 1) ELSE tb
DecChan(cs, ch, v, u, x, rm) ==
  IF x.t = "give" THEN Snd(ch, v, x.exporter, MWithdraw(x.gift, QRm(cs, rm))) ELSE ch

\* ORD-RES-1..4: fulfilling listener <<u, r>> of v
Fulfill(ch, v, u, r, x) == Snd(ch, v, u, MFulfill(r, x))
HandOffChan(ch, v, u, r, ce) ==
  IF ce.peer = u
  THEN Fulfill(ch, v, u, r, VDesc(ce.to))
  ELSE Fulfill(Snd(ch, v, ce.peer, MDeposit(<<"g", r>>, VDesc(ce.to))),
               v, u, r, VGive(<<"g", r>>, ce.peer))

\* ORD-FL-1: the Shortener v sends op:flush to <<u, r>>, committed to e;
\* the flush record is cell Len(cs) + 1, its resolver Len(cs) + 2
FlushCells(cs, v, u, r, e) ==
  LET n == Len(cs) + 1 IN
  Append(Append(cs, [FlRec(v, <<"fl", v, u, r>>, <<u, r>>, e) EXCEPT !.rs = n + 1]),
         ResRec(v, <<"res", v, n>>, n))
FlushChan(cs, ch, v, u, r) == Snd(ch, v, u, MFlush(r, Len(cs) + 2))

Target(tb, v, u, d)  == IF d.t = "export" THEN d.pos ELSE tb[AnsKey(v, u, d.pos)]
TExists(tb, cs, v, u, d) ==
  IF d.t = "export" THEN d.pos \in 1..Len(cs) ELSE AnsKey(v, u, d.pos) \in DOMAIN tb

(***************************************************************************)
(* Init.                                                                   *)
(***************************************************************************)
InitCell(i) ==
  IF i <= NO THEN ObjRec(ObjSeq[i])
  ELSE LET v == PresSeq[i - NO][1]
           o == PresSeq[i - NO][2]
       IN RemRec(v, ImpKey(v, Home[o], ObjNum(o)), Home[o], ExD(ObjNum(o)), FALSE, FALSE)
InitTbl == [k \in {InitCell(i).nm : i \in (NO + 1)..(NO + NP)} |->
              CHOOSE i \in (NO + 1)..(NO + NP) : InitCell(i).nm = k]
InitRefs(v) == {i \in 1..NO : Home[ObjSeq[i]] = v} \cup {i \in (NO + 1)..(NO + NP) : PresSeq[i - NO][1] = v}

Init ==
  /\ chan  = [p \in Pairs |-> <<>>]
  /\ runq  = [v \in Vats |-> <<>>]
  /\ cells = [i \in 1..(NO + NP) |-> InitCell(i)]
  /\ work  = [v \in Vats |-> <<>>]
  /\ refs  = [v \in Vats |-> InitRefs(v)]
  /\ pend  = [v \in Vats |-> {}]
  /\ deposits = [v \in Vats |-> {}]
  /\ withdrawals = [v \in Vats |-> {}]
  /\ byp   = {}
  /\ tbl   = InitTbl
  /\ nmsg  = 0
  /\ sent  = [m \in MsgIds |-> [from |-> NoVat, ref |-> 0, fw |-> FALSE]]
  /\ dlv   = [m \in MsgIds |-> 0]
  /\ dobj  = [m \in MsgIds |-> NoVat]
  /\ clock = 0

Idle(v) == work[v] = <<>>
Hist == <<nmsg, sent, dlv, dobj, clock>>

(***************************************************************************)
(* The application (ORD-SEND-1 generalised).                               *)
(***************************************************************************)
AppSend(v, r, ask) ==
  /\ Idle(v) /\ nmsg < MaxMsgs /\ r \in refs[v] /\ Cell(r)
  /\ nmsg' = nmsg + 1
  /\ sent' = [sent EXCEPT ![nmsg + 1] = [from |-> v, ref |-> r, fw |-> cells[r].k = "fwd"]]
  /\ work' = [work EXCEPT ![v] = <<TRoute(r, nmsg + 1, 0, ask, NoVat)>>]
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, dlv, dobj, clock>>

AppResolve(v, a, r) ==
  /\ Idle(v) /\ a \in pend[v] /\ r \in refs[v]
  /\ pend' = [pend EXCEPT ![v] = @ \ {a}]
  /\ work' = [work EXCEPT ![v] = <<TResolve(a, r)>>]
  /\ UNCHANGED <<chan, runq, cells, refs, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-LSN-1
Listen(v, c) ==
  /\ Idle(v) /\ Cell(c) /\ cells[c].vat = v
  /\ cells[c].k = "remote" /\ cells[c].isProm /\ ~cells[c].listened
  /\ cells' = Append([cells EXCEPT ![c].listened = TRUE, ![c].rs = Len(cells) + 1],
                     ResRec(v, <<"res", v, c>>, c))
  /\ chan' = Snd(chan, v, cells[c].peer, MListen(cells[c].to, Len(cells) + 1))
  /\ UNCHANGED <<runq, work, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

(***************************************************************************)
(* Receipt (ORD-RECV-*, ORD-LSN-2, ORD-FL-2).                              *)
(***************************************************************************)
RecvPre(u, v, op) ==
  /\ <<u, v>> \in Pairs /\ Idle(v) /\ chan[<<u, v>>] # <<>>
  /\ Head(chan[<<u, v>>]).op = op
Ch0(u, v) == [chan EXCEPT ![<<u, v>>] = Tail(@)]
HM(u, v)  == Head(chan[<<u, v>>])

RecvDeliver(u, v) ==
  /\ RecvPre(u, v, "deliver")
  /\ LET M == HM(u, v) IN
     /\ TExists(tbl, cells, v, u, M.to)
     /\ LET t == Target(tbl, v, u, M.to) IN
        IF M.ans = None
        THEN /\ work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, 0, FALSE, u)>>]
             /\ UNCHANGED <<cells, tbl>>
        ELSE /\ cells' = Append(cells, PendRec(v, AnsKey(v, u, M.ans),
                                               IF M.rm # 0 THEN {<<u, M.rm>>} ELSE {}))
             /\ tbl' = Ins(tbl, AnsKey(v, u, M.ans), Len(cells) + 1)
             /\ work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, Len(cells) + 1, FALSE, u)>>]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

RecvFulfill(u, v) ==
  /\ RecvPre(u, v, "fulfill")
  /\ LET M == HM(u, v) IN
     /\ DecOK(tbl, cells, v, u, M.val)
     /\ \E rm \in RmChoices(M.val) :
          /\ cells' = DecCells(tbl, cells, v, u, M.val, rm)
          /\ tbl'   = DecTbl(tbl, cells, v, u, M.val)
          /\ chan'  = DecChan(cells, Ch0(u, v), v, u, M.val, rm)
          /\ runq'  = [runq EXCEPT ![v] = Append(@, IResolve(M.res, DecCell(tbl, cells, v, u, M.val)))]
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvListen(u, v) ==
  /\ RecvPre(u, v, "listen")
  /\ LET M == HM(u, v)
         l == <<u, M.rm>>
     IN /\ TExists(tbl, cells, v, u, M.to)
        /\ LET t == Target(tbl, v, u, M.to) IN
           \/ /\ cells[t].k = "fwd"
              /\ work' = [work EXCEPT ![v] = <<TNotify(l, t)>>]
              /\ chan' = Ch0(u, v)
              /\ UNCHANGED cells
           \/ /\ cells[t].k \in {"pending", "remote"}
              /\ cells' = AddLisCells(cells, t, l)
              /\ chan' = AddLisChan(cells, Ch0(u, v), t)
              /\ UNCHANGED work
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

RecvDeposit(u, v) ==
  /\ RecvPre(u, v, "deposit")
  /\ LET M == HM(u, v) IN
     /\ DecOK(tbl, cells, v, u, M.val)
     /\ cells' = DecCells(tbl, cells, v, u, M.val, FALSE)
     /\ tbl'   = DecTbl(tbl, cells, v, u, M.val)
     /\ runq'  = [runq EXCEPT ![v] = Append(@, IDeposit(M.gift, DecCell(tbl, cells, v, u, M.val)))]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvWithdraw(u, v) ==
  /\ RecvPre(u, v, "withdraw")
  /\ LET M == HM(u, v) IN
     /\ cells' = Append(cells, PendRec(v, AnsKey(v, u, M.gift),
                                       IF M.rm # 0 THEN {<<u, M.rm>>} ELSE {}))
     /\ tbl'   = Ins(tbl, AnsKey(v, u, M.gift), Len(cells) + 1)
     /\ runq'  = [runq EXCEPT ![v] = Append(@, IWithdraw(M.gift, Len(cells) + 1))]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvFlush(u, v) ==
  /\ RecvPre(u, v, "flush")
  /\ LET M == HM(u, v) IN
       runq' = [runq EXCEPT ![v] = Append(@, IFlush(M.res, M.confirm, u))]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<cells, work, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

(***************************************************************************)
(* Turns (ORD-DLV-*, ORD-GIFT-*, ORD-FL-3, ORD-FL-4).                      *)
(***************************************************************************)
DlvPre(v, k) == Idle(v) /\ runq[v] # <<>> /\ Head(runq[v]).k = k
HI(v) == Head(runq[v])
Rq0(v) == [runq EXCEPT ![v] = Tail(@)]

DeliverApp(v) ==
  /\ DlvPre(v, "app")
  /\ LET it == HI(v) IN
       /\ Cell(it.obj)
       /\ clock' = clock + 1
       /\ dlv'  = [dlv EXCEPT ![it.msg] = clock + 1]
       /\ dobj' = [dobj EXCEPT ![it.msg] = cells[it.obj].nm[2]]
       /\ pend' = IF it.ans = 0 THEN pend ELSE [pend EXCEPT ![v] = @ \cup {it.ans}]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, work, refs, deposits, withdrawals, byp, tbl, nmsg, sent>>

\* ORD-DLV-2 for a pending cell: ORD-PROM-1 or ORD-PROM-5
DeliverResolvePending(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it == HI(v) f == cells[it.res].for IN
       /\ Cell(it.res) /\ Cell(f)
       /\ cells[f].k = "pending"
       /\ work' = [work EXCEPT ![v] = <<TResolve(f, it.val)>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-DLV-2 for a remote cell: ORD-PROM-3 (shortening)
DeliverResolveRemote(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it == HI(v) f == cells[it.res].for IN
       /\ Cell(it.res) /\ Cell(f)
       /\ cells[f].k = "remote"
       /\ cells' = [cells EXCEPT ![f] = FwdOf(cells[f], it.val)]
       /\ work' = [work EXCEPT ![v] = MixOrNone(it.val, <<>>, cells[f].ls)]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-FL-4: the Shortener's confirmation turn
BypFor(v, f) == {b \in byp : b.v = v /\ b.f = f}
\* the position an import cell names at its peer (here: the Holder's resolver
\* for its new promise).  The old model reads it.val[4] whatever it.val is;
\* the value is always an import (TLC invariant ConfImp), and reading it only
\* from an import's name keeps the rule typed (see ../README.md, Phase 2).
ImpPos(c) == IF cells[c].nm[1] = "imp" THEN cells[c].nm[4] ELSE 0
DeliverConfirm(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it  == HI(v)
         f   == cells[it.res].for
         old == cells[f]
         l   == <<old.lis[1], ImpPos(it.val)>>
     IN /\ Cell(it.res) /\ Cell(f) /\ Cell(it.val)
        /\ old.k = "flush"
        /\ cells' = [cells EXCEPT ![f] = FwdOf(old, it.val)]
        /\ IF Rule = "pr277" /\ BypFor(v, old.tgt) # {}
           THEN /\ chan' = HandOffChan(chan, v, l[1], l[2], (CHOOSE b \in BypFor(v, old.tgt) : TRUE).old)
                /\ UNCHANGED work
           ELSE /\ work' = [work EXCEPT ![v] = <<TConf(l, old.tgt)>>]
                /\ UNCHANGED chan
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<refs, pend, deposits, withdrawals, byp, tbl, Hist>>

DeliverDeposit(v) ==
  /\ DlvPre(v, "deposit")
  /\ LET it == HI(v)
         W  == {w \in withdrawals[v] : w[1] = it.gift}
     IN /\ deposits' = [deposits EXCEPT ![v] = @ \cup {<<it.gift, it.cell>>}]
        /\ work' = IF W = {} THEN work
                   ELSE [work EXCEPT ![v] = <<TResolve((CHOOSE w \in W : TRUE)[2], it.cell)>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, withdrawals, byp, tbl, Hist>>

DeliverWithdraw(v) ==
  /\ DlvPre(v, "withdraw")
  /\ LET it == HI(v)
         D  == {d \in deposits[v] : d[1] = it.gift}
     IN /\ withdrawals' = [withdrawals EXCEPT ![v] = @ \cup {<<it.gift, it.ans>>}]
        /\ work' = IF D = {} THEN work
                   ELSE [work EXCEPT ![v] = <<TResolve(it.ans, (CHOOSE d \in D : TRUE)[2])>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, byp, tbl, Hist>>

\* ORD-FL-3: the Holder's flush turn.  The new promise fp is cell
\* Len(cells) + 1, its resolver Len(cells) + 2.
OutFlushes(v) == {fl \in 1..Len(cells) : cells[fl].k = "flush" /\ cells[fl].vat = v}
DeliverFlush(v) ==
  /\ DlvPre(v, "flush")
  /\ LET it == HI(v)
         r  == it.res
         f  == cells[r].for
         fp == Len(cells) + 1
     IN /\ Cell(r) /\ Cell(f)
        /\ cells[f].k = "remote"
        /\ cells' = [Append(Append(cells, [PendRec(v, <<"fp", v, r>>, {}) EXCEPT !.rs = fp + 1]),
                            ResRec(v, <<"res", v, fp>>, fp))
                       EXCEPT ![f] = FwdOf(cells[f], fp)]
        /\ byp' = IF Rule = "pr277"
                  THEN byp \cup {[v |-> v, f |-> f, fl |-> fl, holder |-> cells[fl].lis[1],
                                  old |-> [cells[f] EXCEPT !.ls = {}]] : fl \in OutFlushes(v)}
                  ELSE byp
        /\ work' = [work EXCEPT ![v] =
                      MixOrNone(fp, <<>>, cells[f].ls)
                      \o <<TSend(it.from, MFulfill(it.confirm, VImp("import-object", fp + 1)))>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, refs, pend, deposits, withdrawals, tbl, Hist>>

(***************************************************************************)
(* Work steps: busy v runs one hop of the head task of its work stack.     *)
(***************************************************************************)
WPre(v, t) == work[v] # <<>> /\ Head(work[v]).t = t
TCell(v) == IF Head(work[v]).t = "resolve" THEN Head(work[v]).at ELSE Head(work[v]).c
HT(v)   == Head(work[v])
Rest(v) == Tail(work[v])
SetWork(v, s) == work' = [work EXCEPT ![v] = s]

ActiveByp(v, T) ==
  {b \in byp : b.v = v /\ b.f = T.c /\ b.holder = T.src /\ cells[b.fl].k = "flush"}

\* ORD-REF-3, one hop through a resolved promise
WRouteHop(v) ==
  /\ WPre(v, "route")
  /\ Cell(TCell(v))
  /\ cells[HT(v).c].k = "fwd"
  /\ ActiveByp(v, HT(v)) = {}
  /\ SetWork(v, <<[HT(v) EXCEPT !.c = cells[HT(v).c].nxt]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-REF-3 / ORD-SEND-3 at an object
WRouteObj(v) ==
  /\ WPre(v, "route")
  /\ Cell(TCell(v))
  /\ LET T == HT(v) n == Len(cells) + 1 IN
       /\ cells[T.c].k = "obj"
       /\ IF T.ask
          THEN /\ cells' = Append(cells, PendRec(v, QC(v, T.m), {}))
               /\ refs' = [refs EXCEPT ![v] = @ \cup {n}]
               /\ runq' = [runq EXCEPT ![v] = Append(@, IApp(T.c, T.m, n))]
          ELSE /\ runq' = [runq EXCEPT ![v] = Append(@, IApp(T.c, T.m, T.a))]
               /\ UNCHANGED <<cells, refs>>
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-REF-3 / ORD-SEND-3 at a pending promise
WRoutePend(v) ==
  /\ WPre(v, "route")
  /\ Cell(TCell(v))
  /\ LET T == HT(v) n == Len(cells) + 1 IN
       /\ cells[T.c].k = "pending"
       /\ IF T.ask
          THEN /\ cells' = [Append(cells, PendRec(v, QC(v, T.m), {}))
                              EXCEPT ![T.c].q = Append(@, QE(T.m, n))]
               /\ refs' = [refs EXCEPT ![v] = @ \cup {n}]
          ELSE /\ cells' = [cells EXCEPT ![T.c].q = Append(@, QE(T.m, T.a))]
               /\ UNCHANGED refs
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, runq, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-REF-3 / ORD-SEND-3 / ORD-REF-6 at a remote reference (or, under
\* PR #277, at a diverted cell still forwarded for the Holder)
WRouteRemote(v) ==
  /\ WPre(v, "route")
  /\ Cell(TCell(v))
  /\ LET T  == HT(v)
         B  == ActiveByp(v, T)
         ce == IF B # {} THEN (CHOOSE b \in B : TRUE).old ELSE cells[T.c]
         n  == Len(cells) + 1
     IN /\ cells[T.c].k = "remote" \/ B # {}
        /\ IF T.ask
           THEN \E rm \in BOOLEAN :
                  /\ cells' = Question(cells, v, QC(v, T.m), ce.peer, Pos(T.m, 0), rm)
                  /\ refs' = [refs EXCEPT ![v] = @ \cup {n}]
                  /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, Pos(T.m, 0), QRm(cells, rm)))
                  /\ SetWork(v, Rest(v))
           ELSE IF T.a = 0
           THEN /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, None, 0))
                /\ SetWork(v, Rest(v))
                /\ UNCHANGED <<cells, refs>>
           ELSE LET np == NextPos(cells, T.a) IN
                \E rm \in BOOLEAN :
                  /\ cells' = Question(cells, v, <<"fq", v, np>>, ce.peer, np, rm)
                  /\ chan' = Snd(chan, v, ce.peer, MDeliver(ce.to, T.m, np, QRm(cells, rm)))
                  /\ SetWork(v, <<TResolve(T.a, n)>> \o Rest(v))
                  /\ UNCHANGED refs
  /\ UNCHANGED <<runq, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-PROM-1/2: route the queue in order, notify the listeners in any order
WMixRoute(v) ==
  /\ WPre(v, "mix")
  /\ LET T == HT(v) IN
       /\ T.q # <<>>
       /\ SetWork(v, <<TRoute(T.c, Head(T.q).msg, Head(T.q).ans, FALSE, NoVat),
                      [T EXCEPT !.q = Tail(@)]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

WMixNotify(v) ==
  /\ WPre(v, "mix")
  /\ LET T == HT(v) IN
       \E l \in T.ls :
         SetWork(v, <<TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

WMixEnd(v) ==
  /\ WPre(v, "mix")
  /\ HT(v).q = <<>> /\ HT(v).ls = {}
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* Notification (ORD-RES-*, ORD-FL-1, ORD-FL-4): one hop
NPre(v) == work[v] # <<>> /\ HT(v).t \in {"notify", "conf"}

WNotifyHop(v) ==
  /\ NPre(v)
  /\ Cell(TCell(v))
  /\ cells[HT(v).c].k = "fwd"
  /\ SetWork(v, <<[HT(v) EXCEPT !.c = cells[HT(v).c].nxt]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-RES-6
WNotifyOwn(v) ==
  /\ NPre(v)
  /\ Cell(TCell(v))
  /\ LET T == HT(v) IN
       /\ cells[T.c].k # "fwd" /\ T.l[1] = v
       /\ runq' = [runq EXCEPT ![v] = Append(@, IResolve(T.l[2], T.c))]
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-RES-1
WNotifyObj(v) ==
  /\ NPre(v)
  /\ Cell(TCell(v))
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "obj" /\ T.l[1] # v
       /\ chan' = Fulfill(chan, v, T.l[1], T.l[2], VImp("import-object", T.c))
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-RES-2, a promise of v's own: import-promise, or defer
WNotifyPend(v) ==
  /\ NPre(v)
  /\ Cell(TCell(v))
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "pending" /\ T.l[1] # v
       /\ \/ /\ chan' = Fulfill(chan, v, T.l[1], T.l[2], VImp("import-promise", T.c))
             /\ UNCHANGED cells
          \/ /\ T.t = "notify"
             /\ cells' = [cells EXCEPT ![T.c].ls = @ \cup {T.l}]
             /\ UNCHANGED chan
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-RES-2/3/4 and ORD-FL-1 at a remote reference
WNotifyRemote(v) ==
  /\ NPre(v)
  /\ Cell(TCell(v))
  /\ LET T  == HT(v)
         ce == cells[T.c]
         u  == T.l[1]
         r  == T.l[2]
     IN /\ ce.k = "remote" /\ u # v
        /\ \/ /\ T.t = "conf" \/ ~Flushing
              /\ chan' = HandOffChan(chan, v, u, r, ce)
              /\ UNCHANGED cells
           \/ /\ T.t = "notify" /\ Flushing
              /\ cells' = FlushCells(cells, v, u, r, T.c)
              /\ chan' = FlushChan(cells, chan, v, u, r)
           \/ /\ T.t = "notify" /\ ce.isProm
              /\ cells' = AddLisCells(cells, T.c, T.l)
              /\ chan' = AddLisChan(cells, chan, T.c)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* ORD-PROM-1 / ORD-PROM-5: resolving pending p to c, after walking to End(c)
WResolveHop(v) ==
  /\ WPre(v, "resolve")
  /\ Cell(TCell(v))
  /\ cells[HT(v).at].k = "fwd"
  /\ SetWork(v, <<[HT(v) EXCEPT !.at = cells[HT(v).at].nxt]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

WResolveFwd(v) ==
  /\ WPre(v, "resolve")
  /\ Cell(TCell(v))
  /\ LET T == HT(v) IN
       /\ cells[T.at].k # "fwd" /\ Cell(T.p) /\ cells[T.p].k = "pending"
       /\ cells' = [cells EXCEPT ![T.p] = FwdOf(cells[T.p], T.c)]
       /\ SetWork(v, MixOrNone(T.c, cells[T.p].q, cells[T.p].ls) \o Rest(v))
  /\ UNCHANGED <<chan, runq, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

\* hold: v's resolver for p (made now if p has none) listens on End(c)
HoldCells(cs, v, p) ==
  IF cs[p].rs # 0 THEN cs
  ELSE Append([cs EXCEPT ![p].rs = Len(cs) + 1], ResRec(v, <<"res", v, p>>, p))
HoldRes(cs, p) == IF cs[p].rs # 0 THEN cs[p].rs ELSE Len(cs) + 1
WResolveHold(v) ==
  /\ WPre(v, "resolve")
  /\ Cell(TCell(v))
  /\ LET T   == HT(v)
         cs0 == HoldCells(cells, v, T.p)
     IN /\ cells[T.at].k # "fwd" /\ Cell(T.p) /\ cells[T.p].k = "pending"
        /\ Unresolved(cells[T.at])
        /\ cells' = AddLisCells(cs0, T.at, <<v, HoldRes(cells, T.p)>>)
        /\ chan' = AddLisChan(cs0, chan, T.at)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

WSend(v) ==
  /\ WPre(v, "send")
  /\ chan' = Snd(chan, v, HT(v).to, HT(v).M)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, cells, refs, pend, deposits, withdrawals, byp, tbl, Hist>>

(***************************************************************************)
(* Next and Spec.                                                          *)
(***************************************************************************)
Receive(u, v) == \/ RecvDeliver(u, v) \/ RecvFulfill(u, v) \/ RecvListen(u, v)
                 \/ RecvDeposit(u, v) \/ RecvWithdraw(u, v) \/ RecvFlush(u, v)

Deliver(v) == \/ DeliverApp(v) \/ DeliverResolvePending(v) \/ DeliverResolveRemote(v)
              \/ DeliverConfirm(v) \/ DeliverDeposit(v) \/ DeliverWithdraw(v)
              \/ DeliverFlush(v)

Work(v) == \/ WRouteHop(v) \/ WRouteObj(v) \/ WRoutePend(v) \/ WRouteRemote(v)
           \/ WMixRoute(v) \/ WMixNotify(v) \/ WMixEnd(v)
           \/ WNotifyHop(v) \/ WNotifyOwn(v) \/ WNotifyObj(v) \/ WNotifyPend(v)
           \/ WNotifyRemote(v)
           \/ WResolveHop(v) \/ WResolveFwd(v) \/ WResolveHold(v)
           \/ WSend(v)

Done == /\ \A p \in Pairs : chan[p] = <<>>
        /\ \A v \in Vats : runq[v] = <<>> /\ work[v] = <<>>

Terminating == Done /\ UNCHANGED vars

Next == \/ \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        \/ \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        \/ \E v \in Vats : \E c \in 1..Len(cells) : Listen(v, c)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E v \in Vats : Work(v)
        \/ Terminating

Spec == Init /\ [][Next]_vars

=============================================================================
