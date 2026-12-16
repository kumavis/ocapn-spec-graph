---------------------------- MODULE OrderingGen ----------------------------
(***************************************************************************)
(* A general model of CapTP message ordering (research spike).             *)
(*                                                                         *)
(* It follows the rules of the `ordering` node (spec/nodes/ordering.md)    *)
(* with three changes of form:                                             *)
(*   1. The application is not a fixed workload.  Any vat may, whenever it *)
(*      is idle, send a message (with or without an answer) on any         *)
(*      reference its application holds, and resolve any answer it has     *)
(*      been delivered to any reference it holds.  Only the total number   *)
(*      of messages is bounded (MaxMsgs).                                  *)
(*   2. No RECURSIVE operator.  A step that the node's model does through  *)
(*      a whole chain (End, Route, the routings and notifications of a     *)
(*      resolution) is split into one-hop steps on a per-vat work stack.   *)
(*      While its stack is not empty a vat takes no other step, so the     *)
(*      split steps run back to back for that vat: this is the node's      *)
(*      atomic step (ORD-VAT-2) with other vats' steps interleaved, which  *)
(*      cannot observe the vat's cells.                                    *)
(*   3. The concurrent-shortening rule is a constant Rule:                 *)
(*        "none"    no op:flush (the pinned draft, Flush = FALSE)          *)
(*        "pr277"   PR #277's paragraph: forward the Holder's messages to  *)
(*                  the second Shortener until the confirmation, and pass  *)
(*                  the committed target                                   *)
(*        "replace" the node's rule (ORD-FL-5): confirm at once, forward   *)
(*                  nothing after the confirmation, pass End of the target *)
(*                                                                         *)
(* Message ids are 1..MaxMsgs, allocated in send order.  Answer positions  *)
(* are <<"m", m, h>>: h counts how often m was forwarded with an answer    *)
(* (ORD-REF-6), so that no position is used twice on a session.            *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Vats,     \* a finite set of vat names (strings)
          Objs,     \* a finite set of object names (strings)
          Home,     \* [Objs -> Vats]
          Holds,    \* [Vats -> SUBSET Objs]: initial presences
          MaxMsgs,  \* bound on the number of application messages
          Rule      \* "none", "pr277" or "replace"

\* What the model assumes of its constants (each is a fact about the
\* constants' types, with no broader case to run; see README "Restrictions").
ASSUME ConstOK == /\ MaxMsgs \in Nat
                  /\ Rule \in {"none", "pr277", "replace"}
                  /\ Home \in [Objs -> Vats]
                  /\ Holds \in [Vats -> SUBSET Objs]

None    == <<"none">>
NoVat   == "-"
Obj(o)  == <<"obj", o>>
Pos(m, h) == <<"m", m, h>>
MsgIds  == 1..MaxMsgs
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
Flushing == Rule # "none"

VARIABLES
  chan,        \* [Pairs -> Seq(Wire)]   sessions, FIFO
  runq,        \* [Vats -> Seq(Item)]    run queues
  cells,       \* CellId -> CellRec      every reference as one vat holds it
  work,        \* [Vats -> Seq(Task)]    the rest of the vat's current step
  refs,        \* [Vats -> SUBSET CellId] references the application can name
  pend,        \* [Vats -> SUBSET CellId] answers the application must resolve
  deposits,    \* [Vats -> SUBSET (GiftId \X CellId)]
  withdrawals, \* [Vats -> SUBSET (GiftId \X CellId)]
  byp,         \* PR #277 forwarding records (empty unless Rule = "pr277")
  nmsg,        \* number of messages sent so far
  sent,        \* [MsgIds -> [from, ref, fw]] history: who sent m, on which cell,
               \*   and whether that cell was already resolved (fwd) then
  dlv,         \* [MsgIds -> Nat]          history: delivery stamp, 0 = not yet
  dobj,        \* [MsgIds -> Objs \cup {NoVat}] history: object delivered to
  clock        \* number of deliveries so far

vars == <<chan, runq, cells, work, refs, pend, deposits, withdrawals, byp,
          nmsg, sent, dlv, dobj, clock>>

(***************************************************************************)
(* Values.                                                                 *)
(***************************************************************************)
AddCell(cs, c, r) == [x \in DOMAIN cs \cup {c} |-> IF x = c THEN r ELSE cs[x]]
Snd(ch, u, v, M)  == [ch EXCEPT ![<<u, v>>] = Append(@, M)]

PendRec(v, L)  == [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> L]
ResRec(v, c)   == [k |-> "res", vat |-> v, for |-> c]
FwdRec(v, c)   == [k |-> "fwd", vat |-> v, to |-> c]
RemRec(v, w, d, p, l) ==
  [k |-> "remote", vat |-> v, peer |-> w, to |-> d, isProm |-> p,
   listened |-> l, ls |-> {}]
ExD(x)  == [t |-> "export", pos |-> x]
AnsD(n) == [t |-> "answer", pos |-> n]

Unresolved(ce) == ce.k = "pending" \/ (ce.k = "remote" /\ ce.isProm)

\* the answer position carried by a pending answer cell a (an "ans" or a "q")
PosOf(a)   == IF a[1] = "ans" THEN a[4] ELSE a[3]
NextPos(a) == Pos(PosOf(a)[2], PosOf(a)[3] + 1)

\* ORD-SEND-3, ORD-REF-6, ORD-RES-5: a question q of v toward w
Question(cs, v, q, w, pos, rm) ==
  LET cs1 == AddCell(cs, q, RemRec(v, w, AnsD(pos), TRUE, rm # None))
  IN IF rm = None THEN cs1 ELSE AddCell(cs1, rm, ResRec(v, q))

\* ORD-LSN-3: add listener l to e's listeners, listening on e if needed
NeedListen(cs, e) == cs[e].k = "remote" /\ ~cs[e].listened
LisId(cs, e) == <<"res", cs[e].vat, e>>
AddLisCells(cs, e, l) ==
  LET cs1 == [cs EXCEPT ![e].ls = @ \cup {l}]
  IN IF NeedListen(cs, e)
     THEN [AddCell(cs1, LisId(cs, e), ResRec(cs[e].vat, e)) EXCEPT ![e].listened = TRUE]
     ELSE cs1
AddLisChan(cs, ch, e) ==
  IF NeedListen(cs, e)
  THEN Snd(ch, cs[e].vat, cs[e].peer,
           [op |-> "listen", to |-> cs[e].to, rm |-> LisId(cs, e)])
  ELSE ch

\* ORD-RES-5: decoding a value x at v received from u
DecCell(v, u, x) ==
  CASE x.t \in {"import-object", "import-promise"} -> <<"imp", v, u, x.pos>>
    [] x.t = "export" -> x.pos
    [] x.t = "answer" -> <<"ans", v, u, x.pos>>
    [] x.t = "give"   -> <<"q", v, x.gift>>
RmChoices(v, x) ==
  IF x.t = "give" THEN {None, <<"res", v, <<"q", v, x.gift>>>>} ELSE {None}
DecCells(cs, v, u, x, rm) ==
  CASE x.t \in {"import-object", "import-promise"} ->
         IF DecCell(v, u, x) \in DOMAIN cs THEN cs
         ELSE AddCell(cs, DecCell(v, u, x),
                      RemRec(v, u, ExD(x.pos), x.t = "import-promise", FALSE))
    [] x.t = "give" -> Question(cs, v, DecCell(v, u, x), x.exporter, x.gift, rm)
    [] OTHER -> cs
DecChan(ch, v, u, x, rm) ==
  IF x.t = "give"
  THEN Snd(ch, v, x.exporter, [op |-> "withdraw", gift |-> x.gift, rm |-> rm])
  ELSE ch

\* ORD-RES-1..4: fulfilling listener <<u, r>> of v
Fulfill(ch, v, u, r, x) == Snd(ch, v, u, [op |-> "fulfill", to |-> r, val |-> x])
HandOffChan(ch, v, u, r, ce) ==
  IF ce.peer = u
  THEN Fulfill(ch, v, u, r, [t |-> ce.to.t, pos |-> ce.to.pos])
  ELSE Fulfill(Snd(ch, v, ce.peer,
                   [op |-> "deposit", gift |-> <<"g", r>>,
                    val |-> [t |-> ce.to.t, pos |-> ce.to.pos]]),
               v, u, r, [t |-> "give", gift |-> <<"g", r>>, exporter |-> ce.peer])

\* ORD-FL-1: the Shortener v sends op:flush to <<u, r>>, committed to e
FlId(v, u, r) == <<"fl", v, u, r>>
FlushCells(cs, v, u, r, e) ==
  AddCell(AddCell(cs, FlId(v, u, r),
                  [k |-> "flush", vat |-> v, lis |-> <<u, r>>, tgt |-> e]),
          <<"res", v, FlId(v, u, r)>>, ResRec(v, FlId(v, u, r)))
FlushChan(ch, v, u, r) ==
  Snd(ch, v, u, [op |-> "flush", to |-> r, confirm |-> <<"res", v, FlId(v, u, r)>>])

\* Tasks of a work stack
TRoute(c, m, a, ask, src) ==
  [t |-> "route", c |-> c, m |-> m, a |-> a, ask |-> ask, src |-> src]
TMix(c, q, ls)    == [t |-> "mix", c |-> c, q |-> q, ls |-> ls]
TNotify(l, c)     == [t |-> "notify", l |-> l, c |-> c]
TConf(l, c)       == [t |-> "conf", l |-> l, c |-> c]
TResolve(p, c)    == [t |-> "resolve", p |-> p, c |-> c, at |-> c]
TSend(w, M)       == [t |-> "send", to |-> w, M |-> M]
MixOrNone(c, q, ls) == IF q = <<>> /\ ls = {} THEN <<>> ELSE <<TMix(c, q, ls)>>

Target(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

(***************************************************************************)
(* Init.                                                                   *)
(***************************************************************************)
Pres(v, o) == <<"imp", v, Home[o], Obj(o)>>
InitRefs(v) == {Obj(o) : o \in {x \in Objs : Home[x] = v}}
               \cup {Pres(v, o) : o \in {x \in Holds[v] : Home[x] # v}}
InitCells == {Obj(o) : o \in Objs}
             \cup UNION {{Pres(v, o) : o \in {x \in Holds[v] : Home[x] # v}} : v \in Vats}

Init ==
  /\ chan  = [p \in Pairs |-> <<>>]
  /\ runq  = [v \in Vats |-> <<>>]
  /\ cells = [c \in InitCells |->
                IF c[1] = "obj" THEN [k |-> "obj", vat |-> Home[c[2]]]
                ELSE RemRec(c[2], c[3], ExD(c[4]), FALSE, FALSE)]
  /\ work  = [v \in Vats |-> <<>>]
  /\ refs  = [v \in Vats |-> InitRefs(v)]
  /\ pend  = [v \in Vats |-> {}]
  /\ deposits = [v \in Vats |-> {}]
  /\ withdrawals = [v \in Vats |-> {}]
  /\ byp   = {}
  /\ nmsg  = 0
  /\ sent  = [m \in MsgIds |-> [from |-> NoVat, ref |-> None, fw |-> FALSE]]
  /\ dlv   = [m \in MsgIds |-> 0]
  /\ dobj  = [m \in MsgIds |-> NoVat]
  /\ clock = 0

Idle(v) == work[v] = <<>>
Hist == <<nmsg, sent, dlv, dobj, clock>>

(***************************************************************************)
(* The application (ORD-SEND-1 generalised).                               *)
(***************************************************************************)
AppSend(v, r, ask) ==
  /\ Idle(v) /\ nmsg < MaxMsgs /\ r \in refs[v]
  /\ nmsg' = nmsg + 1
  /\ sent' = [sent EXCEPT ![nmsg + 1] = [from |-> v, ref |-> r, fw |-> cells[r].k = "fwd"]]
  /\ work' = [work EXCEPT ![v] = <<TRoute(r, nmsg + 1, None, ask, NoVat)>>]
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, dlv, dobj, clock>>

\* ORD-DLV-1 generalised: the object's answer is resolved by the
\* application of its vat at any later time, to any reference it holds.
AppResolve(v, a, r) ==
  /\ Idle(v) /\ a \in pend[v] /\ r \in refs[v]
  /\ pend' = [pend EXCEPT ![v] = @ \ {a}]
  /\ work' = [work EXCEPT ![v] = <<TResolve(a, r)>>]
  /\ UNCHANGED <<chan, runq, cells, refs, deposits, withdrawals, byp, Hist>>

\* ORD-LSN-1
Listen(v, c) ==
  /\ Idle(v) /\ c \in DOMAIN cells /\ cells[c].vat = v
  /\ cells[c].k = "remote" /\ cells[c].isProm /\ ~cells[c].listened
  /\ cells' = [AddCell(cells, <<"res", v, c>>, ResRec(v, c)) EXCEPT ![c].listened = TRUE]
  /\ chan' = Snd(chan, v, cells[c].peer,
                 [op |-> "listen", to |-> cells[c].to, rm |-> <<"res", v, c>>])
  /\ UNCHANGED <<runq, work, refs, pend, deposits, withdrawals, byp, Hist>>

(***************************************************************************)
(* Receipt (ORD-RECV-*, ORD-LSN-2, ORD-FL-2): idle v takes the head of     *)
(* the session from u.                                                     *)
(***************************************************************************)
RecvPre(u, v, op) ==
  /\ <<u, v>> \in Pairs /\ Idle(v) /\ chan[<<u, v>>] # <<>>
  /\ Head(chan[<<u, v>>]).op = op
Ch0(u, v) == [chan EXCEPT ![<<u, v>>] = Tail(@)]
HM(u, v)  == Head(chan[<<u, v>>])

RecvDeliver(u, v) ==
  /\ RecvPre(u, v, "deliver")
  /\ LET M == HM(u, v)
         t == Target(v, u, M.to)
         a == <<"ans", v, u, M.ans>>
     IN IF M.ans = None
        THEN /\ work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, None, FALSE, u)>>]
             /\ UNCHANGED cells
        ELSE /\ cells' = AddCell(cells, a, PendRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {}))
             /\ work' = [work EXCEPT ![v] = <<TRoute(t, M.msg, a, FALSE, u)>>]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

RecvFulfill(u, v) ==
  /\ RecvPre(u, v, "fulfill")
  /\ LET M == HM(u, v) IN
     \E rm \in RmChoices(v, M.val) :
       /\ cells' = DecCells(cells, v, u, M.val, rm)
       /\ chan' = DecChan(Ch0(u, v), v, u, M.val, rm)
       /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "resolve", res |-> M.to,
                                                  val |-> DecCell(v, u, M.val)])]
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvListen(u, v) ==
  /\ RecvPre(u, v, "listen")
  /\ LET M == HM(u, v)
         t == Target(v, u, M.to)
         l == <<u, M.rm>>
     IN /\ t \in DOMAIN cells
        /\ \/ /\ cells[t].k = "fwd"
              /\ work' = [work EXCEPT ![v] = <<TNotify(l, t)>>]
              /\ chan' = Ch0(u, v)
              /\ UNCHANGED cells
           \/ /\ cells[t].k \in {"pending", "remote"}
              /\ cells' = AddLisCells(cells, t, l)
              /\ chan' = AddLisChan(cells, Ch0(u, v), t)
              /\ UNCHANGED work
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

RecvDeposit(u, v) ==
  /\ RecvPre(u, v, "deposit")
  /\ LET M == HM(u, v) IN
       /\ cells' = DecCells(cells, v, u, M.val, None)
       /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "deposit", gift |-> M.gift,
                                                  cell |-> DecCell(v, u, M.val)])]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvWithdraw(u, v) ==
  /\ RecvPre(u, v, "withdraw")
  /\ LET M == HM(u, v)
         a == <<"ans", v, u, M.gift>>
     IN /\ cells' = AddCell(cells, a, PendRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {}))
        /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "withdraw", gift |-> M.gift, ans |-> a])]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<work, refs, pend, deposits, withdrawals, byp, Hist>>

RecvFlush(u, v) ==
  /\ RecvPre(u, v, "flush")
  /\ LET M == HM(u, v) IN
       runq' = [runq EXCEPT ![v] = Append(@, [k |-> "flush", res |-> M.to,
                                               confirm |-> M.confirm, from |-> u])]
  /\ chan' = Ch0(u, v)
  /\ UNCHANGED <<cells, work, refs, pend, deposits, withdrawals, byp, Hist>>

(***************************************************************************)
(* Turns (ORD-DLV-*, ORD-GIFT-*, ORD-FL-3, ORD-FL-4): idle v runs the head *)
(* of its run queue.                                                       *)
(***************************************************************************)
DlvPre(v, k) == Idle(v) /\ runq[v] # <<>> /\ Head(runq[v]).k = k
HI(v) == Head(runq[v])
Rq0(v) == [runq EXCEPT ![v] = Tail(@)]

DeliverApp(v) ==
  /\ DlvPre(v, "app")
  /\ LET it == HI(v) IN
       /\ clock' = clock + 1
       /\ dlv'  = [dlv EXCEPT ![it.msg] = clock + 1]
       /\ dobj' = [dobj EXCEPT ![it.msg] = it.obj[2]]
       /\ pend' = IF it.ans = None THEN pend ELSE [pend EXCEPT ![v] = @ \cup {it.ans}]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, work, refs, deposits, withdrawals, byp, nmsg, sent>>

\* ORD-DLV-2 for a pending cell: ORD-PROM-1 or ORD-PROM-5
DeliverResolvePending(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it == HI(v) f == cells[it.res].for IN
       /\ it.res \in DOMAIN cells /\ f \in DOMAIN cells
       /\ cells[f].k = "pending"
       /\ work' = [work EXCEPT ![v] = <<TResolve(f, it.val)>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-DLV-2 for a remote cell: ORD-PROM-3 (shortening)
DeliverResolveRemote(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it == HI(v) f == cells[it.res].for IN
       /\ it.res \in DOMAIN cells /\ f \in DOMAIN cells
       /\ cells[f].k = "remote"
       /\ cells' = [cells EXCEPT ![f] = FwdRec(v, it.val)]
       /\ work' = [work EXCEPT ![v] = MixOrNone(it.val, <<>>, cells[f].ls)]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-FL-4: the Shortener's confirmation turn
BypFor(v, f) == {b \in byp : b.v = v /\ b.f = f}
DeliverConfirm(v) ==
  /\ DlvPre(v, "resolve")
  /\ LET it  == HI(v)
         f   == cells[it.res].for
         old == cells[f]
         l   == <<old.lis[1], it.val[4]>>
     IN /\ it.res \in DOMAIN cells /\ f \in DOMAIN cells
        /\ old.k = "flush"
        /\ cells' = [cells EXCEPT ![f] = FwdRec(v, it.val)]
        /\ IF Rule = "pr277" /\ BypFor(v, old.tgt) # {}
           THEN /\ chan' = HandOffChan(chan, v, l[1], l[2], (CHOOSE b \in BypFor(v, old.tgt) : TRUE).old)
                /\ UNCHANGED work
           ELSE /\ work' = [work EXCEPT ![v] = <<TConf(l, old.tgt)>>]
                /\ UNCHANGED chan
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<refs, pend, deposits, withdrawals, byp, Hist>>

DeliverDeposit(v) ==
  /\ DlvPre(v, "deposit")
  /\ LET it == HI(v)
         W  == {w \in withdrawals[v] : w[1] = it.gift}
     IN /\ deposits' = [deposits EXCEPT ![v] = @ \cup {<<it.gift, it.cell>>}]
        /\ work' = IF W = {} THEN work
                   ELSE [work EXCEPT ![v] = <<TResolve((CHOOSE w \in W : TRUE)[2], it.cell)>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, withdrawals, byp, Hist>>

DeliverWithdraw(v) ==
  /\ DlvPre(v, "withdraw")
  /\ LET it == HI(v)
         D  == {d \in deposits[v] : d[1] = it.gift}
     IN /\ withdrawals' = [withdrawals EXCEPT ![v] = @ \cup {<<it.gift, it.ans>>}]
        /\ work' = IF D = {} THEN work
                   ELSE [work EXCEPT ![v] = <<TResolve(it.ans, (CHOOSE d \in D : TRUE)[2])>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, byp, Hist>>

\* ORD-FL-3: the Holder's flush turn
OutFlushes(v) == {fl \in DOMAIN cells : fl[1] = "fl" /\ fl[2] = v /\ cells[fl].k = "flush"}
DeliverFlush(v) ==
  /\ DlvPre(v, "flush")
  /\ LET it == HI(v)
         r  == it.res
         f  == cells[r].for
         fp == <<"fp", v, r>>
         r2 == <<"res", v, fp>>
     IN /\ r \in DOMAIN cells /\ f \in DOMAIN cells
        /\ cells[f].k = "remote"
        /\ cells' = [AddCell(AddCell(cells, fp, PendRec(v, {})), r2, ResRec(v, fp))
                       EXCEPT ![f] = FwdRec(v, fp)]
        /\ byp' = IF Rule = "pr277"
                  THEN byp \cup {[v |-> v, f |-> f, fl |-> fl, holder |-> cells[fl].lis[1],
                                  old |-> [cells[f] EXCEPT !.ls = {}]] : fl \in OutFlushes(v)}
                  ELSE byp
        /\ work' = [work EXCEPT ![v] =
                      MixOrNone(fp, <<>>, cells[f].ls)
                      \o <<TSend(it.from, [op |-> "fulfill", to |-> it.confirm,
                                           val |-> [t |-> "import-object", pos |-> r2]])>>]
  /\ runq' = Rq0(v)
  /\ UNCHANGED <<chan, refs, pend, deposits, withdrawals, Hist>>

(***************************************************************************)
(* Work steps: busy v runs one hop of the head task of its work stack.     *)
(***************************************************************************)
WPre(v, t) == work[v] # <<>> /\ Head(work[v]).t = t
\* the cell a route, notify or conf task is at, or a resolve task has walked to
TCell(v) == IF Head(work[v]).t = "resolve" THEN Head(work[v]).at ELSE Head(work[v]).c
HT(v)   == Head(work[v])
Rest(v) == Tail(work[v])
SetWork(v, s) == work' = [work EXCEPT ![v] = s]

\* PR #277: messages from the Holder still forwarded to the second Shortener
ActiveByp(v, T) ==
  {b \in byp : b.v = v /\ b.f = T.c /\ b.holder = T.src /\ cells[b.fl].k = "flush"}

\* ORD-REF-3, one hop through a resolved promise
WRouteHop(v) ==
  /\ WPre(v, "route")
  /\ TCell(v) \in DOMAIN cells
  /\ cells[HT(v).c].k = "fwd"
  /\ ActiveByp(v, HT(v)) = {}
  /\ SetWork(v, <<[HT(v) EXCEPT !.c = cells[HT(v).c].to]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

QC(v, m) == <<"q", v, Pos(m, 0)>>

\* ORD-REF-3 / ORD-SEND-3 at an object
WRouteObj(v) ==
  /\ WPre(v, "route")
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "obj"
       /\ IF T.ask
          THEN /\ cells' = AddCell(cells, QC(v, T.m), PendRec(v, {}))
               /\ refs' = [refs EXCEPT ![v] = @ \cup {QC(v, T.m)}]
               /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "app", obj |-> T.c, msg |-> T.m, ans |-> QC(v, T.m)])]
          ELSE /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "app", obj |-> T.c, msg |-> T.m, ans |-> T.a])]
               /\ UNCHANGED <<cells, refs>>
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, pend, deposits, withdrawals, byp, Hist>>

