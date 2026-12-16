------------------------- MODULE OrderingGenProofs -------------------------
(***************************************************************************)
(* TLAPS proofs about OrderingGen (research spike).  Every theorem and     *)
(* lemma in this module is checked by tlapm; nothing is OMITTED and no     *)
(* AXIOM is used.  What is not yet proved is listed in ../README.md.       *)
(***************************************************************************)
EXTENDS OrderingGen, TLAPS

(***************************************************************************)
(* 1. Delivery stamps (part of ORD-NODUP-1): every delivered message has   *)
(* a distinct stamp, at most the clock.                                    *)
(***************************************************************************)
StampsOK ==
  /\ clock \in Nat
  /\ dlv \in [MsgIds -> Nat]
  /\ \A m \in MsgIds : dlv[m] <= clock
  /\ \A m1, m2 \in MsgIds : (m1 # m2 /\ dlv[m1] # 0) => dlv[m1] # dlv[m2]

LEMMA StampsInit == Init => StampsOK
  BY DEF Init, StampsOK

\* every step other than a delivery leaves the history of deliveries alone
LEMMA KeepDlv ==
  ASSUME [Next]_vars, ~\E v \in Vats : DeliverApp(v)
  PROVE  dlv' = dlv /\ clock' = clock
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve, Hist
  <1>3. CASE \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        BY <1>3 DEF Listen, Hist
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        BY <1>4 DEF Receive, RecvDeliver, RecvFulfill, RecvListen, RecvDeposit,
                    RecvWithdraw, RecvFlush, Hist
  <1>5. CASE \E v \in Vats : Deliver(v)
        BY <1>5 DEF Deliver, DeliverResolvePending, DeliverResolveRemote,
                    DeliverConfirm, DeliverDeposit, DeliverWithdraw, DeliverFlush, Hist
  <1>6. CASE \E v \in Vats : Work(v)
        BY <1>6 DEF Work, WRouteHop, WRouteObj, WRoutePend, WRouteRemote,
                    WMixRoute, WMixNotify, WMixEnd, WNotifyHop, WNotifyOwn,
                    WNotifyObj, WNotifyPend, WNotifyRemote, WResolveHop,
                    WResolveFwd, WResolveHold, WSend, Hist
  <1>7. CASE Terminating
        BY <1>7 DEF Terminating, vars
  <1>8. CASE UNCHANGED vars
        BY <1>8 DEF vars
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7, <1>8 DEF Next

LEMMA StampsStep == StampsOK /\ [Next]_vars => StampsOK'
  <1> SUFFICES ASSUME StampsOK, [Next]_vars PROVE StampsOK'
      OBVIOUS
  <1>1. CASE \E v \in Vats : DeliverApp(v)
        <2> PICK v \in Vats : DeliverApp(v)
            BY <1>1
        <2> DEFINE x == Head(runq[v]).msg
        <2>1. dlv' = [dlv EXCEPT ![x] = clock + 1] /\ clock' = clock + 1
              BY DEF DeliverApp, HI
        <2> QED BY <2>1 DEF StampsOK
  <1>2. CASE ~\E v \in Vats : DeliverApp(v)
        BY <1>2, KeepDlv DEF StampsOK
  <1> QED BY <1>1, <1>2

THEOREM StampsInvariant == Spec => []StampsOK
  BY StampsInit, StampsStep, PTL DEF Spec

(***************************************************************************)
(* 2. Top-level shapes and the send counter.                               *)
(***************************************************************************)
TopOK ==
  /\ DOMAIN chan = Pairs
  /\ DOMAIN runq = Vats /\ DOMAIN work = Vats /\ DOMAIN refs = Vats
  /\ DOMAIN pend = Vats /\ DOMAIN deposits = Vats /\ DOMAIN withdrawals = Vats
  /\ nmsg \in 0..MaxMsgs
  /\ DOMAIN sent = MsgIds /\ DOMAIN dobj = MsgIds

LEMMA TopInit == Init => TopOK
  BY ConstOK DEF Init, TopOK

LEMMA TopStep == TopOK /\ [Next]_vars => TopOK'
  <1> SUFFICES ASSUME TopOK, [Next]_vars PROVE TopOK'
      OBVIOUS
  <1> USE ConstOK
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend, TopOK
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve, Hist, TopOK
  <1>3. CASE \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        BY <1>3 DEF Listen, Hist, TopOK, Snd
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        <2> PICK p \in Pairs : Receive(p[1], p[2])
            BY <1>4
        <2>1. CASE RecvDeliver(p[1], p[2])
              BY <2>1 DEF RecvDeliver, Ch0, Hist, TopOK
        <2>2. CASE RecvFulfill(p[1], p[2])
              BY <2>2 DEF RecvFulfill, Ch0, DecChan, Snd, Hist, TopOK
        <2>3. CASE RecvListen(p[1], p[2])
              BY <2>3 DEF RecvListen, Ch0, AddLisChan, Snd, Hist, TopOK
        <2>4. CASE RecvDeposit(p[1], p[2])
              BY <2>4 DEF RecvDeposit, Ch0, Hist, TopOK
        <2>5. CASE RecvWithdraw(p[1], p[2])
              BY <2>5 DEF RecvWithdraw, Ch0, Hist, TopOK
        <2>6. CASE RecvFlush(p[1], p[2])
              BY <2>6 DEF RecvFlush, Ch0, Hist, TopOK
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF Receive
  <1>5. CASE \E v \in Vats : Deliver(v)
        <2> PICK v \in Vats : Deliver(v)
            BY <1>5
        <2>1. CASE DeliverApp(v)
              BY <2>1 DEF DeliverApp, Rq0, TopOK
        <2>2. CASE DeliverResolvePending(v) \/ DeliverResolveRemote(v)
              BY <2>2 DEF DeliverResolvePending, DeliverResolveRemote, Rq0, Hist, TopOK
        <2>3. CASE DeliverConfirm(v)
              BY <2>3 DEF DeliverConfirm, Rq0, HandOffChan, Fulfill, Snd, Hist, TopOK
        <2>4. CASE DeliverDeposit(v) \/ DeliverWithdraw(v)
              BY <2>4 DEF DeliverDeposit, DeliverWithdraw, Rq0, Hist, TopOK
        <2>5. CASE DeliverFlush(v)
              BY <2>5 DEF DeliverFlush, Rq0, Hist, TopOK
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5 DEF Deliver
  <1>6. CASE \E v \in Vats : Work(v)
        <2> PICK v \in Vats : Work(v)
            BY <1>6
        <2>1. CASE WRouteHop(v) \/ WMixRoute(v) \/ WMixNotify(v) \/ WMixEnd(v)
                   \/ WNotifyHop(v) \/ WResolveHop(v) \/ WResolveFwd(v)
              BY <2>1 DEF WRouteHop, WMixRoute, WMixNotify, WMixEnd, WNotifyHop,
                          WResolveHop, WResolveFwd, SetWork, Hist, TopOK
        <2>2. CASE WRouteObj(v) \/ WRoutePend(v) \/ WNotifyOwn(v)
              BY <2>2 DEF WRouteObj, WRoutePend, WNotifyOwn, SetWork, Hist, TopOK
        <2>3. CASE WRouteRemote(v)
              BY <2>3 DEF WRouteRemote, Snd, SetWork, Hist, TopOK
        <2>4. CASE WNotifyObj(v) \/ WNotifyPend(v)
              BY <2>4 DEF WNotifyObj, WNotifyPend, Fulfill, Snd, SetWork, Hist, TopOK
        <2>5. CASE WNotifyRemote(v)
              BY <2>5 DEF WNotifyRemote, HandOffChan, FlushChan, AddLisChan, Fulfill, Snd,
                          SetWork, Hist, TopOK
        <2>6. CASE WResolveHold(v) \/ WSend(v)
              BY <2>6 DEF WResolveHold, WSend, AddLisChan, Snd, SetWork, Hist, TopOK
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF Work
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7 DEF Terminating, vars, TopOK
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

THEOREM TopInvariant == Spec => []TopOK
  BY TopInit, TopStep, PTL DEF Spec

(***************************************************************************)
(* 3. Every cell is a well-formed record of its kind (cell typing).        *)
(***************************************************************************)
IsPend(r) == r = [k |-> "pending", vat |-> r.vat, q |-> r.q, ls |-> r.ls] /\ r.vat \in Vats
IsRem(r)  == /\ r = [k |-> "remote", vat |-> r.vat, peer |-> r.peer, to |-> r.to,
                     isProm |-> r.isProm, listened |-> r.listened, ls |-> r.ls]
             /\ r.vat \in Vats /\ r.isProm \in BOOLEAN /\ r.listened \in BOOLEAN
IsFwd(r)  == r = [k |-> "fwd", vat |-> r.vat, to |-> r.to] /\ r.vat \in Vats
IsRes(r)  == r = [k |-> "res", vat |-> r.vat, for |-> r.for] /\ r.vat \in Vats
IsObj(r)  == r = [k |-> "obj", vat |-> r.vat] /\ r.vat \in Vats
IsFl(r)   == r = [k |-> "flush", vat |-> r.vat, lis |-> r.lis, tgt |-> r.tgt] /\ r.vat \in Vats
CellOK(r) == IsPend(r) \/ IsRem(r) \/ IsFwd(r) \/ IsRes(r) \/ IsObj(r) \/ IsFl(r)
CellsOK == \A c \in DOMAIN cells : CellOK(cells[c])

\* the cell-building operators keep every cell well formed
LEMMA AddLisOK ==
  ASSUME NEW cs, \A c \in DOMAIN cs : CellOK(cs[c]), NEW e \in DOMAIN cs, NEW l,
         cs[e].k \in {"pending", "remote"}
  PROVE  \A c \in DOMAIN AddLisCells(cs, e, l) : CellOK(AddLisCells(cs, e, l)[c])
  BY DEF AddLisCells, NeedListen, LisId, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl

LEMMA QuestionOK ==
  ASSUME NEW cs, \A c \in DOMAIN cs : CellOK(cs[c]), NEW v \in Vats, NEW q, NEW w,
         NEW pos, NEW rm
  PROVE  \A c \in DOMAIN Question(cs, v, q, w, pos, rm) : CellOK(Question(cs, v, q, w, pos, rm)[c])
  BY DEF Question, AnsD, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl

LEMMA DecOK ==
  ASSUME NEW cs, \A c \in DOMAIN cs : CellOK(cs[c]), NEW v \in Vats, NEW u, NEW x, NEW rm
  PROVE  \A c \in DOMAIN DecCells(cs, v, u, x, rm) : CellOK(DecCells(cs, v, u, x, rm)[c])
  <1>1. CASE x.t \in {"import-object", "import-promise"}
        <2> DEFINE c0 == <<"imp", v, u, x.pos>>
                   rec == RemRec(v, u, ExD(x.pos), x.t = "import-promise", FALSE)
        <2>1. DecCells(cs, v, u, x, rm) = IF c0 \in DOMAIN cs THEN cs ELSE AddCell(cs, c0, rec)
              BY <1>1 DEF DecCells, DecCell
        <2>2. CellOK(rec)
              BY DEF RemRec, ExD, CellOK, IsRem
        <2> QED BY <2>1, <2>2 DEF AddCell
  <1>2. CASE x.t = "give" /\ ~(x.t \in {"import-object", "import-promise"})
        BY <1>2, QuestionOK DEF DecCells
  <1>3. CASE ~(x.t \in {"import-object", "import-promise"}) /\ x.t # "give"
        BY <1>3 DEF DecCells
  <1> QED BY <1>1, <1>2, <1>3

LEMMA CellsInit == Init => CellsOK
  BY ConstOK DEF Init, InitCells, RemRec, ExD, CellsOK, CellOK, IsObj, IsRem, Pres, Obj

LEMMA CellsStep == CellsOK /\ [Next]_vars => CellsOK'
  <1> SUFFICES ASSUME CellsOK, [Next]_vars PROVE CellsOK'
      OBVIOUS
  <1> USE DEF CellsOK
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve
  <1>3. CASE \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        BY <1>3 DEF Listen, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        <2> PICK p \in Pairs : Receive(p[1], p[2])
            BY <1>4
        <2> p[2] \in Vats
            BY DEF Pairs
        <2>1. CASE RecvDeliver(p[1], p[2])
              BY <2>1 DEF RecvDeliver, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>2. CASE RecvFulfill(p[1], p[2])
              BY <2>2, DecOK DEF RecvFulfill
        <2>3. CASE RecvListen(p[1], p[2])
              <3> DEFINE t == Target(p[2], p[1], HM(p[1], p[2]).to)
              <3>1. CASE cells[t].k = "fwd"
                    BY <2>3, <3>1 DEF RecvListen
              <3>2. CASE cells[t].k # "fwd"
                    BY <2>3, <3>2, AddLisOK DEF RecvListen
              <3> QED BY <3>1, <3>2
        <2>4. CASE RecvDeposit(p[1], p[2])
              BY <2>4, DecOK DEF RecvDeposit
        <2>5. CASE RecvWithdraw(p[1], p[2])
              BY <2>5 DEF RecvWithdraw, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>6. CASE RecvFlush(p[1], p[2])
              BY <2>6 DEF RecvFlush
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF Receive
  <1>5. CASE \E v \in Vats : Deliver(v)
        <2> PICK v \in Vats : Deliver(v)
            BY <1>5
        <2>1. CASE DeliverApp(v) \/ DeliverResolvePending(v) \/ DeliverDeposit(v) \/ DeliverWithdraw(v)
              BY <2>1 DEF DeliverApp, DeliverResolvePending, DeliverDeposit, DeliverWithdraw
        <2>2. CASE DeliverResolveRemote(v)
              BY <2>2 DEF DeliverResolveRemote, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>3. CASE DeliverConfirm(v)
              BY <2>3 DEF DeliverConfirm, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>4. CASE DeliverFlush(v)
              BY <2>4 DEF DeliverFlush, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2> QED BY <2>1, <2>2, <2>3, <2>4 DEF Deliver
  <1>6. CASE \E v \in Vats : Work(v)
        <2> PICK v \in Vats : Work(v)
            BY <1>6
        <2>1. CASE WRouteHop(v) \/ WMixRoute(v) \/ WMixNotify(v) \/ WMixEnd(v)
                   \/ WNotifyHop(v) \/ WResolveHop(v) \/ WSend(v) \/ WNotifyOwn(v) \/ WNotifyObj(v)
              BY <2>1 DEF WRouteHop, WMixRoute, WMixNotify, WMixEnd, WNotifyHop,
                          WResolveHop, WSend, WNotifyOwn, WNotifyObj
        <2>2. CASE WRouteObj(v)
              BY <2>2 DEF WRouteObj, QC, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>3. CASE WRoutePend(v)
              BY <2>3 DEF WRoutePend, QC, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>4. CASE WRouteRemote(v)
              BY <2>4, QuestionOK DEF WRouteRemote
        <2>5. CASE WNotifyPend(v)
              BY <2>5 DEF WNotifyPend, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>6. CASE WNotifyRemote(v)
              <3> DEFINE T == HT(v)
              <3>1. CASE cells' = cells
                    BY <3>1
              <3>2. CASE cells' = FlushCells(cells, v, T.l[1], T.l[2], T.c)
                    BY <3>2 DEF FlushCells, FlId, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
              <3>3. CASE cells' = AddLisCells(cells, T.c, T.l) /\ cells[T.c].k = "remote"
                                /\ T.c \in DOMAIN cells
                    BY <3>3, AddLisOK
              <3> QED BY <2>6, <3>1, <3>2, <3>3 DEF WNotifyRemote, TCell, NPre, HT
        <2>7. CASE WResolveFwd(v)
              BY <2>7 DEF WResolveFwd, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
        <2>8. CASE WResolveHold(v)
              <3> DEFINE T == HT(v)
                         r == <<"res", v, T.p>>
                         cs0 == IF r \in DOMAIN cells THEN cells ELSE AddCell(cells, r, ResRec(v, T.p))
              <3>1. \A c \in DOMAIN cs0 : CellOK(cs0[c])
                    BY DEF PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl
              <3>2. T.at \in DOMAIN cs0 /\ cs0[T.at].k \in {"pending", "remote"}
                    BY <2>8 DEF WResolveHold, TCell, WPre, HT, Unresolved, AddCell, ResRec
              <3> QED BY <2>8, <3>1, <3>2, AddLisOK DEF WResolveHold
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6, <2>7, <2>8 DEF Work
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7 DEF Terminating, vars
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

THEOREM CellsInvariant == Spec => []CellsOK
  BY CellsInit, CellsStep, PTL DEF Spec

(***************************************************************************)
(* 4. Object cells exist, never change, and no other cell is an object.    *)
(***************************************************************************)
ObjOK ==
  /\ \A o \in Objs : Obj(o) \in DOMAIN cells /\ cells[Obj(o)] = [k |-> "obj", vat |-> Home[o]]
  /\ \A c \in DOMAIN cells : cells[c].k = "obj" => \E o \in Objs : c = Obj(o)

CO == CellsOK /\ ObjOK

\* adding a cell whose id is not an object's, with a record that is not one
LEMMA AddCellObj ==
  ASSUME NEW cs, NEW c, NEW r, c[1] # "obj", r.k # "obj",
         \A o \in Objs : Obj(o) \in DOMAIN cs /\ cs[Obj(o)] = [k |-> "obj", vat |-> Home[o]],
         \A x \in DOMAIN cs : cs[x].k = "obj" => \E o \in Objs : x = Obj(o)
  PROVE  /\ \A o \in Objs : Obj(o) \in DOMAIN AddCell(cs, c, r)
                            /\ AddCell(cs, c, r)[Obj(o)] = [k |-> "obj", vat |-> Home[o]]
         /\ \A x \in DOMAIN AddCell(cs, c, r) : AddCell(cs, c, r)[x].k = "obj" => \E o \in Objs : x = Obj(o)
  BY DEF AddCell, Obj

ObjPart(cs) ==
  /\ \A o \in Objs : Obj(o) \in DOMAIN cs /\ cs[Obj(o)] = [k |-> "obj", vat |-> Home[o]]
  /\ \A x \in DOMAIN cs : cs[x].k = "obj" => \E o \in Objs : x = Obj(o)

LEMMA QuestionObj ==
  ASSUME NEW cs, ObjPart(cs), NEW v, NEW q, q[1] # "obj", NEW w, NEW pos, NEW rm, rm = None \/ rm[1] = "res"
  PROVE  ObjPart(Question(cs, v, q, w, pos, rm))
  <1> DEFINE cs1 == AddCell(cs, q, RemRec(v, w, AnsD(pos), TRUE, rm # None))
  <1>1. ObjPart(cs1)
        BY AddCellObj DEF ObjPart, RemRec
  <1>2. rm # None => ObjPart(AddCell(cs1, rm, ResRec(v, q)))
        BY <1>1, AddCellObj DEF ObjPart, ResRec
  <1> QED BY <1>1, <1>2 DEF Question

LEMMA DecObj ==
  ASSUME NEW cs, ObjPart(cs), NEW v, NEW u, NEW x, NEW rm, rm = None \/ rm[1] = "res"
  PROVE  ObjPart(DecCells(cs, v, u, x, rm))
  <1>1. CASE x.t \in {"import-object", "import-promise"}
        <2> DEFINE c0 == <<"imp", v, u, x.pos>>
                   rec == RemRec(v, u, ExD(x.pos), x.t = "import-promise", FALSE)
        <2>1. DecCells(cs, v, u, x, rm) = IF c0 \in DOMAIN cs THEN cs ELSE AddCell(cs, c0, rec)
              BY <1>1 DEF DecCells, DecCell
        <2> QED BY <2>1, AddCellObj DEF ObjPart, RemRec
  <1>2. CASE x.t = "give" /\ ~(x.t \in {"import-object", "import-promise"})
        <2>1. DecCells(cs, v, u, x, rm) = Question(cs, v, <<"q", v, x.gift>>, x.exporter, x.gift, rm)
              BY <1>2 DEF DecCells, DecCell
        <2> QED BY <2>1, QuestionObj
  <1>3. CASE ~(x.t \in {"import-object", "import-promise"}) /\ x.t # "give"
        BY <1>3 DEF DecCells
  <1> QED BY <1>1, <1>2, <1>3

LEMMA COInit == Init => CO
  BY ConstOK, CellsInit DEF Init, InitCells, RemRec, ExD, CO, ObjOK, Obj, Pres

LEMMA COStep == CO /\ [Next]_vars => CO'
  <1> SUFFICES ASSUME CO, [Next]_vars PROVE ObjOK'
      BY CellsStep DEF CO
  <1> USE DEF CO
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend, ObjOK
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve, ObjOK
  <1>3. CASE \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        BY <1>3 DEF Listen, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        <2> PICK p \in Pairs : Receive(p[1], p[2])
            BY <1>4
        <2>1. CASE RecvDeliver(p[1], p[2]) \/ RecvWithdraw(p[1], p[2])
              BY <2>1, AddCellObj DEF RecvDeliver, RecvWithdraw, PendRec, ObjOK
        <2>2. CASE RecvFulfill(p[1], p[2]) \/ RecvDeposit(p[1], p[2])
              <3> ObjPart(cells)
                  BY DEF ObjPart, ObjOK
              <3>1. CASE RecvFulfill(p[1], p[2])
                    BY <3>1, DecObj DEF RecvFulfill, RmChoices, ObjPart, ObjOK
              <3>2. CASE RecvDeposit(p[1], p[2])
                    BY <3>2, DecObj DEF RecvDeposit, ObjPart, ObjOK
              <3> QED BY <2>2, <3>1, <3>2
        <2>3. CASE RecvListen(p[1], p[2])
              BY <2>3 DEF RecvListen, AddLisCells, NeedListen, LisId, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2>4. CASE RecvFlush(p[1], p[2])
              BY <2>4 DEF RecvFlush, ObjOK
        <2> QED BY <2>1, <2>2, <2>3, <2>4 DEF Receive
  <1>5. CASE \E v \in Vats : Deliver(v)
        <2> PICK v \in Vats : Deliver(v)
            BY <1>5
        <2>1. CASE DeliverApp(v) \/ DeliverResolvePending(v) \/ DeliverDeposit(v) \/ DeliverWithdraw(v)
              BY <2>1 DEF DeliverApp, DeliverResolvePending, DeliverDeposit, DeliverWithdraw, ObjOK
        <2>2. CASE DeliverResolveRemote(v) \/ DeliverConfirm(v)
              BY <2>2 DEF DeliverResolveRemote, DeliverConfirm, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2>3. CASE DeliverFlush(v)
              BY <2>3 DEF DeliverFlush, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2> QED BY <2>1, <2>2, <2>3 DEF Deliver
  <1>6. CASE \E v \in Vats : Work(v)
        <2> PICK v \in Vats : Work(v)
            BY <1>6
        <2>1. CASE WRouteHop(v) \/ WMixRoute(v) \/ WMixNotify(v) \/ WMixEnd(v)
                   \/ WNotifyHop(v) \/ WResolveHop(v) \/ WSend(v) \/ WNotifyOwn(v) \/ WNotifyObj(v)
              BY <2>1 DEF WRouteHop, WMixRoute, WMixNotify, WMixEnd, WNotifyHop,
                          WResolveHop, WSend, WNotifyOwn, WNotifyObj, ObjOK
        <2>2. CASE WRouteObj(v) \/ WRoutePend(v)
              BY <2>2 DEF WRouteObj, WRoutePend, QC, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2>3. CASE WRouteRemote(v)
              <3> ObjPart(cells)
                  BY DEF ObjPart, ObjOK
              <3> QED BY <2>3, QuestionObj DEF WRouteRemote, QC, ObjPart, ObjOK
        <2>4. CASE WNotifyPend(v) \/ WResolveFwd(v)
              BY <2>4 DEF WNotifyPend, WResolveFwd, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2>5. CASE WNotifyRemote(v)
              BY <2>5 DEF WNotifyRemote, FlushCells, FlId, AddLisCells, NeedListen, LisId, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2>6. CASE WResolveHold(v)
              BY <2>6 DEF WResolveHold, Unresolved, AddLisCells, NeedListen, LisId, Obj, PendRec, RemRec, FwdRec, ResRec, AddCell, CellsOK, CellOK, IsPend, IsRem, IsFwd, IsRes, IsObj, IsFl, ObjOK
        <2> QED BY <2>1, <2>2, <2>3, <2>4, <2>5, <2>6 DEF Work
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7 DEF Terminating, vars, ObjOK
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

THEOREM ObjInvariant == Spec => [](CellsOK /\ ObjOK)
  BY COInit, COStep, PTL DEF Spec, CO

(***************************************************************************)
(* 5. ORD-REF-4: no cell is ever removed (an action property).             *)
(***************************************************************************)
Grows == DOMAIN cells \subseteq DOMAIN cells'

LEMMA AddCellGrows == ASSUME NEW cs, NEW c, NEW r PROVE DOMAIN cs \subseteq DOMAIN AddCell(cs, c, r)
  BY DEF AddCell
LEMMA AddLisGrows == ASSUME NEW cs, NEW e, NEW l PROVE DOMAIN cs \subseteq DOMAIN AddLisCells(cs, e, l)
  BY DEF AddLisCells, AddCell
LEMMA QuestionGrows ==
  ASSUME NEW cs, NEW v, NEW q, NEW w, NEW pos, NEW rm
  PROVE  DOMAIN cs \subseteq DOMAIN Question(cs, v, q, w, pos, rm)
  BY DEF Question, AddCell
LEMMA DecGrows ==
  ASSUME NEW cs, NEW v, NEW u, NEW x, NEW rm PROVE DOMAIN cs \subseteq DOMAIN DecCells(cs, v, u, x, rm)
  BY QuestionGrows DEF DecCells, AddCell

LEMMA GrowsStep == [Next]_vars => Grows
  <1> SUFFICES ASSUME [Next]_vars PROVE Grows
      OBVIOUS
  <1>1. CASE \E v \in Vats : \E r \in refs[v], ask \in BOOLEAN : AppSend(v, r, ask)
        BY <1>1 DEF AppSend, Grows
  <1>2. CASE \E v \in Vats : \E a \in pend[v], r \in refs[v] : AppResolve(v, a, r)
        BY <1>2 DEF AppResolve, Grows
  <1>3. CASE \E v \in Vats : \E c \in DOMAIN cells : Listen(v, c)
        BY <1>3 DEF Listen, AddCell, Grows
  <1>4. CASE \E p \in Pairs : Receive(p[1], p[2])
        <2> PICK p \in Pairs : Receive(p[1], p[2])
            BY <1>4
        <2>1. CASE RecvDeliver(p[1], p[2]) \/ RecvWithdraw(p[1], p[2]) \/ RecvFlush(p[1], p[2])
              BY <2>1 DEF RecvDeliver, RecvWithdraw, RecvFlush, AddCell, Grows
        <2>2. CASE RecvFulfill(p[1], p[2]) \/ RecvDeposit(p[1], p[2])
              BY <2>2, DecGrows DEF RecvFulfill, RecvDeposit, Grows
        <2>3. CASE RecvListen(p[1], p[2])
              BY <2>3, AddLisGrows DEF RecvListen, Grows
        <2> QED BY <2>1, <2>2, <2>3 DEF Receive
  <1>5. CASE \E v \in Vats : Deliver(v)
        BY <1>5 DEF Deliver, DeliverApp, DeliverResolvePending, DeliverResolveRemote,
                    DeliverConfirm, DeliverDeposit, DeliverWithdraw, DeliverFlush, AddCell, Grows
  <1>6. CASE \E v \in Vats : Work(v)
        <2> PICK v \in Vats : Work(v)
            BY <1>6
        <2>1. CASE WRouteHop(v) \/ WMixRoute(v) \/ WMixNotify(v) \/ WMixEnd(v)
                   \/ WNotifyHop(v) \/ WResolveHop(v) \/ WSend(v) \/ WNotifyOwn(v) \/ WNotifyObj(v)
                   \/ WRouteObj(v) \/ WRoutePend(v) \/ WNotifyPend(v) \/ WResolveFwd(v)
              BY <2>1 DEF WRouteHop, WMixRoute, WMixNotify, WMixEnd, WNotifyHop,
                          WResolveHop, WSend, WNotifyOwn, WNotifyObj, WRouteObj, WRoutePend,
                          WNotifyPend, WResolveFwd, AddCell, Grows
        <2>2. CASE WRouteRemote(v)
              BY <2>2, QuestionGrows DEF WRouteRemote, Grows
        <2>3. CASE WNotifyRemote(v)
              BY <2>3, AddLisGrows DEF WNotifyRemote, FlushCells, AddCell, Grows
        <2>4. CASE WResolveHold(v)
              BY <2>4, AddLisGrows DEF WResolveHold, AddCell, Grows
        <2> QED BY <2>1, <2>2, <2>3, <2>4 DEF Work
  <1>7. CASE Terminating \/ UNCHANGED vars
        BY <1>7 DEF Terminating, vars, Grows
  <1> QED BY <1>1, <1>2, <1>3, <1>4, <1>5, <1>6, <1>7 DEF Next

\* ORD-REF-4 for the general model.  In a unit this would be stated as
\* Spec => CellsGrow, with CellsGrow == [][DOMAIN cells \subseteq DOMAIN cells']_vars in check/.
THEOREM CellsNeverRemoved == Spec => [][DOMAIN cells \subseteq DOMAIN cells']_vars
  BY GrowsStep, PTL DEF Spec, Grows
=============================================================================
