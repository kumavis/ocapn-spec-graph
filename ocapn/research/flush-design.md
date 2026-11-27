# `op:flush` for the `ordering` node: design

Status: design input for the spec author. Written 2026-11-27. Not a spec node;
nothing here is decided except where an owner decision is quoted.

Conventions:

- `CapTP:n` is a line of `draft-specifications/CapTP Specification.md` at the
  pinned commit d05fd19. `PR:n` is a line of the same file at PR #277's head
  `054a400` (`git show pr/277:…`; that file has a later base, so its line
  numbers differ from the pin).
- ORD-… names are the rules and guarantees of `spec/nodes/ordering.md`
  (generation with no flush). New rules are ORD-FL-n; new guarantees ORD-FLG-n;
  new witnesses ORD-SCN-22 onward.
- Cell names as in the node: `q_x = <<"q","A",<<"m","x">>>>`,
  `r_x = <<"res","A",q_x>>`, `ans_x = <<"ans","B","A",<<"m","x">>>>`,
  `qy_B = <<"q","B",<<"m","y">>>>`. New: `fl = <<"fl","B","A",r_x>>` (B's
  flush record for listener `<<"A", r_x>>`), `cc = <<"res","B",fl>>` (B's
  confirm resolver), `fp = <<"fp","A",r_x>>` (A's new promise), `r2 =
  <<"res","A",fp>>` (A's new resolver).
- **[OPEN]** marks a choice the owner has not ruled on; all are collected in §8.

The owner decisions this design applies: (D-a) wire shape of PR #277; (D-b)
always accept, emit only when enabled per session; (D-c) flush before
resolving a Holder's promise to any reference the Holder reaches by another
path, its own included; (D-d) no further shortening while a flush is
outstanding; (D-e) promises and answers can be gifts
(`ordering-answers-as-gifts`); (D-f) model the pinned draft faithfully;
(D-g) silence is nondeterminism.

---

## 1. PR #277 restated

### 1.1 Normative text (head `054a400`)

**Promises section** (PR:134-136): a promise can "become resolved by being
fulfilled (`fulfill`) with a value ([including another
promise](#promise-shortening)), or broken (`break`) with an error."

**Scope** (PR:412-414): "When a promise is fulfilled with a promise on another
peer, a layer of indirection is removed, thus "shortening" the promise. Extra
steps must be taken beyond ordinary reference passing to ensure consistent
message ordering."

**Roles** (PR:416-424):

- "**Holder**: The peer holding a reference to a promise hosted by the
  Shortener."
- "**Shortener**: The peer hosting a promise that wishes to pass a shorter
  promise to the Holder."
- "**Terminator**: The peer hosting the promise that the Shortener will be
  passing to the Holder."
- "It is possible for the Holder and the Terminator to be the same peer. The
  same algorithm applies in that case as it does when the Holder and
  Terminator are separate peers." (PR:421-422)
- "A Terminator may also play the role of Shortener for a yet-shorter promise
  on another peer. In that case the Shortener of the prior shortening also
  plays the role of Holder for the further shortening." (PR:423-424)

**Wire record** (PR:761-764):

```
<op:flush   to-desc             ;; <desc:export>
            confirm-desc>       ;; <desc:import-object> | <desc:import-promise>
```

- "`to-desc` MUST be a `desc:export` which corresponds to a resolver on the
  remote side." (PR:768)
- "`confirm-desc` MUST be a `desc:import` representing a resolver on the
  sender's side that will receive the flush confirmation containing a new
  resolver to send the shortened promise reference." (PR:770-772)

**Receiver of `op:flush`** (the Holder):

- PR:776-778: "Upon receiving the `op:flush` message, create a new
  promise-resolver pair. Fulfill the target resolver at `to-desc` with the new
  promise and fulfill the remote resolver at `confirm-desc` with the new
  resolver."
- PR:452-455: "When a Holder receives an `op:flush` message, it creates a new
  promise-resolver pair and fulfills the target resolver of the `op:flush`
  with the new promise. As the new promise is a local promise, this prevents
  any further promise pipelining messages being sent through this promise to
  the Shortener."
- PR:457-458: "The Holder then sends the new resolver to the resolver
  specified in the Shortener's `op:flush` message."
- PR:460-462: "Later, when the Shortener fulfills the new resolver with the
  shorter promise reference, any messages sent to the Holder's promise since
  receiving the `op:flush` message are promise pipelined on the shorter
  promise reference."

**Shortener**:

- Trigger, PR:429-431: "When a Shortener becomes aware that a promise it is
  sharing to a Holder has been fulfilled with a promise on another peer (which
  could be the Holder), the Shortener sends the Holder an `op:flush` message
  targeting the listener's resolver for the Shortener's promise."
- While waiting, PR:433-434: "the Shortener MUST continue to forward any
  promise pipelining messages received from the Holder to the promise being
  shortened."
- On confirmation, PR:436-438: "The response from the Holder will contain a
  reference to a new resolver. The Shortener proceeds to fulfill the new
  resolver with the shorter promise. If the Holder and Terminator are not the
  same peer, this will involve a Third Party Handoff."

**Concurrent shortening, as amended by `7db1e2f`** (PR:440-448):

> **Important**: It is possible that while waiting for a response to the
> `op:flush` message the Shortener sent to the Holder, the Shortener becomes
> aware of a yet-shorter promise on a second Shortener by receiving its own
> `op:flush` message. In that case the first Shortener MUST continue to forward
> any messages from the Holder to the second Shortener until the first
> Shortener receives the flush response from the Holder. Upon receiving the
> flush response from the Holder, the first Shortener MUST pass the reference
> to the second Shortener, even if it has access to an even shorter promise.
>
> While the first Shortener still forwards messages from the Holder to the
> second Shortener during flushing, the first Shortener MUST still prevent any
> other messages from being sent through to the second Shortener.

The text it replaced (`5baffee`): "the Shortener MUST wait until it receives
the yet-shorter promise and then pass *that* promise to the original Holder
rather than the promise it originally intended to." That wait is the deadlock
tsyesika found (op-flush §3.1 item 9).

**Failure.** The PR adds no text on failure. Its only occurrences of
break/abort/error are the two lines of the Promises-section edit (PR:134-136).

### 1.2 What PR #277 leaves unspecified

1. Whether the receiver handles `op:flush` when it is received or as a turn
   ordered with its other deliveries; and how it is ordered against the
   Holder's own sends.
2. Which resolver is "the listener's resolver" when the promise has several
   listeners from the Holder, and what happens when there is none (no
   `resolve-me-desc`, no `op:listen`; tsyesika's point 1).
3. Resolution to an **object** on another peer, and to the Holder's own
   object (Ridley's open question of 2026-07-10). Its trigger names only "a
   promise on another peer".
4. What "becomes aware" means against the draft's choices: a host that holds
   its queue until settlement (ORD-PROM-5), a host that defers a notification
   (ORD-RES-2), a later `op:listen` (ORD-LSN-2).
5. What the receiver does if `to-desc` names no resolver, a resolver not
   exported on this session, or one already fulfilled; and if `confirm-desc`
   is not a resolver.
6. Why `confirm-desc` may be `desc:import-promise` (PR:763), given it "MUST be
   … a resolver" (PR:770).
7. The value the Holder sends to `confirm-desc` (presumably
   `desc:import-object` of the new resolver); the value the Shortener sends to
   the new resolver when Holder = Terminator (presumably the Holder's
   `desc:export` or `desc:answer`).
8. Where messages arriving at the Shortener during the flush go: "to the
   promise being shortened" (PR:434) does not say whether to the old target,
   the new one, or the promise's current resolution.
9. The order, at the Shortener, between sending `op:flush` and forwarding the
   messages queued on the promise (the draft's own gap, hole `ordering-0003`).
10. Forwarding of answer-requesting messages that reach the promise (hole
    `ordering-0023`).
11. In the concurrent rule: whether and when the first Shortener answers the
    second Shortener's `op:flush`; what "prevent any other messages" means
    operationally (queue them? where?); what "pass the reference to the second
    Shortener" is when the second Shortener is the Holder; how a peer
    recognises an `op:flush` as being about the same promise.
12. Several Holders flushing the same promise; a Holder that is itself a
    Shortener with a flush outstanding.
13. Failure: promise broken mid-flush, confirmation broken, session abort,
    3PH failure. The 2026-04-14 slides list "Scenarios in which r1 is broken"
    as open.
14. GC: whether `op:flush` releases the target resolver, the export of the new
    resolver, the old answer position.
15. Negotiation: how a peer knows the other understands `op:flush`.
16. The Shortener that is also the Terminator (davexunit's question; Ridley:
    "promise shortening should not be performed over OCapN" then).
17. Any statement of the guarantee it achieves (that is PR #281).

---

## 2. The protocol in the node's vocabulary

### 2.1 Idea

The notification that tells a Holder its promise now designates a reference it
will reach by another path is split in two round trips. The Shortener first
sends `op:flush` to the Holder's resolver. The Holder diverts its reference to
a fresh local pending promise `fp` (later sends queue there) and, in the same
step, sends the confirmation on the old path's session. The confirmation
therefore arrives at the Shortener behind every message the Holder sent on the
old path, and the Shortener has forwarded each of them on receipt. Only then
does the Shortener send the real notification (handoff or own reference) to
the new resolver `r2`, behind those forwarded messages on the
Shortener–Terminator session. The rest of the order argument is the draft's
own: the withdraw answer waits for the deposit (ORD-GIFT-2), and receipts are
routed at once (ORD-RECV-1).

### 2.2 Contract changes the rules need

| Item | Change |
|---|---|
| `Workload` | add `"pingpong"`, `"bounceq"` (§7.1) |
| constant | add `Flush \in BOOLEAN` **[OPEN O1]**; with `FALSE` the model is today's |
| `CellKinds` | add `"flush"` |
| cell ids | add `<<"fl", s, h, r>>` (at `s`: flush record for listener `<<h, r>>`), `<<"fp", h, r>>` (at `h`: the new promise for resolver `r`), `<<"fq", v, n>>` (at `v`: the question `v` creates to forward a received answer-requesting message with answer position `n`) |
| `"flush"` record | `[k, vat, lis : Listener, tgt : CellId, peer : Vats]` |
| `"pending"` record | `q : Seq([msg : Msgs, ans : CellId \cup {None}])` (was `Seq(Msgs)`) |
| `WireOps` | add `"flush"`: `[op, to : CellId, confirm : CellId]` (`to`: the receiver's resolver, a `desc:export`; `confirm`: the sender's resolver, a `desc:import-object`) |
| `ItemKinds` | add `"flush"`: `[k, res : CellId, confirm : CellId, from : Vats]` |
| variable | add `parked : [Vats -> Seq(Item)]`; add to `vars` and `View`; `Init` all `<<>>` |
| `Done` | unchanged (quiescence); ORD-FLG-4 adds the flush condition |

### 2.3 Rules

**ORD-FL-0 (gating in the model).** When `Flush = TRUE` every session is
flush-enabled; when `FALSE`, ORD-FL-1 never applies and the model is the
present one (`op:flush` is still accepted, ORD-FL-2, but none is sent).

**ORD-FL-1 (trigger; wraps ORD-RES-3 and ORD-RES-4).** When vat `v` notifies a
listener `<<u, r>>` with `u # v` (by ORD-PROM-1, ORD-PROM-3 or ORD-LSN-2) and,
with `e = End(cells, c)`, `cells[e].k = "remote"` (and, under ORD-RES-2, the
step does not defer), then instead of what ORD-RES-3 or ORD-RES-4 says, when
`Flush`: create `fl = <<"fl", v, u, r>>` as `[k |-> "flush", vat |-> v, lis
|-> <<u, r>>, tgt |-> e, peer |-> cells[e].peer]` and `cc = <<"res", v, fl>>`
as `[k |-> "res", vat |-> v, for |-> fl]`, and send `[op |-> "flush", to |->
r, confirm |-> cc]` from `v` to `u`. ORD-RES-1, ORD-RES-2's case of a pending
promise of `v`, ORD-RES-6 and every defer are unchanged: those keep the path
(the Holder still reaches the target through `v`'s session, or is not told
yet). This is exactly decision (D-c): `cells[e].k = "remote"` is a reference
the listener reaches over a session other than `u`–`v`, either a third vat's
(ORD-RES-3, object or promise) or the listener's own (ORD-RES-4, object,
promise or answer). PR #277's trigger is the `isProm` subset of this.

