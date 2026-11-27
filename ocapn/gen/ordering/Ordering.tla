------------------------------ MODULE Ordering ------------------------------
(***************************************************************************)
(* CapTP message ordering (draft d05fd19): how messages sent on a          *)
(* reference reach their target.  Sessions as FIFO channels, vat turns     *)
(* through run queues, references as cells of a vat, promise pipelining,   *)
(* resolution through resolver objects and op:listen, shortening, and      *)
(* third-party handoff.  No ordering fix (no op:flush).                    *)
(*                                                                         *)
(* Each step is computed as a set of possible successor "step states"      *)
(* (records with one field per variable); a deterministic part of a step   *)
(* gives a singleton, a "may" gives one element per option, and a case the *)
(* rules say does not arise gives the empty set (the step is disabled).    *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANT Workload

\* req-none: ORD-OMIT-1 — the omitted mechanisms (encodings, session setup, abort, break, GC, op:get, arguments, wants-partial, several vats per peer) have no definition at all
\* req-none: ORD-ABS-1 — handoff is modelled only by the deposit, give and withdraw messages and the Exporter's either-order rule (OrdNotify, OrdDecode, OrdDeliverDeposit, OrdDeliverWithdraw); certificates and gift-id bytes have no definition
\* req-none: ORD-VAT-2 — every action below computes its whole effect in one step, in the order the rules give (OrdThen composes the parts in sequence)

-----------------------------------------------------------------------------
(* Defined values *)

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
  bounce3 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Obj("a")),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None),
                         w2 |-> P("A", Ans("x"),   S("w"), FALSE, None)]],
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
                         w |-> P("A", Ans("x"),     S("z"), FALSE, None)]],
  handoffp |-> [vats |-> {"A", "B", "C"}, home |-> [bob |-> "B", carol |-> "C", c3 |-> "C"],
               holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {}],
               prog |-> [x  |-> P("A", Obj("bob"),   St,     TRUE,  Ans("y")),
                         y  |-> P("B", Obj("carol"), T("x"), TRUE,  Ans("y2")),
                         y2 |-> P("C", Obj("c3"),    T("y"), TRUE,  Obj("c3")),
                         z  |-> P("A", Ans("x"),     S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),     S("z"), FALSE, None)]],
  localchain |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", b2 |-> "B"],
               holds |-> [A |-> {"bob"}, B |-> {}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y |-> P("B", Obj("b2"),  T("x"), TRUE,  Obj("b2")),
                         z |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  twolisten |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", b2 |-> "B"],
               holds |-> [A |-> {"bob"}, B |-> {}],
               prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y")),
                         x2 |-> P("A", Obj("bob"), S("x"),  TRUE,  Ans("y")),
                         y  |-> P("B", Obj("b2"),  T("x"),  TRUE,  Obj("b2")),
                         z  |-> P("A", Ans("x"),   S("x2"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  bouncep |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A", a2 |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y  |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("y3")),
                         y3 |-> P("A", Obj("a2"),  T("y"), TRUE,  Obj("a2")),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]]
   ]

\* req: ORD-WL-1
Vats    == WL[Workload].vats
\* req: ORD-WL-1
Home    == WL[Workload].home
Objects == DOMAIN Home
\* req: ORD-WL-1
Holds   == WL[Workload].holds
\* req: ORD-WL-1
Prog    == WL[Workload].prog
Msgs    == DOMAIN Prog
\* req: ORD-SES-2 — one session per ordered pair of distinct vats, all existing from the start
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
CellKinds == {"obj", "pending", "remote", "fwd", "res"}
WireOps   == {"deliver", "fulfill", "listen", "deposit", "withdraw"}
ItemKinds == {"app", "resolve", "deposit", "withdraw"}

VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history

-----------------------------------------------------------------------------
(* Helper operators *)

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

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals>>

-----------------------------------------------------------------------------
(* History (ORD-HIST-1) *)

\* req: ORD-HIST-1
OrdNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"

\* req: ORD-HIST-1
OrdF(m) == Prog[m].from \o ":" \o OrdNameStr(Prog[m].on)

\* req: ORD-HIST-1 — N(m): the index of m among the records of sent[Prog[m].from] with m's ref
OrdN(snt, m) ==
  LET s == snt[Prog[m].from]
      i == CHOOSE i \in 1..Len(s) : s[i].msg = m
  IN Cardinality({j \in 1..i : s[j].ref = s[i].ref})

