------------------------------ MODULE Ordering ------------------------------
(***************************************************************************)
(* CapTP message ordering (pinned draft d05fd19, no ordering fix): how     *)
(* application messages sent on a reference reach the object it            *)
(* designates, through sessions, run queues, promise pipelining,           *)
(* resolution, op:listen, shortening and third-party handoff.              *)
(*                                                                         *)
(* Every top-level name that the node's Contract does not fix begins with  *)
(* "Ord".  A step is computed functionally on a record OrdSt of all the    *)
(* variables; a sub-step that the rules let choose returns the SET of the  *)
(* states it may produce, and the action picks any one of them.            *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANT Workload

\* req-none: ORD-OMIT-1 — the omitted mechanisms (encodings, session setup, aborts, breaks, GC, op:get and the rest) simply have no definition here
\* req-none: ORD-VAT-2 — atomicity is the shape of the actions: each of AppSend, Receive, Deliver, Listen, Terminating is one step doing all its rule's work in order (see Next)

None    == <<"none">>
Obj(o)  == <<"obj", o>>
Ans(m)  == <<"ans", m>>

\* req: ORD-WL-1
WL == LET St == <<"start">>
          S(m) == <<"sent", m>>
          T(m) == <<"turn", m>>
          P(f, n, a, b, r) == [from |-> f, on |-> n, after |-> a, answer |-> b, result |-> r]
      IN [
  local   |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", b2 |-> "B"],
               holds |-> [A |-> {"bob"}, B |-> {}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Obj("b2")),
                         x2 |-> P("A", Obj("bob"), S("x"), FALSE, None),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  bounce  |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Obj("a")),
                         z |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  handoff |-> [vats |-> {"A", "B", "C"}, home |-> [bob |-> "B", carol |-> "C"],
               holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Obj("carol")),
                         z |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  chain   |-> [vats |-> {"A", "B", "C"}, home |-> [bob |-> "B", carol |-> "C"],
               holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {}],
               prog |-> [x |-> P("A", Obj("bob"),   St,     TRUE,  Ans("y")),
                         y |-> P("B", Obj("carol"), T("x"), TRUE,  Obj("carol")),
                         z |-> P("A", Ans("x"),     S("x"), FALSE, None),
                         w |-> P("A", Ans("x"),     S("z"), FALSE, None)]]
   ]


Vats    == WL[Workload].vats
Home    == WL[Workload].home
Objects == DOMAIN Home
Holds   == WL[Workload].holds
Prog    == WL[Workload].prog
Msgs    == DOMAIN Prog
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}

VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals>>

-----------------------------------------------------------------------------
(* Helper operators of the Contract *)

RECURSIVE End(_, _)
End(cs, c) == IF cs[c].k = "fwd" THEN End(cs, cs[c].to) ELSE c

\* req: ORD-REF-1
RefCell(v, n) ==
  IF n[1] = "obj" THEN (IF Home[n[2]] = v THEN n ELSE <<"imp", v, Home[n[2]], n>>)
  ELSE <<"q", v, <<"m", n[2]>>>>

SentMsgs == UNION {{sent[v][i].msg : i \in 1..Len(sent[v])} : v \in Vats}

Done == /\ Msgs \subseteq SentMsgs
        /\ \A p \in Pairs : chan[p] = <<>>
        /\ \A v \in Vats : runq[v] = <<>>

-----------------------------------------------------------------------------
(* The state as a record, and generic updates *)

OrdSt == [chan |-> chan, runq |-> runq, cells |-> cells, sent |-> sent,
          delivered |-> delivered, deposits |-> deposits,
          withdrawals |-> withdrawals, history |-> history]

OrdApply(S) == /\ chan' = S.chan
               /\ runq' = S.runq
               /\ cells' = S.cells
               /\ sent' = S.sent
               /\ delivered' = S.delivered
               /\ deposits' = S.deposits
               /\ withdrawals' = S.withdrawals
               /\ history' = S.history