**ORD-FL-2 (receipt; new, beside ORD-RECV-1 to ORD-RECV-3).** `Receive(u, v)`
of `[op |-> "flush", to |-> r, confirm |-> cc]` appends `[k |-> "flush", res
|-> r, confirm |-> cc, from |-> u]` to `runq[v]`. **[OPEN O5]** (a turn, not
at receipt: "fulfill the target resolver" is a delivery to an object,
ORD-VAT-1.) In the model `cells[r]` is always a resolver of `v` exported to
`u` whose `for` cell is unresolved (`"remote"`, or `"pending"` for an `fp`):
each resolver is notified at most once and the flush is that notification.

**ORD-FL-3 (the Holder's flush turn; new `Deliver` case).** `Deliver(v)` with
head `[k |-> "flush", res |-> r, confirm |-> cc, from |-> u]`, `f =
cells[r].for`:

1. *Park* (decision (D-d), ORD-FL-5): if some cell `fl2` of `v` has
   `cells[fl2].k = "flush"` and `End(cells, cells[fl2].tgt) = f`, append the
   item to `parked[v]` and do nothing else.
2. Otherwise create `fp = <<"fp", v, r>>` as `[k |-> "pending", vat |-> v, q
   |-> <<>>, ls |-> {}]` and `r2 = <<"res", v, fp>>` as a resolver for `fp`;
   then do what ORD-DLV-2 does for `[k |-> "resolve", res |-> r, val |-> fp]`
   (for `cells[f].k = "remote"`: ORD-PROM-3, `f` becomes `fwd` to `fp` and its
   listeners are notified with `fp`; for `"pending"`: ORD-PROM-1, which may
   hold by ORD-PROM-5); then send `[op |-> "fulfill", to |-> cc, val |-> [t
   |-> "import-object", pos |-> r2]]` from `v` to `u`.

All in one step: the reference is diverted and the confirmation sent with
nothing of `v`'s in between.

**ORD-FL-4 (the Shortener's confirmation turn; extends ORD-DLV-2).**
`Deliver(v)` with head `[k |-> "resolve", res |-> cc, val |-> c]` where `fl =
cells[cc].for` has `cells[fl].k = "flush"`: `c` is the presence `<<"imp", v,
u, r2>>` (ORD-RES-5 decodes `import-object r2`), with `<<u, r>> =
cells[fl].lis`. `cells[fl]` becomes `[k |-> "fwd", vat |-> v, to |-> c]`;
then `v` notifies `<<u, r2>>` (with `r2 = c[4]`) with `End(cells,
cells[fl].tgt)` **by ORD-RES-3 or ORD-RES-4 directly**: no second flush and no
defer **[OPEN O4]**. (No second flush is needed: `fp` is local to `u`, so `u`
has nothing in flight on `r2`'s path.) Then ORD-FL-5's unparking.

**ORD-FL-5 (no further shortening while a flush is outstanding; decision
(D-d)).** An `op:flush` that would divert a cell of `v` that is the current
end of the committed target of one of `v`'s outstanding flushes (`fl` with
`k = "flush"`) is parked by ORD-FL-3 step 1. At the end of every ORD-FL-4
step, `v` removes from `parked[v]`, in order, each item whose step-1 condition
no longer holds, and does ORD-FL-3 step 2 for it, in the same step **[OPEN
O3]**. So while the Shortener `v` waits for its Holder, `v`'s reference to the
committed target keeps its path: everything `v` routes on it (the Holder's
forwarded messages, `v`'s own sends, other Holders') goes to the committed
target's vat, the "forward strictly to R" rule. A resolution of that
reference that keeps its vat (a plain `fulfill` with `import-object` or
`import-promise` of the same vat, ORD-RES-1/ORD-RES-2 there, which need no
flush) is processed normally; that is why ORD-FL-4 notifies with `End(tgt)`
and ORD-FLG-1 checks the vat stays the same.

**ORD-FL-6 (forwarding during the flush; no new rule, stated so the spec says
it).** Between ORD-FL-1 and ORD-FL-4 the Shortener's promise is `"fwd"` along a
chain ending at `tgt`, so ORD-RECV-1 routes every message the Holder sends on
it, at receipt, to `tgt`'s session (PR:433-434). Nothing is queued at the
Shortener on the Holder's behalf. (If the Shortener holds, ORD-PROM-5, it has
not notified and there is no flush yet.)

**ORD-REF-3A (routing with an answer; replaces ORD-REF-3, hole
`ordering-0023`).** `Route(v, c, m, a)`, with `a` either `None` or a pending
answer cell of `v` for `m`; `e = End(cells, c)`:

- `"obj"`: append `[k |-> "app", obj |-> e, msg |-> m, ans |-> a]` to
  `runq[v]`;
- `"pending"`: append `[msg |-> m, ans |-> a]` to `cells[e].q`;
- `"remote"`, `a = None`: send the `"deliver"` of ORD-REF-3;
- `"remote"`, `a # None`: the step **may** choose `rm` to be `None` or
  `<<"res", v, fq>>`, with `fq = <<"fq", v, <<"m", m>>>>` created as `[k |->
  "remote", vat |-> v, peer |-> cells[e].peer, to |-> [t |-> "answer", pos |->
  <<"m", m>>], isProm |-> TRUE, listened |-> (rm # None), ls |-> {}]` (and the
  resolver); send `[op |-> "deliver", to |-> cells[e].to, msg |-> m, ans |->
  <<"m", m>>, rm |-> rm]` to `cells[e].peer`; then resolve `a` to `fq` by
  ORD-PROM-1 (which may hold, ORD-PROM-5; its listeners are notified, so
  ORD-FL-1 applies). **[OPEN O7]**

Uses: ORD-SEND-2 is `Route(v, RefCell(…), m, None)`; ORD-SEND-3 keeps its two
cases and gains a third, `cells[e].k = "pending"`: create `qc` as `"pending"`
and append `[msg |-> m, ans |-> qc]` to `cells[e].q` (this is how a Holder
queues an answer-requesting send during a flush); ORD-RECV-1 with `ans #
None` creates the answer cell `a` as now and does `Route(v, t, msg, a)`
(it no longer assumes `End(t)` is an object); ORD-PROM-1 routes each queue
entry `x` by `Route(v, c, x.msg, x.ans)`. ORD-WL-1's sentence "Every
answer-requesting message is sent on a reference named `Obj(o)`" is dropped.

**Amended for consistency:** ORD-REF-5 becomes `isProm = (c[4][1] \notin
{"obj", "res"})` (a confirmation decodes a presence of a resolver,
`import-object`); ORD-TYPE-1 gains the new kinds, tags, fields and
`parked`; ORD-HIST-1 gains the label prefix `"op:flush"`.

### 2.4 State each vat adds

- Shortener: per notified listener, the flush record `fl` (`"flush"` while
  outstanding, `"fwd"` after) with the committed target and its vat; its
  confirm resolver `cc`.
- Holder: per flushed resolver, the promise `fp` and resolver `r2`; the
  diverted reference is `"fwd"` to `fp` (ORD-PROM-4 still holds).
- Any vat: `parked[v]`, the deferred `op:flush` turns.
- Forwarder of an answer-requesting message: `fq`.

In an implementation, "flush outstanding" is per (promise, listener) at the
Shortener; "parked" is per resolver at the vat that would be diverted.

### 2.5 Message sequences

Each list is one behaviour; "≺" is order on one session. Where the draft
allows alternatives that matter, they are noted.

**(a) `bounce`: two vats, resolution to the Holder's own object.** H = T = A,
S = B, `pa = <<"imp","B","A",Obj("a")>>`.

1. `AppSend(A,x)`, `rm = r_x`: A→B `deliver x`, answer `<<"m","x">>`.
2. `AppSend(A,z)`: `q_x` is remote: A→B `deliver z to answer x`. (x ≺ z on A→B.)
3. `Receive(A,B)` x: `ans_x` pending, listener `<<A, r_x>>`; bob's turn queued.
4. `Deliver(B)` bob: `ans_x` → `pa` (ORD-PROM-1). Listener: `e = pa`, remote,
   peer A = u: ORD-FL-1 (instead of ORD-RES-4): `fl` (`tgt = pa`, `peer =
   A`), B→A `flush to r_x confirm cc`. If z was already received it was on
   `ans_x.q` and is routed now, B→A `deliver z to export a`, before or after
   the flush (ORD-PROM-2).
5. `Receive(A,B)` z (if not yet): routed at receipt, B→A `deliver z to export
   a`.
6. `Receive(B,A)` flush: A's flush turn queued. Anything A sends on `q_x`
   before step 7 goes to B and is forwarded as in 5.
7. `Deliver(A)` flush: `fp` pending; `q_x` → `fp`; A→B `fulfill cc
   import-object r2`. (z ≺ confirm on A→B.)
8. `AppSend(A,w)`: `End(q_x) = fp`: `fp.q = <<w>>`.
9. `Receive(A,B)` confirm (necessarily after z, step 5). `Deliver(B)`:
   ORD-FL-4: `fl` → `fwd`; ORD-RES-4: B→A `fulfill r2 export a`. (z ≺ fulfill
   on B→A, because z was sent in step 4/5, before step 9.)
10. `Receive(B,A)` z: `app a z` on `runq[A]`. Then `Receive(B,A)` fulfill:
    resolve `r2` queued behind it.
11. `Deliver(A)` z; `Deliver(A)` resolve: `fp` → `Obj(a)`, `w` routed: `app a
    w`. `delivered["a"] = <<z, w>>`.

Why: z is routed at A in its receipt (10) before A receives the fulfill (10,
later on B→A), and w leaves `fp` only in the turn of that fulfill.

**(b) `bouncep`: two vats, resolution to the Holder's own promise.** As (a)
1–3; `qy_B` is B's question to `a` on A, `ans_y = <<"ans","A","B",<<"m","y">>>>`,
`qy3 = <<"q","A",<<"m","y3">>>>`.

4. `Deliver(B)` bob: sends y, B→A `deliver y to export a`, answer y. `ans_x`
   → `qy_B`. Either (i) hold (ORD-PROM-5): `ans_x` stays pending with z
   queued, no notification yet (the flush happens later, from the ORD-RES-6
   turn, with whatever `End` then is); or (ii) forward: queued z goes B→A
   `deliver z to answer y`; the listener is deferred onto `qy_B` (flush later,
   when `qy_B` resolves) or flushed now: ORD-FL-1, `tgt = qy_B`, `peer = A`,
   B→A `flush`. Take (ii)-flush-now.
5. A receives y (`ans_y` pending, a's turn queued), then z (to `ans_y`,
   pending: `ans_y.q = <<z>>`), then the flush.
6. `Deliver(A)` a: sends y3 locally (`qy3` pending, a2's turn queued);
   `ans_y` → `qy3`: z moves to `qy3.q` (or `ans_y` holds). B's listener on
   `qy_B` (if y had `rm`) is notified with `import-promise qy3` (ORD-RES-2,
   same vat: no flush) or deferred.
7. `Deliver(A)` flush: `q_x` → `fp`; A→B confirm.
8. `AppSend(A,w)`: `fp.q = <<w>>`.
9. B receives the fulfill of its `qy_B` resolver (if any) and the confirm, in
   A→B order. ORD-FL-4: `End(qy_B)` is `qy_B` itself, or `imp(B,A,qy3)`, or
   `imp(B,A,a2)` (all on A, ORD-FLG-1); ORD-RES-4: B→A `fulfill r2` with
   `answer y`, `export qy3` or `export a2`.
10. A: `fp` → `ans_y`, `qy3` or `a2`; w is routed to its `End`: queued behind
    z on the same promise, or onto `runq[A]` after `app a2 z`. (If `qy3`
    had already resolved, z was routed onto `runq[A]` in a2's turn for y3,
    which precedes the notification of B, which precedes `fulfill r2`.)

**(c) `handoff`: three vats, object gift.** H = A, S = B, T = C,
`pc = <<"imp","B","C",Obj("carol")>>`, `g = <<"g", r2>>`.

1–3. As (a).
4. `Deliver(B)` bob: `ans_x` → `pc`; ORD-FL-1 (instead of ORD-RES-3): `tgt =
   pc`, `peer = C`; B→A flush. Queued z, if any: B→C `deliver z to export
   carol`.
5. z received by B before the confirm (A→B order): B→C `deliver z`.
6. A's flush turn: `q_x` → `fp`; A→B confirm. w: `fp.q = <<w>>`.
7. B receives the confirm; ORD-FL-4, ORD-RES-3: B→C `deposit g export carol`
   (z ≺ deposit on B→C), B→A `fulfill r2 give g C`.
8. A receives the give: ORD-RES-5, A→C `withdraw g` (`qg` remote), resolve
   turn: `fp` → `qg` (or holds, ORD-PROM-5, listening on `qg`); w routed: A→C
   `deliver w to answer g` (withdraw ≺ w on A→C).
9. C: z is routed at receipt to `runq[C]`; the deposit is received after it;
   the withdraw answer resolves (ORD-GIFT-1/2) only in the deposit's or the
   withdraw's turn, and only after the deposit's turn has run; w is routed to
   the withdraw answer (queued if pending), so it reaches `runq[C]` after z.

**(c') `chain`.** bob sends y to carol and `ans_x` → `qy_B` (B's question to
C). Hold: no flush until the chain settles; the ORD-RES-6 turn then resolves
`ans_x` to `pc` and flushes as in (c). Forward: z goes B→C `deliver z to
answer y`; B flushes now (`tgt = qy_B`, `peer = C`) or defers (then flushes
with `tgt = pc` when `qy_B` resolves). While the flush is outstanding C may
fulfill B's resolver for `qy_B` with `import-object carol` (same vat, no
flush): `qy_B` → `pc`. At ORD-FL-4, `End(qy_B)` is `qy_B` (deposit `answer y`,
decision (D-e)) or `pc` (deposit `export carol`), on B→C behind z. At C, z
went to `ans_y_C`'s queue or, once y's turn resolved it, to carol; w reaches
the same cell later through the withdraw answer.

**(d) `handoffp`: three vats, promise gift.** As (c') with carol's turn
sending y2 to `c3` and resolving `ans_y_C` → `qy2_C` (C-local pending). B's
flush has `tgt = qy_B` or (if C notified B with `import-promise qy2_C`, same
vat) `End = <<"imp","B","C",qy2_C>>`; the deposit names `answer y` or `export
qy2_C`; C's withdraw answer resolves to a C-local pending promise, so C
notifies A's withdraw resolver with `import-promise` (ORD-RES-2, no flush).
z, forwarded by B, is on `ans_y_C`'s or `qy2_C`'s queue before the deposit is
received; w, routed through the withdraw answer after the deposit's turn,
joins the same queue behind it, or (with holds at C, ORD-PROM-5) is routed in
a later ORD-RES-6 turn, after the routing that put z on `runq[C]`.

### 2.6 Holder-side behaviour, exactly (decision (D-c) with PR #277's mechanism)

PR #277 fulfills the Holder's resolver "with a new promise". For a resolution
to an object that is the whole trick: the Holder's application-level promise
(`q_x`) is resolved to the local pending `fp`, not settled; the application
cannot tell, and every later send on `q_x` takes `End(q_x) = fp`:

- a send without answer is appended to `fp.q` (ORD-REF-3A);
- an answer-requesting send creates its answer `qc` as a local pending
  promise and appends `[m, qc]` to `fp.q` (ORD-SEND-3, new case); sends on
  `qc` queue on `qc`;
- nothing goes on the wire for `q_x` again.

When the Shortener fulfills `r2` (ORD-FL-4), the Holder's resolve turn
resolves `fp` by ORD-PROM-1 to the decoded value: its own object (sends go to
`runq`), its own promise or answer (they join that queue), or the withdraw
question of a handoff (they are pipelined on it); or it holds (ORD-PROM-5)
until that promise resolves. The queue is routed in order in that one step.
`q_x`'s own listeners are notified with `fp` at the flush turn (ORD-RES-2's
pending case: `import-promise fp`, or defer onto `fp`).

Messages the Holder sends **between receiving `op:flush` and the final
fulfill**: before its flush turn, they go on the old path (to the Shortener,
which forwards them, ORD-FL-6); after it, they queue at `fp`; between receipt
of the final fulfill and its turn, they still queue at `fp`.

### 2.7 Decision (D-d), and a Terminator or Holder that is itself a Shortener

- **Terminator that is a Shortener** (T has an outstanding flush to S for S's
  listener on `P_T`, committed to `e2` on W). If S has its own outstanding
  flush to H committed to `P_T`, S parks T's `op:flush` (ORD-FL-3 step 1), so
  S's reference to `P_T` keeps its path to T, and S's Holder H receives `P_T`
  (a gift at T). After H confirms, S unparks, diverts its reference to its own
  `fp`, and confirms to T; T passes `e2` to S. H's withdraw answer at T
  resolves to `P_T`, whose `End` at T is T's reference to `e2` on W: T must
  notify H with a reference on another path, so T flushes H too (a second
  outstanding flush of T with the same committed target). T itself parks any
  flush from W for that reference until both complete.
- **Holder that is a Shortener** (H has an outstanding flush to H' committed
  to `q_x`, H's reference to S's promise): S's `op:flush` to `r_x` is parked
  at H until H' confirms; H then hands `q_x` to H' (a question as gift,
  decision (D-e)), unparks, diverts `q_x` to `fp`, and confirms to S.
- In every case a vat never passes a reference shorter than the one it
  committed to in ORD-FL-1: `End(tgt)` at ORD-FL-4 is on the committed vat
  (ORD-FLG-1).

### 2.8 Interaction with the draft's options and mechanisms

- **ORD-PROM-5 hold at the Shortener:** no notification, hence no flush,
  while it holds; the Holder's messages queue at the Shortener; the flush
  happens at the turn that finally resolves the promise to a non-promise (or
  to a promise it chooses not to hold on). **Forward at once:** the queue is
  routed onto the promise's path in the resolution step, the flush (or a
  defer) in the same step, in either order (ORD-PROM-2); all routing precedes
  the confirmation, which is a later step.
