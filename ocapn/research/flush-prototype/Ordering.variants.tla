---- MODULE Ordering ----
\* Scratch prototype of the ordering node with op:flush (reviser's own; not the generated model).
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANTS Workload, Flush, Variant, Narrow

None    == <<"none">>
Obj(o)  == <<"obj", o>>
Ans(m)  == <<"ans", m>>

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
  bounceq |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Obj("a")),
                         z |-> P("A", Ans("x"),   S("x"), TRUE,  Obj("a")),
                         u |-> P("A", Ans("z"),   S("z"), FALSE, None),
                         w |-> P("A", Ans("z"),   S("u"), FALSE, None)]],
  pp3 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A", a2 |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a", "a2"}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y  |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("y2")),
                         y2 |-> P("A", Obj("bob"), T("y"), TRUE,  Obj("a2")),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  pp4 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A", a2 |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a", "a2"}],
               prog |-> [x  |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y  |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("y2")),
                         y2 |-> P("A", Obj("bob"), T("y"), TRUE,  Ans("y3")),
                         y3 |-> P("B", Obj("a2"),  T("y2"), TRUE, Obj("a2")),
                         z  |-> P("A", Ans("x"),   S("x"), FALSE, None),
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  cycle   |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
               holds |-> [A |-> {"bob"}, B |-> {"a"}],
               prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                         y |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("x")),
                         z |-> P("A", Ans("x"),   S("x"), FALSE, None)]]
   ]

Vats    == WL[Workload].vats
Home    == WL[Workload].home
Objects == DOMAIN Home
Holds   == WL[Workload].holds
Prog    == WL[Workload].prog
Msgs    == DOMAIN Prog
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
CellKinds == {"obj", "pending", "remote", "fwd", "res", "flush", "flushed"}
WireOps   == {"deliver", "fulfill", "listen", "deposit", "withdraw", "flush"}
ItemKinds == {"app", "resolve", "deposit", "withdraw", "flush"}

VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals>>

RECURSIVE End(_, _)
End(cs, c) == IF cs[c].k = "fwd" THEN End(cs, cs[c].to) ELSE c

RefCell(v, n) ==
  IF n[1] = "obj" THEN (IF Home[n[2]] = v THEN n ELSE <<"imp", v, Home[n[2]], n>>)
  ELSE <<"q", v, <<"m", n[2]>>>>

SentMsgs == UNION {{sent[v][i].msg : i \in 1..Len(sent[v])} : v \in Vats}

Done == /\ Msgs \subseteq SentMsgs
        /\ \A p \in Pairs : chan[p] = <<>>
        /\ \A v \in Vats : runq[v] = <<>>

\* ---------------------------------------------------------------- state-passing helpers
OrdSt == [chan |-> chan, runq |-> runq, cells |-> cells, sent |-> sent, delivered |-> delivered,
          deposits |-> deposits, withdrawals |-> withdrawals, history |-> history]

OrdGo(T) == \E s \in T : /\ chan' = s.chan /\ runq' = s.runq /\ cells' = s.cells /\ sent' = s.sent
                         /\ delivered' = s.delivered /\ deposits' = s.deposits
                         /\ withdrawals' = s.withdrawals /\ history' = s.history

OrdThen(T, F(_)) == UNION {F(s) : s \in T}

OrdPut(s, c, r) == [s EXCEPT !.cells = (c :> r) @@ @]
OrdSetCell(s, c, r) == [s EXCEPT !.cells[c] = r]

OrdNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"
OrdF(m) == Prog[m].from \o ":" \o OrdNameStr(Prog[m].on)
OrdN(s, m) == LET sq == s.sent[Prog[m].from]
                  i == CHOOSE j \in 1..Len(sq) : sq[j].msg = m
              IN Cardinality({j \in 1..i : sq[j].ref = sq[i].ref})

OrdLabel(M) ==
  CASE M.op = "deliver"  -> "op:deliver " \o M.msg \o " on " \o OrdF(M.msg)
    [] M.op = "fulfill"  -> IF M.to[1] = "res" /\ M.to[3][1] = "fl" THEN "fulfill (flush confirmation)"
                            ELSE IF M.to[1] = "res" /\ M.to[3][1] = "fp" THEN "fulfill (after flush) " \o M.val.t
                            ELSE "fulfill " \o M.val.t
    [] M.op = "listen"   -> "op:listen"
    [] M.op = "deposit"  -> "deposit-gift"
    [] M.op = "withdraw" -> "withdraw-gift"
    [] M.op = "flush"    -> "op:flush"