\* f extended (or overridden) at x with val; used to allocate cells
OrdPut(f, x, val) == [y \in DOMAIN f \cup {x} |-> IF y = x THEN val ELSE f[y]]

\* A listener set from a resolve-me-desc that may be None
OrdLs(u, rm) == IF rm = None THEN {} ELSE {<<u, rm>>}

OrdPending(v, ls) == [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> ls]

-----------------------------------------------------------------------------
(* History (diagram) records and wire messages *)

OrdNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"

\* req: ORD-HIST-1
OrdLabel(wm) ==
  CASE wm.op = "deliver"  -> "op:deliver " \o wm.msg \o " on " \o Prog[wm.msg].from
                             \o ":" \o OrdNameStr(Prog[wm.msg].on)
    [] wm.op = "fulfill"  -> "fulfill " \o wm.val.t
    [] wm.op = "listen"   -> "op:listen"
    [] wm.op = "deposit"  -> "deposit-gift"
    [] wm.op = "withdraw" -> "withdraw-gift"

\* req: ORD-HIST-1
OrdLocal(S, v, lbl) ==
  [S EXCEPT !.history = Append(@, [type |-> "local", proc |-> v, peer |-> v,
                                   msg |-> <<>>, label |-> lbl])]

\* Sending a wire message from u to v: append to the session (FIFO) and to history.
\* req: ORD-SES-1, ORD-HIST-1
OrdSend(S, u, v, wm) ==
  [S EXCEPT !.chan[<<u, v>>] = Append(@, wm),
            !.history = Append(@, [type |-> "send", proc |-> u, peer |-> v,
                                   msg |-> wm.id, label |-> OrdLabel(wm)])]

\* Wire-message constructors; each id is unique within a behaviour (content-based,
\* so that ids do not depend on the interleaving).
OrdWDeliver(u, v, d, m, ans, rm) ==
  [op |-> "deliver", id |-> <<"deliver", u, v, m, d>>, to |-> d, msg |-> m, ans |-> ans, rm |-> rm]
OrdWFulfill(u, v, r, x) ==
  [op |-> "fulfill", id |-> <<"fulfill", u, v, r, x>>, to |-> r, val |-> x]
OrdWListen(u, v, d, rm) ==
  [op |-> "listen", id |-> <<"listen", u, v, rm>>, to |-> d, rm |-> rm]
OrdWDeposit(u, v, g, c) ==
  [op |-> "deposit", id |-> <<"deposit", u, v, g>>, gift |-> g, cell |-> c]
OrdWWithdraw(u, v, g, rm) ==
  [op |-> "withdraw", id |-> <<"withdraw", u, v, g>>, gift |-> g, rm |-> rm]

-----------------------------------------------------------------------------
(* Routing *)

\* req: ORD-REF-3, ORD-VAT-1
OrdRoute(S, v, c, m) ==
  LET e  == End(S.cells, c)
      ce == S.cells[e]
  IN CASE ce.k = "obj" ->
            OrdLocal([S EXCEPT !.runq[v] = Append(@, [k |-> "app", obj |-> e, msg |-> m, ans |-> None])],
                     v, "send " \o m)
       [] ce.k = "pending" ->
            OrdLocal([S EXCEPT !.cells[e].q = Append(@, m)], v, "send " \o m)
       [] ce.k = "remote" ->
            OrdSend(S, v, ce.peer, OrdWDeliver(v, ce.peer, ce.to, m, None, None))

\* req: ORD-REF-3
RECURSIVE OrdRouteSeq(_, _, _, _)
OrdRouteSeq(S, v, c, ms) ==
  IF ms = <<>> THEN S ELSE OrdRouteSeq(OrdRoute(S, v, c, Head(ms)), v, c, Tail(ms))

-----------------------------------------------------------------------------
(* Notification of a listener <<u, r>> by vat v with cell c: the set of states
   the notification may produce. *)