\* req: ORD-HIST-1
OrdWireLabel(M) ==
  CASE M.op = "deliver"  -> "op:deliver " \o M.msg \o " on " \o OrdF(M.msg)
    [] M.op = "fulfill"  -> "fulfill " \o M.val.t
    [] M.op = "listen"   -> "op:listen"
    [] M.op = "deposit"  -> "deposit-gift " \o M.val.t
    [] M.op = "withdraw" -> "withdraw-gift"

\* req: ORD-HIST-1 — the send ("send") or receipt ("deliver") record of wire message M from u to v
OrdWireRec(S, type, u, v, M) ==
  LET proc == IF type = "send" THEN u ELSE v
      peer == IF type = "send" THEN v ELSE u
  IN IF M.op = "deliver"
     THEN [type |-> type, proc |-> proc, peer |-> peer, msg |-> <<u, v, M>>,
           label |-> OrdWireLabel(M), flow |-> OrdF(M.msg), seq |-> OrdN(S.sent, M.msg)]
     ELSE [type |-> type, proc |-> proc, peer |-> peer, msg |-> <<u, v, M>>,
           label |-> OrdWireLabel(M)]

\* req: ORD-HIST-1 — a routing of m onto a run queue or a promise queue
OrdRouteRec(S, v, m) ==
  [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> "route " \o m,
   flow |-> OrdF(m), seq |-> OrdN(S.sent, m)]

\* req: ORD-HIST-1 — the delivery of m to its object o
OrdFinalRec(S, v, m, o) ==
  [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>,
   label |-> "deliver " \o m \o " to " \o o,
   flow |-> OrdF(m), seq |-> OrdN(S.sent, m), final |-> TRUE]

OrdLocal(S, v, lbl) ==
  [S EXCEPT !.history = Append(@, [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> lbl])]

-----------------------------------------------------------------------------
(* Step states and their composition *)

OrdS0 == [chan |-> chan, runq |-> runq, cells |-> cells, sent |-> sent,
          delivered |-> delivered, deposits |-> deposits,
          withdrawals |-> withdrawals, history |-> history]

\* req-none: ORD-VAT-2 — sequential composition of the parts of one step
OrdThen(SS, Op(_)) == UNION {Op(s) : s \in SS}

OrdGo(SS) == \E s \in SS :
               /\ chan' = s.chan
               /\ runq' = s.runq
               /\ cells' = s.cells
               /\ sent' = s.sent
               /\ delivered' = s.delivered
               /\ deposits' = s.deposits
               /\ withdrawals' = s.withdrawals
               /\ history' = s.history

\* req: ORD-SES-1 — a send appends to the session from u to v
OrdSend(S, u, v, M) ==
  [S EXCEPT !.chan[<<u, v>>] = Append(@, M),
            !.history = Append(@, OrdWireRec(S, "send", u, v, M))]

\* req: ORD-VAT-1 — every delivery to an object of v is appended to runq[v] when routed
OrdPush(S, v, it) == [S EXCEPT !.runq[v] = Append(@, it)]

OrdNewCell(S, c, rec) == [S EXCEPT !.cells = (c :> rec) @@ @]

-----------------------------------------------------------------------------
(* Routing (ORD-REF-3) *)

\* req: ORD-REF-3
OrdRoute(S, v, c, m) ==
  LET e  == End(S.cells, c)
      ce == S.cells[e]
  IN CASE ce.k = "obj" ->
            {[OrdPush(S, v, [k |-> "app", obj |-> e, msg |-> m, ans |-> None])
                EXCEPT !.history = Append(@, OrdRouteRec(S, v, m))]}
       [] ce.k = "pending" ->
            {[S EXCEPT !.cells[e].q = Append(@, m),
                       !.history = Append(@, OrdRouteRec(S, v, m))]}
       [] ce.k = "remote" ->
            {OrdSend(S, v, ce.peer, [op |-> "deliver", to |-> ce.to, msg |-> m,
                                      ans |-> None, rm |-> None])}
       [] OTHER -> {}

-----------------------------------------------------------------------------
(* Listening *)

