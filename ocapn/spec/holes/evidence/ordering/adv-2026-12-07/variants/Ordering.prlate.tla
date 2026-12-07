------------------------------ MODULE Ordering ------------------------------
(***************************************************************************)
(* CapTP message ordering: how messages sent on a reference reach their    *)
(* target, in the draft pinned at d05fd19, with PR #277's op:flush behind  *)
(* the constant Flush.  Generated from spec/nodes/ordering.md.             *)
(*                                                                         *)
(* Style: every step is computed on a record holding the values of all the *)
(* variables (a "state"); the sub-operations the rules describe map a      *)
(* state to the sequence of states they may lead to, so that every option  *)
(* a rule leaves open ("may") is a separate successor.                     *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS Workload, Flush

VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history, byp

\* ADVERSARY VARIANT of the concurrent-shortening rule (PR #277 and its alternatives)
OrdFwdRule == TRUE        \* forward the Holder's messages to the second Shortener
OrdFwdUntil == TRUE       \* ... only until the Holder's confirmation runs
OrdPassCommitted == TRUE  \* at the confirmation pass the committed target, not End

\* req-none: ORD-OMIT-1 — the omitted mechanisms (encodings, session setup, op:abort, break, gc, op:get, wants-partial, malformed or failing flushes) have no definition at all in this module
\* req-none: ORD-ABS-1 — handoff is modelled only by the sessions the deposit, give and withdraw travel on (OrdHandOff, OrdDecode, the gift items of OrdTurn); certificates and gift bytes have no definition
\* req-none: ORD-SES-2 — every session exists from the start: chan is defined on all of Pairs in Init and nothing models setup
\* req-none: ORD-FL-5 — no rule of its own: OrdTurn's flush turn has no guard on an outstanding flush of the vat, and nothing forwards the Holder's messages after the confirmation (routing goes by End into the new promise)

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
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  pingpong |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y |-> P("B", Obj("a"),   T("x"), TRUE,  Obj("bob")),
                         z |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  pingpong3 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A", a2 |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a", "a2"}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y  |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("y2")),
                         y2 |-> P("A", Obj("bob"), T("y"), TRUE,  Obj("a2")),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  bounceq |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Obj("a")),
                         z |-> P("A", Ans("x"),   S("x"), TRUE,  Obj("a")),
                         u |-> P("A", Ans("z"),   S("z"), FALSE, None),
                         w |-> P("A", Ans("z"),   S("u"), FALSE, None)]]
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
\* req: ORD-SES-1
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
CellKinds == {"obj", "pending", "remote", "fwd", "res", "flush"}
WireOps   == {"deliver", "fulfill", "listen", "deposit", "withdraw", "flush"}
ItemKinds == {"app", "resolve", "deposit", "withdraw", "flush"}

(***************************************************************************)
(* Helper operators of the Contract.                                       *)
(***************************************************************************)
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

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history, byp>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals, byp>>

(***************************************************************************)
(* States as records, and committing one.                                  *)
(***************************************************************************)
OrdCur == [chan |-> chan, runq |-> runq, cells |-> cells, sent |-> sent,
           delivered |-> delivered, deposits |-> deposits,
           withdrawals |-> withdrawals, history |-> history, byp |-> byp]

\* req: ORD-VAT-2
OrdSet(s) == /\ chan' = s.chan
             /\ runq' = s.runq
             /\ cells' = s.cells
             /\ sent' = s.sent
             /\ delivered' = s.delivered
             /\ deposits' = s.deposits
             /\ withdrawals' = s.withdrawals
             /\ history' = s.history
             /\ byp' = s.byp

(***************************************************************************)
(* History (ORD-HIST-1).                                                   *)
(***************************************************************************)
\* req: ORD-HIST-1
OrdNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"

\* req: ORD-HIST-1
OrdF(m) == Prog[m].from \o ":" \o OrdNameStr(Prog[m].on)

\* req: ORD-HIST-1
OrdN(s, m) ==
  LET v == Prog[m].from
      Q == s.sent[v]
      k == CHOOSE i \in 1..Len(Q) : Q[i].msg = m
  IN Cardinality({i \in 1..k : Q[i].ref = Q[k].ref})

