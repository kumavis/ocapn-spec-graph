-------------------------- MODULE OrderingGenInv --------------------------
(***************************************************************************)
(* The candidate inductive invariant for ORD-E2E-1 under Rule = "replace", *)
(* in a form TLC can check on reachable states.  The recursion is through  *)
(* functions indexed by a depth n (no RECURSIVE operator), so the same     *)
(* definitions can be moved to a proof module.                             *)
(***************************************************************************)
EXTENDS OrderingGenProps

Kd == MaxCells + 3   \* every chain is shorter than the number of cells; TLC also
                    \* evaluates states just past the bound (a step adds at most 3)

(***************************************************************************)
(* Where a message is.                                                     *)
(***************************************************************************)
InRunq(m, v, i) == runq[v][i].k = "app" /\ runq[v][i].msg = m
InQ(m, p, i)    == cells[p].k = "pending" /\ cells[p].q[i].msg = m
InChan(m, pr, i) == chan[pr][i].op = "deliver" /\ chan[pr][i].msg = m
\* keys <<i, j>> of m in v's work stack: a route task (j = 0) or entry j of
\* a mix task's queue; lexicographic order is the order they will be routed
WKeys(m, v) ==
  {<<i, j>> \in (1..Len(work[v])) \X (0..MaxMsgs) :
      \/ j = 0 /\ work[v][i].t = "route" /\ work[v][i].m = m
      \/ j > 0 /\ work[v][i].t = "mix" /\ j <= Len(work[v][i].q) /\ work[v][i].q[j].msg = m}
LexLt(a, b) == a[1] < b[1] \/ (a[1] = b[1] /\ a[2] < b[2])
WCell(v, key) == work[v][key[1]].c

\* every sent, undelivered message is in exactly one place
Places(m) ==
  UNION {{<<"runq", v, i>> : i \in {i \in 1..Len(runq[v]) : InRunq(m, v, i)}} : v \in Vats}
  \cup UNION {{<<"q", p, i>> : i \in {i \in 1..Len(cells[p].q) : cells[p].q[i].msg = m}}
               : p \in {p \in DOMAIN cells : cells[p].k = "pending"}}
  \cup UNION {{<<"chan", pr, i>> : i \in {i \in 1..Len(chan[pr]) : InChan(m, pr, i)}} : pr \in Pairs}
  \cup UNION {{<<"work", v, k>> : k \in WKeys(m, v)} : v \in Vats}
Conservation == \A m \in MsgIds :
  IF m \in Sent /\ dlv[m] = 0 THEN Cardinality(Places(m)) = 1 ELSE Places(m) = {}

(***************************************************************************)
(* Chains of resolved promises.                                            *)
(***************************************************************************)
EndF[n \in 0..Kd, c \in DOMAIN cells] ==
  IF n = 0 \/ cells[c].k # "fwd" THEN c ELSE EndF[n - 1, cells[c].to]
End(c) == EndF[Kd, c]
\* the cells reached from c through resolved promises (a promise cycle
\* included), and whether two chains share a cell.  These replace "the
\* same End", which is meaningless on a cycle (found as CTI-4).
Kc == Cardinality(DOMAIN cells)
Chain(c) == {EndF[n, c] : n \in 0..Kc}
Meet(a, b) == Chain(a) \cap Chain(b) # {}

TExists(w, v, D) == Target(w, v, D) \in DOMAIN cells
\* two messages on the session v -> w, addressed D1 and D2, take the same way at w
SameWay(w, v, D1, D2) ==
  \/ D1 = D2
  \/ TExists(w, v, D1) /\ TExists(w, v, D2) /\ Meet(Target(w, v, D1), Target(w, v, D2))

FlOf(fp) == {fl \in DOMAIN cells : fl[1] = "fl" /\ fl[3] = fp[2] /\ fl[4] = fp[3]}