OrdFulfill(S, v, u, r, x) == OrdSend(S, v, u, OrdWFulfill(v, u, r, x))

\* req: ORD-RES-2
OrdDefer(S, e, l) == [S EXCEPT !.cells[e].ls = @ \cup {l}]

\* req: ORD-RES-3, ORD-RES-4, ORD-ABS-1
OrdHandOrOwn(S, v, u, r, ce) ==
  IF ce.peer # u
  THEN LET g == <<"g", r>>
       IN OrdFulfill(OrdSend(S, v, ce.peer, OrdWDeposit(v, ce.peer, g, ce.to.pos)),
                     v, u, r, [t |-> "give", gift |-> g, exporter |-> ce.peer])
  ELSE OrdFulfill(S, v, u, r, [t |-> "export", pos |-> ce.to.pos])

\* req: ORD-RES-1, ORD-RES-2, ORD-RES-3, ORD-RES-4
OrdNotify(S, v, l, c) ==
  LET u  == l[1]
      r  == l[2]
      e  == End(S.cells, c)
      ce == S.cells[e]
  IN CASE ce.k = "obj" ->
            {OrdFulfill(S, v, u, r, [t |-> "import-object", pos |-> e])}
       [] ce.k = "pending" \/ (ce.k = "remote" /\ ce.to.t = "answer") ->
            {OrdFulfill(S, v, u, r, [t |-> "import-promise", pos |-> e]), OrdDefer(S, e, l)}
       [] ce.k = "remote" /\ ce.isProm ->
            {OrdHandOrOwn(S, v, u, r, ce), OrdDefer(S, e, l)}
       [] ce.k = "remote" ->
            {OrdHandOrOwn(S, v, u, r, ce)}
       [] OTHER -> {}

\* Notify every listener of L, in any order.
\* req: ORD-PROM-2, ORD-PROM-3
RECURSIVE OrdNotifyAll(_, _, _, _)
OrdNotifyAll(S, v, L, c) ==
  IF L = {} THEN {S}
  ELSE UNION {UNION {OrdNotifyAll(S2, v, L \ {l}, c) : S2 \in OrdNotify(S, v, l, c)} : l \in L}

-----------------------------------------------------------------------------
(* Promise resolution *)

\* Vat v resolves its pending cell p to cell c; queued messages routed before or
\* after the notifications.
\* req: ORD-PROM-1, ORD-PROM-2
OrdResolvePending(S, v, p, c) ==
  LET q  == S.cells[p].q
      L  == S.cells[p].ls
      S1 == [S EXCEPT !.cells[p] = [k |-> "fwd", vat |-> v, to |-> c]]
  IN    OrdNotifyAll(OrdRouteSeq(S1, v, c, q), v, L, c)
     \cup {OrdRouteSeq(S2, v, c, q) : S2 \in OrdNotifyAll(S1, v, L, c)}

\* Vat v's resolver for its remote cell c runs with value c2 (shortening).
\* req: ORD-PROM-3
OrdResolveRemote(S, v, c, c2) ==
  LET L  == S.cells[c].ls
      S1 == [S EXCEPT !.cells[c] = [k |-> "fwd", vat |-> v, to |-> c2]]
  IN OrdNotifyAll(S1, v, L, c2)

-----------------------------------------------------------------------------
(* Decoding a fulfill value at v from u: a set of [s |-> state, c |-> cell] *)

\* req: ORD-REF-2
OrdImport(S, v, u, x, b) ==
  LET c == <<"imp", v, u, x>>
  IN IF c \in DOMAIN S.cells THEN S
     ELSE [S EXCEPT !.cells = OrdPut(@, c, [k |-> "remote", vat |-> v, peer |-> u,
                                            to |-> [t |-> "export", pos |-> x],
                                            isProm |-> b, listened |-> FALSE, ls |-> {}])]