\* req: ORD-HIST-1
OrdLabel(M) ==
  CASE M.op = "deliver" -> "op:deliver " \o M.msg \o " on " \o OrdF(M.msg)
    [] M.op = "flush" -> "op:flush"
    [] M.op = "fulfill" /\ M.to[3][1] = "fl" -> "fulfill (flush confirmation)"
    [] M.op = "fulfill" /\ M.to[3][1] # "fl" -> "fulfill " \o M.val.t
    [] M.op = "listen" -> "op:listen"
    [] M.op = "deposit" -> "deposit-gift"
    [] M.op = "withdraw" -> "withdraw-gift"

\* req: ORD-HIST-1
OrdWireRec(s, type, p, q, u, v, M) ==
  IF M.op = "deliver"
  THEN [type |-> type, proc |-> p, peer |-> q, msg |-> <<u, v, M>>,
        label |-> OrdLabel(M), flow |-> OrdF(M.msg), seq |-> OrdN(s, M.msg)]
  ELSE [type |-> type, proc |-> p, peer |-> q, msg |-> <<u, v, M>>,
        label |-> OrdLabel(M)]

\* req: ORD-HIST-1
OrdRouteRec(s, v, m) ==
  [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>,
   label |-> "route " \o m, flow |-> OrdF(m), seq |-> OrdN(s, m)]

\* req: ORD-HIST-1
OrdDeliverRec(s, v, m, o) ==
  [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>,
   label |-> "deliver " \o m \o " to " \o o, flow |-> OrdF(m),
   seq |-> OrdN(s, m), final |-> TRUE]

OrdLocalRec(v, l) ==
  [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> l]

(***************************************************************************)
(* Sessions and cells.                                                     *)
(***************************************************************************)
\* req: ORD-SES-1, ORD-HIST-1
OrdSend(s, u, v, M) ==
  [s EXCEPT !.chan[<<u, v>>] = Append(@, M),
            !.history = Append(@, OrdWireRec(s, "send", u, v, u, v, M))]

OrdNewCell(cs, c, rec) == (c :> rec) @@ cs

OrdPendingRec(v, L) == [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> L]

OrdResRec(v, c) == [k |-> "res", vat |-> v, for |-> c]