- **Hold at the Holder** (`fp` resolved to a promise): `fp` stays pending and
  its queue is released by an ORD-RES-6 turn, in order.
- **`op:listen`:** a later listen is the notification point (ORD-LSN-2): if
  the promise is resolved to a remote reference, the flush is sent then, to
  the listen resolver. A diverted reference is no longer `"remote"`, so the
  Holder cannot listen on it again (ORD-LSN-1).
- **No `resolve-me-desc` and no listen** (`rm = None`): no notification, no
  flush, no shortening; the Holder keeps sending through the Shortener, which
  forwards in arrival order. Order is kept; this is the trivial case of
  tsyesika's point 1.
- **Answers without listeners:** same as above.
- **Answer-requesting messages through a promise** (ORD-REF-3A): the
  forwarder's answer cell resolves to its `fq`, so if the sender listens on
  that answer, ORD-FL-1 flushes it like any other.
- **Deposit/withdraw wait:** unchanged; the argument relies on it (ORD-GIFT-2)
  and on the deposit being sent in the ORD-FL-4 step.

---

## 3. Why ORD-E2E-1 should hold

### 3.1 Assumptions (each is a rule or a stated limit)

- **S1** Sessions are reliable FIFO (ORD-SES-1).
- **S2** A received `deliver` is routed in its receipt step, to `End` of its
  target at that moment (ORD-RECV-1, ORD-REF-3A).