(***************************************************************************)
(* Past[n, m, c]: message m is "past" cell c: every message routed at c    *)
(* from now on reaches each later point after m, and is delivered to the   *)
(* object m is (or will be) delivered to.  Gate[n, m, p]: for a pending    *)
(* cell p whose queue does not hold m, the in-flight event that will       *)
(* resolve p sends p's queue to a point m is already past.                 *)
(***************************************************************************)
GiftIds == {"g"} \X DOMAIN cells
Args == ({"past"} \X MsgIds \X DOMAIN cells) \cup ({"gate"} \X MsgIds \X DOMAIN cells)
        \cup ({"dgate"} \X MsgIds \X Vats \X GiftIds)

Rf[n \in 0..Kd, x \in Args] ==
  LET Past(k, m, c)     == Rf[k, <<"past", m, c>>]
      Gate(k, m, p)     == Rf[k, <<"gate", m, p>>]
      DGate(k, m, w, g) == IF g \in GiftIds THEN Rf[k, <<"dgate", m, w, g>>] ELSE FALSE
  IN
  IF n = 0 THEN FALSE
  ELSE CASE x[1] = "past" ->
    LET m == x[2] c == x[3] v == cells[c].vat ce == cells[c] IN
    \/ \E key \in WKeys(m, v) : WCell(v, key) \in DOMAIN cells /\ Meet(WCell(v, key), c)
    \/ ce.k = "fwd" /\ Past(n - 1, m, ce.to)
    \/ /\ ce.k = "obj"
       /\ \/ \E i \in 1..Len(runq[v]) : (InRunq(m, v, i) /\ runq[v][i].obj = c)
          \/ dlv[m] # 0 /\ dobj[m] = c[2]
    \/ /\ ce.k = "pending"
       /\ \/ \E i \in 1..Len(ce.q) : ce.q[i].msg = m
          \/ Gate(n - 1, m, c)
    \/ ce.k = "remote" /\
         \/ \E i \in 1..Len(chan[<<v, ce.peer>>]) :
               InChan(m, <<v, ce.peer>>, i) /\ SameWay(ce.peer, v, chan[<<v, ce.peer>>][i].to, ce.to)
         \/ TExists(ce.peer, v, ce.to) /\ Past(n - 1, m, Target(ce.peer, v, ce.to))
         \/ /\ ~TExists(ce.peer, v, ce.to) /\ ce.to.t = "answer" /\ ce.to.pos[1] = "g"
            /\ DGate(n - 1, m, ce.peer, ce.to.pos)
  [] x[1] = "gate" ->
    LET m == x[2] p == x[3] v == cells[p].vat
        RS == {r \in DOMAIN cells : cells[r].k = "res" /\ cells[r].for = p}
        FulfillPast(u, j) ==   \* the fulfill chan[<<u, v>>][j] will resolve p
          LET F == chan[<<u, v>>][j] X == [t |-> F.val.t, pos |-> F.val.pos] IN
          \/ /\ F.val.t \in {"export", "answer"}
             /\ \/ \E i \in 1..(j - 1) : InChan(m, <<u, v>>, i) /\ SameWay(v, u, chan[<<u, v>>][i].to, X)
                \/ TExists(v, u, X) /\ Past(n - 1, m, Target(v, u, X))
          \/ /\ F.val.t \in {"import-object", "import-promise"}
             /\ F.val.pos \in DOMAIN cells /\ Past(n - 1, m, F.val.pos)
          \/ F.val.t = "give" /\ DGate(n - 1, m, F.val.exporter, F.val.gift)
    IN
    \* a Resolve task for p, or a resolve item for one of p's resolvers
    \/ \E i \in 1..Len(work[v]) : work[v][i].t = "resolve" /\ work[v][i].p = p
          /\ Past(n - 1, m, work[v][i].c)
    \/ \E i \in 1..Len(runq[v]) : runq[v][i].k = "resolve" /\ runq[v][i].res \in RS
          /\ runq[v][i].val \in DOMAIN cells /\ Past(n - 1, m, runq[v][i].val)
    \* the listener <<v, r>> of a resolver r of p, wherever it waits
    \/ \E r \in RS :
         \/ \E e2 \in DOMAIN cells : cells[e2].k \in {"pending", "remote"}
               /\ <<v, r>> \in cells[e2].ls /\ Past(n - 1, m, e2)
         \/ \E w \in Vats : \E i \in 1..Len(work[w]) :
               \/ work[w][i].t = "mix" /\ <<v, r>> \in work[w][i].ls /\ Past(n - 1, m, work[w][i].c)
               \/ work[w][i].t \in {"notify", "conf"} /\ work[w][i].l = <<v, r>>
                  /\ Past(n - 1, m, work[w][i].c)
         \/ \E u \in Vats \ {v} : \E j \in 1..Len(chan[<<u, v>>]) :
               chan[<<u, v>>][j].op = "fulfill" /\ chan[<<u, v>>][j].to = r /\ FulfillPast(u, j)
    \* p is a withdraw answer: the deposit
    \/ p[1] = "ans" /\ p[4][1] = "g" /\ DGate(n - 1, m, v, p[4])
    \* p is a Holder's new promise (ORD-FL-3) and the flush is outstanding:
    \* m left on the old path, ahead of the confirmation
    \/ p[1] = "fp" /\ \E fl \in FlOf(p) :
         LET S == fl[2] H == v IN
         /\ cells[fl].k = "flush"
         /\ \/ \E i \in 1..Len(chan[<<H, S>>]) : InChan(m, <<H, S>>, i)
                  /\ TExists(S, H, chan[<<H, S>>][i].to)
                  /\ Meet(Target(S, H, chan[<<H, S>>][i].to), cells[fl].tgt)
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
                  /\ SameWay(w, s, chan[<<s, w>>][j].to, [t |-> Dp.val.t, pos |-> Dp.val.pos])
             \/ /\ TExists(w, s, [t |-> Dp.val.t, pos |-> Dp.val.pos])
                /\ Past(n - 1, m, Target(w, s, [t |-> Dp.val.t, pos |-> Dp.val.pos]))

Past(m, c)     == Rf[Kd, <<"past", m, c>>]
Gate(m, p)     == Rf[Kd, <<"gate", m, p>>]
DGate(m, w, g) == IF g \in GiftIds THEN Rf[Kd, <<"dgate", m, w, g>>] ELSE FALSE

(***************************************************************************)
(* The ordering core: for two messages of one stream, m1 sent before m2,   *)
(* wherever m2 is, m1 is ahead of it.                                      *)
(***************************************************************************)
Ahead(m1, m2) ==
  /\ dlv[m2] # 0 => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) : InRunq(m2, v, i) =>
        \/ dlv[m1] # 0 /\ dobj[m1] = runq[v][i].obj[2]
        \/ \E j \in 1..(i - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i].obj
  /\ \A v \in Vats : \A k2 \in WKeys(m2, v) :
        \/ \E k1 \in WKeys(m1, v) : LexLt(k1, k2) /\ Meet(WCell(v, k1), WCell(v, k2))
        \/ Past(m1, WCell(v, k2))
  /\ \A p \in DOMAIN cells : cells[p].k = "pending" => \A i \in 1..Len(cells[p].q) :
        cells[p].q[i].msg = m2 =>
          \/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
          \/ Gate(m1, p)
  /\ \A pr \in Pairs : \A i \in 1..Len(chan[pr]) : InChan(m2, pr, i) =>
        LET D == chan[pr][i].to w == pr[2] u == pr[1] IN
        \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
        \/ TExists(w, u, D) /\ Past(m1, Target(w, u, D))
        \/ ~TExists(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)

OrdCore == \A m1, m2 \in Sent : (m1 < m2 /\ SameStream(m1, m2)) => Ahead(m1, m2)

(***************************************************************************)
(* Protocol disciplines.                                                   *)
(***************************************************************************)
\* ORD-GIFT-3: a withdraw answer resolves only after its deposit
Gift3 == \A a \in DOMAIN cells : (a[1] = "ans" /\ a[4][1] = "g" /\ cells[a].k = "fwd")
           => \E d \in deposits[a[2]] : d[1] = a[4]
\* a Holder's new promise comes only from a flush, and its Shortener's
\* flush record names it
FlushStruct ==
  /\ \A fp \in DOMAIN cells : fp[1] = "fp" => FlOf(fp) # {}
  /\ \A fl \in DOMAIN cells : fl[1] = "fl" =>
       /\ cells[fl].vat = fl[2] /\ cells[fl].k \in {"flush", "fwd"}
       /\ <<"res", fl[2], fl>> \in DOMAIN cells
       /\ cells[fl].k = "flush" => (cells[fl].lis = <<fl[3], fl[4]>> /\ cells[fl].tgt \in DOMAIN cells
                                     /\ cells[cells[fl].tgt].vat = fl[2])

\* every message is ahead of its own reference: whatever is sent on that
\* reference later is behind it (found as CTI-1, see README)
SendAhead == \A m \in Sent : sent[m].ref \in DOMAIN cells /\ Past(m, sent[m].ref)

\* a resolution on its way to a remote reference f of v (peer u) keeps the
\* path: it names a cell of u that f's target at u already chains to
\* (found as CTI-2, see README)
RemRes(v, r) == r \in DOMAIN cells /\ cells[r].k = "res" /\ cells[r].vat = v
                /\ cells[cells[r].for].k = "remote"
ResolveSound ==
  /\ \A pr \in Pairs : \A i \in 1..Len(chan[pr]) :
       LET F == chan[pr][i] u == pr[1] v == pr[2] IN
       (F.op = "fulfill" /\ RemRes(v, F.to)) =>
         LET f == cells[F.to].for IN
         /\ cells[f].peer = u
         /\ F.val.t \in {"import-object", "import-promise"}
         /\ TExists(u, v, cells[f].to) /\ F.val.pos \in DOMAIN cells
         /\ F.val.pos \in Chain(Target(u, v, cells[f].to))
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) :
       LET it == runq[v][i] IN
       (it.k = "resolve" /\ RemRes(v, it.res)) =>
         LET f == cells[it.res].for u == cells[f].peer IN
         /\ it.val = <<"imp", v, u, it.val[4]>>
         /\ TExists(u, v, cells[f].to) /\ it.val[4] \in DOMAIN cells
         /\ it.val[4] \in Chain(Target(u, v, cells[f].to))