\* A question q of vat v toward w for answer position pos, with resolve-me rm
\* req: ORD-SEND-3, ORD-REF-6, ORD-RES-5
OrdQuestion(s, v, q, w, pos, rm) ==
  LET s1 == [s EXCEPT !.cells = OrdNewCell(@, q,
                 [k |-> "remote", vat |-> v, peer |-> w,
                  to |-> [t |-> "answer", pos |-> pos], isProm |-> TRUE,
                  listened |-> (rm # None), ls |-> {}])]
  IN IF rm = None THEN s1
     ELSE [s1 EXCEPT !.cells = OrdNewCell(@, rm, OrdResRec(v, q))]

\* The effect of a listen by v on its remote promise c
\* req: ORD-LSN-1
OrdDoListen(s, v, c) ==
  LET r  == <<"res", v, c>>
      s1 == [s EXCEPT !.cells = OrdNewCell(@, r, OrdResRec(v, c))]
      s2 == [s1 EXCEPT !.cells[c].listened = TRUE]
  IN OrdSend(s2, v, s.cells[c].peer,
             [op |-> "listen", to |-> s.cells[c].to, rm |-> r])

\* Adding listener l to cells[e].ls, listening on e if it is an unlistened remote cell
\* req: ORD-LSN-3
OrdAddLis(s, e, l) ==
  LET s1 == [s EXCEPT !.cells[e].ls = @ \cup {l}]
  IN IF s1.cells[e].k = "remote" /\ ~s1.cells[e].listened
     THEN OrdDoListen(s1, s1.cells[e].vat, e)
     ELSE s1

\* "fulfill with x": v sends a fulfill of u's resolver r
\* req: ORD-REF-2
OrdFulfill(s, v, u, r, x) ==
  OrdSend(s, v, u, [op |-> "fulfill", to |-> r, val |-> x])

\* ORD-RES-3 and ORD-RES-4: v notifies <<u, r>> with its remote cell e
\* req: ORD-RES-3, ORD-RES-4, ORD-REF-2
OrdHandOff(s, v, u, r, e) ==
  LET ce == s.cells[e] IN
  IF ce.peer = u
  THEN OrdFulfill(s, v, u, r, [t |-> ce.to.t, pos |-> ce.to.pos])
  ELSE LET g  == <<"g", r>>
           s1 == OrdSend(s, v, ce.peer,
                         [op |-> "deposit", gift |-> g,
                          val |-> [t |-> ce.to.t, pos |-> ce.to.pos]])
       IN OrdFulfill(s1, v, u, r, [t |-> "give", gift |-> g, exporter |-> ce.peer])

\* ORD-FL-1: instead of ORD-RES-3 / ORD-RES-4, send op:flush
\* req: ORD-FL-1
OrdFlushOut(s, v, u, r, e) ==
  LET fl == <<"fl", v, u, r>>
      cc == <<"res", v, fl>>
      s1 == [s EXCEPT !.cells = OrdNewCell(OrdNewCell(@, fl,
                 [k |-> "flush", vat |-> v, lis |-> <<u, r>>, tgt |-> e]),
                 cc, OrdResRec(v, fl))]
  IN OrdSend(s1, v, u, [op |-> "flush", to |-> r, confirm |-> cc])

\* Vat v notifies listener l = <<u, r>> with cell c: the states it may lead to
\* req: ORD-RES-1, ORD-RES-2, ORD-RES-6, ORD-FL-1
OrdNotify(s, v, l, c) ==
  LET u  == l[1]
      r  == l[2]
      e  == End(s.cells, c)
      ce == s.cells[e]
  IN IF u = v
     THEN <<[s EXCEPT !.runq[v] = Append(@, [k |-> "resolve", res |-> r, val |-> e])]>>
     ELSE CASE ce.k = "obj" ->
                 <<OrdFulfill(s, v, u, r, [t |-> "import-object", pos |-> e])>>
            [] ce.k = "pending" ->
                 <<OrdFulfill(s, v, u, r, [t |-> "import-promise", pos |-> e]),
                   OrdAddLis(s, e, l)>>
            [] ce.k = "remote" ->
                 <<IF Flush THEN OrdFlushOut(s, v, u, r, e)
                            ELSE OrdHandOff(s, v, u, r, e)>>
                 \o (IF ce.isProm THEN <<OrdAddLis(s, e, l)>> ELSE <<>>)
            [] OTHER -> <<>>

\* ORD-FL-4's notification: never ORD-FL-1, never a defer
\* req: ORD-FL-4
OrdNotifyConfirm(s, v, u, r, e) ==
  LET ce == s.cells[e] IN
  CASE ce.k = "obj" ->
         <<OrdFulfill(s, v, u, r, [t |-> "import-object", pos |-> e])>>
    [] ce.k = "pending" ->
         <<OrdFulfill(s, v, u, r, [t |-> "import-promise", pos |-> e])>>
    [] ce.k = "remote" -> <<OrdHandOff(s, v, u, r, e)>>
    [] OTHER -> <<>>

(***************************************************************************)
(* Sequences of alternatives.  The alternatives a step may take are kept   *)
(* in sequences, not sets, so that TLC never compares two states (records  *)
(* whose fields, such as a wire message's "to", hold values TLC cannot     *)
(* compare).                                                               *)
(***************************************************************************)
RECURSIVE OrdFlat(_)
OrdFlat(SS) == IF Len(SS) = 0 THEN <<>> ELSE Head(SS) \o OrdFlat(Tail(SS))

RECURSIVE OrdSeqOf(_)
OrdSeqOf(S) == IF S = {} THEN <<>>
               ELSE LET x == CHOOSE y \in S : TRUE IN <<x>> \o OrdSeqOf(S \ {x})

(***************************************************************************)
(* Routing and resolution (mutually recursive).                            *)
(***************************************************************************)
RECURSIVE OrdRoute(_, _, _, _, _), OrdResolve(_, _, _, _), OrdMix(_, _, _, _, _)

\* Route(v, c, m, a): the states vat v's routing of m on c may lead to
\* req: ORD-REF-3, ORD-REF-6, ORD-VAT-1
OrdRoute(s, v, c, m, a) ==
  LET e  == End(s.cells, c)
      ce == s.cells[e]
      fq == <<"fq", v, <<"m", m>>>>
      Fw(rm) == OrdSend(OrdQuestion(s, v, fq, ce.peer, <<"m", m>>, rm), v, ce.peer,
                        [op |-> "deliver", to |-> ce.to, msg |-> m,
                         ans |-> <<"m", m>>, rm |-> rm])
  IN CASE ce.k = "obj" ->
            <<[s EXCEPT !.runq[v] = Append(@, [k |-> "app", obj |-> e, msg |-> m, ans |-> a]),
                        !.history = Append(@, OrdRouteRec(s, v, m))]>>
       [] ce.k = "pending" ->
            <<[s EXCEPT !.cells[e].q = Append(@, [msg |-> m, ans |-> a]),
                        !.history = Append(@, OrdRouteRec(s, v, m))]>>
       [] ce.k = "remote" /\ a = None ->
            <<OrdSend(s, v, ce.peer,
                      [op |-> "deliver", to |-> ce.to, msg |-> m, ans |-> None, rm |-> None])>>
       [] ce.k = "remote" /\ a # None ->
            OrdResolve(Fw(None), v, a, fq) \o OrdResolve(Fw(<<"res", v, fq>>), v, a, fq)
       [] OTHER -> <<>>

\* Vat v resolves its pending cell p to c: ORD-PROM-1, or ORD-PROM-5's hold
\* req: ORD-PROM-1, ORD-PROM-5
OrdResolve(s, v, p, c) ==
  LET e     == End(s.cells, c)
      ce    == s.cells[e]
      unres == ce.k = "pending" \/ (ce.k = "remote" /\ ce.isProm)
      r     == <<"res", v, p>>
      held  == OrdAddLis(IF r \in DOMAIN s.cells THEN s
                         ELSE [s EXCEPT !.cells = OrdNewCell(@, r, OrdResRec(v, p))],
                         e, <<v, r>>)
      old   == s.cells[p]
      s0    == [s EXCEPT !.cells[p] = [k |-> "fwd", vat |-> v, to |-> c]]
  IN IF old.k # "pending" THEN <<>>
     ELSE (IF unres THEN <<held>> ELSE <<>>) \o OrdMix(s0, v, c, old.q, old.ls)

\* Every interleaving of the routings of Q (in order) and the notifications of L (any order)
\* req: ORD-PROM-2
OrdMix(s, v, c, Q, L) ==
  IF Len(Q) = 0 /\ L = {} THEN <<s>>
  ELSE LET R  == IF Len(Q) = 0 THEN <<>>
                 ELSE OrdRoute(s, v, c, Head(Q).msg, Head(Q).ans)
           LS == OrdSeqOf(L)
       IN OrdFlat([i \in 1..Len(R) |-> OrdMix(R[i], v, c, Tail(Q), L)])
          \o OrdFlat([j \in 1..Len(LS) |->
                LET N == OrdNotify(s, v, LS[j], c)
                IN OrdFlat([i \in 1..Len(N) |-> OrdMix(N[i], v, c, Q, L \ {LS[j]})])])

\* Vat v's resolver for its remote cell f runs with c
\* req: ORD-PROM-3
OrdResolveRemote(s, v, f, c) ==
  LET old == s.cells[f]
      s0  == [s EXCEPT !.cells[f] = [k |-> "fwd", vat |-> v, to |-> c]]
  IN OrdMix(s0, v, c, <<>>, old.ls)

(***************************************************************************)
(* Sending a workload message.                                             *)
(***************************************************************************)
\* req: ORD-SEND-2, ORD-SEND-3, ORD-SEND-4
OrdSendApp(s, v, m) ==
  LET r  == RefCell(v, Prog[m].on)
      e  == End(s.cells, r)
      ce == s.cells[e]
      s1 == [s EXCEPT !.sent[v] = Append(@, [ref |-> r, msg |-> m, via |-> e])]
      qc == <<"q", v, <<"m", m>>>>
      s2 == [s1 EXCEPT !.cells = OrdNewCell(@, qc, OrdPendingRec(v, {}))]
      Q(rm) == OrdSend(OrdQuestion(s1, v, qc, ce.peer, <<"m", m>>, rm), v, ce.peer,
                       [op |-> "deliver", to |-> ce.to, msg |-> m,
                        ans |-> <<"m", m>>, rm |-> rm])
  IN IF ~Prog[m].answer
     THEN OrdRoute(s1, v, r, m, None)
     ELSE CASE ce.k = "obj" ->
                 <<[s2 EXCEPT !.runq[v] = Append(@, [k |-> "app", obj |-> e, msg |-> m, ans |-> qc]),
                              !.history = Append(@, OrdRouteRec(s1, v, m))]>>
            [] ce.k = "pending" ->
                 <<[s2 EXCEPT !.cells[e].q = Append(@, [msg |-> m, ans |-> qc]),
                              !.history = Append(@, OrdRouteRec(s1, v, m))]>>
            [] ce.k = "remote" -> <<Q(None), Q(<<"res", v, qc>>)>>
            [] OTHER -> <<>>

(***************************************************************************)
(* Decoding a value at v received from u: a sequence of [st, cell].        *)
(***************************************************************************)
\* req: ORD-RES-5, ORD-REF-2
OrdDecode(s, v, u, x) ==
  CASE x.t \in {"import-object", "import-promise"} ->
         LET c == <<"imp", v, u, x.pos>> IN
         <<[st |-> IF c \in DOMAIN s.cells THEN s
                   ELSE [s EXCEPT !.cells = OrdNewCell(@, c,
                           [k |-> "remote", vat |-> v, peer |-> u,
                            to |-> [t |-> "export", pos |-> x.pos],
                            isProm |-> (x.t = "import-promise"),
                            listened |-> FALSE, ls |-> {}])],
            cell |-> c]>>
    [] x.t = "export" -> <<[st |-> s, cell |-> x.pos]>>
    [] x.t = "answer" -> <<[st |-> s, cell |-> <<"ans", v, u, x.pos>>]>>
    [] x.t = "give" ->
         LET g  == x.gift
             w  == x.exporter
             qg == <<"q", v, g>>
             W(rm) == [st |-> OrdSend(OrdQuestion(s, v, qg, w, g, rm), v, w,
                                      [op |-> "withdraw", gift |-> g, rm |-> rm]),
                       cell |-> qg]
         IN <<W(None), W(<<"res", v, qg>>)>>
    [] OTHER -> <<>>

(***************************************************************************)
(* Receipt of wire message M by v from u (after its removal).              *)
(***************************************************************************)
\* ADVERSARY: PR #277 forwarding of the Holder u's messages to the second Shortener
OrdActiveByp(s, u, v, t) ==
  {b \in s.byp : /\ OrdFwdRule /\ b.v = v /\ b.holder = u
                 /\ (~OrdFwdUntil \/ s.cells[b.fl].k = "flush")
                 /\ ~\E i \in 1..Len(s.chan[<<v, b.old.peer>>]) :
                       /\ s.chan[<<v, b.old.peer>>][i].op = "fulfill"
                       /\ s.chan[<<v, b.old.peer>>][i].val = [t |-> "import-object", pos |-> <<"res", v, s.cells[b.f].to>>]
                 /\ End([s.cells EXCEPT ![b.f] = b.old], t) = b.f}
OrdRouteByp(s, u, v, t, m, a) ==
  LET B == OrdActiveByp(s, u, v, t) IN
  IF B = {} THEN OrdRoute(s, v, t, m, a)
  ELSE LET b == CHOOSE bb \in B : TRUE
           R == OrdRoute([s EXCEPT !.cells[b.f] = b.old], v, t, m, a)
       IN [i \in 1..Len(R) |-> [R[i] EXCEPT !.cells[b.f] = s.cells[b.f]]]

\* req: ORD-RECV-1
OrdTarget(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

\* req: ORD-RECV-1, ORD-RECV-2, ORD-RECV-3, ORD-LSN-2, ORD-FL-2, ORD-VAT-1
OrdReceipt(s, u, v, M) ==
  CASE M.op = "deliver" ->
         LET t == OrdTarget(v, u, M.to)
             a == <<"ans", v, u, M.ans>>
         IN IF M.ans = None
            THEN OrdRouteByp(s, u, v, t, M.msg, None)
            ELSE OrdRouteByp([s EXCEPT !.cells = OrdNewCell(@, a,
                             OrdPendingRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {}))],
                          u, v, t, M.msg, a)
    [] M.op = "fulfill" ->
         LET D == OrdDecode(s, v, u, M.val) IN
         [i \in 1..Len(D) |->
            [D[i].st EXCEPT !.runq[v] = Append(@, [k |-> "resolve", res |-> M.to, val |-> D[i].cell])]]
    [] M.op = "listen" ->
         LET t == OrdTarget(v, u, M.to)
             e == End(s.cells, t)
         IN IF e = t
            THEN (IF s.cells[t].k \in {"pending", "remote"}
                  THEN <<OrdAddLis(s, t, <<u, M.rm>>)>> ELSE <<>>)
            ELSE OrdNotify(s, v, <<u, M.rm>>, e)
    [] M.op = "deposit" ->
         LET D == OrdDecode(s, v, u, M.val) IN
         [i \in 1..Len(D) |->
            [D[i].st EXCEPT !.runq[v] = Append(@, [k |-> "deposit", gift |-> M.gift, cell |-> D[i].cell])]]
    [] M.op = "withdraw" ->
         LET a == <<"ans", v, u, M.gift>> IN
         <<[s EXCEPT !.cells = OrdNewCell(@, a,
                       OrdPendingRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {})),
                     !.runq[v] = Append(@, [k |-> "withdraw", gift |-> M.gift, ans |-> a])]>>
    [] M.op = "flush" ->
         <<[s EXCEPT !.runq[v] = Append(@, [k |-> "flush", res |-> M.to,
                                             confirm |-> M.confirm, from |-> u])]>>
    [] OTHER -> <<>>

(***************************************************************************)
(* Turns: vat v runs item it (already removed from its run queue).         *)
(***************************************************************************)
\* req: ORD-DLV-1
OrdAppTurn(s, v, it) ==
  LET o  == it.obj
      m  == it.msg
      s1 == [s EXCEPT !.delivered[o[2]] = Append(@, m),
                      !.history = Append(@, OrdDeliverRec(s, v, m, o[2]))]
      M2 == {m2 \in Msgs : Prog[m2].after = <<"turn", m>>}
      S2 == IF M2 = {} THEN <<s1>>
            ELSE OrdSendApp(s1, v, CHOOSE m2 \in M2 : TRUE)
  IN IF it.ans = None THEN S2
     ELSE OrdFlat([i \in 1..Len(S2) |-> OrdResolve(S2[i], v, it.ans, RefCell(v, Prog[m].result))])

\* req: ORD-DLV-2, ORD-FL-4
OrdResolveTurn(s, v, it) ==
  LET r == it.res
      c == it.val
      f == s.cells[r].for
  IN CASE s.cells[f].k = "pending" -> OrdResolve(s, v, f, c)
       [] s.cells[f].k = "remote"  -> OrdResolveRemote(s, v, f, c)
       [] s.cells[f].k = "flush"   ->
            LET old == s.cells[f]
                s1  == [s EXCEPT !.cells[f] = [k |-> "fwd", vat |-> v, to |-> c]]
                B   == {b \in s.byp : b.v = v /\ b.f = old.tgt}
            IN IF OrdPassCommitted /\ B # {}
               THEN LET b == CHOOSE bb \in B : TRUE
                        X == OrdHandOff([s1 EXCEPT !.cells[old.tgt] = b.old], v, old.lis[1], c[4], old.tgt)
                    IN <<[X EXCEPT !.cells[old.tgt] = s1.cells[old.tgt]]>>
               ELSE OrdNotifyConfirm(s1, v, old.lis[1], c[4], End(s1.cells, old.tgt))
       [] OTHER -> <<>>

\* req: ORD-GIFT-1
OrdDepositTurn(s, v, it) ==
  LET g  == it.gift
      c  == it.cell
      s1 == [s EXCEPT !.deposits[v] = @ \cup {<<g, c>>}]
      W  == {w \in s.withdrawals[v] : w[1] = g}
  IN IF W = {} THEN <<s1>>
     ELSE OrdResolve(s1, v, (CHOOSE w \in W : TRUE)[2], c)

\* req: ORD-GIFT-2
OrdWithdrawTurn(s, v, it) ==
  LET g  == it.gift
      a  == it.ans
      s1 == [s EXCEPT !.withdrawals[v] = @ \cup {<<g, a>>}]
      D  == {d \in s.deposits[v] : d[1] = g}
  IN IF D = {} THEN <<s1>>
     ELSE OrdResolve(s1, v, a, (CHOOSE d \in D : TRUE)[2])

\* The Holder's flush turn
\* req: ORD-FL-3
OrdFlushTurn(s, v, it) ==
  LET r  == it.res
      f  == s.cells[r].for
      fp == <<"fp", v, r>>
      r2 == <<"res", v, fp>>
      s1 == [s EXCEPT !.cells = OrdNewCell(OrdNewCell(@, fp, OrdPendingRec(v, {})),
                                           r2, OrdResRec(v, fp))]
      Out == {fl \in DOMAIN s.cells : fl[1] = "fl" /\ fl[2] = v /\ s.cells[fl].k = "flush"}
      s1b == [s1 EXCEPT !.byp = @ \cup {[v |-> v, f |-> f, fl |-> fl, holder |-> s.cells[fl].lis[1],
                                           old |-> [s.cells[f] EXCEPT !.ls = {}]] : fl \in Out}]
      R  == OrdResolveRemote(s1b, v, f, fp)
  IN IF s.cells[f].k # "remote" THEN <<>>
     ELSE [i \in 1..Len(R) |->
             OrdFulfill(R[i], v, it.from, it.confirm, [t |-> "import-object", pos |-> r2])]

OrdTurn(s, v, it) ==
  CASE it.k = "app"      -> OrdAppTurn(s, v, it)
    [] it.k = "resolve"  -> OrdResolveTurn([s EXCEPT !.history = Append(@, OrdLocalRec(v, "resolve"))], v, it)
    [] it.k = "deposit"  -> OrdDepositTurn([s EXCEPT !.history = Append(@, OrdLocalRec(v, "deposit-gift turn"))], v, it)
    [] it.k = "withdraw" -> OrdWithdrawTurn([s EXCEPT !.history = Append(@, OrdLocalRec(v, "withdraw-gift turn"))], v, it)
    [] it.k = "flush"    -> OrdFlushTurn([s EXCEPT !.history = Append(@, OrdLocalRec(v, "flush turn"))], v, it)
    [] OTHER -> <<>>

(***************************************************************************)
(* Init and the actions.                                                   *)
(***************************************************************************)
\* req: ORD-WL-2
OrdInitCells ==
  {Obj(o) : o \in Objects}
  \cup UNION {{<<"imp", v, Home[o], Obj(o)>> : o \in {x \in Holds[v] : Home[x] # v}} : v \in Vats}

\* req: ORD-WL-2
Init ==
  /\ chan = [p \in Pairs |-> <<>>]
  /\ runq = [v \in Vats |-> <<>>]
  /\ cells = [c \in OrdInitCells |->
                IF c[1] = "obj" THEN [k |-> "obj", vat |-> Home[c[2]]]
                ELSE [k |-> "remote", vat |-> c[2], peer |-> c[3],
                      to |-> [t |-> "export", pos |-> c[4]], isProm |-> FALSE,
                      listened |-> FALSE, ls |-> {}]]
  /\ sent = [v \in Vats |-> <<>>]
  /\ delivered = [o \in Objects |-> <<>>]
  /\ deposits = [v \in Vats |-> {}]
  /\ withdrawals = [v \in Vats |-> {}]
  /\ history = <<>>
  /\ byp = {}

\* req: ORD-SEND-1
AppSend(v, m) ==
  /\ Prog[m].from = v
  /\ m \notin SentMsgs
  /\ \/ Prog[m].after = <<"start">>
     \/ Prog[m].after[1] = "sent" /\ Prog[m].after[2] \in SentMsgs
  /\ LET X == OrdSendApp(OrdCur, v, m) IN \E i \in 1..Len(X) : OrdSet(X[i])

\* req: ORD-SES-1, ORD-RECV-4
Receive(u, v) ==
  /\ chan[<<u, v>>] # <<>>
  /\ LET M  == Head(chan[<<u, v>>])
         s0 == [OrdCur EXCEPT !.chan[<<u, v>>] = Tail(@),
                              !.history = Append(@, OrdWireRec(OrdCur, "deliver", v, u, u, v, M))]
         X  == OrdReceipt(s0, u, v, M)
     IN \E i \in 1..Len(X) : OrdSet(X[i])

\* req: ORD-VAT-3
Deliver(v) ==
  /\ runq[v] # <<>>
  /\ LET s0 == [OrdCur EXCEPT !.runq[v] = Tail(@)]
         X  == OrdTurn(s0, v, Head(runq[v]))
     IN \E i \in 1..Len(X) : OrdSet(X[i])

\* req: ORD-LSN-1
Listen(v, c) ==
  /\ c \in DOMAIN cells
  /\ v = cells[c].vat
  /\ cells[c].k = "remote"
  /\ cells[c].isProm
  /\ ~cells[c].listened
  /\ OrdSet(OrdDoListen(OrdCur, v, c))

\* req: ORD-TERM-1
Terminating == Done /\ UNCHANGED vars

\* req: ORD-VAT-2
Next == \/ \E v \in Vats, m \in Msgs : AppSend(v, m)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E c \in DOMAIN cells : Listen(cells[c].vat, c)
        \/ Terminating

Spec == Init /\ [][Next]_vars

=============================================================================
