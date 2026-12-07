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
(*                                                                         *)
(* EXTENSION (work/flush): op:flush and the promise-shortening rules of    *)
(* CapTP PR 277 (texts/CapTP-Specification-PR277-head.md, "PR:n" below).  *)
(* With FlushOn = FALSE and Policy = "both" the behaviour is exactly the   *)
(* base model (the new variable `flushes` stays the empty function).       *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets, TLC

CONSTANT Workload

\* --- switches of the flush extension ---------------------------------------
\* FlushOn     : BOOLEAN. FALSE = base model (pinned draft).
\* Policy      : "both" | "forward" | "hold"  (ORD-PROM-5: which options a vat
\*               has when a pending promise resolves to an unresolved promise;
\*               "hold" = must hold whenever holding is possible).
\* Scope       : "promise" (PR:429-431 literally: flush only when the promise
\*               is fulfilled with a PROMISE on another peer) | "wide" (also
\*               when fulfilled with an object on another peer).
\* PassRule    : "end" (at the flush response, pass the shortest reference the
\*               Shortener has then, except in the concurrent case of PR:440-445)
\*               | "recorded" (always pass the reference announced at flush time).
\* BypassRule  : "route" (PR:440-448: while its own flush is outstanding, a first
\*               Shortener that receives a flush for the promise it is shortening
\*               to answers it at once as Holder, routes its own messages to the
\*               new local promise, but sends the Holder's messages straight on to
\*               the second Shortener) | "delay" (as "route", but its flush
\*               response to the second Shortener is held back until its own
\*               flush response arrives) | "none" (the Important paragraph
\*               ignored: plain Holder behaviour).
\* DeferRemote : BOOLEAN. TRUE = a Shortener may still defer (not shorten) a
\*               listener on a remote promise (PR:418 "wishes to"), as ORD-RES-2.
\* Restrict    : BOOLEAN, a state-space narrowing used only for pp4: every
\*               answer-requesting deliver and every withdraw carries a resolve-me
\*               resolver (no rm = None branch) and no vat listens by choice
\*               (ORD-LSN-1 disabled; ORD-LSN-3 listens still happen).
CONSTANTS FlushOn, Policy, Scope, PassRule, BypassRule, DeferRemote, Restrict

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
                         w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]],
  \* ---- added workloads: promise chains bouncing between two vats ----------
  \* ppK: x's answer (hosted by B) resolves to the answer of y1, hosted by A;
  \* that resolves to the answer of y2, hosted by B; ... K links; the last
  \* answer resolves to an object (a1/a2 on A, b1/b2 on B).  z and w are sent
  \* on A's question for x at any time after x (before, during, after the
  \* resolutions).
  pp1 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a1 |-> "A"],
           holds |-> [A |-> {"bob"}, B |-> {"a1"}],
           prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y1")),
                     y1 |-> P("B", Obj("a1"),  T("x"),  TRUE,  Obj("a1")),
                     z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                     w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  pp2 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a1 |-> "A", b1 |-> "B"],
           holds |-> [A |-> {"bob", "b1"}, B |-> {"a1"}],
           prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y1")),
                     y1 |-> P("B", Obj("a1"),  T("x"),  TRUE,  Ans("y2")),
                     y2 |-> P("A", Obj("b1"),  T("y1"), TRUE,  Obj("b1")),
                     z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                     w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  pp3 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a1 |-> "A", b1 |-> "B", a2 |-> "A"],
           holds |-> [A |-> {"bob", "b1"}, B |-> {"a1", "a2"}],
           prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y1")),
                     y1 |-> P("B", Obj("a1"),  T("x"),  TRUE,  Ans("y2")),
                     y2 |-> P("A", Obj("b1"),  T("y1"), TRUE,  Ans("y3")),
                     y3 |-> P("B", Obj("a2"),  T("y2"), TRUE,  Obj("a2")),
                     z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                     w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  pp4 |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a1 |-> "A", b1 |-> "B", a2 |-> "A", b2 |-> "B"],
           holds |-> [A |-> {"bob", "b1", "b2"}, B |-> {"a1", "a2"}],
           prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y1")),
                     y1 |-> P("B", Obj("a1"),  T("x"),  TRUE,  Ans("y2")),
                     y2 |-> P("A", Obj("b1"),  T("y1"), TRUE,  Ans("y3")),
                     y3 |-> P("B", Obj("a2"),  T("y2"), TRUE,  Ans("y4")),
                     y4 |-> P("A", Obj("b2"),  T("y3"), TRUE,  Obj("b2")),
                     z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                     w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  \* cyc: a promise cycle between two vats.  B's answer for x resolves to B's
  \* question y (hosted by A); A's answer for y resolves to A's question x
  \* (hosted by B).  A pipelines z on x's answer, B pipelines v on y's answer.
  \* No message can ever reach an object.
  cyc |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a |-> "A"],
           holds |-> [A |-> {"bob"}, B |-> {"a"}],
           prog |-> [x |-> P("A", Obj("bob"), St,     TRUE,  Ans("y")),
                     y |-> P("B", Obj("a"),   T("x"), TRUE,  Ans("x")),
                     z |-> P("A", Ans("x"),   S("x"), FALSE, None),
                     v |-> P("B", Ans("y"),   S("y"), FALSE, None)]],
  \* ---- more than two vats (added for the four-vat question) ----------------
  \* abcd: P1 = B's answer for x -> P2 = C's answer for y -> P3 = D's answer
  \* for y2 -> object d2 on D.  Holder of P1 is A (Shortener B); Holder of P2
  \* is B (Shortener C).  z, w sent by A on A's question for x.
  abcd |-> [vats |-> {"A", "B", "C", "D"},
            home |-> [bob |-> "B", carol |-> "C", dave |-> "D", d2 |-> "D"],
            holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {"dave"}, D |-> {}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("dave"),  T("y"),  TRUE,  Obj("d2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* (a) abcb: three vats, chain returns: P1 on B -> P2 on C -> P3 on B ->
  \* object c2 on C (A a pure Holder)
  abcb |-> [vats |-> {"A", "B", "C"},
            home |-> [bob |-> "B", carol |-> "C", b2 |-> "B", c2 |-> "C"],
            holds |-> [A |-> {"bob"}, B |-> {"carol", "c2"}, C |-> {"b2"}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("b2"),    T("y"),  TRUE,  Obj("c2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* (b) abcdc: abcd with P3 on D resolving to P4 = C's answer for y3 -> c2 on C
  abcdc |-> [vats |-> {"A", "B", "C", "D"},
            home |-> [bob |-> "B", carol |-> "C", dave |-> "D", c2 |-> "C"],
            holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {"dave"}, D |-> {"c2"}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("dave"),  T("y"),  TRUE,  Ans("y3")),
                      y3 |-> P("D", Obj("c2"),    T("y2"), TRUE,  Obj("c2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* abcda: abcd with P3 on D resolving to P4 = A's answer for y3 -> a2 on A
  abcda |-> [vats |-> {"A", "B", "C", "D"},
            home |-> [bob |-> "B", carol |-> "C", dave |-> "D", a2 |-> "A"],
            holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {"dave"}, D |-> {"a2"}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("dave"),  T("y"),  TRUE,  Ans("y3")),
                      y3 |-> P("D", Obj("a2"),    T("y2"), TRUE,  Obj("a2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* abcde: five vats, no vat returns: P1 on B -> P2 on C -> P3 on D -> P4 on E
  \* -> object e2 on E
  abcde |-> [vats |-> {"A", "B", "C", "D", "E"},
            home |-> [bob |-> "B", carol |-> "C", dave |-> "D", ed |-> "E", e2 |-> "E"],
            holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {"dave"}, D |-> {"ed"}, E |-> {}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("dave"),  T("y"),  TRUE,  Ans("y3")),
                      y3 |-> P("D", Obj("ed"),    T("y2"), TRUE,  Obj("e2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* (b') abcdb: abcd with P3 on D resolving to P4 = B's answer for y3 -> b2 on B
  abcdb |-> [vats |-> {"A", "B", "C", "D"},
            home |-> [bob |-> "B", carol |-> "C", dave |-> "D", b2 |-> "B"],
            holds |-> [A |-> {"bob"}, B |-> {"carol"}, C |-> {"dave"}, D |-> {"b2"}],
            prog |-> [x  |-> P("A", Obj("bob"),   St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("carol"), T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("C", Obj("dave"),  T("y"),  TRUE,  Ans("y3")),
                      y3 |-> P("D", Obj("b2"),    T("y2"), TRUE,  Obj("b2")),
                      z  |-> P("A", Ans("x"),     S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),     S("z"),  FALSE, None)]],
  \* (c) babc: P1 on B -> P2 on A -> P3 on B -> object c1 on C (C only hosts it)
  babc |-> [vats |-> {"A", "B", "C"},
            home |-> [bob |-> "B", a1 |-> "A", b1 |-> "B", c1 |-> "C"],
            holds |-> [A |-> {"bob", "b1"}, B |-> {"a1", "c1"}, C |-> {}],
            prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y")),
                      y  |-> P("B", Obj("a1"),  T("x"),  TRUE,  Ans("y2")),
                      y2 |-> P("A", Obj("b1"),  T("y"),  TRUE,  Obj("c1")),
                      z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                      w  |-> P("A", Ans("x"),   S("z"),  FALSE, None)]],
  \* pp2 with three messages on the reference under test
  pp2w |-> [vats |-> {"A", "B"}, home |-> [bob |-> "B", a1 |-> "A", b1 |-> "B"],
           holds |-> [A |-> {"bob", "b1"}, B |-> {"a1"}],
           prog |-> [x  |-> P("A", Obj("bob"), St,      TRUE,  Ans("y1")),
                     y1 |-> P("B", Obj("a1"),  T("x"),  TRUE,  Ans("y2")),
                     y2 |-> P("A", Obj("b1"),  T("y1"), TRUE,  Obj("b1")),
                     z  |-> P("A", Ans("x"),   S("x"),  FALSE, None),
                     w  |-> P("A", Ans("x"),   S("z"),  FALSE, None),
                     w2 |-> P("A", Ans("x"),   S("w"),  FALSE, None)]]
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
WireOps   == {"deliver", "fulfill", "listen", "deposit", "withdraw", "flush", "confirm"}
ItemKinds == {"app", "resolve", "deposit", "withdraw", "flush", "confirm"}

\* flushes: the Shortener-side record of every op:flush sent, keyed by its
\* confirm id <<"cf", v, r>> (v the Shortener, r the Holder's resolver):
\* [holder, tgt (the Shortener's cell the promise was fulfilled with, End at
\*  flush time), snap (cells[tgt] at flush time), by (the concurrent case of
\*  PR:440-448 has arisen), done (the flush response has been processed),
\*  dl (flush responses this vat holds back, BypassRule = "delay")]
VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history, flushes

-----------------------------------------------------------------------------
(* Helper operators *)

\* Depth-bounded (work/flush addition): equal to the Contract's End on every
\* acyclic chain (no workload chain is longer than 40); on a loop of a vat's own
\* forwarded promises (only the cycle workload `cyc` builds one) it returns a
\* "fwd" cell, which every rule treats as "does not arise" (step disabled).
RECURSIVE OrdEndK(_, _, _)
OrdEndK(cs, c, k) == IF cs[c].k = "fwd" /\ k > 0 THEN OrdEndK(cs, cs[c].to, k - 1) ELSE c
End(cs, c) == OrdEndK(cs, c, 40)

\* req: ORD-REF-1
RefCell(v, n) ==
  IF n[1] = "obj" THEN (IF Home[n[2]] = v THEN n ELSE <<"imp", v, Home[n[2]], n>>)
  ELSE <<"q", v, <<"m", n[2]>>>>

SentMsgs == UNION {{sent[v][i].msg : i \in 1..Len(sent[v])} : v \in Vats}

Done == /\ Msgs \subseteq SentMsgs
        /\ \A p \in Pairs : chan[p] = <<>>
        /\ \A v \in Vats : runq[v] = <<>>

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history, flushes>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals, flushes>>

\* c reaches x by following v's own resolved promises
RECURSIVE OrdOnPath(_, _, _)
OrdOnPath(cs, c, x) == c = x \/ (cs[c].k = "fwd" /\ OrdOnPath(cs, cs[c].to, x))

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
    [] M.op = "flush"    -> "op:flush"
    [] M.op = "confirm"  -> "flush-confirm"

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
          withdrawals |-> withdrawals, history |-> history, flushes |-> flushes]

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
               /\ flushes' = s.flushes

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
      \* PR:429-431 (and PR:766-772): the Shortener v, whose promise shared to
      \* the Holder u is fulfilled with a promise on another peer (End e, a
      \* remote cell of v), sends u an op:flush targeting the listener's
      \* resolver r, with a confirm id naming v's side of the exchange; the
      \* reference itself is passed only when the response arrives
      \* (OrdDeliverConfirm).
      cf    == <<"cf", v, r>>
      Flush == {OrdSend([S EXCEPT !.flushes = (cf :> [holder |-> u, tgt |-> e, snap |-> ce,
                                                        by |-> FALSE, done |-> FALSE,
                                                        dl |-> <<>>]) @@ @],
                        v, u, [op |-> "flush", to |-> r, cf |-> cf])}
  IN IF u = v \* ORD-RES-6: a listener of v's own is notified through v's run queue only
     THEN {OrdPush(S, v, [k |-> "resolve", res |-> r, val |-> e])}
     ELSE CASE ce.k = "obj"                 -> {Ful(S, [t |-> "import-object", pos |-> e])}
            [] ce.k = "pending"             -> {Ful(S, [t |-> "import-promise", pos |-> e])} \cup Defer
            [] ce.k = "remote" /\ ce.isProm ->
                 IF FlushOn THEN Flush \cup (IF DeferRemote THEN Defer ELSE {})
                 ELSE Hand \cup Defer
            [] ce.k = "remote"              ->
                 IF FlushOn /\ Scope = "wide" THEN Flush ELSE Hand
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
      Fwd  == OrdRouteNotify(S1, v, c, q, L)
  IN IF S.cells[p].k # "pending" THEN {}
     ELSE CASE Policy = "both"    -> Fwd \cup Hold
            [] Policy = "forward" -> Fwd
            [] Policy = "hold"    -> IF Hold # {} THEN Hold ELSE Fwd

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
                  : rm \in (IF Restrict THEN {<<"res", v, qc>>} ELSE {None, <<"res", v, qc>>})}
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
             : rm \in (IF Restrict THEN {<<"res", v, qg>>} ELSE {None, <<"res", v, qg>>})}

-----------------------------------------------------------------------------
(* Receipt *)

OrdTarget(v, u, d) == IF d.t = "export" THEN d.pos ELSE <<"ans", v, u, d.pos>>

OrdListeners(u, rm) == IF rm = None THEN {} ELSE {<<u, rm>>}

\* req: ORD-RECV-1, ORD-HIST-1
OrdRecvDeliver(S, u, v, M) ==
  LET t  == OrdTarget(v, u, M.to)
      \* PR:440-448: v is a first Shortener whose flush to the Holder u is
      \* outstanding and which has received a flush for the promise it is
      \* shortening to; messages from u on that promise go straight on to the
      \* second Shortener (the reference as it was), not to v's new local promise
      Byp == {id \in DOMAIN S.flushes :
               /\ id[2] = v
               /\ S.flushes[id].holder = u
               /\ S.flushes[id].by
               /\ ~S.flushes[id].done
               /\ OrdOnPath(S.cells, t, S.flushes[id].tgt)}
      sn == S.flushes[CHOOSE id \in Byp : TRUE].snap
  IN IF M.ans = None /\ Byp # {} /\ BypassRule # "none"
     THEN {OrdSend(S, v, sn.peer, [op |-> "deliver", to |-> sn.to, msg |-> M.msg,
                                   ans |-> None, rm |-> None])}
     ELSE IF M.ans = None THEN OrdRoute(S, v, t, M.msg)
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
       \* PR:452-458, PR:774-778: op:flush is a fulfil of v's resolver M.to;
       \* like every delivery to an object it runs as a turn (ORD-VAT-1)
       [] M.op = "flush"    -> {OrdPush(S1, v, [k |-> "flush", res |-> M.to, cf |-> M.cf, sh |-> u])}
       \* PR:436, PR:457: the Holder's response, a fulfil of the Shortener's
       \* confirm resolver with the Holder's new resolver
       [] M.op = "confirm"  -> {OrdPush(S1, v, [k |-> "confirm", cf |-> M.to, nr |-> M.nr])}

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
(* op:flush (PR 277) *)

RECURSIVE OrdSendAll(_, _, _)
OrdSendAll(S, v, sq) ==
  IF sq = <<>> THEN S
  ELSE OrdSendAll(OrdSend(S, v, Head(sq)[1], Head(sq)[2]), v, Tail(sq))

\* The Holder v runs the op:flush that Shortener it.sh sent to v's resolver
\* it.res.  PR:452-458 / PR:776-778: create a new promise-resolver pair
\* (np, nr); fulfil the target resolver with np (so v's reference f now
\* forwards to the local np, and v's later messages on f queue on np,
\* PR:453-455); then send nr to the Shortener's confirm resolver (PR:457-458).
\* If v is itself a first Shortener waiting for the response to its own flush
\* about f (PR:440-448), its records for f are marked `by`; messages from
\* that Holder are then routed by OrdRecvDeliver straight to the reference
\* as it was.  BypassRule = "delay": the response to it.sh is held until v's
\* own flush response has been processed.
OrdDeliverFlush(S, v, it) ==
  LET r    == it.res
      f    == S.cells[r].for
      np   == <<"q", v, <<"f", r>>>>
      nr   == <<"res", v, np>>
      S1   == OrdNewCell(OrdNewCell(OrdLocal(S, v, "op:flush turn"), np,
                                    [k |-> "pending", vat |-> v, q |-> <<>>, ls |-> {}]),
                         nr, [k |-> "res", vat |-> v, for |-> np])
      Mine == {id \in DOMAIN S.flushes : id[2] = v /\ ~S.flushes[id].done /\ S.flushes[id].tgt = f}
      F1   == S1.flushes
      S2   == IF BypassRule = "none" THEN S1
              ELSE [S1 EXCEPT !.flushes = [id \in DOMAIN F1 |->
                                             IF id \in Mine THEN [F1[id] EXCEPT !.by = TRUE]
                                             ELSE F1[id]]]
      Conf == [op |-> "confirm", to |-> it.cf, nr |-> nr]
      Delay == BypassRule = "delay" /\ Mine # {}
      Respond(s) == IF Delay
                    THEN {[s EXCEPT !.flushes[CHOOSE id \in Mine : TRUE].dl = Append(@, <<it.sh, Conf>>)]}
                    ELSE {OrdSend(s, v, it.sh, Conf)}
  IN IF ~(r \in DOMAIN S.cells) \/ S.cells[f].k # "remote" THEN {}
     ELSE OrdThen(OrdResolveRemote(S2, v, f, np), Respond)

\* The Shortener v runs the Holder's flush response: PR:436-438 fulfil the new
\* resolver nr with the shorter promise (by handoff when the Holder is not the
\* Terminator).  PassRule "end": the shortest reference v has now; in the
\* concurrent case (by) PR:444-445 "MUST pass the reference to the second
\* Shortener, even if it has access to an even shorter promise": the reference
\* as it was when the flush was sent (snap).  PassRule "recorded": always snap.
OrdDeliverConfirm(S, v, it) ==
  LET id   == it.cf
      rec  == S.flushes[id]
      u    == rec.holder
      nr   == it.nr
      \* PassRule = "endall" (a variant against PR:444-445): pass End even in the
      \* concurrent case
      useSnap == IF PassRule = "endall" THEN FALSE ELSE (rec.by \/ PassRule = "recorded")
      e    == IF useSnap THEN rec.tgt ELSE End(S.cells, rec.tgt)
      ce   == IF useSnap THEN rec.snap ELSE S.cells[e]
      g    == <<"g", nr>>
      S1   == [OrdLocal(S, v, "flush-confirm turn")
                 EXCEPT !.flushes[id].done = TRUE, !.flushes[id].dl = <<>>]
      Ful(s, x) == OrdSend(s, v, u, [op |-> "fulfill", to |-> nr, val |-> x])
      Pass == CASE ce.k = "obj"     -> Ful(S1, [t |-> "import-object", pos |-> e])
                [] ce.k = "pending" -> Ful(S1, [t |-> "import-promise", pos |-> e])
                [] ce.k = "remote" /\ ce.peer = u ->
                     Ful(S1, [t |-> ce.to.t, pos |-> ce.to.pos])
                [] ce.k = "remote" ->
                     Ful(OrdSend(S1, v, ce.peer, [op |-> "deposit", gift |-> g,
                                                  val |-> [t |-> ce.to.t, pos |-> ce.to.pos]]),
                         [t |-> "give", gift |-> g, exporter |-> ce.peer])
      Others == {id2 \in DOMAIN S.flushes :
                   id2 # id /\ id2[2] = v /\ ~S.flushes[id2].done
                   /\ S.flushes[id2].by /\ S.flushes[id2].tgt = rec.tgt}
  IN IF ~(id \in DOMAIN S.flushes) \/ rec.done THEN {}
     ELSE IF rec.dl = <<>> THEN {Pass}
     ELSE IF Others # {}
          THEN {[Pass EXCEPT !.flushes[CHOOSE o \in Others : TRUE].dl = @ \o rec.dl]}
          ELSE {OrdSendAll(Pass, v, rec.dl)}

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
  /\ flushes = [i \in {} |-> 0]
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
                [] it.k = "withdraw" -> OrdDeliverWithdraw(S1, v, it)
                [] it.k = "flush"    -> OrdDeliverFlush(S1, v, it)
                [] it.k = "confirm"  -> OrdDeliverConfirm(S1, v, it))

\* req: ORD-LSN-1
Listen(v, c) ==
  /\ ~Restrict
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