\* req: ORD-LSN-1 — v listens on its remote promise c
OrdListenOn(S, v, c) ==
  LET r  == <<"res", v, c>>
      S1 == [S EXCEPT !.cells = (r :> [k |-> "res", vat |-> v, for |-> c])
                                  @@ [@ EXCEPT ![c].listened = TRUE]]
  IN OrdSend(S1, v, S.cells[c].peer, [op |-> "listen", to |-> S.cells[c].to, rm |-> r])

\* req: ORD-LSN-3 — adding a listener to a remote promise not yet listened on also listens on it
OrdAddListener(S, v, e, l) ==
  LET S1 == [S EXCEPT !.cells[e].ls = @ \cup {l}]
  IN IF S1.cells[e].k = "remote" /\ ~S1.cells[e].listened
     THEN OrdListenOn(S1, v, e) ELSE S1

-----------------------------------------------------------------------------
(* Notification (ORD-RES-1 to ORD-RES-4, ORD-RES-6) *)

\* req: ORD-RES-1, ORD-RES-2, ORD-RES-3, ORD-RES-4, ORD-RES-6, ORD-REF-2
OrdNotify(S, v, l, c) ==
  LET u  == l[1]
      r  == l[2]
      e  == End(S.cells, c)
      ce == S.cells[e]
      g  == <<"g", r>>
      Ful(s, x) == OrdSend(s, v, u, [op |-> "fulfill", to |-> r, val |-> x])
      \* ORD-RES-3 (peer is a third vat) or ORD-RES-4 (peer is the listener)
      Hand == IF ce.peer # u
              THEN {Ful(OrdSend(S, v, ce.peer,
                                [op |-> "deposit", gift |-> g,
                                 val |-> [t |-> ce.to.t, pos |-> ce.to.pos]]),
                        [t |-> "give", gift |-> g, exporter |-> ce.peer])}
              ELSE {Ful(S, [t |-> ce.to.t, pos |-> ce.to.pos])}
      Defer == {OrdAddListener(S, v, e, l)}
  IN IF u = v \* ORD-RES-6: a listener of v's own is notified through v's run queue only
     THEN {OrdPush(S, v, [k |-> "resolve", res |-> r, val |-> e])}
     ELSE CASE ce.k = "obj"                 -> {Ful(S, [t |-> "import-object", pos |-> e])}
            [] ce.k = "pending"             -> {Ful(S, [t |-> "import-promise", pos |-> e])} \cup Defer
            [] ce.k = "remote" /\ ce.isProm -> Hand \cup Defer
            [] ce.k = "remote"              -> Hand
            [] OTHER                        -> {}

\* req: ORD-PROM-2 — several listeners notified in any order
RECURSIVE OrdNotifyAll(_, _, _, _)
OrdNotifyAll(S, v, L, c) ==
  IF L = {} THEN {S}
  ELSE UNION {OrdThen(OrdNotify(S, v, l, c), LAMBDA s : OrdNotifyAll(s, v, L \ {l}, c)) : l \in L}

\* req: ORD-PROM-2, ORD-REF-3 — the routings of q, in queue order, interleaved in any way with the notifications of L, in any order
RECURSIVE OrdRouteNotify(_, _, _, _, _)
OrdRouteNotify(S, v, c, q, L) ==
  IF q = <<>> THEN OrdNotifyAll(S, v, L, c)
  ELSE OrdThen(OrdRoute(S, v, c, Head(q)), LAMBDA s : OrdRouteNotify(s, v, c, Tail(q), L))
       \cup UNION {OrdThen(OrdNotify(S, v, l, c), LAMBDA s : OrdRouteNotify(s, v, c, q, L \ {l})) : l \in L}

-----------------------------------------------------------------------------
(* Promise resolution *)

\* req: ORD-PROM-1, ORD-PROM-2, ORD-PROM-5
OrdResolvePending(S, v, p, c) ==
  LET q  == S.cells[p].q
      L  == S.cells[p].ls
      e  == End(S.cells, c)
      r  == <<"res", v, p>>
      S1 == [S EXCEPT !.cells[p] = [k |-> "fwd", vat |-> v, to |-> c]]
      S2 == IF r \in DOMAIN S.cells THEN S
            ELSE OrdNewCell(S, r, [k |-> "res", vat |-> v, for |-> p])
      \* ORD-PROM-5: when c ends at an unresolved promise, the step may hold p's queue instead
      Hold == IF S.cells[e].k = "pending" \/ (S.cells[e].k = "remote" /\ S.cells[e].isProm)
              THEN {OrdAddListener(S2, v, e, <<v, r>>)}
              ELSE {}
  IN IF S.cells[p].k # "pending" THEN {}
     ELSE OrdRouteNotify(S1, v, c, q, L) \cup Hold