OrdSend(s, u, v, M) ==
  LET base == [type |-> "send", proc |-> u, peer |-> v, msg |-> <<u, v, M>>, label |-> OrdLabel(M)]
      rec == IF M.op = "deliver" THEN base @@ [flow |-> OrdF(M.msg), seq |-> OrdN(s, M.msg)] ELSE base
  IN [s EXCEPT !.chan[<<u, v>>] = Append(@, M), !.history = Append(@, rec)]

OrdLocal(s, v, lbl) == [s EXCEPT !.history = Append(@, [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> lbl])]
OrdRouteRec(s, v, m) == [s EXCEPT !.history = Append(@, [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>,
                              label |-> "route " \o m, flow |-> OrdF(m), seq |-> OrdN(s, m)])]
OrdEnq(s, v, it) == [s EXCEPT !.runq[v] = Append(@, it)]

OrdUnresolvedProm(cs, e) == cs[e].k = "pending" \/ (cs[e].k = "remote" /\ cs[e].isProm)

\* listen (ORD-LSN-1 effect)
OrdDoListen(s, v, c) ==
  LET r == <<"res", v, c>>
      s1 == OrdPut(s, r, [k |-> "res", vat |-> v, for |-> c])
      s2 == [s1 EXCEPT !.cells[c].listened = TRUE]
  IN OrdSend(s2, v, s.cells[c].peer, [op |-> "listen", to |-> s.cells[c].to, rm |-> r])

\* add listener to cells[e].ls with ORD-LSN-3
OrdAddL(s, e, l) ==
  LET s1 == [s EXCEPT !.cells[e].ls = @ \cup {l}]
  IN IF s1.cells[e].k = "remote" /\ ~s1.cells[e].listened THEN OrdDoListen(s1, s1.cells[e].vat, e) ELSE s1

\* ---------------------------------------------------------------- notification
RECURSIVE OrdNotify(_, _, _, _), OrdResolve(_, _, _, _), OrdRoute(_, _, _, _, _, _), OrdMix(_, _, _, _, _), OrdNotifyAll(_, _, _, _)

OrdFulfill(s, v, u, r, x) == OrdSend(s, v, u, [op |-> "fulfill", to |-> r, val |-> x])

\* RES-3 / RES-4 for wire address (peer w, desc d) to listener <<u, r>>
OrdPass(s, v, u, r, w, d) ==
  IF w = u THEN OrdFulfill(s, v, u, r, [t |-> d.t, pos |-> d.pos])
  ELSE LET g == <<"g", r>>
           s1 == OrdSend(s, v, w, [op |-> "deposit", gift |-> g, val |-> [t |-> d.t, pos |-> d.pos]])
       IN OrdFulfill(s1, v, u, r, [t |-> "give", gift |-> g, exporter |-> w])

\* ORD-FL-1
OrdFlush(s, v, u, r, e) ==
  LET fl == <<"fl", v, u, r>>
      cc == <<"res", v, fl>>
      s1 == OrdPut(s, fl, [k |-> "flush", vat |-> v, lis |-> <<u, r>>, tgt |-> e,
                           peer |-> s.cells[e].peer, to |-> s.cells[e].to])
      s2 == OrdPut(s1, cc, [k |-> "res", vat |-> v, for |-> fl])
  IN OrdSend(s2, v, u, [op |-> "flush", to |-> r, confirm |-> cc])

OrdNotify(s, v, l, c) ==
  LET u == l[1]  r == l[2]  e == End(s.cells, c)  ce == s.cells[e]
  IN IF u = v THEN {OrdEnq(s, v, [k |-> "resolve", res |-> r, val |-> e])}
     ELSE CASE ce.k = "obj"     -> {OrdFulfill(s, v, u, r, [t |-> "import-object", pos |-> e])}
            [] ce.k = "pending" -> {OrdFulfill(s, v, u, r, [t |-> "import-promise", pos |-> e])} \cup (IF Narrow THEN {} ELSE {OrdAddL(s, e, l)})
            [] ce.k = "remote"  -> (IF Flush THEN {OrdFlush(s, v, u, r, e)} ELSE {OrdPass(s, v, u, r, ce.peer, ce.to)})
                                   \cup (IF ce.isProm /\ ~Narrow THEN {OrdAddL(s, e, l)} ELSE {})