\* ORD-REF-3 / ORD-SEND-3 at a pending promise
WRoutePend(v) ==
  /\ WPre(v, "route")
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "pending"
       /\ IF T.ask
          THEN /\ cells' = [AddCell(cells, QC(v, T.m), PendRec(v, {}))
                              EXCEPT ![T.c].q = Append(@, [msg |-> T.m, ans |-> QC(v, T.m)])]
               /\ refs' = [refs EXCEPT ![v] = @ \cup {QC(v, T.m)}]
          ELSE /\ cells' = [cells EXCEPT ![T.c].q = Append(@, [msg |-> T.m, ans |-> T.a])]
               /\ UNCHANGED refs
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, runq, pend, deposits, withdrawals, byp, Hist>>

\* ORD-REF-3 / ORD-SEND-3 / ORD-REF-6 at a remote reference (or, under
\* PR #277, at a diverted cell still forwarded for the Holder)
WRouteRemote(v) ==
  /\ WPre(v, "route")
  /\ TCell(v) \in DOMAIN cells
  /\ LET T  == HT(v)
         B  == ActiveByp(v, T)
         ce == IF B # {} THEN (CHOOSE b \in B : TRUE).old ELSE cells[T.c]
     IN /\ cells[T.c].k = "remote" \/ B # {}
        /\ IF T.ask
           THEN \E rm \in {None, <<"res", v, QC(v, T.m)>>} :
                  /\ cells' = Question(cells, v, QC(v, T.m), ce.peer, Pos(T.m, 0), rm)
                  /\ refs' = [refs EXCEPT ![v] = @ \cup {QC(v, T.m)}]
                  /\ chan' = Snd(chan, v, ce.peer, [op |-> "deliver", to |-> ce.to, msg |-> T.m,
                                                    ans |-> Pos(T.m, 0), rm |-> rm])
                  /\ SetWork(v, Rest(v))
           ELSE IF T.a = None
           THEN /\ chan' = Snd(chan, v, ce.peer, [op |-> "deliver", to |-> ce.to, msg |-> T.m,
                                                  ans |-> None, rm |-> None])
                /\ SetWork(v, Rest(v))
                /\ UNCHANGED <<cells, refs>>
           ELSE LET np == NextPos(T.a)
                    fq == <<"fq", v, np>>
                IN \E rm \in {None, <<"res", v, fq>>} :
                     /\ cells' = Question(cells, v, fq, ce.peer, np, rm)
                     /\ chan' = Snd(chan, v, ce.peer, [op |-> "deliver", to |-> ce.to, msg |-> T.m,
                                                       ans |-> np, rm |-> rm])
                     /\ SetWork(v, <<TResolve(T.a, fq)>> \o Rest(v))
                     /\ UNCHANGED refs
  /\ UNCHANGED <<runq, pend, deposits, withdrawals, byp, Hist>>