\* A Holder leaves the old path (ORD-FLG-3, strengthened; found as CTI-3):
\* once the Holder h has its new promise fp for the flushed cell f, every
\* deliver on h -> s addressed as f was is followed on that session by the
\* confirmation, or the confirmation is still to be sent by h's flush turn.
IsConfirm(M, h, fp) == M.op = "fulfill" /\ M.val = [t |-> "import-object", pos |-> <<"res", h, fp>>]
FLG3s == \A fp \in DOMAIN cells : fp[1] = "fp" =>
  LET h == fp[2] f == cells[fp[3]].for D == FlushedDesc(f) IN
  \A s \in Vats \ {h} : \A j \in 1..Len(chan[<<h, s>>]) :
    (chan[<<h, s>>][j].op = "deliver" /\ chan[<<h, s>>][j].to = D) =>
      \/ \E i \in (j + 1)..Len(chan[<<h, s>>]) : IsConfirm(chan[<<h, s>>][i], h, fp)
      \/ \E i \in 1..Len(work[h]) : work[h][i].t = "send" /\ work[h][i].to = s
            /\ IsConfirm(work[h][i].M, h, fp)

Inv == /\ Shapes /\ Conservation /\ Gift3 /\ FlushStruct /\ FLG3s /\ ResolveSound
       /\ SendAhead /\ OrdCore /\ E2E

