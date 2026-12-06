---------------------------- MODULE OrderingProps ----------------------------
(***************************************************************************)
(* Properties of the CapTP message-ordering model (node `ordering`),       *)
(* written from the node's Contract and Requirements alone.                *)
(*                                                                         *)
(* Uses only the names the Contract fixes.  Defines no name beginning      *)
(* with `Ord` and none that the Contract names.  No property reads         *)
(* `history` (decision ordering-history-outside-view).                     *)
(***************************************************************************)
EXTENDS Ordering

---------------------------------------------------------------------------
(* Helpers                                                                 *)
---------------------------------------------------------------------------

\* m is one of the elements of sequence s
InSeq(m, s) == \E k \in 1..Len(s) : s[k] = m

\* "m precedes m2 at o": both occur in delivered[o], m at a smaller index
Precedes(m, m2, o) ==
  \E a, b \in 1..Len(delivered[o]) :
    /\ a < b
    /\ delivered[o][a] = m
    /\ delivered[o][b] = m2

\* the objects a workload message was delivered to
TargetsOf(m) == {o \in Objects : InSeq(m, delivered[o])}

\* the reference-FIFO condition, over the pairs of sends selected by Sel(ref)
FifoOn(Sel(_)) ==
  \A v \in Vats :
    \A i, j \in 1..Len(sent[v]) :
      (/\ i < j
       /\ sent[v][i].ref = sent[v][j].ref
       /\ Sel(sent[v][i].ref))
        => \A o \in Objects :
             InSeq(sent[v][j].msg, delivered[o])
               => Precedes(sent[v][i].msg, sent[v][j].msg, o)

AnyRef(r) == TRUE

\* a reference that never changes path (ORD-P2P-1): an object, or a
\* presence of an object
FixedPathRef(r) ==
  \/ r[1] = "obj"
  \/ r[1] = "imp" /\ r[4][1] = "obj"

\* the indices of the records of workload message m in sent[v]
SentIdx(v, m) == {i \in 1..Len(sent[v]) : sent[v][i].msg = m}

\* the record of m in sent[v] has via = c
SentVia(v, m, c) == \E i \in SentIdx(v, m) : sent[v][i].via = c

\* the records of m and m2 in sent[v] exist and have different via
ViaDiffer(v, m, m2) ==
  \E i \in SentIdx(v, m), j \in SentIdx(v, m2) : sent[v][i].via # sent[v][j].via

\* cell c exists and has kind kd
CellIs(c, kd) == c \in DOMAIN cells /\ cells[c].k = kd

\* the cells the scenarios name
QX    == <<"q", "A", <<"m", "x">>>>
QYB   == <<"q", "B", <<"m", "y">>>>
AnsXB == <<"ans", "B", "A", <<"m", "x">>>>

\* the wire message M is a "deliver" of workload message m addressed d
DeliverOf(M, m, d) == M.op = "deliver" /\ M.msg = m /\ M.to = d

\* the field sets of the Contract's rows
WireFields(op) ==
  CASE op = "deliver"  -> {"op", "to", "msg", "ans", "rm"}
    [] op = "fulfill"  -> {"op", "to", "val"}
    [] op = "listen"   -> {"op", "to", "rm"}
    [] op = "deposit"  -> {"op", "gift", "val"}
    [] op = "withdraw" -> {"op", "gift", "rm"}

ItemFields(kd) ==
  CASE kd = "app"      -> {"k", "obj", "msg", "ans"}
    [] kd = "resolve"  -> {"k", "res", "val"}
    [] kd = "deposit"  -> {"k", "gift", "cell"}
    [] kd = "withdraw" -> {"k", "gift", "ans"}

CellFields(kd) ==
  CASE kd = "obj"     -> {"k", "vat"}
    [] kd = "pending" -> {"k", "vat", "q", "ls"}
    [] kd = "remote"  -> {"k", "vat", "peer", "to", "isProm", "listened", "ls"}
    [] kd = "fwd"     -> {"k", "vat", "to"}
    [] kd = "res"     -> {"k", "vat", "for"}

\* Contract value shapes (used by FieldTypes only)
IsCell(c) == c \in DOMAIN cells
IsDesc(d) == DOMAIN d = {"t", "pos"} /\ d.t \in {"export", "answer"}
IsGift(g) == DOMAIN g = {1, 2} /\ g[1] = "g" /\ IsCell(g[2]) /\ cells[g[2]].k = "res"
IsAnsPos(n) == \/ n \in {<<"m", m>> : m \in Msgs}
               \/ IsGift(n)
IsVal(x) ==
  \/ /\ DOMAIN x = {"t", "pos"}
     /\ x.t \in {"import-object", "import-promise", "export", "answer"}
  \/ /\ DOMAIN x = {"t", "gift", "exporter"}
     /\ x.t = "give"
     /\ IsGift(x.gift)
     /\ x.exporter \in Vats

---------------------------------------------------------------------------
(* Guarantees: invariants                                                  *)
---------------------------------------------------------------------------

\* check: ORD-E2E-1
E2EFifo == FifoOn(AnyRef)

\* check: ORD-P2P-1
P2PFifo == FifoOn(FixedPathRef)

\* check: ORD-SAME-1
SameTarget ==
  Done =>
    \A v \in Vats :
      \A i, j \in 1..Len(sent[v]) :
        sent[v][i].ref = sent[v][j].ref
          => TargetsOf(sent[v][i].msg) = TargetsOf(sent[v][j].msg)

\* check: ORD-NODUP-1
NoDup ==
  /\ \A o1, o2 \in Objects :
       \A a \in 1..Len(delivered[o1]), b \in 1..Len(delivered[o2]) :
         delivered[o1][a] = delivered[o2][b] => (o1 = o2 /\ a = b)
  /\ \A o \in Objects : \A a \in 1..Len(delivered[o]) : delivered[o][a] \in SentMsgs

\* check: ORD-DONE-1
DoneDelivered ==
  Done => \A m \in Msgs : \E o \in Objects : InSeq(m, delivered[o])

\* check: ORD-DONE-3
DoneNotified ==
  Done =>
    /\ \A c \in DOMAIN cells :
         cells[c].k \in {"pending", "remote"} => cells[c].ls = {}
    /\ \A r \in DOMAIN cells :
         cells[r].k = "res" => cells[cells[r].for].k = "fwd"

\* check: ORD-GIFT-3
GiftWaits ==
  \A a \in DOMAIN cells :
    (/\ a[1] = "ans"
     /\ a[4][1] = "g"
     /\ cells[a].k = "fwd")
      => \E d \in deposits[a[2]] : d[1] = a[4]

\* check: ORD-REF-5
PresenceKind ==
  \A c \in DOMAIN cells :
    (c[1] = "imp" /\ cells[c].k = "remote") => (cells[c].isProm = (c[4][1] # "obj"))

\* check: ORD-TERM-2
TermOnlyWhenDone == (ENABLED Terminating) => Done

\* A run-queue "resolve" item's resolver is for a promise not yet resolved:
\* a pending cell (a resolver of ORD-PROM-5) or a remote one (ORD-DLV-2);
\* each resolver is notified once per resolution of its target.
\* check: ORD-DLV-2, ORD-PROM-5, ORD-RES-6
ResolveTargetUnresolved ==
  \A v \in Vats : \A i \in 1..Len(runq[v]) :
    runq[v][i].k = "resolve" =>
      cells[cells[runq[v][i].res].for].k \in {"pending", "remote"}

\* A listener of a cell's own vat (the hold of ORD-PROM-5) waits for a
\* promise of that vat that is still pending, and keeps it pending.
\* check: ORD-PROM-5, ORD-RES-6
OwnListenerHeld ==
  \A c \in DOMAIN cells :
    cells[c].k \in {"pending", "remote"} =>
      \A l \in cells[c].ls :
        l[1] = cells[c].vat => cells[cells[l[2]].for].k = "pending"

\* Only an unresolved promise gets listeners: no defer (ORD-RES-2) and no
\* hold (ORD-PROM-5) onto a presence of an object.
\* check: ORD-PROM-5, ORD-RES-2
ListenOnlyOnPromises ==
  \A c \in DOMAIN cells :
    (cells[c].k = "remote" /\ cells[c].ls # {}) => cells[c].isProm

\* check: ORD-TYPE-1
TypeOK ==
  /\ DOMAIN chan = Pairs
  /\ DOMAIN runq = Vats
  /\ DOMAIN sent = Vats
  /\ DOMAIN deposits = Vats
  /\ DOMAIN withdrawals = Vats
  /\ DOMAIN delivered = Objects
  /\ \A p \in Pairs : \A i \in 1..Len(chan[p]) :
       LET M == chan[p][i] IN
         /\ "op" \in DOMAIN M
         /\ M.op \in WireOps
         /\ DOMAIN M = WireFields(M.op)
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) :
       LET I == runq[v][i] IN
         /\ "k" \in DOMAIN I
         /\ I.k \in ItemKinds
         /\ DOMAIN I = ItemFields(I.k)
  /\ \A c \in DOMAIN cells :
       LET C == cells[c] IN
         /\ "k" \in DOMAIN C
         /\ C.k \in CellKinds
         /\ DOMAIN C = CellFields(C.k)
         /\ (c[1] = "obj") = (C.k = "obj")
         /\ (c[1] = "res") = (C.k = "res")
         /\ IF c[1] = "obj" THEN C.vat = Home[c[2]] ELSE C.vat = c[2]
         /\ C.k = "fwd" => (C.to \in DOMAIN cells /\ cells[C.to].vat = C.vat)
         /\ C.k = "res" => (C.for \in DOMAIN cells /\ cells[C.for].vat = C.vat)
         /\ C.k \in {"pending", "remote"} =>
              \A l \in C.ls :
                /\ l[2] \in DOMAIN cells
                /\ cells[l[2]].k = "res"
                /\ cells[l[2]].vat = l[1]
  /\ \A v \in Vats : \A i \in 1..Len(sent[v]) :
       /\ sent[v][i].ref \in DOMAIN cells
       /\ sent[v][i].via \in DOMAIN cells
       /\ Prog[sent[v][i].msg].from = v
  /\ \A o \in Objects : \A i \in 1..Len(delivered[o]) : delivered[o][i] \in Msgs
  /\ \A v \in Vats : \A d \in deposits[v] \cup withdrawals[v] : d[2] \in DOMAIN cells

\* The field types the Contract's rows give (Variables, Wire messages,
\* Run-queue items, Cell records), beyond the field names TypeOK checks.
\* check: ORD-TYPE-1
FieldTypes ==
  /\ \A p \in Pairs : \A i \in 1..Len(chan[p]) :
       LET M == chan[p][i] IN
         CASE M.op = "deliver"  -> /\ IsDesc(M.to)
                                   /\ M.msg \in Msgs
                                   /\ M.ans = None \/ IsAnsPos(M.ans)
                                   /\ M.rm = None \/ IsCell(M.rm)
           [] M.op = "fulfill"  -> IsCell(M.to) /\ IsVal(M.val)
           [] M.op = "listen"   -> IsDesc(M.to) /\ IsCell(M.rm)
           [] M.op = "deposit"  -> /\ IsGift(M.gift)
                                   /\ DOMAIN M.val = {"t", "pos"}
                                   /\ M.val.t \in {"export", "answer"}
           [] M.op = "withdraw" -> IsGift(M.gift) /\ (M.rm = None \/ IsCell(M.rm))
           [] OTHER             -> FALSE
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) :
       LET I == runq[v][i] IN
         CASE I.k = "app"      -> /\ IsCell(I.obj)
                                  /\ I.msg \in Msgs
                                  /\ I.ans = None \/ IsCell(I.ans)
           [] I.k = "resolve"  -> IsCell(I.res) /\ IsCell(I.val)
           [] I.k = "deposit"  -> IsGift(I.gift) /\ IsCell(I.cell)
           [] I.k = "withdraw" -> IsGift(I.gift) /\ IsCell(I.ans)
           [] OTHER            -> FALSE
  /\ \A c \in DOMAIN cells :
       LET C == cells[c] IN
         /\ C.vat \in Vats
         /\ C.k = "pending" => (C.q \in Seq(Msgs) /\ C.ls \subseteq (Vats \X DOMAIN cells))
         /\ C.k = "remote" =>
              /\ C.peer \in Vats
              /\ C.peer # C.vat
              /\ IsDesc(C.to)
              /\ C.isProm \in BOOLEAN
              /\ C.listened \in BOOLEAN
              /\ C.ls \subseteq (Vats \X DOMAIN cells)
  /\ \A v \in Vats : \A i \in 1..Len(sent[v]) :
       /\ DOMAIN sent[v][i] = {"ref", "msg", "via"}
       /\ sent[v][i].msg \in Msgs

---------------------------------------------------------------------------
(* Guarantees: action properties                                           *)
---------------------------------------------------------------------------

\* check: ORD-REF-4
CellsKept == [][DOMAIN cells \subseteq DOMAIN cells']_vars

\* check: ORD-PROM-4
FwdStable ==
  [][\A c \in DOMAIN cells :
       cells[c].k = "fwd" => (c \in DOMAIN cells' /\ cells'[c] = cells[c])]_vars

---------------------------------------------------------------------------
(* Expected violations of ORD-E2E-1, one per scenario class               *)
(* (the same condition as E2EFifo, cited with the workload's scenario)    *)
---------------------------------------------------------------------------

\* check: ORD-E2E-1, ORD-SCN-1
E2EFifoHandoff == E2EFifo

\* check: ORD-E2E-1, ORD-SCN-2
E2EFifoBounce == E2EFifo

\* check: ORD-E2E-1, ORD-SCN-3
E2EFifoChain == E2EFifo

\* check: ORD-E2E-1, ORD-SCN-9
E2EFifoHandoffP == E2EFifo

\* check: ORD-E2E-1, ORD-SCN-10
E2EFifoBounce3 == E2EFifo

\* check: ORD-E2E-1, ORD-SCN-16
E2EFifoBounceP == E2EFifo

---------------------------------------------------------------------------
(* Reachability witnesses: each denies the scenario it is named for       *)
---------------------------------------------------------------------------

\* denies: w precedes z at carol (handoff)
\* check: ORD-SCN-1
HandoffNoWBeforeZ == ~Precedes("w", "z", "carol")

\* denies: w precedes z at a (bounce)
\* check: ORD-SCN-2
BounceNoWBeforeZ == ~Precedes("w", "z", "a")

\* denies: w precedes z at carol (chain)
\* check: ORD-SCN-3
ChainNoWBeforeZ == ~Precedes("w", "z", "carol")

\* denies: two sends on one reference with different via (shortening)
\* check: ORD-SCN-4
NoShortening ==
  ~\E v \in Vats : \E i, j \in 1..Len(sent[v]) :
     /\ sent[v][i].ref = sent[v][j].ref
     /\ sent[v][i].via # sent[v][j].via

\* denies: a deposit and a withdraw of the same gift both processed at a vat
\* check: ORD-SCN-5
NoHandoffCompletes ==
  ~\E v \in Vats : \E d \in deposits[v], wd \in withdrawals[v] : d[1] = wd[1]

\* denies: z delivered to a while sent via q_x and q_x still remote
\* check: ORD-SCN-6
NoBounceBeforeShorten ==
  ~(/\ InSeq("z", delivered["a"])
    /\ SentVia("A", "z", QX)
    /\ CellIs(QX, "remote"))

\* denies: a listener waiting on a remote promise
\* check: ORD-SCN-7
NoRemoteListener ==
  ~\E c \in DOMAIN cells : cells[c].k = "remote" /\ cells[c].ls # {}

\* denies: z sent via q_x, q_x resolved, and z on A's run queue
\* check: ORD-SCN-8
NoBounceAfterShorten ==
  ~(/\ SentVia("A", "z", QX)
    /\ CellIs(QX, "fwd")
    /\ \E k \in 1..Len(runq["A"]) : runq["A"][k].k = "app" /\ runq["A"][k].msg = "z")

\* denies: w precedes z at c3 (handoffp)
\* check: ORD-SCN-9
HandoffPNoWBeforeZ == ~Precedes("w", "z", "c3")

\* denies: C's question for y2 deposited at C as a gift
\* check: ORD-SCN-9
NoPromiseGift ==
  ~\E d \in deposits["C"] : d[2] = <<"q", "C", <<"m", "y2">>>>

\* denies: z precedes w and w2 precedes w at a (w overtaken)
\* check: ORD-SCN-10
NoMiddleOvertaken == ~(Precedes("z", "w", "a") /\ Precedes("w2", "w", "a"))

\* denies: A imports B's pending promise for y
\* check: ORD-SCN-11
NoImportOfPending == ~(<<"imp", "A", "B", QYB>> \in DOMAIN cells)

\* denies: a listener deferred on B's pending promise for y
\* check: ORD-SCN-11
NoDeferOnPending == ~(CellIs(QYB, "pending") /\ cells[QYB].ls # {})

\* denies: the next receipt on A to B routes through resolved ans_x to a
\* still pending qy_B
\* check: ORD-SCN-11
NoRouteViaResolvedToPending ==
  ~(/\ chan[<<"A", "B">>] # <<>>
    /\ Head(chan[<<"A", "B">>]).op = "deliver"
    /\ Head(chan[<<"A", "B">>]).to = [t |-> "answer", pos |-> <<"m", "x">>]
    /\ CellIs(AnsXB, "fwd")
    /\ CellIs(QYB, "pending"))

\* denies: a promise with two or more listeners at once
\* check: ORD-SCN-12
NoTwoListeners ==
  ~\E c \in DOMAIN cells :
     /\ cells[c].k \in {"pending", "remote"}
     /\ Cardinality(cells[c].ls) >= 2

\* denies: z and w sent with different via while z is not delivered to b2
\* check: ORD-SCN-13
LocalNoRaceZPending == ~(ViaDiffer("A", "z", "w") /\ ~InSeq("z", delivered["b2"]))

\* denies: z and w sent with different via and w delivered to b2
\* check: ORD-SCN-13
LocalNoRaceWDelivered == ~(ViaDiffer("A", "z", "w") /\ InSeq("w", delivered["b2"]))

\* denies: C has processed a deposit but no withdraw
\* check: ORD-SCN-14
NoDepositFirst == ~(deposits["C"] # {} /\ withdrawals["C"] = {})

\* denies: C has processed a withdraw but no deposit
\* check: ORD-SCN-14
NoWithdrawFirst == ~(withdrawals["C"] # {} /\ deposits["C"] = {})

\* denies: q_x resolved to A's own question for y3 (returned as export)
\* check: ORD-SCN-16
NoOwnPromiseExport ==
  ~(/\ QX \in DOMAIN cells
    /\ cells[QX] = [k |-> "fwd", vat |-> "A", to |-> <<"q", "A", <<"m", "y3">>>>])

\* denies: q_x resolved to A's answer for B's question y (returned as answer)
\* check: ORD-SCN-16
NoOwnAnswerReturn ==
  ~(/\ QX \in DOMAIN cells
    /\ cells[QX] = [k |-> "fwd", vat |-> "A", to |-> <<"ans", "A", "B", <<"m", "y">>>>])

\* denies: C's answer for y deposited at C as a gift
\* check: ORD-SCN-17
NoAnswerGift ==
  ~\E d \in deposits["C"] : d[2] = <<"ans", "C", "B", <<"m", "y">>>>


\* ORD-SCN-15: the step condition R (ans_x, pending with a queue and a
\* listener, resolves and the step sends at least two messages B to A),
\* and F, the op of the first message that step sends to A
SCN15R ==
  /\ AnsXB \in DOMAIN cells
  /\ AnsXB \in DOMAIN cells'
  /\ cells[AnsXB].k = "pending"
  /\ cells[AnsXB].q # <<>>
  /\ cells[AnsXB].ls # {}
  /\ cells'[AnsXB].k = "fwd"
  /\ Len(chan'[<<"B", "A">>]) >= Len(chan[<<"B", "A">>]) + 2

SCN15F == chan'[<<"B", "A">>][Len(chan[<<"B", "A">>]) + 1].op

\* denies: a resolving step of ans_x that notifies first
\* check: ORD-SCN-15, ORD-PROM-2
NoNotifyFirstStep == [][~(SCN15R /\ SCN15F = "fulfill")]_vars

\* denies: a resolving step of ans_x that routes first
\* check: ORD-SCN-15, ORD-PROM-2
NoRouteFirstStep == [][~(SCN15R /\ SCN15F = "deliver")]_vars

\* denies: C fulfills A with an import-promise of C's question for y2
\* check: ORD-SCN-18
NoPendingToReceiver ==
  ~\E k \in 1..Len(chan[<<"C", "A">>]) :
     /\ chan[<<"C", "A">>][k].op = "fulfill"
     /\ chan[<<"C", "A">>][k].val = [t |-> "import-promise", pos |-> <<"q", "C", <<"m", "y2">>>>]

\* denies: a deliver in flight with a resolve-me resolver
\* check: ORD-SCN-19
NoDeliverWithResolver ==
  ~\E p \in Pairs : \E k \in 1..Len(chan[p]) :
     chan[p][k].op = "deliver" /\ chan[p][k].rm # None

\* denies: an answer-requesting deliver in flight without a resolver
\* check: ORD-SCN-19
NoAnsweredDeliverWithoutResolver ==
  ~\E p \in Pairs : \E k \in 1..Len(chan[p]) :
     /\ chan[p][k].op = "deliver"
     /\ chan[p][k].ans # None
     /\ chan[p][k].rm = None

\* denies: a withdraw in flight with a resolve-me resolver
\* check: ORD-SCN-19
NoWithdrawWithResolver ==
  ~\E p \in Pairs : \E k \in 1..Len(chan[p]) :
     chan[p][k].op = "withdraw" /\ chan[p][k].rm # None

\* denies: a withdraw in flight without a resolver
\* check: ORD-SCN-19
NoWithdrawWithoutResolver ==
  ~\E p \in Pairs : \E k \in 1..Len(chan[p]) :
     chan[p][k].op = "withdraw" /\ chan[p][k].rm = None

\* denies: A listens on its question to the host (bounce)
\* check: ORD-SCN-20
NoListenToHost ==
  ~\E k \in 1..Len(chan[<<"A", "B">>]) : chan[<<"A", "B">>][k].op = "listen"

\* denies: the Receiver A listens to the Exporter C (handoff)
\* check: ORD-SCN-20
NoReceiverListen ==
  ~\E k \in 1..Len(chan[<<"A", "C">>]) : chan[<<"A", "C">>][k].op = "listen"

\* denies: z forwarded at once, pipelined on y's answer (chain)
\* check: ORD-SCN-21, ORD-PROM-1
NoPipelinedForward ==
  ~\E k \in 1..Len(chan[<<"B", "C">>]) :
     DeliverOf(chan[<<"B", "C">>][k], "z", [t |-> "answer", pos |-> <<"m", "y">>])

\* denies: z held on ans_x while ans_x waits on qy_B through B's own resolver
\* check: ORD-SCN-21, ORD-PROM-5, ORD-RES-6
NoHeldQueue ==
  ~(/\ AnsXB \in DOMAIN cells
    /\ QYB \in DOMAIN cells
    /\ cells[AnsXB].k = "pending"
    /\ InSeq("z", cells[AnsXB].q)
    /\ cells[QYB].k \in {"pending", "remote"}
    /\ <<"B", <<"res", "B", AnsXB>>>> \in cells[QYB].ls)

=============================================================================