\* ORD-PROM-1/2: route the queue in order, notify the listeners in any order
WMixRoute(v) ==
  /\ WPre(v, "mix")
  /\ LET T == HT(v) IN
       /\ T.q # <<>>
       /\ SetWork(v, <<TRoute(T.c, Head(T.q).msg, Head(T.q).ans, FALSE, NoVat),
                      [T EXCEPT !.q = Tail(@)]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

WMixNotify(v) ==
  /\ WPre(v, "mix")
  /\ LET T == HT(v) IN
       \E l \in T.ls :
         SetWork(v, <<TNotify(l, T.c), [T EXCEPT !.ls = @ \ {l}]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

WMixEnd(v) ==
  /\ WPre(v, "mix")
  /\ HT(v).q = <<>> /\ HT(v).ls = {}
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

\* Notification (ORD-RES-*, ORD-FL-1, ORD-FL-4): one hop
NPre(v) == work[v] # <<>> /\ HT(v).t \in {"notify", "conf"}

WNotifyHop(v) ==
  /\ NPre(v)
  /\ TCell(v) \in DOMAIN cells
  /\ cells[HT(v).c].k = "fwd"
  /\ SetWork(v, <<[HT(v) EXCEPT !.c = cells[HT(v).c].to]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-RES-6
WNotifyOwn(v) ==
  /\ NPre(v)
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.c].k # "fwd" /\ T.l[1] = v
       /\ runq' = [runq EXCEPT ![v] = Append(@, [k |-> "resolve", res |-> T.l[2], val |-> T.c])]
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<chan, cells, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-RES-1
WNotifyObj(v) ==
  /\ NPre(v)
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "obj" /\ T.l[1] # v
       /\ chan' = Fulfill(chan, v, T.l[1], T.l[2], [t |-> "import-object", pos |-> T.c])
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-RES-2, a promise of v's own: import-promise, or defer
WNotifyPend(v) ==
  /\ NPre(v)
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.c].k = "pending" /\ T.l[1] # v
       /\ \/ /\ chan' = Fulfill(chan, v, T.l[1], T.l[2], [t |-> "import-promise", pos |-> T.c])
             /\ UNCHANGED cells
          \/ /\ T.t = "notify"
             /\ cells' = [cells EXCEPT ![T.c].ls = @ \cup {T.l}]
             /\ UNCHANGED chan
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-RES-2/3/4 and ORD-FL-1 at a remote reference
WNotifyRemote(v) ==
  /\ NPre(v)
  /\ TCell(v) \in DOMAIN cells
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
              /\ chan' = FlushChan(chan, v, u, r)
           \/ /\ T.t = "notify" /\ ce.isProm
              /\ cells' = AddLisCells(cells, T.c, T.l)
              /\ chan' = AddLisChan(cells, chan, T.c)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

\* ORD-PROM-1 / ORD-PROM-5: resolving pending p to c, after walking to End(c)
WResolveHop(v) ==
  /\ WPre(v, "resolve")
  /\ TCell(v) \in DOMAIN cells
  /\ cells[HT(v).at].k = "fwd"
  /\ SetWork(v, <<[HT(v) EXCEPT !.at = cells[HT(v).at].to]>> \o Rest(v))
  /\ UNCHANGED <<chan, runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

WResolveFwd(v) ==
  /\ WPre(v, "resolve")
  /\ TCell(v) \in DOMAIN cells
  /\ LET T == HT(v) IN
       /\ cells[T.at].k # "fwd" /\ T.p \in DOMAIN cells /\ cells[T.p].k = "pending"
       /\ cells' = [cells EXCEPT ![T.p] = FwdRec(v, T.c)]
       /\ SetWork(v, MixOrNone(T.c, cells[T.p].q, cells[T.p].ls) \o Rest(v))
  /\ UNCHANGED <<chan, runq, refs, pend, deposits, withdrawals, byp, Hist>>

WResolveHold(v) ==
  /\ WPre(v, "resolve")
  /\ TCell(v) \in DOMAIN cells
  /\ LET T   == HT(v)
         r   == <<"res", v, T.p>>
         cs0 == IF r \in DOMAIN cells THEN cells ELSE AddCell(cells, r, ResRec(v, T.p))
     IN /\ cells[T.at].k # "fwd" /\ T.p \in DOMAIN cells /\ cells[T.p].k = "pending"
        /\ Unresolved(cells[T.at])
        /\ cells' = AddLisCells(cs0, T.at, <<v, r>>)
        /\ chan' = AddLisChan(cs0, chan, T.at)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, refs, pend, deposits, withdrawals, byp, Hist>>

WSend(v) ==
  /\ WPre(v, "send")
  /\ chan' = Snd(chan, v, HT(v).to, HT(v).M)
  /\ SetWork(v, Rest(v))
  /\ UNCHANGED <<runq, cells, refs, pend, deposits, withdrawals, byp, Hist>>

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
        \/ \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E v \in Vats : Work(v)
        \/ Terminating

Spec == Init /\ [][Next]_vars

=============================================================================