\* diagnostics: which clause of Ahead fails, for which pair
AheadParts(m1, m2) ==
  <<dlv[m2] # 0 => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2]),
    \A v \in Vats : \A i \in 1..Len(runq[v]) : InRunq(m2, v, i) =>
        \/ dlv[m1] # 0 /\ dobj[m1] = runq[v][i].obj[2]
        \/ \E j \in 1..(i - 1) : InRunq(m1, v, j) /\ runq[v][j].obj = runq[v][i].obj,
    \A v \in Vats : \A k2 \in WKeys(m2, v) :
        \/ \E k1 \in WKeys(m1, v) : LexLt(k1, k2) /\ Meet(WCell(v, k1), WCell(v, k2))
        \/ Past(m1, WCell(v, k2)),
    \A p \in DOMAIN cells : cells[p].k = "pending" => \A i \in 1..Len(cells[p].q) :
        cells[p].q[i].msg = m2 => (\/ \E j \in 1..(i - 1) : cells[p].q[j].msg = m1
                                  \/ Gate(m1, p)),
    \A pr \in Pairs : \A i \in 1..Len(chan[pr]) : InChan(m2, pr, i) =>
        LET D == chan[pr][i].to w == pr[2] u == pr[1] IN
        \/ \E j \in 1..(i - 1) : InChan(m1, pr, j) /\ SameWay(w, u, chan[pr][j].to, D)
        \/ TExists(w, u, D) /\ Past(m1, Target(w, u, D))
        \/ ~TExists(w, u, D) /\ D.t = "answer" /\ D.pos[1] = "g" /\ DGate(m1, w, D.pos)>>
