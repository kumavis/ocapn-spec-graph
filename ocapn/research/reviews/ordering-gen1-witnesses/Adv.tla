------------------------------ MODULE Adv ------------------------------
EXTENDS Scenarios
AdvSentRec(v, m) == CHOOSE r \in {sent[v][i] : i \in 1..Len(sent[v])} : r.msg = m
AdvWasSent(v, m) == \E i \in 1..Len(sent[v]) : sent[v][i].msg = m
\* local: w delivered over a path different from z's (the shortened path is used to the end)
LocalShortDelivered ==
  ~ (AdvWasSent("A","z") /\ AdvWasSent("A","w")
     /\ AdvSentRec("A","z").via # AdvSentRec("A","w").via /\ ChkOccurs("w","b2"))
\* local: w sent on the shortened path while z is not yet delivered (the race E2E is about)
LocalRace ==
  ~ (AdvWasSent("A","z") /\ AdvWasSent("A","w")
     /\ AdvSentRec("A","z").via # AdvSentRec("A","w").via /\ ~ChkOccurs("z","b2"))
\* bounce: B notified first then forwarded z (V1 step 5): B->A holds fulfill then z
NotifyThenRoute ==
  ~ (Len(chan[<<"B","A">>]) >= 2 /\ chan[<<"B","A">>][1].op = "fulfill" /\ chan[<<"B","A">>][2].op = "deliver")
RouteThenNotify ==
  ~ (Len(chan[<<"B","A">>]) >= 2 /\ chan[<<"B","A">>][1].op = "deliver" /\ chan[<<"B","A">>][2].op = "fulfill")
\* handoff: V4 both orders at the Exporter
DepositFirst  == ~ (deposits["C"] # {} /\ withdrawals["C"] = {})
WithdrawFirst == ~ (withdrawals["C"] # {} /\ deposits["C"] = {})
\* handoff: answer to the withdraw resolved while the deposit was not processed (must NOT be reachable)
\* (kept as an ordinary invariant: GIFT-2 'resolves exactly when both processed')
WithdrawWaits ==
  \A c \in DOMAIN cells :
    (c[1] = "ans" /\ c[4][1] = "g" /\ cells[c].k = "fwd") =>
      \E d \in deposits[c[2]] : d[1] = c[4]
\* ORD-SCN-6 at-send-time reading: z delivered to a after A shortened (q_x fwd)
BounceAfterShorten ==
  ~ (ChkOccurs("z","a") /\ cells[<<"q","A",<<"m","x">>>>].k = "fwd")
\* every listened promise at a vat is resolved in Done (liveness of notifications)
ListenersAnswered ==
  Done => \A c \in DOMAIN cells : (cells[c].k = "remote" /\ cells[c].listened) => FALSE
=============================================================================