\* notify each listener in L (a set) with c, in any order
OrdNotifyAll(s, v, L, c) ==
  IF L = {} THEN {s} ELSE UNION {OrdThen(OrdNotify(s, v, l, c), LAMBDA t : OrdNotifyAll(t, v, L \ {l}, c)) : l \in L}

\* interleave routing of Q (in order) with notifications of L (any order, any position)
OrdMix(s, v, Q, L, c) ==
  IF Q = <<>> /\ L = {} THEN {s}
  ELSE (IF Q # <<>> THEN OrdThen(OrdRoute(s, v, c, Head(Q).msg, Head(Q).ans, {}),
                                 LAMBDA t : OrdMix(t, v, Tail(Q), L, c)) ELSE {})
       \cup UNION {OrdThen(OrdNotify(s, v, l, c), LAMBDA t : OrdMix(t, v, Q, L \ {l}, c)) : l \in L}

\* ORD-PROM-1 / ORD-PROM-5: resolve pending p of v to c
OrdResolve(s, v, p, c) ==
  LET e == End(s.cells, c)
      Q == s.cells[p].q
      L == s.cells[p].ls
      fwd == OrdMix(OrdSetCell(s, p, [k |-> "fwd", vat |-> v, to |-> c]), v, Q, L, c)
      r == <<"res", v, p>>
      hold == LET s1 == IF r \in DOMAIN s.cells THEN s ELSE OrdPut(s, r, [k |-> "res", vat |-> v, for |-> p])
              IN {OrdAddL(s1, e, <<v, r>>)}
  IN fwd \cup (IF OrdUnresolvedProm(s.cells, e) /\ ~Narrow THEN hold ELSE {})

\* ORD-PROM-3: resolve remote c of v to c2
OrdResolveRemote(s, v, c, c2) ==
  OrdNotifyAll(OrdSetCell(s, c, [k |-> "fwd", vat |-> v, to |-> c2]), v, s.cells[c].ls, c2)

