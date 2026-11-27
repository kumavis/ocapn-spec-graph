------------------------------ MODULE Adv ------------------------------
EXTENDS OrderingProps

AnsYC == <<"ans", "C", "B", <<"m", "y">>>>
QY2C  == <<"q", "C", <<"m", "y2">>>>

\* V7's last sentence (chain): C fulfills A with import-promise of its answer for y
NoV7ImportPromise ==
  ~\E p \in Pairs : \E i \in 1..Len(chan[p]) :
     /\ chan[p][i].op = "fulfill"
     /\ chan[p][i].val = [t |-> "import-promise", pos |-> AnsYC]

\* any import-promise fulfill from C to A (chain / handoffp)
NoCImportPromiseToA ==
  ~\E i \in 1..Len(chan[<<"C", "A">>]) :
     /\ chan[<<"C", "A">>][i].op = "fulfill"
     /\ chan[<<"C", "A">>][i].val.t = "import-promise"

\* the withdraw answer at C resolves while AnsYC is still pending
NoWithdrawAnsToPendingAnsY ==
  ~\E a \in DOMAIN cells :
     /\ a[1] = "ans" /\ a[2] = "C" /\ a[4][1] = "g"
     /\ cells[a].k = "fwd" /\ cells[a].to = AnsYC
     /\ CellIs(AnsYC, "pending")

\* the deposit turn of the answer gift runs while AnsYC is pending
NoDepositOfPendingAnsY ==
  ~(/\ \E d \in deposits["C"] : d[2] = AnsYC
    /\ CellIs(AnsYC, "pending"))

\* Terminating enabled only in Done states
TermOnlyDone == (ENABLED Terminating) => Done
\* C fulfills A at all
NoCFulfillToA ==
  ~\E i \in 1..Len(chan[<<"C", "A">>]) : chan[<<"C", "A">>][i].op = "fulfill"

\* handoffp: C fulfills A with import-promise of its question for y2
NoV7pImportPromiseQY2 ==
  ~\E i \in 1..Len(chan[<<"C", "A">>]) :
     /\ chan[<<"C", "A">>][i].op = "fulfill"
     /\ chan[<<"C", "A">>][i].val = [t |-> "import-promise", pos |-> QY2C]

\* handoffp: the answer gift deposited (AnsYC) at C
NoAnsGiftP == ~\E d \in deposits["C"] : d[2] = AnsYC
\* ORD-HIST-1: every wire message sent was either received (one "deliver" record) or is in flight
HistBalanced ==
  Cardinality({i \in 1..Len(history) : history[i].type = "send"})
    = Cardinality({i \in 1..Len(history) : history[i].type = "deliver"})
      + Cardinality(UNION {{<<p, i>> : i \in 1..Len(chan[p])} : p \in Pairs})

AdvNameStr(n) == IF n[1] = "obj" THEN n[2] ELSE "ans(" \o n[2] \o ")"
AdvF(m) == Prog[m].from \o ":" \o AdvNameStr(Prog[m].on)

\* ORD-HIST-1: route and final records carry flow F(m)
HistFlow ==
  \A i \in 1..Len(history) :
    \A m \in Msgs :
      (history[i].label = "route " \o m) => ("flow" \in DOMAIN history[i] /\ history[i].flow = AdvF(m))

\* ORD-LSN-1 witness: a vat sends op:listen on a question it sent without a resolver
NoSpontaneousListen ==
  ~\E i \in 1..Len(chan[<<"A", "B">>]) : chan[<<"A", "B">>][i].op = "listen"
\* ORD-PROM-2 witnesses as action properties (bounce): the step resolving ans_x with a
\* non-empty queue and a listener sends the fulfill first / a forwarded message first
AdvResStep == /\ AnsXB \in DOMAIN cells
              /\ cells[AnsXB].k = "pending" /\ cells[AnsXB].q # <<>> /\ cells[AnsXB].ls # {}
              /\ cells'[AnsXB].k = "fwd"
              /\ Len(chan'[<<"B", "A">>]) >= Len(chan[<<"B", "A">>]) + 2
AdvFirstOp == chan'[<<"B", "A">>][Len(chan[<<"B", "A">>]) + 1].op
NoNotifyFirstStep == [][~(AdvResStep /\ AdvFirstOp = "fulfill")]_vars
NoRouteFirstStep  == [][~(AdvResStep /\ AdvFirstOp = "deliver")]_vars

\* ORD-SEND-3 witnesses: a question sent with / without a resolve-me
NoDeliverWithRm == ~\E p \in Pairs : \E i \in 1..Len(chan[p]) : chan[p][i].op = "deliver" /\ chan[p][i].rm # None
NoDeliverAnsWithoutRm == ~\E p \in Pairs : \E i \in 1..Len(chan[p]) : chan[p][i].op = "deliver" /\ chan[p][i].ans # None /\ chan[p][i].rm = None
\* ORD-REF-2: a presence of an object is not a promise; a presence of anything else is
ImportKindOK ==
  \A c \in DOMAIN cells :
    (c[1] = "imp" /\ cells[c].k = "remote") => (cells[c].isProm = (c[4][1] # "obj"))

\* ORD-RES-5 witnesses: withdraw with / without a resolve-me; the Receiver listens to the Exporter
NoWithdrawWithRm == ~\E p \in Pairs : \E i \in 1..Len(chan[p]) : chan[p][i].op = "withdraw" /\ chan[p][i].rm # None
NoWithdrawWithoutRm == ~\E p \in Pairs : \E i \in 1..Len(chan[p]) : chan[p][i].op = "withdraw" /\ chan[p][i].rm = None
NoListenToExporter == ~\E i \in 1..Len(chan[<<"A", "C">>]) : chan[<<"A", "C">>][i].op = "listen"
=============================================================================