OrdDiag == \A m1, m2 \in Sent : (m1 < m2 /\ SameStream(m1, m2) /\ ~Ahead(m1, m2))
             => PrintT(<<"Ahead fails", m1, m2, AheadParts(m1, m2), Places(m1), Places(m2)>>)
\* Inductiveness test (TLC): run under Rule "none" or "pr277" with
\* CONSTRAINT InvBounds (explore only states satisfying Inv) and PROPERTY
\* InvStep.  A step from an Inv-state to a non-Inv state that the "replace"
\* rule also takes is a counterexample to induction.
InvBounds == Bounds /\ Inv
InvStep == [][Inv => Inv']_vars
\* the steps in which the rules differ: rule "none" notifying a remote
\* listener by handoff (ORD-RES-3/4) where "replace" sends op:flush; PR #277
\* forwarding a Holder's message to the second Shortener, or passing the
\* committed target at the confirmation
RuleSpecific ==
  \E v \in Vats :
    \/ /\ Rule = "none" /\ work[v] # <<>> /\ Head(work[v]).t = "notify"
       /\ cells[Head(work[v]).c].k = "remote" /\ Head(work[v]).l[1] # v
       /\ cells' = cells /\ work'[v] = Tail(work[v])
    \/ /\ Rule = "pr277" /\ work[v] # <<>> /\ Head(work[v]).t = "route"
       /\ Head(work[v]).c \in DOMAIN cells /\ ActiveByp(v, Head(work[v])) # {}
    \/ /\ Rule = "pr277" /\ runq[v] # <<>> /\ HI(v).k = "resolve"
       /\ HI(v).res \in DOMAIN cells /\ cells[HI(v).res].k = "res"
       /\ cells[cells[HI(v).res].for].k = "flush"
       /\ BypFor(v, cells[cells[HI(v).res].for].tgt) # {}
InvParts == <<Shapes, Conservation, Gift3, FlushStruct, FLG3s, ResolveSound, SendAhead, OrdCore, E2E>>
SendAheadFails == {m \in Sent : ~(sent[m].ref \in DOMAIN cells /\ Past(m, sent[m].ref))}
InvStepCommon == [][(Inv /\ ~RuleSpecific) =>
                      (Inv' \/ (PrintT(<<"CTI: parts after", InvParts', "SendAhead fails for", SendAheadFails'>>) /\ FALSE))]_vars
\* Inv implies the guarantee (checked by TLC as part of Inv; argued in README)
=============================================================================
