import sys
# usage: mkpr.py <in Ordering.tla> <out Ordering.tla> <FwdRule> <FwdUntil> <PassCommitted>
src, dst, fwd, until, passc = sys.argv[1:6]
s = open(src).read()
def rep(a, b):
    global s
    assert s.count(a) == 1, (a, s.count(a))
    s = s.replace(a, b)
rep("VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history",
    "VARIABLES chan, runq, cells, sent, delivered, deposits, withdrawals, history, byp\n\n"
    "\\* ADVERSARY VARIANT of the concurrent-shortening rule (PR #277 and its alternatives)\n"
    f"OrdFwdRule == {fwd}        \\* forward the Holder's messages to the second Shortener\n"
    f"OrdFwdUntil == {until}       \\* ... only until the Holder's confirmation runs\n"
    f"OrdPassCommitted == {passc}  \\* at the confirmation pass the committed target, not End")
rep("vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history>>\nView == <<chan, runq, cells, sent, delivered, deposits, withdrawals>>",
    "vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history, byp>>\nView == <<chan, runq, cells, sent, delivered, deposits, withdrawals, byp>>")
rep("withdrawals |-> withdrawals, history |-> history]", "withdrawals |-> withdrawals, history |-> history, byp |-> byp]")
rep("             /\\ history' = s.history", "             /\\ history' = s.history\n             /\\ byp' = s.byp")
rep("  /\\ history = <<>>\n", "  /\\ history = <<>>\n  /\\ byp = {}\n")
rep("""         IN IF M.ans = None
            THEN OrdRoute(s, v, t, M.msg, None)
            ELSE OrdRoute([s EXCEPT !.cells = OrdNewCell(@, a,
                             OrdPendingRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {}))],
                          v, t, M.msg, a)""",
"""         IN IF M.ans = None
            THEN OrdRouteByp(s, u, v, t, M.msg, None)
            ELSE OrdRouteByp([s EXCEPT !.cells = OrdNewCell(@, a,
                             OrdPendingRec(v, IF M.rm # None THEN {<<u, M.rm>>} ELSE {}))],
                          u, v, t, M.msg, a)""")
rep("""\\* req: ORD-RECV-1
OrdTarget(v, u, d)""", """\\* ADVERSARY: PR #277 forwarding of the Holder u's messages to the second Shortener
OrdActiveByp(s, u, v, t) ==
  {b \\in s.byp : /\\ OrdFwdRule /\\ b.v = v /\\ b.holder = u
                 /\\ (~OrdFwdUntil \\/ s.cells[b.fl].k = "flush")
                 /\\ End([s.cells EXCEPT ![b.f] = b.old], t) = b.f}
OrdRouteByp(s, u, v, t, m, a) ==
  LET B == OrdActiveByp(s, u, v, t) IN
  IF B = {} THEN OrdRoute(s, v, t, m, a)
  ELSE LET b == CHOOSE bb \\in B : TRUE
           R == OrdRoute([s EXCEPT !.cells[b.f] = b.old], v, t, m, a)
       IN [i \\in 1..Len(R) |-> [R[i] EXCEPT !.cells[b.f] = s.cells[b.f]]]

\\* req: ORD-RECV-1
OrdTarget(v, u, d)""")
rep("""      R  == OrdResolveRemote(s1, v, f, fp)
  IN IF s.cells[f].k # "remote" THEN <<>>""",
"""      Out == {fl \\in DOMAIN s.cells : fl[1] = "fl" /\\ fl[2] = v /\\ s.cells[fl].k = "flush"}
      s1b == [s1 EXCEPT !.byp = @ \\cup {[v |-> v, f |-> f, fl |-> fl, holder |-> s.cells[fl].lis[1],
                                           old |-> [s.cells[f] EXCEPT !.ls = {}]] : fl \\in Out}]
      R  == OrdResolveRemote(s1b, v, f, fp)
  IN IF s.cells[f].k # "remote" THEN <<>>""")
rep("""            IN OrdNotifyConfirm(s1, v, old.lis[1], c[4], End(s1.cells, old.tgt))""",
"""                B   == {b \\in s.byp : b.v = v /\\ b.f = old.tgt}
            IN IF OrdPassCommitted /\\ B # {}
               THEN LET b == CHOOSE bb \\in B : TRUE
                        X == OrdHandOff([s1 EXCEPT !.cells[old.tgt] = b.old], v, old.lis[1], c[4], old.tgt)
                    IN <<[X EXCEPT !.cells[old.tgt] = s1.cells[old.tgt]]>>
               ELSE OrdNotifyConfirm(s1, v, old.lis[1], c[4], End(s1.cells, old.tgt))""")
open(dst, 'w').write(s)