- **S3** Run queues and promise queues are FIFO; ORD-PROM-1 routes a whole
  queue in order in one step, and a `fwd` cell has no queue.
- **S4** The withdraw answer resolves only after the deposit's turn
  (ORD-GIFT-1/2; CapTP:390-401).
- **S5** Every session is flush-enabled (`Flush`); no `break`, no abort
  (ORD-OMIT-1).
- **S6** Each resolver is notified at most once, and a flush is that
  notification (ORD-FL-1, ORD-FL-4).
- **S7** The Holder diverts its reference and sends the confirmation in one
  step (ORD-FL-3), and sends nothing on the old path afterwards.
- **S8** Every notification that changes a listener's path goes through
  ORD-FL-1: ORD-RES-1 and ORD-RES-2's pending case keep the path; ORD-RES-3
  and ORD-RES-4 are reached only through ORD-FL-1 or ORD-FL-4.
- **S9** The Holder's messages reach a handed-off target only through the
  withdraw answer (ORD-RES-5, decision `ordering-handoff-abstraction`).

### 3.2 The argument

Fix Holder H, reference `R` (a cell of H), messages `m1` before `m2` on `R`.
If both take the same path, S1–S3 order them. Otherwise the path changed in
between, and with S8 the only change is ORD-FL-3 at H (`R` → `fp`). Then `m1`
went on the old path to S before H's confirmation (S1, S7), S routed it at
receipt to `tgt`'s vat W (S2, ORD-FL-6) before receiving the confirmation, so
before ORD-FL-4, which sends the final value on S→W (handoff: the deposit) or
S→H (H = W: the fulfill of `r2`). `m2` waits in `fp` until H processes the
final value:

- **H = W** (a, b): on S→H, `m1` ≺ the fulfill of `r2` (S1); H routes `m1` at
  receipt (S2) and `m2` in the later resolve turn, to the same `End` or to a
  cell whose queue already holds `m1` (S3).
- **H ≠ W** (c, d): on S→W, `m1` ≺ the deposit (S1); W routes `m1` at receipt
  (S2) onto the gift cell's chain; `m2` reaches W on the withdraw answer,
  which forwards to the gift only after the deposit's turn (S4, S9), so `m2`
  is routed after `m1` along the same chain (S3).
- **ORD-FLG-1** (the committed vat is kept, ORD-FL-5) is what makes "the same
  chain" true when S's reference to `tgt` was refined while the flush was
  outstanding.

Several path changes (S itself a Holder; Terminator a Shortener) compose by
induction on the number of ORD-FL-3 steps along `m1`'s path: each forwarding
vat is itself a sender on its own reference, to which the argument applies,
and parking (ORD-FL-5) keeps an intermediate vat's path fixed while a Holder
of it is mid-flush.

### 3.3 What I could not convince myself of

1. **The induction for more than one path change is informal.** It treats an
   intermediate vat's forwarding of H's messages as that vat's own sends on
   its reference, but ORD-E2E-1 is per (sending vat, reference), and the
   forwarded messages are not in that vat's `sent`. A precise version needs
   an invariant over the routing chains of all vats; I did not write one. No
   workload has more than one flush on one message's path except `pingpong`
   (§7.1), and none has four vats (Scenario C, node Q2).