\* v as the Receiver of gift g from exporter w, with resolve-me rm.
\* req: ORD-RES-5, ORD-ABS-1
OrdGive(S, v, g, w, rm) ==
  LET qg == <<"q", v, g>>
      S1 == [S EXCEPT !.cells = OrdPut(@, qg, [k |-> "remote", vat |-> v, peer |-> w,
                                               to |-> [t |-> "answer", pos |-> g],
                                               isProm |-> TRUE, listened |-> (rm # None),
                                               ls |-> {}])]
      S2 == IF rm = None THEN S1
            ELSE [S1 EXCEPT !.cells = OrdPut(@, rm, [k |-> "res", vat |-> v, for |-> qg])]
  IN [s |-> OrdSend(S2, v, w, OrdWWithdraw(v, w, g, rm)), c |-> qg]

\* req: ORD-RES-5
OrdDecode(S, v, u, x) ==
  CASE x.t = "import-object"  -> {[s |-> OrdImport(S, v, u, x.pos, FALSE), c |-> <<"imp", v, u, x.pos>>]}
    [] x.t = "import-promise" -> {[s |-> OrdImport(S, v, u, x.pos, TRUE), c |-> <<"imp", v, u, x.pos>>]}
    [] x.t = "export"         -> {[s |-> S, c |-> x.pos]}
    [] x.t = "give"           -> {OrdGive(S, v, x.gift, x.exporter, rm) :
                                    rm \in {None, <<"res", v, <<"q", v, x.gift>>>>}}

-----------------------------------------------------------------------------
(* Sending a workload message m from v: the set of states it may produce *)

\* req: ORD-SEND-4
OrdSentRec(S, v, m) ==
  [S EXCEPT !.sent[v] = Append(@, [ref |-> RefCell(v, Prog[m].on), msg |-> m,
                                   via |-> End(S.cells, RefCell(v, Prog[m].on))])]

\* The remote branch of ORD-SEND-3, with resolve-me rm.
\* req: ORD-SEND-3
OrdSendQ(S, v, m, ce, rm) ==
  LET qc == <<"q", v, <<"m", m>>>>
      S1 == [S EXCEPT !.cells = OrdPut(@, qc, [k |-> "remote", vat |-> v, peer |-> ce.peer,
                                               to |-> [t |-> "answer", pos |-> <<"m", m>>],
                                               isProm |-> TRUE, listened |-> (rm # None),
                                               ls |-> {}])]
      S2 == IF rm = None THEN S1
            ELSE [S1 EXCEPT !.cells = OrdPut(@, rm, [k |-> "res", vat |-> v, for |-> qc])]
  IN OrdSend(S2, v, ce.peer, OrdWDeliver(v, ce.peer, ce.to, m, <<"m", m>>, rm))

\* req: ORD-SEND-2, ORD-SEND-3, ORD-SEND-4
OrdSendSet(S, v, m) ==
  LET r  == RefCell(v, Prog[m].on)
      e  == End(S.cells, r)
      ce == S.cells[e]
      qc == <<"q", v, <<"m", m>>>>
      S0 == OrdSentRec(S, v, m)
  IN IF ~Prog[m].answer
     THEN {OrdRoute(S0, v, r, m)}
     ELSE CASE ce.k = "obj" ->
                 {OrdLocal([S0 EXCEPT !.cells = OrdPut(@, qc, OrdPending(v, {})),
                                      !.runq[v] = Append(@, [k |-> "app", obj |-> e, msg |-> m, ans |-> qc])],
                           v, "send " \o m)}
            [] ce.k = "remote" ->
                 {OrdSendQ(S0, v, m, ce, rm) : rm \in {None, <<"res", v, qc>>}}
            [] OTHER -> {}   \* ORD-WL-1: never arises in the workloads

\* Send every message of M (in any order).
\* req: ORD-DLV-1
RECURSIVE OrdSendAll(_, _, _)
OrdSendAll(S, v, M) ==
  IF M = {} THEN {S}
  ELSE UNION {UNION {OrdSendAll(S2, v, M \ {m}) : S2 \in OrdSendSet(S, v, m)} : m \in M}

-----------------------------------------------------------------------------
(* Receipt of wire message wm by v from u (S already has it removed) *)

\* req: ORD-RECV-1, ORD-LSN-2
OrdTarget(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

\* req: ORD-RECV-1, ORD-RECV-2, ORD-RECV-3, ORD-LSN-2, ORD-VAT-1
OrdReceiveSet(S, u, v, wm) ==
  CASE wm.op = "deliver" ->
         LET t == OrdTarget(v, u, wm.to)
             a == <<"ans", v, u, wm.ans>>
         IN IF wm.ans = None
            THEN {OrdRoute(S, v, t, wm.msg)}
            ELSE {[S EXCEPT !.cells = OrdPut(@, a, OrdPending(v, OrdLs(u, wm.rm))),
                            !.runq[v] = Append(@, [k |-> "app", obj |-> End(S.cells, t),
                                                   msg |-> wm.msg, ans |-> a])]}
    [] wm.op = "fulfill" ->
         {[d.s EXCEPT !.runq[v] = Append(@, [k |-> "resolve", res |-> wm.to, val |-> d.c])] :
            d \in OrdDecode(S, v, u, wm.val)}
    [] wm.op = "deposit" ->
         {[S EXCEPT !.runq[v] = Append(@, [k |-> "deposit", gift |-> wm.gift, cell |-> wm.cell])]}
    [] wm.op = "withdraw" ->
         LET a == <<"ans", v, u, wm.gift>>
         IN {[S EXCEPT !.cells = OrdPut(@, a, OrdPending(v, OrdLs(u, wm.rm))),
                       !.runq[v] = Append(@, [k |-> "withdraw", gift |-> wm.gift, ans |-> a])]}
    [] wm.op = "listen" ->
         LET t == OrdTarget(v, u, wm.to)
             e == End(S.cells, t)
             l == <<u, wm.rm>>
         IN IF e = t THEN {[S EXCEPT !.cells[t].ls = @ \cup {l}]}
            ELSE OrdNotify(S, v, l, e)

-----------------------------------------------------------------------------
(* A turn of v running run-queue item it (S already has it removed) *)

\* req: ORD-DLV-1
OrdAppTurn(S, v, it) ==
  LET S1 == OrdLocal([S EXCEPT !.delivered[it.obj[2]] = Append(@, it.msg)],
                     v, "deliver " \o it.msg \o " to " \o it.obj[2])
      M  == {m2 \in Msgs : Prog[m2].after = <<"turn", it.msg>>}
  IN IF it.ans = None THEN OrdSendAll(S1, v, M)
     ELSE UNION {OrdResolvePending(S2, v, it.ans, RefCell(v, Prog[it.msg].result)) :
                   S2 \in OrdSendAll(S1, v, M)}

\* req: ORD-DLV-2
OrdResolveTurn(S, v, it) ==
  LET c == S.cells[it.res].for
  IN IF S.cells[c].k = "remote"
     THEN OrdResolveRemote(OrdLocal(S, v, "resolve"), v, c, it.val)
     ELSE {OrdLocal(S, v, "resolve (already resolved)")}

\* req: ORD-GIFT-1
OrdDepositTurn(S, v, it) ==
  LET g  == it.gift
      S1 == OrdLocal([S EXCEPT !.deposits[v] = @ \cup {<<g, it.cell>>}], v, "deposit-gift")
      W  == {wd \in S.withdrawals[v] : wd[1] = g}
  IN IF W = {} THEN {S1}
     ELSE OrdResolvePending(S1, v, (CHOOSE wd \in W : TRUE)[2], it.cell)

\* req: ORD-GIFT-2
OrdWithdrawTurn(S, v, it) ==
  LET g  == it.gift
      S1 == OrdLocal([S EXCEPT !.withdrawals[v] = @ \cup {<<g, it.ans>>}], v, "withdraw-gift")
      D  == {dp \in S.deposits[v] : dp[1] = g}
  IN IF D = {} THEN {S1}
     ELSE OrdResolvePending(S1, v, it.ans, (CHOOSE dp \in D : TRUE)[2])

OrdTurnSet(S, v, it) ==
  CASE it.k = "app"      -> OrdAppTurn(S, v, it)
    [] it.k = "resolve"  -> OrdResolveTurn(S, v, it)
    [] it.k = "deposit"  -> OrdDepositTurn(S, v, it)
    [] it.k = "withdraw" -> OrdWithdrawTurn(S, v, it)

-----------------------------------------------------------------------------
(* Init and the actions *)

OrdInitCells ==
  {Obj(o) : o \in Objects}
    \cup UNION {{<<"imp", v, Home[o], Obj(o)>> : o \in {h \in Holds[v] : Home[h] # v}} : v \in Vats}

\* req: ORD-WL-2, ORD-SES-2
Init ==
  /\ chan = [p \in Pairs |-> <<>>]
  /\ runq = [v \in Vats |-> <<>>]
  /\ cells = [c \in OrdInitCells |->
                IF c[1] = "obj" THEN [k |-> "obj", vat |-> Home[c[2]]]
                ELSE [k |-> "remote", vat |-> c[2], peer |-> c[3],
                      to |-> [t |-> "export", pos |-> c[4]],
                      isProm |-> FALSE, listened |-> FALSE, ls |-> {}]]
  /\ sent = [v \in Vats |-> <<>>]
  /\ delivered = [o \in Objects |-> <<>>]
  /\ deposits = [v \in Vats |-> {}]
  /\ withdrawals = [v \in Vats |-> {}]
  /\ history = <<>>

\* req: ORD-SEND-1
AppSend(v, m) ==
  /\ Prog[m].from = v
  /\ m \notin SentMsgs
  /\ \/ Prog[m].after = <<"start">>
     \/ Prog[m].after[1] = "sent" /\ Prog[m].after[2] \in SentMsgs
  /\ \E S \in OrdSendSet(OrdSt, v, m) : OrdApply(S)

\* req: ORD-SES-1, ORD-RECV-4, ORD-HIST-1
Receive(u, v) ==
  /\ <<u, v>> \in Pairs
  /\ chan[<<u, v>>] # <<>>
  /\ LET wm == Head(chan[<<u, v>>])
         S0 == [OrdSt EXCEPT !.chan[<<u, v>>] = Tail(@),
                             !.history = Append(@, [type |-> "deliver", proc |-> v, peer |-> u,
                                                    msg |-> wm.id, label |-> OrdLabel(wm)])]
     IN \E S \in OrdReceiveSet(S0, u, v, wm) : OrdApply(S)

\* req: ORD-VAT-1, ORD-VAT-3
Deliver(v) ==
  /\ runq[v] # <<>>
  /\ LET it == Head(runq[v])
         S0 == [OrdSt EXCEPT !.runq[v] = Tail(@)]
     IN \E S \in OrdTurnSet(S0, v, it) : OrdApply(S)

\* req: ORD-LSN-1
Listen(v, c) ==
  /\ c \in DOMAIN cells
  /\ cells[c].vat = v
  /\ cells[c].k = "remote"
  /\ cells[c].isProm
  /\ ~cells[c].listened
  /\ LET r  == <<"res", v, c>>
         S1 == [OrdSt EXCEPT !.cells = OrdPut([@ EXCEPT ![c].listened = TRUE], r,
                                             [k |-> "res", vat |-> v, for |-> c])]
     IN OrdApply(OrdSend(S1, v, cells[c].peer, OrdWListen(v, cells[c].peer, cells[c].to, r)))

\* req: ORD-TERM-1
Terminating == Done /\ UNCHANGED vars

Next == \/ \E v \in Vats, m \in Msgs : AppSend(v, m)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E c \in DOMAIN cells : Listen(cells[c].vat, c)
        \/ Terminating

Spec == Init /\ [][Next]_vars
=============================================================================