\* ---------------------------------------------------------------- routing (ORD-REF-3 with answers)
\* hf: None, or [peer, to] the wire address ORD-FL-5 forwards a Holder's message to
OrdRemoteSend(s, v, P, TO, m, a) ==
  IF a = None THEN {OrdSend(s, v, P, [op |-> "deliver", to |-> TO, msg |-> m, ans |-> None, rm |-> None])}
  ELSE LET fq == <<"fq", v, <<"m", m>>>>
       IN UNION {
         LET s1 == OrdPut(s, fq, [k |-> "remote", vat |-> v, peer |-> P, to |-> [t |-> "answer", pos |-> <<"m", m>>],
                                  isProm |-> TRUE, listened |-> (rm # None), ls |-> {}])
             s2 == IF rm = None THEN s1 ELSE OrdPut(s1, rm, [k |-> "res", vat |-> v, for |-> fq])
             s3 == OrdSend(s2, v, P, [op |-> "deliver", to |-> TO, msg |-> m, ans |-> <<"m", m>>, rm |-> rm])
         IN OrdResolve(s3, v, a, fq) : rm \in IF Narrow THEN {<<"res", v, fq>>} ELSE {None, <<"res", v, fq>>}}

OrdRoute(s, v, c, m, a, hf) ==
  IF hf # {} THEN LET h == CHOOSE h \in hf : TRUE IN OrdRemoteSend(s, v, h.peer, h.to, m, a)
  ELSE LET e == End(s.cells, c) IN
    CASE s.cells[e].k = "obj"     -> {OrdEnq(OrdRouteRec(s, v, m), v, [k |-> "app", obj |-> e, msg |-> m, ans |-> a])}
      [] s.cells[e].k = "pending" -> {OrdRouteRec([s EXCEPT !.cells[e].q = Append(@, [msg |-> m, ans |-> a])], v, m)}
      [] s.cells[e].k = "remote"  -> OrdRemoteSend(s, v, s.cells[e].peer, s.cells[e].to, m, a)

\* ORD-FL-5: the first outstanding flush of v to Holder u whose committed target is on the chain from c
RECURSIVE OrdHF(_, _, _, _)
OrdHF(s, v, u, c) ==
  LET F == {f \in DOMAIN s.cells : f[1] = "fl" /\ s.cells[f].k \in {"flush", "flushed"} /\ s.cells[f].vat = v
                                   /\ s.cells[f].lis[1] = u /\ s.cells[f].tgt = c}
  IN IF F # {} THEN LET f == CHOOSE f \in F : TRUE IN {[peer |-> s.cells[f].peer, to |-> s.cells[f].to]}
     ELSE IF s.cells[c].k = "fwd" THEN OrdHF(s, v, u, s.cells[c].to) ELSE {}

\* ---------------------------------------------------------------- sending (ORD-SEND-*)
OrdDoSend(s, v, m) ==
  LET n == Prog[m].on
      r == RefCell(v, n)
      e == End(s.cells, r)
      s0 == [s EXCEPT !.sent[v] = Append(@, [ref |-> r, msg |-> m, via |-> e])]
      qc == <<"q", v, <<"m", m>>>>
  IN IF ~Prog[m].answer THEN OrdRoute(s0, v, r, m, None, {})
     ELSE CASE s.cells[e].k = "obj" ->
                 {OrdEnq(OrdRouteRec(OrdPut(s0, qc, [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> {}]), v, m), v,
                         [k |-> "app", obj |-> e, msg |-> m, ans |-> qc])}
            [] s.cells[e].k = "pending" ->
                 {OrdRouteRec([OrdPut(s0, qc, [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> {}])
                               EXCEPT !.cells[e].q = Append(@, [msg |-> m, ans |-> qc])], v, m)}
            [] s.cells[e].k = "remote" ->
                 { LET s1 == OrdPut(s0, qc, [k |-> "remote", vat |-> v, peer |-> s.cells[e].peer,
                                     to |-> [t |-> "answer", pos |-> <<"m", m>>], isProm |-> TRUE,
                                     listened |-> (rm # None), ls |-> {}])
                       s2 == IF rm = None THEN s1 ELSE OrdPut(s1, rm, [k |-> "res", vat |-> v, for |-> qc])
                   IN OrdSend(s2, v, s.cells[e].peer, [op |-> "deliver", to |-> s.cells[e].to, msg |-> m,
                                                       ans |-> <<"m", m>>, rm |-> rm])
                   : rm \in IF Narrow THEN {<<"res", v, qc>>} ELSE {None, <<"res", v, qc>>}}

AppSend(v, m) ==
  /\ Prog[m].from = v
  /\ m \notin SentMsgs
  /\ \/ Prog[m].after = <<"start">>
     \/ Prog[m].after[1] = "sent" /\ Prog[m].after[2] \in SentMsgs
  /\ OrdGo(OrdDoSend(OrdSt, v, m))

\* ---------------------------------------------------------------- decoding (ORD-RES-5): set of [s, c]
OrdDecode(s, v, u, x) ==
  CASE x.t \in {"import-object", "import-promise"} ->
         LET c == <<"imp", v, u, x.pos>>
         IN {[s |-> IF c \in DOMAIN s.cells THEN s
                    ELSE OrdPut(s, c, [k |-> "remote", vat |-> v, peer |-> u, to |-> [t |-> "export", pos |-> x.pos],
                                       isProm |-> (x.t = "import-promise"), listened |-> FALSE, ls |-> {}]),
              c |-> c]}
    [] x.t = "export" -> {[s |-> s, c |-> x.pos]}
    [] x.t = "answer" -> {[s |-> s, c |-> <<"ans", v, u, x.pos>>]}
    [] x.t = "give" ->
         LET g == x.gift  w == x.exporter  qg == <<"q", v, g>>
         IN { LET s1 == OrdPut(s, qg, [k |-> "remote", vat |-> v, peer |-> w, to |-> [t |-> "answer", pos |-> g],
                                       isProm |-> TRUE, listened |-> (rm # None), ls |-> {}])
                  s2 == IF rm = None THEN s1 ELSE OrdPut(s1, rm, [k |-> "res", vat |-> v, for |-> qg])
              IN [s |-> OrdSend(s2, v, w, [op |-> "withdraw", gift |-> g, rm |-> rm]), c |-> qg]
              : rm \in IF Narrow THEN {<<"res", v, qg>>} ELSE {None, <<"res", v, qg>>}}

OrdTarget(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

OrdNewAns(s, v, u, n, rm) ==
  OrdPut(s, <<"ans", v, u, n>>, [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> IF rm # None THEN {<<u, rm>>} ELSE {}])

OrdRecv(s, u, v) ==
  LET M == Head(s.chan[<<u, v>>])
      s0 == [s EXCEPT !.chan[<<u, v>>] = Tail(@),
                      !.history = Append(@, LET b == [type |-> "deliver", proc |-> v, peer |-> u, msg |-> <<u, v, M>>, label |-> OrdLabel(M)]
                                            IN IF M.op = "deliver" THEN b @@ [flow |-> OrdF(M.msg), seq |-> OrdN(s, M.msg)] ELSE b)]
  IN CASE M.op = "deliver" ->
            LET t == OrdTarget(v, u, M.to)
                hf == IF Variant \in {"nohf", "nohfend"} THEN {} ELSE OrdHF(s0, v, u, t)
            IN IF M.ans = None THEN OrdRoute(s0, v, t, M.msg, None, hf)
               ELSE OrdRoute(OrdNewAns(s0, v, u, M.ans, M.rm), v, t, M.msg, <<"ans", v, u, M.ans>>, hf)
       [] M.op = "fulfill" ->
            {OrdEnq(d.s, v, [k |-> "resolve", res |-> M.to, val |-> d.c]) : d \in OrdDecode(s0, v, u, M.val)}
       [] M.op = "deposit" ->
            {OrdEnq(d.s, v, [k |-> "deposit", gift |-> M.gift, cell |-> d.c]) : d \in OrdDecode(s0, v, u, M.val)}
       [] M.op = "withdraw" ->
            {OrdEnq(OrdNewAns(s0, v, u, M.gift, M.rm), v, [k |-> "withdraw", gift |-> M.gift, ans |-> <<"ans", v, u, M.gift>>])}
       [] M.op = "listen" ->
            LET t == OrdTarget(v, u, M.to)  e == End(s0.cells, t)
            IN IF e = t THEN {[s0 EXCEPT !.cells[t].ls = @ \cup {<<u, M.rm>>}]}
               ELSE OrdNotify(s0, v, <<u, M.rm>>, e)
       [] M.op = "flush" ->
            {OrdEnq(s0, v, [k |-> "flush", res |-> M.to, confirm |-> M.confirm, from |-> u])}

Receive(u, v) == /\ chan[<<u, v>>] # <<>>
                 /\ OrdGo(OrdRecv(OrdSt, u, v))

\* ---------------------------------------------------------------- delivery turns
OrdDeliverStep(s, v) ==
  LET it == Head(s.runq[v])
      s0 == [s EXCEPT !.runq[v] = Tail(@)]
  IN CASE it.k = "app" ->
            LET m == it.msg
                s1 == [s0 EXCEPT !.delivered[it.obj[2]] = Append(@, m),
                       !.history = Append(@, [type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>,
                                        label |-> "deliver " \o m \o " to " \o it.obj[2], flow |-> OrdF(m), seq |-> OrdN(s, m), final |-> TRUE])]
                M2 == {m2 \in Msgs : Prog[m2].after = <<"turn", m>>}
                T1 == IF M2 = {} THEN {s1} ELSE OrdDoSend(s1, v, CHOOSE m2 \in M2 : TRUE)
            IN IF it.ans = None THEN T1
               ELSE OrdThen(T1, LAMBDA t : OrdResolve(t, v, it.ans, RefCell(v, Prog[m].result)))
       [] it.k = "resolve" ->
            LET f == s0.cells[it.res].for IN
            (CASE s0.cells[f].k = "pending" -> OrdResolve(s0, v, f, it.val)
              [] s0.cells[f].k = "remote"  -> OrdResolveRemote(s0, v, f, it.val)
              [] s0.cells[f].k = "flush"   ->   \* ORD-FL-4
                   LET fl == s0.cells[f]
                       r2 == it.val[4]
                       s1 == IF Variant = "persist" THEN OrdSetCell(s0, f, [fl EXCEPT !.k = "flushed"])
                             ELSE OrdSetCell(s0, f, [k |-> "fwd", vat |-> v, to |-> it.val])
                       e == End(s1.cells, fl.tgt)
                   IN IF Variant \in {"end", "nohfend"} THEN
                        (CASE s1.cells[e].k = "remote" -> {OrdPass(s1, v, fl.lis[1], r2, s1.cells[e].peer, s1.cells[e].to)}
                           [] s1.cells[e].k = "obj" -> {OrdFulfill(s1, v, fl.lis[1], r2, [t |-> "import-object", pos |-> e])}
                           [] s1.cells[e].k = "pending" -> {OrdFulfill(s1, v, fl.lis[1], r2, [t |-> "import-promise", pos |-> e])})
                      ELSE {OrdPass(s1, v, fl.lis[1], r2, fl.peer, fl.to)})
       [] it.k = "deposit" ->
            LET s1 == [s0 EXCEPT !.deposits[v] = @ \cup {<<it.gift, it.cell>>}]
                W == {p \in s1.withdrawals[v] : p[1] = it.gift}
            IN IF W = {} THEN {s1} ELSE OrdResolve(s1, v, (CHOOSE p \in W : TRUE)[2], it.cell)
       [] it.k = "withdraw" ->
            LET s1 == [s0 EXCEPT !.withdrawals[v] = @ \cup {<<it.gift, it.ans>>}]
                D == {p \in s1.deposits[v] : p[1] = it.gift}
            IN IF D = {} THEN {s1} ELSE OrdResolve(s1, v, it.ans, (CHOOSE p \in D : TRUE)[2])
       [] it.k = "flush" ->   \* ORD-FL-3
            LET r == it.res  ff == s0.cells[r].for
                fp == <<"fp", v, r>>  r2 == <<"res", v, fp>>
                s1 == OrdPut(OrdPut(s0, fp, [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> {}]),
                             r2, [k |-> "res", vat |-> v, for |-> fp])
                T1 == IF s1.cells[ff].k = "remote" THEN OrdResolveRemote(s1, v, ff, fp) ELSE {}
            IN {OrdFulfill(t, v, it.from, it.confirm, [t |-> "import-object", pos |-> r2]) : t \in T1}

Deliver(v) == /\ runq[v] # <<>>
              /\ OrdGo(OrdDeliverStep(OrdSt, v))

Listen(v, c) == /\ ~Narrow /\ cells[c].k = "remote" /\ cells[c].isProm /\ ~cells[c].listened
                /\ OrdGo({OrdDoListen(OrdSt, v, c)})

Terminating == Done /\ UNCHANGED vars

Init == /\ chan = [p \in Pairs |-> <<>>]
        /\ runq = [v \in Vats |-> <<>>]
        /\ sent = [v \in Vats |-> <<>>]
        /\ deposits = [v \in Vats |-> {}]
        /\ withdrawals = [v \in Vats |-> {}]
        /\ delivered = [o \in Objects |-> <<>>]
        /\ history = <<>>
        /\ cells = LET Pres == UNION {{<<"imp", v, Home[o], Obj(o)>> : o \in {o2 \in Holds[v] : Home[o2] # v}} : v \in Vats}
                   IN [c \in {Obj(o) : o \in Objects} \cup Pres |->
                        IF c[1] = "obj" THEN [k |-> "obj", vat |-> Home[c[2]]]
                        ELSE [k |-> "remote", vat |-> c[2], peer |-> c[3], to |-> [t |-> "export", pos |-> c[4]],
                              isProm |-> FALSE, listened |-> FALSE, ls |-> {}]]

Next == \/ \E v \in Vats, m \in Msgs : AppSend(v, m)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E c \in DOMAIN cells : Listen(cells[c].vat, c)
        \/ Terminating
Spec == Init /\ [][Next]_vars
====
