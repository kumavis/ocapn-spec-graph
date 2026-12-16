------------------------- MODULE OrderingGenV2Lfp -------------------------
(***************************************************************************)
(* Phase 3: tools for steps that change a chain (DeliverFlush and the      *)
(* other steps that resolve a reference).  The transfer lemma of           *)
(* OrderingGenV2Core maps each clause before a step to the same clause     *)
(* after it; that is not enough when an argument after the step must be    *)
(* derived from what holds after it (a message past f is past f's new      *)
(* target).  The lemmas below are the least-fixed-point facts of           *)
(* OrderingGenV2Core stated for the state after a step (primed), and the   *)
(* chain facts that the flush steps need.  tlapm has no rule that primes a *)
(* proved lemma, so each primed lemma is proved again, with the same proof.*)
(***************************************************************************)
EXTENDS OrderingGenV2Core

USE ConstOK

LEMMA JustMonoP ==
  ASSUME NEW P, NEW Q, P \subseteq Q, NEW x, x \in Args', Just(P, x)' PROVE Just(Q, x)'
  <1>1. \A m, c : JPast(P, m, c)' => JPast(Q, m, c)'
        BY DEF JPast, JPWork, JPFwd, JPObj, JPPend, JPRem, PP, PG, PD
  <1>2. \A m, p : JGate(P, m, p)' => JGate(Q, m, p)'
        <2> SUFFICES ASSUME NEW m, NEW p PROVE JGate(P, m, p)' => JGate(Q, m, p)'
            OBVIOUS
        <2>1. JGTask(P, m, p)' => JGTask(Q, m, p)'
              BY DEF JGTask, PP
        <2>2. JGItem(P, m, p)' => JGItem(Q, m, p)'
              BY DEF JGItem, PP
        <2>3. \A v, u, j : FulfillPast(P, m, v, u, j)' => FulfillPast(Q, m, v, u, j)'
              BY DEF FulfillPast, PP, PD
        <2>4. JGLis(P, m, p)' => JGLis(Q, m, p)'
              BY <2>3 DEF JGLis, PP
        <2>5. JGWd(P, m, p)' => JGWd(Q, m, p)'
              BY DEF JGWd, PD
        <2>6. JGFl(P, m, p)' => JGFl(Q, m, p)'
              BY DEF JGFl, PP
        <2> QED BY <2>1, <2>2, <2>4, <2>5, <2>6 DEF JGate
  <1>3. \A m, w, g : JDGate(P, m, w, g)' => JDGate(Q, m, w, g)'
        BY DEF JDGate, JDDep, JDItem, JDChan, PP, PD
  <1>4. x[1] \in {"past", "gate", "dgate"}
        BY DEF Args
  <1> QED BY <1>1, <1>2, <1>3, <1>4 DEF Just

LEMMA HoldsArgsP == ASSUME NEW x, Holds(x)' PROVE x \in Args'
  <1>1. PreFixed(Args)' /\ (Args \in SUBSET Args)'
        BY DEF PreFixed
  <1> QED BY <1>1 DEF Holds

LEMMA LfpFoldP ==
  ASSUME NEW x, x \in Args', Just(HSet, x)' PROVE Holds(x)'
  <1> SUFFICES ASSUME NEW P \in SUBSET Args', PreFixed(P)' PROVE x \in P
      BY DEF Holds
  <1>0. PICK Hs : Hs = HSet'
        OBVIOUS
  <1>1. Hs \subseteq P
        BY <1>0 DEF HSet, Holds
  <1>2. Just(Hs, x)'
        BY <1>0
  <1>3. Just(P, x)'
        BY <1>1, <1>2, JustMonoP
  <1> QED BY <1>3 DEF PreFixed

LEMMA LfpUnfoldP ==
  ASSUME NEW x, Holds(x)' PROVE Just(HSet, x)'
  <1>0. x \in Args'
        BY HoldsArgsP
  <1>h. PICK Hs : Hs = HSet'
        OBVIOUS
  <1>l. PICK L2 : L2 = {y \in Hs : Just(Hs, y)'}
        OBVIOUS
  <1>1. \A y \in Args' : Just(L2, y)' => y \in L2
        <2> SUFFICES ASSUME NEW y \in Args', Just(L2, y)' PROVE y \in L2
            OBVIOUS
        <2>1. L2 \subseteq Hs
              BY <1>l
        <2>2. Just(Hs, y)'
              BY <2>1, JustMonoP
        <2>3. Just(HSet, y)'
              BY <2>2, <1>h
        <2>4. Holds(y)'
              BY <2>3, LfpFoldP
        <2>5. y \in Hs
              BY <2>4, <1>h DEF HSet
        <2> QED BY <2>2, <2>5, <1>l
  <1>2. PreFixed(L2)'
        BY <1>1 DEF PreFixed
  <1>3. L2 \in SUBSET Args'
        BY <1>l, <1>h DEF HSet
  <1>4. x \in L2
        BY <1>2, <1>3 DEF Holds
  <1> QED BY <1>4, <1>l, <1>h

(***************************************************************************)
(* Chains, after a step.                                                   *)
(***************************************************************************)
LEMMA ChainReflP == ASSUME NEW c, (c \in CIds)' PROVE InChain(c, c)'
  BY DEF InChain

LEMMA ChainNextP ==
  ASSUME NEW a, NEW y, InChain(a, y)', (cells[y].k = "fwd")' PROVE (InChain(a, cells[y].nxt))'
  BY DEF InChain, FwdClosed

LEMMA ChainStepP ==
  ASSUME FwdOK', NEW c, (c \in CIds /\ cells[c].k = "fwd" /\ cells[c].nxt \in CIds)', NEW x, InChain(c, x)'
  PROVE  x = c \/ (InChain(cells[c].nxt, x))'
  <1>0. PICK n : n = cells'[c].nxt
        OBVIOUS
  <1>1. PICK S0 : S0 = {c} \cup {y \in CIds' : InChain(n, y)'}
        OBVIOUS
  <1>2. S0 \in SUBSET CIds'
        BY <1>1
  <1>3. FwdClosed(S0)'
        <2> SUFFICES ASSUME NEW y \in S0, (cells[y].k = "fwd")' PROVE cells'[y].nxt \in S0
            BY DEF FwdClosed
        <2>1. CASE y = c
              <3>1. n \in CIds' /\ InChain(n, n)'
                    BY <1>0, ChainReflP
              <3> QED BY <2>1, <3>1, <1>0, <1>1
        <2>2. CASE y # c
              <3>1. InChain(n, y)' /\ y \in CIds'
                    BY <2>2, <1>1
              <3>2. (InChain(n, cells[y].nxt))'
                    BY <3>1, ChainNextP
              <3>3. cells'[y].nxt \in CIds'
                    BY <3>1 DEF FwdOK
              <3> QED BY <3>2, <3>3, <1>1
        <2> QED BY <2>1, <2>2
  <1>4. x \in S0
        BY <1>2, <1>3, <1>1 DEF InChain
  <1> QED BY <1>4, <1>1, <1>0

LEMMA MeetSymP == ASSUME NEW a, NEW b, Meet(a, b)' PROVE Meet(b, a)'
  BY DEF Meet

LEMMA MeetStepP ==
  ASSUME FwdOK', NEW c, (c \in CIds /\ cells[c].k = "fwd" /\ cells[c].nxt \in CIds)', NEW b, Meet(c, b)'
  PROVE  (Meet(cells[c].nxt, b))'
  <1>0. PICK n : n = cells'[c].nxt
        OBVIOUS
  <1> PICK x \in CIds' : InChain(c, x)' /\ InChain(b, x)'
      BY DEF Meet
  <1>1. CASE x = c
        <2>1. InChain(b, n)' /\ InChain(n, n)' /\ n \in CIds'
              BY <1>1, <1>0, ChainNextP, ChainReflP
        <2> QED BY <2>1, <1>0 DEF Meet
  <1>2. CASE InChain(n, x)'
        BY <1>2, <1>0 DEF Meet
  <1> QED BY <1>0, <1>1, <1>2, ChainStepP

\* a message past a cell is past every cell on the cell's chain (after a step)
LEMMA PastChainP ==
  ASSUME FwdOK', FwdVat', NEW m \in MsgIds, NEW a, (a \in CIds)', Holds(<<"past", m, a>>)',
         NEW x, InChain(a, x)'
  PROVE  Holds(<<"past", m, x>>)'
  <1>0. PICK S0 : S0 = {y \in CIds' : Holds(<<"past", m, y>>)'}
        OBVIOUS
  <1>1. a \in S0 /\ S0 \in SUBSET CIds'
        BY <1>0
  <1>2. FwdClosed(S0)'
        <2> SUFFICES ASSUME NEW y \in S0, (cells[y].k = "fwd")' PROVE cells'[y].nxt \in S0
            BY DEF FwdClosed
        <2>0. PICK n : n = cells'[y].nxt
              OBVIOUS
        <2>1. y \in CIds' /\ n \in CIds' /\ Holds(<<"past", m, y>>)'
              BY <1>0, <2>0 DEF FwdOK
        <2>a. <<"past", m, n>> \in Args'
              BY <2>1 DEF Args
        <2>2. JPast(HSet, m, y)'
              <3>1. Just(HSet, <<"past", m, y>>)'
                    BY <2>1, LfpUnfoldP
              <3> QED BY <3>1 DEF Just
        <2>3. CASE JPFwd(HSet, m, y)'
              <3>1. <<"past", m, n>> \in HSet'
                    BY <2>3, <2>0 DEF JPFwd, PP
              <3> QED BY <3>1, <2>1, <2>0, <1>0 DEF HSet
        <2>4. CASE JPWork(m, y)'
              <3>0. PICK u : u = cells'[y].vat
                    OBVIOUS
              <3>1. PICK key \in WKeys(m, u)' : (WCell(u, key) \in CIds)' /\ Meet(WCell(u, key), y)'
                    BY <2>4, <3>0 DEF JPWork
              <3>2. PICK wc : wc = WCell(u, key)'
                    OBVIOUS
              <3>3. Meet(y, wc)'
                    BY <3>1, <3>2, MeetSymP
              <3>4. (Meet(cells[y].nxt, wc))'
                    BY <3>3, <2>1, <2>0, MeetStepP
              <3>5. Meet(wc, n)'
                    BY <3>4, <2>0, MeetSymP
              <3>6. cells'[n].vat = u
                    BY <3>0, <2>0, <2>1 DEF FwdVat
              <3>7. JPWork(m, n)'
                    BY <3>1, <3>2, <3>5, <3>6 DEF JPWork
              <3>8. Just(HSet, <<"past", m, n>>)'
                    BY <3>7 DEF Just, JPast
              <3>9. Holds(<<"past", m, n>>)'
                    BY <3>8, <2>a, LfpFoldP
              <3> QED BY <3>9, <2>1, <2>0, <1>0
        <2> QED BY <2>2, <2>3, <2>4 DEF JPast, JPObj, JPPend, JPRem
  <1>3. x \in S0
        BY <1>1, <1>2 DEF InChain
  <1> QED BY <1>3, <1>0

(***************************************************************************)
(* Chains, before a step: two cells on one chain are on each other's.      *)
(***************************************************************************)
LEMMA ChainTrans ==
  ASSUME NEW a, NEW b, NEW c, InChain(a, b), InChain(b, c) PROVE InChain(a, c)
  BY DEF InChain

LEMMA ChainIn == ASSUME FwdOK, NEW b \in CIds, NEW t, InChain(b, t) PROVE t \in CIds
  <1>1. FwdClosed(CIds)
        BY DEF FwdClosed, FwdOK
  <1> QED BY <1>1 DEF InChain

LEMMA ChainLinear ==
  ASSUME FwdOK, NEW b \in CIds, NEW t, InChain(b, t), NEW x, InChain(b, x)
  PROVE  InChain(x, t) \/ InChain(t, x)
  <1>0. PICK S0 : S0 = {y \in CIds : InChain(y, t) \/ InChain(t, y)}
        OBVIOUS
  <1>1. b \in S0 /\ S0 \in SUBSET CIds
        BY <1>0
  <1>2. FwdClosed(S0)
        <2> SUFFICES ASSUME NEW y \in S0, cells[y].k = "fwd" PROVE cells[y].nxt \in S0
            BY DEF FwdClosed
        <2>1. y \in CIds /\ cells[y].nxt \in CIds
              BY <1>0 DEF FwdOK
        <2>2. CASE InChain(t, y)
              BY <2>2, <2>1, <1>0, ChainNext
        <2>3. CASE InChain(y, t)
              <3>1. t = y \/ InChain(cells[y].nxt, t)
                    BY <2>3, <2>1, ChainStep
              <3>2. CASE t = y
                    <4>1. InChain(t, cells[y].nxt)
                          BY <3>2, <2>1, ChainRefl, ChainNext
                    <4> QED BY <4>1, <2>1, <1>0
              <3>3. CASE InChain(cells[y].nxt, t)
                    BY <3>3, <2>1, <1>0
              <3> QED BY <3>1, <3>2, <3>3
        <2> QED BY <2>2, <2>3, <1>0
  <1>3. x \in S0
        BY <1>1, <1>2 DEF InChain
  <1> QED BY <1>3, <1>0

\* if a meets b, it meets every cell on b's chain
LEMMA MeetChain ==
  ASSUME FwdOK, NEW a, NEW b \in CIds, NEW t, Meet(a, b), InChain(b, t) PROVE Meet(a, t)
  <1>0. t \in CIds
        BY ChainIn
  <1> PICK x \in CIds : InChain(a, x) /\ InChain(b, x)
      BY DEF Meet
  <1>1. InChain(x, t) \/ InChain(t, x)
        BY ChainLinear
  <1>2. CASE InChain(x, t)
        <2>1. InChain(a, t) /\ InChain(t, t)
              BY <1>2, <1>0, ChainTrans, ChainRefl
        <2> QED BY <2>1, <1>0 DEF Meet
  <1>3. CASE InChain(t, x)
        BY <1>3 DEF Meet
  <1> QED BY <1>1, <1>2, <1>3

(***************************************************************************)
(* The guarantee follows from the ordering core in every state.            *)
(***************************************************************************)
\* ORD-E2E-1, stated generally (as E2E in ../check/OrderingGenV2Props.tla)
E2E == \A m1, m2 \in Sent :
         (m1 < m2 /\ SameStream(m1, m2) /\ dlv[m2] # 0)
           => (dlv[m1] # 0 /\ dlv[m1] < dlv[m2] /\ dobj[m1] = dobj[m2])

THEOREM OrdCoreE2E == OrdCore => E2E
  BY DEF OrdCore, Ahead, AhDlv, E2E
=============================================================================