\* req: ORD-PROM-3
OrdResolveRemote(S, v, c, c2) ==
  LET L  == S.cells[c].ls
      S1 == [S EXCEPT !.cells[c] = [k |-> "fwd", vat |-> v, to |-> c2]]
  IN IF S.cells[c].k # "remote" THEN {}
     ELSE OrdNotifyAll(S1, v, L, c2)

-----------------------------------------------------------------------------
(* Sending a workload message (ORD-SEND-2 to ORD-SEND-4) *)

\* req: ORD-SEND-2, ORD-SEND-3, ORD-SEND-4
OrdSendMsg(S, v, m) ==
  LET r  == RefCell(v, Prog[m].on)
      e  == End(S.cells, r)
      ce == S.cells[e]
      qc == <<"q", v, <<"m", m>>>>
      \* ORD-SEND-4: recorded first, with End taken before cells change
      S1 == [S EXCEPT !.sent[v] = Append(@, [ref |-> r, msg |-> m, via |-> e])]
  IN IF ~Prog[m].answer
     THEN OrdRoute(S1, v, r, m)
     ELSE CASE ce.k = "obj" ->
                 {[OrdPush(OrdNewCell(S1, qc, [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> {}]),
                           v, [k |-> "app", obj |-> e, msg |-> m, ans |-> qc])
                     EXCEPT !.history = Append(@, OrdRouteRec(S1, v, m))]}
            [] ce.k = "remote" ->
                 {(LET S2 == OrdNewCell(S1, qc, [k |-> "remote", vat |-> v, peer |-> ce.peer,
                                                to |-> [t |-> "answer", pos |-> <<"m", m>>],
                                                isProm |-> TRUE, listened |-> (rm # None),
                                                ls |-> {}])
                      S3 == IF rm = None THEN S2
                            ELSE OrdNewCell(S2, rm, [k |-> "res", vat |-> v, for |-> qc])
                  IN OrdSend(S3, v, ce.peer, [op |-> "deliver", to |-> ce.to, msg |-> m,
                                               ans |-> <<"m", m>>, rm |-> rm]))
                  : rm \in {None, <<"res", v, qc>>}}
            [] OTHER -> {}

-----------------------------------------------------------------------------
(* Decoding a value (ORD-RES-5) *)

\* req: ORD-RES-5, ORD-REF-2 — the cell a value decodes to at v, received from u
OrdDecCell(v, u, x) ==
  CASE x.t \in {"import-object", "import-promise"} -> <<"imp", v, u, x.pos>>
    [] x.t = "export" -> x.pos
    [] x.t = "answer" -> <<"ans", v, u, x.pos>>
    [] x.t = "give"   -> <<"q", v, x.gift>>

\* req: ORD-RES-5, ORD-REF-2 — the effects of decoding that value
OrdDecode(S, v, u, x) ==
  CASE x.t \in {"import-object", "import-promise"} ->
         LET c == <<"imp", v, u, x.pos>>
         IN IF c \in DOMAIN S.cells THEN {S}
            ELSE {OrdNewCell(S, c, [k |-> "remote", vat |-> v, peer |-> u,
                                    to |-> [t |-> "export", pos |-> x.pos],
                                    isProm |-> (x.t = "import-promise"),
                                    listened |-> FALSE, ls |-> {}])}
    [] x.t \in {"export", "answer"} -> {S}
    [] x.t = "give" ->
         LET g  == x.gift
             w  == x.exporter
             qg == <<"q", v, g>>
         IN {(LET S2 == OrdNewCell(S, qg, [k |-> "remote", vat |-> v, peer |-> w,
                                          to |-> [t |-> "answer", pos |-> g],
                                          isProm |-> TRUE, listened |-> (rm # None),
                                          ls |-> {}])
                 S3 == IF rm = None THEN S2
                       ELSE OrdNewCell(S2, rm, [k |-> "res", vat |-> v, for |-> qg])
             IN OrdSend(S3, v, w, [op |-> "withdraw", gift |-> g, rm |-> rm]))
             : rm \in {None, <<"res", v, qg>>}}

-----------------------------------------------------------------------------
(* Receipt *)

OrdTarget(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

OrdListeners(u, rm) == IF rm = None THEN {} ELSE {<<u, rm>>}

\* req: ORD-RECV-1, ORD-HIST-1
OrdRecvDeliver(S, u, v, M) ==
  LET t == OrdTarget(v, u, M.to)
  IN IF M.ans = None THEN OrdRoute(S, v, t, M.msg)
     ELSE LET a == <<"ans", v, u, M.ans>>
              o == End(S.cells, t)
          IN IF S.cells[o].k # "obj" THEN {}
             ELSE {[OrdPush(OrdNewCell(S, a, [k |-> "pending", vat |-> v, q |-> <<>>,
                                              ls |-> OrdListeners(u, M.rm)]),
                            v, [k |-> "app", obj |-> o, msg |-> M.msg, ans |-> a])
                      EXCEPT !.history = Append(@, OrdRouteRec(S, v, M.msg))]}

\* req: ORD-RECV-2
OrdRecvFulfill(S, u, v, M) ==
  {OrdPush(s, v, [k |-> "resolve", res |-> M.to, val |-> OrdDecCell(v, u, M.val)])
     : s \in OrdDecode(S, v, u, M.val)}

\* req: ORD-RECV-3
OrdRecvDeposit(S, u, v, M) ==
  {OrdPush(s, v, [k |-> "deposit", gift |-> M.gift, cell |-> OrdDecCell(v, u, M.val)])
     : s \in OrdDecode(S, v, u, M.val)}

\* req: ORD-RECV-3
OrdRecvWithdraw(S, u, v, M) ==
  LET a == <<"ans", v, u, M.gift>>
  IN {OrdPush(OrdNewCell(S, a, [k |-> "pending", vat |-> v, q |-> <<>>,
                                ls |-> OrdListeners(u, M.rm)]),
              v, [k |-> "withdraw", gift |-> M.gift, ans |-> a])}

\* req: ORD-LSN-2
OrdRecvListen(S, u, v, M) ==
  LET t == OrdTarget(v, u, M.to)
      e == End(S.cells, t)
      l == <<u, M.rm>>
  IN IF e = t /\ S.cells[t].k # "obj"
     THEN {OrdAddListener(S, v, t, l)}
     ELSE OrdNotify(S, v, l, e)

\* req: ORD-SES-1, ORD-RECV-4 — remove the head of the session and record its receipt
OrdReceive(S, u, v) ==
  LET M  == Head(S.chan[<<u, v>>])
      S1 == [S EXCEPT !.chan[<<u, v>>] = Tail(@),
                      !.history = Append(@, OrdWireRec(S, "deliver", u, v, M))]
  IN CASE M.op = "deliver"  -> OrdRecvDeliver(S1, u, v, M)
       [] M.op = "fulfill"  -> OrdRecvFulfill(S1, u, v, M)
       [] M.op = "deposit"  -> OrdRecvDeposit(S1, u, v, M)
       [] M.op = "withdraw" -> OrdRecvWithdraw(S1, u, v, M)
       [] M.op = "listen"   -> OrdRecvListen(S1, u, v, M)

-----------------------------------------------------------------------------
(* Delivery turns *)

\* req: ORD-DLV-1
OrdDeliverApp(S, v, it) ==
  LET m  == it.msg
      o  == it.obj
      a  == it.ans
      S1 == [S EXCEPT !.delivered[o[2]] = Append(@, m),
                      !.history = Append(@, OrdFinalRec(S, v, m, o[2]))]
      M2 == {m2 \in Msgs : Prog[m2].after = <<"turn", m>>}
      SS == IF M2 = {} THEN {S1} ELSE UNION {OrdSendMsg(S1, v, m2) : m2 \in M2}
  IN IF a = None THEN SS
     ELSE OrdThen(SS, LAMBDA s : OrdResolvePending(s, v, a, RefCell(v, Prog[m].result)))

\* req: ORD-DLV-2
OrdDeliverResolve(S, v, it) ==
  IF it.res \in DOMAIN S.cells /\ S.cells[it.res].k = "res"
  THEN LET f  == S.cells[it.res].for
           S1 == OrdLocal(S, v, "resolve")
       IN IF S.cells[f].k = "pending" THEN OrdResolvePending(S1, v, f, it.val)
          ELSE OrdResolveRemote(S1, v, f, it.val)
  ELSE {}

\* req: ORD-GIFT-1
OrdDeliverDeposit(S, v, it) ==
  LET S1 == [OrdLocal(S, v, "deposit-gift turn")
               EXCEPT !.deposits[v] = @ \cup {<<it.gift, it.cell>>}]
      W  == {wd \in S.withdrawals[v] : wd[1] = it.gift}
  IN IF W = {} THEN {S1}
     ELSE UNION {OrdResolvePending(S1, v, wd[2], it.cell) : wd \in W}

\* req: ORD-GIFT-2
OrdDeliverWithdraw(S, v, it) ==
  LET S1 == [OrdLocal(S, v, "withdraw-gift turn")
               EXCEPT !.withdrawals[v] = @ \cup {<<it.gift, it.ans>>}]
      D  == {dp \in S.deposits[v] : dp[1] = it.gift}
  IN IF D = {} THEN {S1}
     ELSE UNION {OrdResolvePending(S1, v, it.ans, dp[2]) : dp \in D}

-----------------------------------------------------------------------------
(* Init and the actions *)

\* req: ORD-WL-2, ORD-SES-2
Init ==
  /\ chan = [p \in Pairs |-> <<>>]
  /\ runq = [v \in Vats |-> <<>>]
  /\ sent = [v \in Vats |-> <<>>]
  /\ deposits = [v \in Vats |-> {}]
  /\ withdrawals = [v \in Vats |-> {}]
  /\ delivered = [o \in Objects |-> <<>>]
  /\ history = <<>>
  /\ cells = [c \in {Obj(o) : o \in Objects}
                    \cup UNION {{<<"imp", v, Home[o], Obj(o)>> : o \in {o2 \in Holds[v] : Home[o2] # v}}
                                : v \in Vats} |->
                IF c[1] = "obj" THEN [k |-> "obj", vat |-> Home[c[2]]]
                ELSE [k |-> "remote", vat |-> c[2], peer |-> c[3],
                      to |-> [t |-> "export", pos |-> c[4]],
                      isProm |-> FALSE, listened |-> FALSE, ls |-> {}]]

\* req: ORD-SEND-1
AppSend(v, m) ==
  /\ Prog[m].from = v
  /\ m \notin SentMsgs
  /\ \/ Prog[m].after = <<"start">>
     \/ Prog[m].after[1] = "sent" /\ Prog[m].after[2] \in SentMsgs
  /\ OrdGo(OrdSendMsg(OrdS0, v, m))

\* req: ORD-SES-1, ORD-RECV-1, ORD-RECV-2, ORD-RECV-3, ORD-RECV-4, ORD-LSN-2
Receive(u, v) ==
  /\ <<u, v>> \in Pairs
  /\ chan[<<u, v>>] # <<>>
  /\ OrdGo(OrdReceive(OrdS0, u, v))

\* req: ORD-VAT-3, ORD-DLV-1, ORD-DLV-2, ORD-GIFT-1, ORD-GIFT-2
Deliver(v) ==
  /\ runq[v] # <<>>
  /\ LET it == Head(runq[v])
         S1 == [OrdS0 EXCEPT !.runq[v] = Tail(@)]
     IN OrdGo(CASE it.k = "app"      -> OrdDeliverApp(S1, v, it)
                [] it.k = "resolve"  -> OrdDeliverResolve(S1, v, it)
                [] it.k = "deposit"  -> OrdDeliverDeposit(S1, v, it)
                [] it.k = "withdraw" -> OrdDeliverWithdraw(S1, v, it))

\* req: ORD-LSN-1
Listen(v, c) ==
  /\ c \in DOMAIN cells
  /\ cells[c].vat = v
  /\ cells[c].k = "remote"
  /\ cells[c].isProm
  /\ ~cells[c].listened
  /\ OrdGo({OrdListenOn(OrdS0, v, c)})

\* req: ORD-TERM-1
Terminating == Done /\ UNCHANGED vars

Next == \/ \E v \in Vats, m \in Msgs : AppSend(v, m)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E c \in DOMAIN cells : Listen(cells[c].vat, c)
        \/ Terminating

Spec == Init /\ [][Next]_vars

=============================================================================