2. **Parking's condition.** I first wrote "the parked flush targets exactly
   `tgt`" and found a counterexample by hand: `tgt` refined to an
   `import-promise` of a promise on the same vat, which then shortens, so the
   flush arrives for a different resolver. The condition is now `End(tgt) =
   f`. I believe this is complete (every unresolved cell on the chain is its
   end) but the model must check it: ORD-FLG-1 is the test.
3. **ORD-PROM-2 freedom at the Terminator** combined with holds (ORD-PROM-5)
   at two vats in `handoffp`: I traced the cases by hand (§2.5 d) and found no
   reordering, but did not enumerate them.
4. **A Holder holding `fp` (ORD-PROM-5) reuses `r2` as its own-listener
   resolver** (ORD-PROM-5 creates `<<"res", v, p>>` "if that cell does not
   exist yet"). `r2` is already exported and is fulfilled once by the
   Shortener, so the reuse is harmless in the model, but it is two roles for
   one cell; ORD-DLV-2 must treat the second `resolve` of `r2` (the
   ORD-RES-6 one) as legitimate. **[OPEN O6]**
5. **Forwarding an answer-requesting message at receipt** (ORD-REF-3A) makes
   a `Receive` step resolve a cell and notify listeners, possibly sending an
   `op:flush`. No current `Receive` does that. I see no ordering consequence,
   but it is new behaviour of a step kind.
6. **Implementations that route received messages in a later turn** (not
   S2), for example by awaiting a promise: the argument needs the routing to
   precede the receipt of the confirmation's consequences. A turn-based
   routing still precedes the confirmation's turn if the run queue is FIFO,
   but I have not checked this against Endo's code.
7. **Promise cycles** (§4): no message on a cycle is ever delivered, under
   the draft or under this design.

---

## 4. Liveness

Waits this design introduces, and why each ends in the workloads:

- **W1** the Shortener waits for the confirmation: sent by the Holder in its
  flush turn, unless the Holder parks it (W4).
- **W2** the Holder's `fp` waits for the final value: sent unconditionally in
  ORD-FL-4.
- **W3** the withdraw waits for the deposit: the deposit is sent in the
  ORD-FL-4 step, before the give.
- **W4** a parked flush waits until every outstanding flush of that vat
  committed to the same `End` completes (W1 for each).

A wait cycle needs W4 edges only: X's flush waits at Y only if Y parks it, so
Y has a promise resolved to (Y's reference to) X's promise and is waiting for
its own Holder Z; following the edges walks resolution edges backwards, and a
cycle of waits is a cycle of promise resolutions (P_X → P_Y → … → P_X). The
smallest: A's promise resolved to B's and B's to A's, each flushing the other;
each parks the other's `op:flush` forever. This is tsyesika's cycle, back
again; `5baffee` deadlocked the same way. In a resolution cycle no message can
be delivered under any of the designs (under the draft they bounce forever;
here too, since neither reference is diverted), so ORD-DONE-2 still holds
(steps stay enabled) and the loss is only in liveness of messages that were
undeliverable anyway.

What `7db1e2f` changes, as far as I can infer: the first Shortener answers the
second's `op:flush` (no wait) but keeps routing the first Holder's messages to
the second Shortener; in a cycle each side then diverts to its own local
promise and the cycle closes on a local promise chain, which one vat can
detect ("Remove inability to detect cycles"). Under ORD-FL-5 a cycle is not
locally detectable. Detection would need `break`, which the model omits
(ORD-OMIT-1). **[OPEN O2]**

Decision (D-d) adds W4 and so the cycle; it also allows **starvation**: a
stream of new flushes committed to the same end keeps an incoming `op:flush`
parked. Finite in every workload.

Checks: ORD-DONE-2 (no TLC deadlock) and a new ORD-FLG-4 (in every `Done`
state no flush is outstanding and `parked` is empty) in every workload. An
optional `cycle` workload (§7.1) would show the cycle; without fairness it
exhibits livelock, not deadlock.

---

## 5. Gating (decision (D-b))

The pinned draft has no capability negotiation: `captp-version` "MUST be
`1.0`", and a mismatch aborts (CapTP:515, 534); `op:start-session` has exactly
four fields. Evidence about non-flush peers: Endo master (04974c8) ends the
connection on any message it cannot decode (`client/ocapn.js`
`dispatchMessageData`, about lines 1207-1240: `connection.end(); throw err`),
and its operation codec is a closed record union, so an `op:flush` sent to it
kills the session. This project's decoder rejected `op:flush` as `UNKNOWN_OP`
until now.

| Option | On the wire | Interoperability |
|---|---|---|
| G1 local configuration per session/peer, default off | nothing | safe with Endo master and Goblins if configured correctly; a wrong setting aborts the session |
| G2 G1, plus auto-enable after the peer has sent us an `op:flush` | nothing | as G1; a peer that sent one evidently understands it; never bootstraps on its own |
| G3 a different `captp-version` (e.g. `"1.0+flush"`) | handshake | every current peer aborts the session (CapTP:534; Endo `handshake.js` about line 150) |
| G4 a fifth field of `op:start-session` | handshake | rejected by every exact-arity decoder (ours MSG-DEC-3, Endo, the test suite) |
| G5 a hint in the peer's own `acceptable-location` (`ocapn-peer` hints) | handshake content | ignored by peers that do not know the key; but hints take part in locator equality and in the location signature, so it may change peer identity comparisons; needs checking |
| G6 a probe method on the bootstrap object | an `op:deliver` | an unknown method breaks the answer instead of aborting, as far as I can tell (not verified against Endo or Goblins); costs a round trip; invents an application-level name |

**Recommendation: G1, optionally with G2.** No handshake change, so it needs
no owner ruling beyond (D-b). G3 to G6 change or extend what is on the wire
at session start and **need the owner**. State plainly that ORD-E2E-1 is then
guaranteed only along paths where every Shortener had flush enabled toward its
Holder; a non-flush Shortener falls back to ORD-RES-3/ORD-RES-4 (the draft).

Whatever the gating, the receive side always implements ORD-FL-2, ORD-FL-3
and ORD-FL-5 (decision (D-b)).

---

## 6. Wire consequences for the `messages` unit

The change departs from decisions `target-pre-september-drafts` and
`exact-record-shapes` (d05fd19's shapes exactly): it needs a decision record
("op:flush of PR #277 at 054a400, an extension of the pinned draft") cited by
the node's D1.

- **Contract.**
  `export interface OpFlush { readonly type: 'op:flush'; readonly to: DescExport; readonly confirm: ImportDesc; }`;
  add `OpFlush` to `Op`. **[OPEN O12]** field names (`to`, `confirm`; PR:
  `to-desc`, `confirm-desc`).
- **MSG-REC-1** new row: `op:flush` | `to` desc(export); `confirm`
  desc(import-object, import-promise). "nine operation labels" becomes ten
  (MSG-DEC-1 step 2, D11), and the row moves out of the "operations this draft
  does not define" list.
- **Validation:** arity exactly 2 (no tolerance, MSG-DEC-3); `desc:answer` in
  `to` is `BAD_FIELD_TYPE` (PR:768 "MUST be a `desc:export`"); `false`, an
  integer or any other descriptor in either field is `BAD_FIELD_TYPE`. That
  `to` names a resolver of ours exported on this session, and that `confirm`
  is a resolver, is policy for the session layer (D10, `codec-shape-not-policy`).
  `confirm` accepts `desc:import-promise` on decode because PR:763 allows it;
  the session should emit only `desc:import-object` **[OPEN O8]**.
- **Vectors** (hex is the Syrup encoding, computed for this note):

| Id | Value / bytes | Expect |
|---|---|---|
| OPf1 | `{type:'op:flush', to:{type:'desc:export',position:1}, confirm:{type:'desc:import-object',position:2}}` = `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e` | round trip |
| OPf2 | `to` position 0, `confirm` `desc:import-promise` 9007199254740991 = `3c38276f703a666c7573683c313127646573633a6578706f7274302b3e3c313927646573633a696d706f72742d70726f6d697365393030373139393235343734303939312b3e3e` | round trip; bounds |
| MFf1 | one field: `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3e` | `WRONG_ARITY` |
| MFf2 | three fields (OPf1 plus `f`): `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e3c313827646573633a696d706f72742d6f626a656374322b3e663e` | `WRONG_ARITY` |
| MFf3 | `to` is `desc:answer`: `3c38276f703a666c7573683c313127646573633a616e73776572312b3e3c313827646573633a696d706f72742d6f626a656374322b3e3e` | `BAD_FIELD_TYPE` |
| MFf4 | `confirm` is `f`: `3c38276f703a666c7573683c313127646573633a6578706f7274312b3e663e` | `BAD_FIELD_TYPE` |
| MFf5 | Endo PR #3248's shape, bare integer: `3c38276f703a666c757368342b3c313827646573633a696d706f72742d6f626a65637431322b3e3e` | `BAD_FIELD_TYPE` (documents the incompatibility) |
| MFf6 | `confirm` is `desc:export` | `BAD_FIELD_TYPE` |
| TEf1 | typed `to: {type:'desc:answer', …}` | `opToSyrup` throws `BAD_FIELD_TYPE` |
| TEf2 | typed `confirm.position: -1` | `OUT_OF_RANGE` |
| Of1 | the confirmation itself, `op:deliver` to `desc:export 2`, args `['fulfill <desc:import-object 5>]`, `ff` = `3c3130276f703a64656c697665723c313127646573633a6578706f7274322b3e5b372766756c66696c6c3c313827646573633a696d706f72742d6f626a656374352b3e5d66663e` | ordinary `op:deliver` (already covered by OP6's shape; a documentation vector) |

The walk (MSG-WALK) does not change: `op:flush`'s descriptors are fields, not
`args`. Vectors that currently assert `op:flush` is `UNKNOWN_OP`, if any, flip.

---

## 7. What the model needs

### 7.1 Workloads

- **`pingpong`** (new; parking, Terminator = Holder = a Shortener; 2 vats):
  `[vats |-> {"A","B"}, home |-> [bob |-> "B", a |-> "A"], holds |-> [A |->
  {"bob"}, B |-> {"a"}], prog |-> [x |-> P("A", Obj("bob"), St, TRUE,
  Ans("y")), y |-> P("B", Obj("a"), T("x"), TRUE, Obj("bob")), z |-> P("A",
  Ans("x"), S("x"), FALSE, None), w |-> P("A", Ans("x"), S("z"), FALSE,
  None)]]`. B flushes A (`ans_x` → `qy_B`, on A); A's answer for y resolves to
  bob, B's own object, so A flushes B's resolver for `qy_B`, which B parks if
  its flush is outstanding.
- **`bounceq`** (new; hole `ordering-0023`, an answer-requesting message sent
  on a promise and pipelined on): `bounce` plus `z` asks for an answer: `[x
  |-> P("A", Obj("bob"), St, TRUE, Obj("a")), z |-> P("A", Ans("x"), S("x"),
  TRUE, Obj("a")), w |-> P("A", Ans("x"), S("z"), FALSE, None), u |->
  P("A", Ans("z"), S("z"), FALSE, None), u2 |-> P("A", Ans("z"), S("u"),
  FALSE, None)]`. `u`, `u2` test ORD-E2E-1 on z's answer, which B forwards
  with `fq` and may flush. **[OPEN O13]** (drop `u2` to halve the space; the
  hole's prototype had `u` only).
- Optional, **not** recommended now: `park3` (3 vats: bob's answer is B's
  question to carol, whose turn returns `b2` on B; parking across a handoff)
  and `cycle` (y's result is `Ans("x")`: a resolution cycle; under the draft it
  loops forever and breaks ORD-HIST-1's uniqueness claim). Each needs a TLC
  budget check first.

### 7.2 Checks that flip (with `Flush = TRUE`)

ORD-E2E-1 becomes an ordinary passing invariant in `bounce`, `bounce3`,
`handoff`, `chain`, `handoffp`, `bouncep`, and in `pingpong`, `bounceq`.
The violation parts of ORD-SCN-1, -2, -3, -9, -10, -16 ("a state violating
ORD-E2E-1", "`w` precedes `z`") become unreachable; keep them as
expect-violation cfgs under `Flush = FALSE` (O1), so the same model is shown
to reorder without the fix. Must also be amended:

- ORD-SCN-15: `F = "fulfill"` (notify first) becomes `F = "flush"`; otherwise
  the witness is vacuous under `Flush`.
- ORD-SCN-16: `cells[q_x] = [k fwd, to qy3]` becomes the same condition on
  `fp = <<"fp","A",r_x>>`.
- V1, V2 and V8 gain the flush round trip (§2.5).

### 7.3 New guarantees

- **ORD-FLG-1** (committed vat kept): every cell `fl` with `cells[fl].k =
  "flush"` has `cells[End(cells, cells[fl].tgt)].k = "remote"` and its `peer
  = cells[fl].peer`. Every workload.
- **ORD-FLG-2** (no flush where the path is kept): in `local`, `localchain`,
  `twolisten` no `chan[p]` ever holds a `"flush"` (guards against
  over-triggering).
- **ORD-FLG-3** (the Holder leaves the old path): no `chan[<<h, s>>]` holds a
  `"deliver"` addressed to a diverted cell's descriptor after the
  confirmation to `s`'s `cc`. Every workload.
- **ORD-FLG-4** (flushes complete): in every `Done` state no cell has `k =
  "flush"` and every `parked[v] = <<>>`. Every workload (ORD-DONE-3's
  extension).

### 7.4 New witnesses (anti-vacuity)

- **ORD-SCN-22** a flush happens: some `chan[p]` holds a `"flush"`, in each
  of the eight path-changing workloads.
- **ORD-SCN-23** a message is queued at the Holder during a flush: `cells[fp].k
  = "pending"` and `cells[fp].q # <<>>` (`bounce`, `handoff`).
- **ORD-SCN-24** the confirmation travels behind an earlier pipelined
  message: `chan[<<"A","B">>]` holds `deliver z` at a smaller index than the
  `"fulfill"` to `cc` (`bounce`, `handoff`).
- **ORD-SCN-25** the Shortener forwards during the flush: `cells[fl].k =
  "flush"` and `chan[<<"A","B">>]` holds `deliver z` (`handoff`, `bounce`).
- **ORD-SCN-26** deposit behind a forward: `chan[<<"B","C">>]` holds `deliver
  z` before a `"deposit"` (`handoff`).
- **ORD-SCN-27** parking: `parked["B"] # <<>>` (`pingpong`).
- **ORD-SCN-28** the committed target refined during the flush:
  `cells[fl].k = "flush"` and `cells[cells[fl].tgt].k = "fwd"` (`chain`).
- **ORD-SCN-29** an answer-requesting message forwarded through a promise:
  `<<"fq","B",<<"m","z">>>> \in DOMAIN cells`, and a `"flush"` to A's
  resolver of `<<"q","A",<<"m","z">>>>` (`bounceq`).
- **ORD-SCN-30** an answer-requesting send queued at `fp`: some entry of
  `cells[fp].q` has `msg = "z"` (`bounceq`).
- **ORD-SCN-31** the Holder holds `fp`: `cells[fp].k = "pending"` and `<<"A",
  r2>> \in cells[qg].ls` (`handoff`).

Not witnessed by any workload: a second-round flush (one targeting an `r2`),
two Holders of one promise, Scenario C.

### 7.5 State-space estimate (guess; prototype before committing)

Each flush adds three steps (receipt of the flush, the Holder's turn, the
confirmation's receipt and turn) and a window in which the Holder's sends
queue locally, which multiplies interleavings with the Holder's `AppSend`s.
Without measurement, I expect 2× to 10×: `bounce` 143 → under 2 000;
`handoff` 2 068 → 10 000–30 000; `chain` 22 204 → 100 000–300 000; `bouncep`
17 904 → 80 000–200 000; `handoffp` 176 355 → 1–3 million (likely beyond the
present time budget; may need `tla.workers`/`tla.timeoutSeconds`);
`pingpong` and `bounceq` 50 000–200 000 each. `Flush = FALSE` cfgs cost what
they cost now. ORD-E2E-1 now passing means each passing cfg explores the whole
space.

---

## 8. Choices not ruled on by the owner

Each with alternatives and my recommendation.

- **O1 Keep the unfixed model as `Flush = FALSE`.** (a) a `Flush` constant,
  both settings checked; (b) replace the rules, drop the violation cfgs.
  Recommend (a): the same model then demonstrates both the reordering and its
  repair, the strongest anti-vacuity check.
- **O2 Enforcing decision (D-d).** (a) park incoming `op:flush` (ORD-FL-5);
  (b) PR #277's `7db1e2f` rule (answer the second flush at once, keep routing
  the first Holder's messages to the second Shortener, block others); (c)
  answer it at once and, at confirmation, pass the Shortener's own promise if
  the chain now passes through it (never shorter than committed, no waiting,
  but the Holder loses the shortening and the Shortener's queued messages are
  not "forwarded strictly to R"). Recommend (a): it is the literal reading of
  "no further shortening", needs one variable, and its only deadlock is a
  resolution cycle. Needs the owner because it reintroduces a wait that the
  group removed in `7db1e2f` and makes cycles undetectable locally.
- **O3 Unparking.** (a) in the ORD-FL-4 step, in order; (b) re-append to the
  run queue. Recommend (a) (fewer states, no new interleavings).
- **O4 What the confirmation passes.** (a) `End(tgt)`, with ORD-FLG-1; (b) the
  committed `tgt` exactly (needs its descriptor kept after it resolves). And:
  no defer at ORD-FL-4. Recommend (a).
- **O5 The Holder's flush as a run-queue turn** (vs at receipt). Recommend the
  turn (ORD-VAT-1).
- **O6 Hold at the Holder's `fp`** (ORD-PROM-5 on `fp`, reusing `r2`).
  Recommend allowing it (decision (D-g)); alternatively give the own listener
  a distinct resolver id.
- **O7 Forwarding answer-requesting messages** (ORD-REF-3A): at receipt, with
  a question of the forwarder's own (`fq`), its resolve-me chosen
  nondeterministically; alternatives from hole `ordering-0023`: queue with
  the answer only, or always hold. Recommend as written.
- **O8 `confirm-desc` kind:** emit `desc:import-object`, accept both on
  decode. Recommend so.
- **O9 Bad `to-desc` at the Holder** (not a resolver of ours, already
  resolved): break `confirm-desc`, ignore, or abort the session. Not modelled.
  Recommend break `confirm-desc` when it is a resolver, abort otherwise.
- **O10 Failure mid-flush** (not modelled, ORD-OMIT-1): if the Shortener's
  promise breaks before the confirmation, break `r2` when it arrives; an abort
  breaks `fp` (CapTP:125-128). Recommend stating it in the TS session node,
  not in `ordering`.
- **O11 Gating:** G1, optionally G2 (§5). Handshake options need the owner.
- **O12 TS field names** `to`, `confirm`.
- **O13 Workloads:** add `pingpong` and `bounceq` (with `u2`); defer `park3`
  and `cycle`.
- **O14 GC** (not modelled): `op:flush` is not an implicit gc; `r2` is a
  normal export; the Holder may gc the old answer position after the final
  fulfill (op-flush §6 item 9).
- **O15 Guarantee statement:** ORD-E2E-1 holds only when every Shortener on
  the path had flush enabled toward its Holder; say so in the node (decision
  `e2e-reference-fifo` is still needs-owner).
