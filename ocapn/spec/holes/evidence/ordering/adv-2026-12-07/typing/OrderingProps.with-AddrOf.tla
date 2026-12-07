---------------------------- MODULE OrderingProps ----------------------------
(***************************************************************************)
(* Properties of the CapTP message-ordering model (node `ordering`),       *)
(* written from the node's Contract, Requirements, Scenarios, Vectors and  *)
(* Bounds alone, without reading the model.                                *)
(*                                                                         *)
(* Uses only the names the Contract fixes.  Defines no name beginning      *)
(* with `Ord` and none that the Contract names (so not `NameStr`, `Route`, *)
(* `F`, `N`, `R`, nor the type names `Desc`, `Val`, `Listener`, ...).      *)
(* Only the ORD-HIST-2 property `HistoryWellFormed` reads `history`        *)
(* (decision ordering-history-outside-view).                               *)
(***************************************************************************)
EXTENDS Ordering

\* ADVERSARY: a harmless helper that mentions the field to before op
AddrOf(M) == M.to

---------------------------------------------------------------------------
(* Helpers                                                                 *)
---------------------------------------------------------------------------

\* m is one of the elements of sequence s ("m is in a sequence")
InSeq(m, s) == \E i \in 1..Len(s) : s[i] = m

\* "m is in a queue": some element of the queue q has msg = m
InQueue(m, q) == \E i \in 1..Len(q) : q[i].msg = m

\* "m precedes m2 at o": both occur in delivered[o], m at a smaller index
Precedes(m, m2, o) ==
  \E a, b \in 1..Len(delivered[o]) :
    /\ a < b
    /\ delivered[o][a] = m
    /\ delivered[o][b] = m2

\* the objects a workload message was delivered to
TargetsOf(m) == {o \in Objects : InSeq(m, delivered[o])}

\* the reference-FIFO condition of ORD-E2E-1, over the pairs of sends whose
\* reference satisfies Sel
FifoOn(Sel(_)) ==
  \A v \in Vats :
    \A i, j \in 1..Len(sent[v]) :
      (/\ i < j
       /\ sent[v][i].ref = sent[v][j].ref
       /\ Sel(sent[v][i].ref))
        => \A o \in Objects :
             InSeq(sent[v][j].msg, delivered[o])
               => Precedes(sent[v][i].msg, sent[v][j].msg, o)

AnyRef(ref) == TRUE

\* a reference that never changes path (ORD-P2P-1): an object, or a
\* presence of an object
FixedPathRef(ref) ==
  \/ ref[1] = "obj"
  \/ ref[1] = "imp" /\ ref[4][1] = "obj"

\* the indices of the records of workload message m in sent[v]
SentIdx(v, m) == {i \in 1..Len(sent[v]) : sent[v][i].msg = m}

\* the record of m in sent[v] has via = c
SentVia(v, m, c) == \E i \in SentIdx(v, m) : sent[v][i].via = c

\* the records of m and m2 in sent[v] exist and have different via
ViaDiffer(v, m, m2) ==
  \E i \in SentIdx(v, m), j \in SentIdx(v, m2) : sent[v][i].via # sent[v][j].via

\* cell c exists and has kind kd
CellIs(c, kd) == c \in DOMAIN cells /\ cells[c].k = kd

\* the cells the scenarios name (node, "Scenarios that must be reachable")
QX    == <<"q", "A", <<"m", "x">>>>          \* q_x
QYB   == <<"q", "B", <<"m", "y">>>>          \* qy_B
AnsXB == <<"ans", "B", "A", <<"m", "x">>>>   \* ans_x
ResX  == <<"res", "A", QX>>                  \* r_x
FpX   == <<"fp", "A", ResX>>                 \* fp_x

\* the wire message M is a "deliver" of workload message m addressed d
DeliverOf(M, m, d) == M.op = "deliver" /\ M.msg = m /\ M.to = d

\* some element of chan[p] satisfies P
ChanHas(p, P(_)) == \E i \in 1..Len(chan[p]) : P(chan[p][i])

\* the field sets of the Contract's rows (ORD-TYPE-1)
WireFields(op) ==
  CASE op = "deliver"  -> {"op", "to", "msg", "ans", "rm"}
    [] op = "fulfill"  -> {"op", "to", "val"}
    [] op = "listen"   -> {"op", "to", "rm"}
    [] op = "deposit"  -> {"op", "gift", "val"}
    [] op = "withdraw" -> {"op", "gift", "rm"}
    [] op = "flush"    -> {"op", "to", "confirm"}

ItemFields(kd) ==
  CASE kd = "app"      -> {"k", "obj", "msg", "ans"}
    [] kd = "resolve"  -> {"k", "res", "val"}
    [] kd = "deposit"  -> {"k", "gift", "cell"}
    [] kd = "withdraw" -> {"k", "gift", "ans"}
    [] kd = "flush"    -> {"k", "res", "confirm", "from"}

CellFields(kd) ==
  CASE kd = "obj"     -> {"k", "vat"}
    [] kd = "pending" -> {"k", "vat", "q", "ls"}
    [] kd = "remote"  -> {"k", "vat", "peer", "to", "isProm", "listened", "ls"}
    [] kd = "fwd"     -> {"k", "vat", "to"}
    [] kd = "res"     -> {"k", "vat", "for"}
    [] kd = "flush"   -> {"k", "vat", "lis", "tgt"}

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
IsListener(l) ==
  /\ DOMAIN l = {1, 2}
  /\ l[1] \in Vats
  /\ IsCell(l[2])

\* ORD-HIST-1's flow of workload message m: F(m), with NameStr written out
\* (the node's names F and NameStr are the model's, as Ord-prefixed names)
RefNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"
FlowOf(m) == Prog[m].from \o ":" \o RefNameStr(Prog[m].on)

\* the cell ids of kind tag t
CellsTagged(t) == {c \in DOMAIN cells : c[1] = t}

---------------------------------------------------------------------------
(* Guarantees: state invariants                                            *)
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
    (c[1] = "imp" /\ cells[c].k = "remote")
      => (cells[c].isProm = (c[4][1] \notin {"obj", "res"}))

\* check: ORD-TERM-2
TermOnlyWhenDone == (ENABLED Terminating) => Done

\* check: ORD-FLG-1
FlushesComplete ==
  Done =>
    /\ \A c \in DOMAIN cells : cells[c].k # "flush"
    /\ \A c \in CellsTagged("fp") : cells[c].k = "fwd"

\* No flush where the path is kept: no cell <<"fl", ...>> ever exists.
\* (Listed for Flush = TRUE in local, localchain and twolisten only.)
\* check: ORD-FLG-2
NoFlushWherePathKept == CellsTagged("fl") = {}

\* A Holder leaves the old path: behind its confirmation on a session, no
\* "deliver" addressed by the descriptor of the cell the flush diverted.
\* Reading taken: f = cells[r].for presupposes that the resolver r named in
\* the fp cell's id exists and is a resolver (ORD-FL-2, ORD-FL-3); a model
\* in which it does not violates this property rather than erroring.
\* check: ORD-FLG-3
HolderLeavesOldPath ==
  \A fp \in CellsTagged("fp") :
    LET h == fp[2]
        r == fp[3]
    IN /\ r \in DOMAIN cells
       /\ cells[r].k = "res"
       /\ LET f == cells[r].for
              D == IF f[1] = "imp" THEN [t |-> "export", pos |-> f[4]]
                                   ELSE [t |-> "answer", pos |-> f[3]]
              conf == [t |-> "import-object", pos |-> <<"res", h, fp>>]
          IN \A s \in Vats \ {h} :
               LET ch == chan[<<h, s>>] IN
               \A i, j \in 1..Len(ch) :
                 (/\ i < j
                  /\ ch[i].op = "fulfill"
                  /\ ch[i].val = conf)
                   => ~(ch[j].op = "deliver" /\ ch[j].to = D)

\* History checks, on the history TLC keeps for each state under VIEW View.
\* check: ORD-HIST-2
HistoryWellFormed ==
  LET H == history
      sends == {i \in 1..Len(H) : H[i].type = "send"}
  IN /\ \A k \in 1..Len(H) :
          H[k].type = "deliver" =>
            \E i \in 1..(k - 1) : H[i].type = "send" /\ H[i].msg = H[k].msg
     /\ Cardinality({H[i].msg : i \in sends}) = Cardinality(sends)
     /\ \A k \in 1..Len(H) :
          (H[k].type \in {"send", "deliver"} /\ H[k].msg[3].op = "deliver")
            => /\ "flow" \in DOMAIN H[k]
               /\ H[k].flow = FlowOf(H[k].msg[3].msg)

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
         /\ C.k = "flush" => c[1] = "fl"
         /\ c[1] = "fl" => C.k \in {"flush", "fwd"}
         /\ IF c[1] = "obj" THEN C.vat = Home[c[2]] ELSE C.vat = c[2]
         /\ C.k = "fwd"   => (C.to \in DOMAIN cells /\ cells[C.to].vat = C.vat)
         /\ C.k = "res"   => (C.for \in DOMAIN cells /\ cells[C.for].vat = C.vat)
         /\ C.k = "flush" => (C.tgt \in DOMAIN cells /\ cells[C.tgt].vat = C.vat)
         /\ C.k = "pending" =>
              \A i \in 1..Len(C.q) :
                /\ DOMAIN C.q[i] = {"msg", "ans"}
                /\ C.q[i].msg \in Msgs
                /\ (C.q[i].ans = None \/ C.q[i].ans \in DOMAIN cells)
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
           [] M.op = "flush"    -> IsCell(M.to) /\ IsCell(M.confirm)
           [] OTHER             -> FALSE
  /\ \A v \in Vats : \A i \in 1..Len(runq[v]) :
       LET I == runq[v][i] IN
         CASE I.k = "app"      -> /\ IsCell(I.obj)
                                  /\ I.msg \in Msgs
                                  /\ I.ans = None \/ IsCell(I.ans)
           [] I.k = "resolve"  -> IsCell(I.res) /\ IsCell(I.val)
           [] I.k = "deposit"  -> IsGift(I.gift) /\ IsCell(I.cell)
           [] I.k = "withdraw" -> IsGift(I.gift) /\ IsCell(I.ans)
           [] I.k = "flush"    -> IsCell(I.res) /\ IsCell(I.confirm) /\ I.from \in Vats
           [] OTHER            -> FALSE
  /\ \A c \in DOMAIN cells :
       LET C == cells[c] IN
         /\ C.vat \in Vats
         /\ C.k \in {"pending", "remote"} => \A l \in C.ls : IsListener(l)
         /\ C.k = "remote" =>
              /\ C.peer \in Vats
              /\ C.peer # C.vat
              /\ IsDesc(C.to)
              /\ C.isProm \in BOOLEAN
              /\ C.listened \in BOOLEAN
              /\ C.to.t = "answer" => C.isProm
         /\ C.k = "flush" => IsListener(C.lis)
  /\ \A v \in Vats : \A i \in 1..Len(sent[v]) :
       /\ DOMAIN sent[v][i] = {"ref", "msg", "via"}
       /\ sent[v][i].msg \in Msgs

---------------------------------------------------------------------------
(* Rules the model cites, checked as invariants (not guarantees)           *)
---------------------------------------------------------------------------

\* With Flush = FALSE no cell, wire message or run-queue item of kind
\* "flush", and no cell <<"fl", ...>> or <<"fp", ...>>, ever exists
\* (node, Requirements: "Only ORD-FL-1 depends on Flush").
\* check: ORD-FL-1
NoFlushWhenOff ==
  ~Flush =>
    /\ \A c \in DOMAIN cells : c[1] \notin {"fl", "fp"} /\ cells[c].k # "flush"
    /\ \A p \in Pairs : \A i \in 1..Len(chan[p]) : chan[p][i].op # "flush"
    /\ \A v \in Vats : \A i \in 1..Len(runq[v]) : runq[v][i].k # "flush"

\* A run-queue "resolve" item's resolver is for a cell DLV-2 handles: a
\* pending cell (a resolver of ORD-PROM-5 or ORD-FL-3), a remote one, or a
\* flush (ORD-FL-4); each resolver is notified over the wire once.
\* check: ORD-DLV-2
ResolveTargetUnresolved ==
  \A v \in Vats : \A i \in 1..Len(runq[v]) :
    runq[v][i].k = "resolve" =>
      cells[cells[runq[v][i].res].for].k \in {"pending", "remote", "flush"}

\* A listener of a cell's own vat (the hold of ORD-PROM-5) waits for a
\* promise of that vat that is still pending.
\* check: ORD-PROM-5, ORD-RES-6
OwnListenerHeld ==
  \A c \in DOMAIN cells :
    cells[c].k \in {"pending", "remote"} =>
      \A l \in cells[c].ls :
        l[1] = cells[c].vat => cells[cells[l[2]].for].k = "pending"

\* Only an unresolved promise gets listeners: no defer (ORD-RES-2) and no
\* hold (ORD-PROM-5) onto a presence of an object or a resolver.
\* check: ORD-PROM-5, ORD-RES-2
ListenOnlyOnPromises ==
  \A c \in DOMAIN cells :
    (cells[c].k = "remote" /\ cells[c].ls # {}) => cells[c].isProm

\* A step that adds a listener to a remote cell (a defer, ORD-RES-2, or a
\* hold, ORD-PROM-5) also listens on it (vector N3).
\* check: ORD-LSN-3
NoSilentDeferral ==
  \A c \in DOMAIN cells :
    (cells[c].k = "remote" /\ cells[c].ls # {}) => cells[c].listened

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
(* Expected violations of ORD-E2E-1 with Flush = FALSE, cited with the    *)
(* workload's scenario (node, Bounds).  In pingpong, pingpong3 and        *)
(* bounceq the expected violation is E2EFifo itself (ORD-E2E-1 alone).    *)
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

\* denies: z sent via q_x, q_x resolved, and an app item of z on A's run queue
\* check: ORD-SCN-8
NoBounceAfterShorten ==
  ~(/\ SentVia("A", "z", QX)
    /\ CellIs(QX, "fwd")
    /\ \E i \in 1..Len(runq["A"]) : runq["A"][i].k = "app" /\ runq["A"][i].msg = "z")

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

\* ORD-SCN-15's step condition R and F, the op of the first wire message
\* the step sends to A (named SCN15R and SCN15F: R and F are the node's
\* names)
SCN15R ==
  /\ AnsXB \in DOMAIN cells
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

\* denies: C fulfills A with an import-promise of C's question for y2
\* check: ORD-SCN-18
NoPendingToReceiver ==
  ~\E i \in 1..Len(chan[<<"C", "A">>]) :
     /\ chan[<<"C", "A">>][i].op = "fulfill"
     /\ chan[<<"C", "A">>][i].val = [t |-> "import-promise", pos |-> <<"q", "C", <<"m", "y2">>>>]

\* denies: a deliver in flight with a resolve-me resolver
\* check: ORD-SCN-19
NoDeliverWithResolver ==
  ~\E p \in Pairs : \E i \in 1..Len(chan[p]) :
     chan[p][i].op = "deliver" /\ chan[p][i].rm # None

\* denies: an answer-requesting deliver in flight without a resolver
\* check: ORD-SCN-19
NoAnsweredDeliverWithoutResolver ==
  ~\E p \in Pairs : \E i \in 1..Len(chan[p]) :
     /\ chan[p][i].op = "deliver"
     /\ chan[p][i].ans # None
     /\ chan[p][i].rm = None

\* denies: a withdraw in flight with a resolve-me resolver
\* check: ORD-SCN-19
NoWithdrawWithResolver ==
  ~\E p \in Pairs : \E i \in 1..Len(chan[p]) :
     chan[p][i].op = "withdraw" /\ chan[p][i].rm # None

\* denies: a withdraw in flight without a resolver
\* check: ORD-SCN-19
NoWithdrawWithoutResolver ==
  ~\E p \in Pairs : \E i \in 1..Len(chan[p]) :
     chan[p][i].op = "withdraw" /\ chan[p][i].rm = None

\* denies: A listens on its question to the host (bounce)
\* check: ORD-SCN-20
NoListenToHost ==
  ~\E i \in 1..Len(chan[<<"A", "B">>]) : chan[<<"A", "B">>][i].op = "listen"

\* denies: the Receiver A listens to the Exporter C (handoff)
\* check: ORD-SCN-20
NoReceiverListen ==
  ~\E i \in 1..Len(chan[<<"A", "C">>]) : chan[<<"A", "C">>][i].op = "listen"

\* ORD-SCN-21's two states, also used by ORD-SCN-28
PipelinedForward ==
  \E i \in 1..Len(chan[<<"B", "C">>]) :
    DeliverOf(chan[<<"B", "C">>][i], "z", [t |-> "answer", pos |-> <<"m", "y">>])

\* (cells[qy_B] is required to have an ls, i.e. to be pending or remote,
\* for the membership to be defined)
HeldQueue ==
  /\ AnsXB \in DOMAIN cells
  /\ QYB \in DOMAIN cells
  /\ cells[AnsXB].k = "pending"
  /\ InQueue("z", cells[AnsXB].q)
  /\ cells[QYB].k \in {"pending", "remote"}
  /\ <<"B", <<"res", "B", AnsXB>>>> \in cells[QYB].ls

\* denies: z forwarded at once, pipelined on y's answer (chain)
\* check: ORD-SCN-21
NoPipelinedForward == ~PipelinedForward

\* denies: z held on ans_x while ans_x waits on qy_B through B's own resolver
\* check: ORD-SCN-21
NoHeldQueue == ~HeldQueue

\* denies: a flush cell <<"fl", ...>> ever exists
\* check: ORD-SCN-22
NeverFlushes == CellsTagged("fl") = {}

\* denies: a Holder's new promise, pending, with messages queued on it
\* check: ORD-SCN-23
NoHolderQueue ==
  ~\E c \in CellsTagged("fp") : cells[c].k = "pending" /\ cells[c].q # <<>>

\* denies: on A to B, a deliver of z ahead of a flush confirmation
\* check: ORD-SCN-24
NoConfirmBehindZ ==
  LET ch == chan[<<"A", "B">>] IN
  ~\E i, j \in 1..Len(ch) :
     /\ i < j
     /\ ch[i].op = "deliver"
     /\ ch[i].msg = "z"
     /\ ch[j].op = "fulfill"
     /\ ch[j].to[1] = "res"
     /\ ch[j].to[3][1] = "fl"

\* the state of ORD-SCN-25: an outstanding flush of a vat and a Holder's
\* new promise of the same vat
ConcurrentFlush(c) ==
  \E fl \in CellsTagged("fl") :
    /\ cells[fl].k = "flush"
    /\ c[1] = "fp"
    /\ c[2] = fl[2]

\* denies: a second flush answered while the first is outstanding
\* check: ORD-SCN-25
NoConcurrentFlush == ~\E c \in DOMAIN cells : ConcurrentFlush(c)

\* denies: the state of ORD-SCN-25 with the new promise pending and queued on
\* check: ORD-SCN-26
NoWaitAtShortenersPromise ==
  ~\E c \in DOMAIN cells :
     /\ ConcurrentFlush(c)
     /\ cells[c].k = "pending"
     /\ cells[c].q # <<>>

\* denies: a confirmation turn whose committed target has resolved since
\* (the node's action property, verbatim)
\* check: ORD-SCN-27
NoRefinedTarget ==
  [][~\E fl \in DOMAIN cells :
        /\ fl[1] = "fl"
        /\ cells[fl].k = "flush"
        /\ cells'[fl].k = "fwd"
        /\ End(cells, cells[fl].tgt) # cells[fl].tgt]_vars

\* denies (Flush = TRUE): z forwarded at once, pipelined on y's answer
\* check: ORD-SCN-28
NoPipelinedForwardFlush == ~PipelinedForward

\* denies (Flush = TRUE): z held on ans_x waiting on qy_B
\* check: ORD-SCN-28
NoHeldQueueFlush == ~HeldQueue

\* denies: a Holder's new promise, pending, held on an unresolved promise by
\* its own resolver
\* check: ORD-SCN-29
NoHolderHold ==
  ~\E c \in CellsTagged("fp"), e \in DOMAIN cells :
     /\ cells[c].k = "pending"
     /\ cells[e].k \in {"pending", "remote"}
     /\ <<c[2], <<"res", c[2], c>>>> \in cells[e].ls

FqZB == <<"fq", "B", <<"m", "z">>>>

\* denies (Flush = FALSE): B forwards z with a question of its own
\* check: ORD-SCN-30
NoForwardQuestion == FqZB \notin DOMAIN cells

\* denies (Flush = TRUE): B forwards z with a question of its own and
\* flushes A's listener on z's answer
\* check: ORD-SCN-30
NoForwardQuestionFlush ==
  ~(/\ FqZB \in DOMAIN cells
    /\ <<"fl", "B", "A", <<"res", "A", <<"q", "A", <<"m", "z">>>>>>>> \in DOMAIN cells)

\* denies: an answer-requesting message queued at a Holder's new promise
\* check: ORD-SCN-31
NoAnsweredWaitAtFp ==
  ~\E c \in CellsTagged("fp") :
     /\ cells[c].k = "pending"
     /\ \E i \in 1..Len(cells[c].q) : cells[c].q[i].ans # None

=============================================================================
