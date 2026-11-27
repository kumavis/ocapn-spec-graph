---
id: ordering
kind: behaviour
prefix: ORD
target: tla
depends: []
models: []
upstream:
  - ocapn:draft-specifications/CapTP Specification.md
  - ocapn:draft-specifications/Netlayers.md
  - ocapn:draft-specifications/Model.md
  - ocapn:implementation-guide/Implementation Guide.md
checked-only: [ORD-E2E-1, ORD-P2P-1, ORD-SAME-1, ORD-NODUP-1, ORD-DONE-1, ORD-DONE-2, ORD-DONE-3, ORD-GIFT-3, ORD-REF-4, ORD-REF-5, ORD-PROM-4, ORD-TERM-2, ORD-TYPE-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3, ORD-SCN-4, ORD-SCN-5, ORD-SCN-6, ORD-SCN-7, ORD-SCN-8, ORD-SCN-9, ORD-SCN-10, ORD-SCN-11, ORD-SCN-12, ORD-SCN-13, ORD-SCN-14, ORD-SCN-15, ORD-SCN-16, ORD-SCN-17, ORD-SCN-18, ORD-SCN-19, ORD-SCN-20, ORD-SCN-21]
diagram: { history: history, processes: [A, B, C] }
---
# CapTP message ordering: a TLA+ model of how messages sent on a reference reach their target

This unit is a TLA+ model, checked by TLC, of how the CapTP draft pinned at
d05fd19 (2026-08-16) carries an application message from the vat that sends
it on a reference to the object that reference eventually designates:
sessions as FIFO channels, vat turns, references held by a vat, promise
pipelining, promise resolution through resolver objects and `op:listen`,
shortening, and third-party handoff. It models the pinned draft as it is,
with no ordering fix (decision `ordering-pinned-draft-no-flush`), and only the
parts that can change the order of deliveries (decision
`tla-model-relevant-parts`). Its purpose is to check, over all interleavings
of a few small application programs, the guarantee the group intends and the
draft does not state, end-to-end reference FIFO (ORD-E2E-1), which example
tests cannot check. **ORD-E2E-1 is expected to be violated in this
generation** (hole `ordering-0002`): the checks show the violation as
expected counterexamples, show that the order is kept where the draft keeps
it, and check the weaker guarantees the draft should meet. A later change to
the spec adds an ordering fix (`op:flush`), and the same checks then show the
guarantee holding. The model abstracts the TypeScript CapTP session runtime,
which does not exist yet; `models` is empty until it does.

Citations: `CapTP:n` is a line of `draft-specifications/CapTP
Specification.md` at d05fd19; `Netlayers:n`, `Model:n` and `IG:n` are lines of
`Netlayers.md`, `Model.md` and `implementation-guide/Implementation Guide.md`
at the same commit. Each cited passage has an upstream record
(`captp-d05-…`, `netlayers-d05-properties`, `model-d05-reference`,
`ig-d05-…`). "op-flush §n" is a section of the research note
`research/op-flush.md`.

## Contract

The model is one module, `Ordering`, in `gen/ordering/Ordering.tla`. It
`EXTENDS Naturals, Sequences, FiniteSets, TLC` and nothing else. Property
modules `EXTENDS Ordering` and may use exactly the names below. So that the
two never clash, every top-level definition of the model that this Contract
does not name has a name beginning with `Ord`; this includes the names the
requirements use for parts of the rules, `Route` (ORD-REF-3) and `NameStr`
(ORD-HIST-1), which the model defines, if at all, as `OrdRoute` and
`OrdNameStr`. Property modules define no name beginning with `Ord` and none
that this Contract names.

### Constant

| Name | Type | Meaning |
|---|---|---|
| `Workload` | a string, one of `"local"`, `"bounce"`, `"bounce3"`, `"handoff"`, `"chain"`, `"handoffp"`, `"localchain"`, `"twolisten"`, `"bouncep"` | which application program the model runs (ORD-WL-1) |

Every cfg sets `CONSTANT Workload = "<name>"` and nothing else under
`CONSTANT`.

### Defined values

The model defines these operators exactly, from the workload table of
ORD-WL-1:

```tla
None    == <<"none">>
Obj(o)  == <<"obj", o>>          \* an application reference name, and the cell id of object o at its home
Ans(m)  == <<"ans", m>>          \* the application reference name of the answer of message m
Vats    == WL[Workload].vats      \* a set of strings, e.g. {"A", "B", "C"}
Home    == WL[Workload].home      \* a function: object name (string) -> vat
Objects == DOMAIN Home
Holds   == WL[Workload].holds     \* a function: vat -> set of object names it initially references
Prog    == WL[Workload].prog      \* a function: message id (string) -> program record
Msgs    == DOMAIN Prog
Pairs   == {p \in Vats \X Vats : p[1] # p[2]}
CellKinds == {"obj", "pending", "remote", "fwd", "res"}
WireOps   == {"deliver", "fulfill", "listen", "deposit", "withdraw"}
ItemKinds == {"app", "resolve", "deposit", "withdraw"}
```

`WL` is the record of ORD-WL-1. A program record `Prog[m]` is
`[from |-> v, on |-> n, after |-> a, answer |-> b, result |-> n2]`: vat `v`'s
application sends `m` on the reference named `n`; `a` is `<<"start">>`,
`<<"sent", m0>>` or `<<"turn", m0>>`; `b` is `TRUE` when `m` asks for an
answer; `n2` is the reference the target object's turn resolves that answer
to (`None` when `b` is `FALSE`). A reference name is `Obj(o)` or `Ans(m0)`.

### Cell ids

A *cell* is one reference as one vat holds it (an object, a presence, a
promise, a resolver). Cell ids are tuples whose first element is a tag:

| Cell id | At vat | Is |
|---|---|---|
| `<<"obj", o>>` | `Home[o]` | application object `o` |
| `<<"imp", v, u, k>>` | `v` | `v`'s presence of position `k` that `u` exported to `v` (`k` is a cell id of `u`, ORD-REF-2) |
| `<<"q", v, n>>` | `v` | `v`'s question: the promise for answer position `n`, which `v` allocated (`n` is `<<"m", m>>` for message `m`, or a gift id for a withdraw) |
| `<<"ans", v, u, n>>` | `v` | the answer promise `v` created for answer position `n` received from `u` |
| `<<"res", v, c>>` | `v` | the resolver object `v` exported for its own cell `c` |

A gift id is `<<"g", r>>`, where `r` is the cell id of the receiving vat's
resolver that the handoff notifies (ORD-RES-3).

### Variables

| Variable | Shape |
|---|---|
| `chan` | `[Pairs -> Seq(WireMsg)]`: `chan[<<u, v>>]` is the session from `u` to `v`, oldest first |
| `runq` | `[Vats -> Seq(Item)]`: each vat's run queue, oldest first |
| `cells` | a function from the allocated cell ids to cell records (ORD-REF-4) |
| `sent` | `[Vats -> Seq([ref : CellId, msg : Msgs, via : CellId])]`: the workload messages each vat's application has sent, in send order: the cell sent on and `End(cells, ref)` at the time of sending |
| `delivered` | `[Objects -> Seq(Msgs)]`: the workload messages delivered to each object, in delivery order |
| `deposits` | `[Vats -> SUBSET (GiftId \X CellId)]`: gifts deposited at each vat, as `<<g, c>>` |
| `withdrawals` | `[Vats -> SUBSET (GiftId \X CellId)]`: withdraws processed at each vat, as `<<g, a>>` with `a` the withdraw's answer cell |
| `history` | `Seq(HistRec)` (ORD-HIST-1) |

Cell records, by `k`:

| `k` | Record | Meaning |
|---|---|---|
| `"obj"` | `[k, vat]` | application object |
| `"pending"` | `[k, vat, q : Seq(Msgs), ls : SUBSET Listener]` | unresolved promise hosted by `vat`; `q` the messages queued on it; `ls` the listeners to notify |
| `"remote"` | `[k, vat, peer : Vats, to : Desc, isProm : BOOLEAN, listened : BOOLEAN, ls : SUBSET Listener]` | a reference whose messages go to `peer` addressed `to`: a presence (`to.t = "export"`; `isProm` says whether the exported cell is a promise) or a question (`to.t = "answer"`, `isProm = TRUE`); `listened` says whether `vat` has a resolver registered for it; `ls` the listeners `vat` will notify when it resolves |
| `"fwd"` | `[k, vat, to : CellId]` | a resolved promise: resolved to cell `to` of the same vat (ORD-PROM-4) |
| `"res"` | `[k, vat, for : CellId]` | a resolver object for cell `for` of the same vat |

`Listener` is `<<u, r>>`: notify resolver `r`, a cell of vat `u`. `Desc` is
`[t |-> "export", pos |-> k]` (the receiver's own cell `k`) or
`[t |-> "answer", pos |-> n]` (an answer position of the session).

Wire messages (`WireMsg`):

| `op` | Record | Stands for |
|---|---|---|
| `"deliver"` | `[op, to : Desc, msg : Msgs, ans : AnswerPos \cup {None}, rm : CellId \cup {None}]` | `op:deliver` of workload message `msg`, `answer-pos` `ans`, `resolve-me-desc` a `desc:import-object` of the sender's resolver `rm` |
| `"fulfill"` | `[op, to : CellId, val : Val]` | `op:deliver` to the receiver's resolver `to` with args `['fulfill val]` |
| `"listen"` | `[op, to : Desc, rm : CellId]` | `op:listen` with `listen-desc` the sender's resolver `rm` |
| `"deposit"` | `[op, gift, val : Val]` | `op:deliver` to the receiver's bootstrap object, `['deposit-gift gift val]`, no answer; `val.t` is `"export"` or `"answer"` (ORD-RES-3) |
| `"withdraw"` | `[op, gift, rm : CellId \cup {None}]` | `op:deliver` to the receiver's bootstrap object, `['withdraw-gift <handoff-receive for gift>]`, answer position `gift`, `resolve-me-desc` `rm` |

`Val` is `[t |-> "import-object" | "import-promise", pos |-> k]` (the
sender's cell `k`, exported at position `k`), `[t |-> "export", pos |-> k]`
(the receiver's own cell `k`), `[t |-> "answer", pos |-> n]` (the
receiver's own answer for position `n` of this session, a `desc:answer`) or
`[t |-> "give", gift |-> g, exporter |-> w]` (a `desc:handoff-give`).
`AnswerPos` is `<<"m", m>>` or a gift id.

Run-queue items (`Item`):

| `k` | Record | The turn it runs |
|---|---|---|
| `"app"` | `[k, obj : CellId, msg : Msgs, ans : CellId \cup {None}]` | delivery of `msg` to application object `obj`, whose answer promise is `ans` |
| `"resolve"` | `[k, res : CellId, val : CellId]` | the resolver `res` receives `fulfill` with the value decoded as cell `val` |
| `"deposit"` | `[k, gift, cell : CellId]` | the bootstrap object receives `deposit-gift`, the gift decoded as cell `cell` |
| `"withdraw"` | `[k, gift, ans : CellId]` | the bootstrap object receives `withdraw-gift`, answer cell `ans` |

The fields of records are exactly those listed; a property may read any of
them. History labels beyond what ORD-HIST-1 states are outside the contract.

### Helper operators

```tla
RECURSIVE End(_, _)
End(cs, c) == IF cs[c].k = "fwd" THEN End(cs, cs[c].to) ELSE c   \* follow a vat's own resolved promises

RefCell(v, n) ==        \* the cell vat v's application means by reference name n
  IF n[1] = "obj" THEN (IF Home[n[2]] = v THEN n ELSE <<"imp", v, Home[n[2]], n>>)
  ELSE <<"q", v, <<"m", n[2]>>>>

SentMsgs == UNION {{sent[v][i].msg : i \in 1..Len(sent[v])} : v \in Vats}

Done == /\ Msgs \subseteq SentMsgs
        /\ \A p \in Pairs : chan[p] = <<>>
        /\ \A v \in Vats : runq[v] = <<>>

vars == <<chan, runq, cells, sent, delivered, deposits, withdrawals, history>>
View == <<chan, runq, cells, sent, delivered, deposits, withdrawals>>
```

`Done` is quiescence: every workload message sent, nothing in flight. A
`Done` state may still have `Listen` steps enabled (on a promise nobody
waits on, ORD-LSN-1); such a step leads to states that are not `Done` and,
once its replies are processed, to `Done` again. `Done` is not a final
state; ORD-DONE-1 and ORD-DONE-3 hold in every `Done` state.

### Init, actions, Next, Spec

`Init` is ORD-WL-2. The actions, with their parameters:

| Action | Parameters | Rule |
|---|---|---|
| `AppSend(v, m)` | `v \in Vats`, `m \in Msgs` | ORD-SEND-1 to ORD-SEND-4 |
| `Receive(u, v)` | `<<u, v>> \in Pairs` | ORD-RECV-1, ORD-RECV-2, ORD-RECV-3, ORD-RECV-4, ORD-LSN-2 |
| `Deliver(v)` | `v \in Vats` | ORD-DLV-1, ORD-DLV-2, ORD-GIFT-1, ORD-GIFT-2 |
| `Listen(v, c)` | `c \in DOMAIN cells`, `v = cells[c].vat` | ORD-LSN-1 |
| `Terminating` | — | ORD-TERM-1 |

```tla
Next == \/ \E v \in Vats, m \in Msgs : AppSend(v, m)
        \/ \E p \in Pairs : Receive(p[1], p[2])
        \/ \E v \in Vats : Deliver(v)
        \/ \E c \in DOMAIN cells : Listen(cells[c].vat, c)
        \/ Terminating
Spec == Init /\ [][Next]_vars
```

`Spec` carries no fairness: no property is a liveness property (decision
`ordering-termination-check`). ORD-REF-4 and ORD-PROM-4 are action
properties, `[][A]_vars` with `A` over `cells` and `cells'`, which TLC
checks on every step it explores.

### How the checks use the model

Every cfg declares `SPECIFICATION Spec` and `VIEW View`, and no property reads
`history` (decision `ordering-history-outside-view`). Deadlock is checked
(`CHECK_DEADLOCK TRUE`) in at least one cfg per workload (ORD-DONE-2); a
state in which `Terminating` is enabled is not a deadlock. The space-time
diagram of a counterexample is drawn from `history`, one lifeline per vat,
coloured by the `flow` its records carry (ORD-HIST-1).

## Requirements

Every requirement is a **rule** (the model implements it and cites it) or a
**guarantee** (listed in `checked-only`; verified by properties; the model
does not cite it or build it into a guard). Rules state every choice the
draft leaves open as something a step *may* do; the model must allow every
such option (decision `ordering-silence-is-nondeterminism`). Every send and
receipt of a wire message, and every local routing and delivery of a
workload message, appends to `history` as ORD-HIST-1 says; the rules do not
repeat it. Where a rule says a case "does not arise", the model need not
define it and may leave the step disabled there; ORD-DONE-2 would report it
if it arose.

### Workloads (rules)

- **ORD-WL-1** `WL` is the record below, exactly. The model defines `Vats`,
  `Home`, `Objects`, `Holds`, `Prog` and `Msgs` from `WL[Workload]` as the
  Contract says (decision `ordering-workloads`).

  ```tla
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
                           w  |-> P("A", Ans("x"),   S("z"), FALSE, None)]]
     ]
  ```

  In words: in every workload A sends `x` to its presence of `bob` on B,
  asking for an answer, then `z` and then `w` (in `bounce3` also `w2`) on
  that answer (the reference under test, A's question for `x`). Bob's turn
  for `x` resolves the answer to: `b2`, another object on B (`local`,
  case (a): an object of the resolving vat); `a`, an object of A that B holds
  a presence of (`bounce`, `bounce3`, case (b): an object of the holder's own
  vat); `carol`, an object on C that B holds a presence of (`handoff`,
  case (c): an object on a third vat, by handoff); or the answer of `y`, a
  message bob's turn sends, which is resolved in turn: by carol to `carol`
  itself (`chain`, case (c) through a promise chain, op-flush §2.1 variant
  A2); by carol to the answer of `y2`, which carol's turn sends to `c3` on C
  (`handoffp`, variant A1: the gift is a promise); by `b2` on B to itself
  (`localchain`, case (a) through a pending local promise); by `a` on A to
  the answer of `y3`, which `a`'s turn sends to `a2` on A (`bouncep`, case
  (b) through a promise of the holder's own vat). In `local` A also sends
  `x2` to `bob` after `x`; in `twolisten` A sends `x2` to `bob` after `x`,
  and bob's turn for `x2` also returns the answer of `y`, so that promise
  gets two listeners. Every answer-requesting message is sent on a reference
  named `Obj(o)`, which is an object or a presence of an object at every
  time; and every `<<"turn", m>>` is the `after` of at most one message.

- **ORD-WL-2** *Init.* `chan[p] = <<>>` for every `p \in Pairs`;
  `runq[v] = <<>>`, `sent[v] = <<>>`, `deposits[v] = {}` and
  `withdrawals[v] = {}` for every vat; `delivered[o] = <<>>` for every
  object; `history = <<>>`. `DOMAIN cells` is exactly `{Obj(o) : o \in
  Objects}` together with `<<"imp", v, Home[o], Obj(o)>>` for every vat `v`
  and every `o \in Holds[v]` with `Home[o] # v`; `cells[Obj(o)] = [k |->
  "obj", vat |-> Home[o]]`, and each presence is `[k |-> "remote", vat |-> v,
  peer |-> Home[o], to |-> [t |-> "export", pos |-> Obj(o)], isProm |->
  FALSE, listened |-> FALSE, ls |-> {}]`.

### Vats and steps (rules)

- **ORD-VAT-1** Each vat has one run queue, `runq[v]`. Every delivery to an
  object of `v` (an application object, a resolver, `v`'s bootstrap object)
  is appended to it at the moment the step that routes it runs, and no
  delivery to an object happens otherwise (IG:654; decision
  `ordering-atomic-steps`).
- **ORD-VAT-2** *Atomicity.* Each step is exactly one of: one application
  turn of one vat that sends one workload message (`AppSend`); the receipt by
  one vat of the message at the head of one session (`Receive`); one turn of
  one vat that runs the item at the head of its run queue (`Deliver`); one
  vat sending one `op:listen` (`Listen`); `Terminating`. Everything the
  rules say the step does happens in that step, in the order the rules give.
  Why this is implementable: a vat is an event loop that handles one event
  at a time, its turns are atomic, and vats share only the sessions, whose
  operations are an append and a removal of the head (decision
  `ordering-atomic-steps`).
- **ORD-VAT-3** `Deliver(v)` is enabled iff `runq[v] # <<>>`, and it removes
  and runs `Head(runq[v])` only.

### Sessions (rules)

- **ORD-SES-1** `chan[<<u, v>>]` is a reliable FIFO channel: a send from `u`
  to `v` appends to it; `Receive(u, v)` is enabled iff it is non-empty, and
  removes and processes its head only. No step removes, reorders or copies a
  message on a channel otherwise (CapTP:59-61; decision
  `ordering-sessions-fifo`; hole `ordering-0004`).
- **ORD-SES-2** Every session between two vats of the workload exists in the
  initial state, set up and empty, with each vat's bootstrap object exported
  on it; nothing models session setup (CapTP:89-101, 420-422).

### References (rules)

- **ORD-REF-1** A reference that a vat holds is one of its cells (Contract,
  Cell ids); a cell belongs to the vat `cells[c].vat` and is used by no other
  vat. A vat's application names its references by reference names, and
  `RefCell(v, n)` is the cell `v` means by `n` (Model:405-422).
- **ORD-REF-2** *Positions.* The export position of a cell of vat `u` is that
  cell's id; the answer position of workload message `m` is `<<"m", m>>`, and
  of the withdraw for gift `g` is `g` (decision `ordering-positions`). In a
  value (a fulfill, a deposit) sent on the session to `u`, a vat refers to:
  its own object as `import-object`; its own pending promise or local answer
  as `import-promise` at the cell's export position (so a local answer is
  re-exported as an ordinary promise, at a position other than its answer
  position); a presence or question whose peer is `u` as `export` or
  `answer` of `u`'s own cell or answer (ORD-RES-4); and a presence or
  question whose peer is a third vat by a handoff (ORD-RES-3) (decision
  `ordering-answers-as-gifts`; CapTP:872-925).
  When vat `v` decodes `desc:import-object x` or `desc:import-promise x`
  from `u`, the reference is the cell `<<"imp", v, u, x>>`; if that cell does
  not exist yet it is created as `[k |-> "remote", vat |-> v, peer |-> u, to
  |-> [t |-> "export", pos |-> x], isProm |-> b, listened |-> FALSE, ls |->
  {}]`, with `b` `TRUE` for `import-promise`; if it exists it is used
  unchanged (CapTP:872-915).
- **ORD-REF-3** *Routing.* `Route(v, c, m)`, which vat `v` performs to send
  workload message `m` (without an answer) on its cell `c`: let `e =
  End(cells, c)`. If `cells[e].k = "obj"`, append `[k |-> "app", obj |-> e,
  msg |-> m, ans |-> None]` to `runq[v]`; if `"pending"`, append `m` to
  `cells[e].q`; if `"remote"`, send `[op |-> "deliver", to |-> cells[e].to,
  msg |-> m, ans |-> None, rm |-> None]` from `v` to `cells[e].peer`
  (CapTP:158-161, 196-197, 588-594; Model:441-445). Routing several messages
  routes them one after another, in order. `e` is never a `"res"` cell (no
  value designates a resolver).
- **ORD-REF-4** *(guarantee)* In every step, `DOMAIN cells \subseteq DOMAIN
  cells'`: no cell is ever removed. Checked as an action property in every
  workload.
- **ORD-REF-5** *(guarantee) The descriptor kind of ORD-REF-2.* In every
  reachable state, every cell `c` with `c[1] = "imp"` and `cells[c].k =
  "remote"` has `cells[c].isProm = (c[4][1] # "obj")`: a presence is of a
  promise exactly when the exported position is not an object. Holds in every
  workload.

### Sending (rules)

- **ORD-SEND-1** `AppSend(v, m)` is enabled iff `Prog[m].from = v`,
  `m \notin SentMsgs`, and `Prog[m].after` is `<<"start">>`, or is `<<"sent",
  m0>>` with `m0 \in SentMsgs`. A message whose `after` is `<<"turn", m0>>`
  is sent only by the `Deliver` step that delivers `m0` (ORD-DLV-1).
- **ORD-SEND-2** Sending `m` (in `AppSend` or in a delivery turn), when
  `Prog[m].answer = FALSE`, is `Route(v, RefCell(v, Prog[m].on), m)`.
- **ORD-SEND-3** Sending `m` when `Prog[m].answer = TRUE`: let `r =
  RefCell(v, Prog[m].on)`, `e = End(cells, r)` and `qc = <<"q", v, <<"m",
  m>>>>`. If `cells[e].k = "obj"`, create `qc` as `[k |-> "pending", vat |->
  v, q |-> <<>>, ls |-> {}]` and append `[k |-> "app", obj |-> e, msg |-> m,
  ans |-> qc]` to `runq[v]`. If `cells[e].k = "remote"`, the step **may**
  choose `rm` to be `None` or `<<"res", v, qc>>`; it creates `qc` as `[k |->
  "remote", vat |-> v, peer |-> cells[e].peer, to |-> [t |-> "answer", pos
  |-> <<"m", m>>], isProm |-> TRUE, listened |-> (rm # None), ls |-> {}]`,
  and, when `rm # None`, the resolver `rm` as `[k |-> "res", vat |-> v, for
  |-> qc]`; then it sends `[op |-> "deliver", to |-> cells[e].to, msg |-> m,
  ans |-> <<"m", m>>, rm |-> rm]` to `cells[e].peer` (CapTP:583-627). `e`
  is never `"pending"` or a question (ORD-WL-1): that case does not arise.
- **ORD-SEND-4** Sending `m` from `v` appends `[ref |-> RefCell(v,
  Prog[m].on), msg |-> m, via |-> End(cells, RefCell(v, Prog[m].on))]` to
  `sent[v]`, with `End` taken before the send changes `cells`.

### Receipt (rules)

- **ORD-RECV-1** `Receive(u, v)` of `[op |-> "deliver", …]`: the target is
  `t = to.pos` when `to.t = "export"`, and `t = <<"ans", v, u, to.pos>>` when
  `to.t = "answer"`. If `ans = None`, it is `Route(v, t, msg)`. Otherwise it
  creates the answer cell `a = <<"ans", v, u, ans>>` as `[k |-> "pending",
  vat |-> v, q |-> <<>>, ls |-> L]`, with `L = {<<u, rm>>}` if `rm # None`
  and `{}` otherwise, and appends `[k |-> "app", obj |-> End(cells, t), msg
  |-> msg, ans |-> a]` to `runq[v]` (CapTP:629-642; ORD-WL-1 makes `End(cells,
  t)` an application object here).
- **ORD-RECV-2** `Receive(u, v)` of `[op |-> "fulfill", to |-> r, val |->
  x]`: decodes `x` as ORD-RES-5 says, giving cell `c`, and appends `[k |->
  "resolve", res |-> r, val |-> c]` to `runq[v]` (CapTP:146-173).
- **ORD-RECV-3** `Receive(u, v)` of `[op |-> "deposit", gift |-> g, val |->
  x]` decodes `x` as ORD-RES-5 says, giving cell `c`, and appends `[k |->
  "deposit", gift |-> g, cell |-> c]` to `runq[v]`; of `[op |-> "withdraw",
  gift |-> g, rm |-> rm]` creates the answer cell `a = <<"ans", v, u, g>>` as
  in ORD-RECV-1 (listener `<<u, rm>>` if `rm # None`) and appends `[k |->
  "withdraw", gift |-> g, ans |-> a]` to `runq[v]` (CapTP:442-483,
  1083-1086).
- **ORD-RECV-4** Every `Receive` appends a `"deliver"` history record for the
  message it removes (ORD-HIST-1).

### Delivery turns (rules)

- **ORD-DLV-1** `Deliver(v)` with head `[k |-> "app", obj |-> o, msg |-> m,
  ans |-> a]`: appends `m` to `delivered[o[2]]`; then sends, by ORD-SEND-2 to
  ORD-SEND-4, the message `m2` with `Prog[m2].after = <<"turn", m>>`, if
  there is one; then, if `a # None`, resolves `a` to `RefCell(v,
  Prog[m].result)` by ORD-PROM-1. (The object's turn sends first and returns
  its result last; CapTP:633-635.)
- **ORD-DLV-2** `Deliver(v)` with head `[k |-> "resolve", res |-> r, val |->
  c]`: let `f = cells[r].for`. If `cells[f].k = "pending"` (`r` is a
  resolver of ORD-PROM-5), resolves `f` to `c` by ORD-PROM-1 (which may hold
  again, by ORD-PROM-5); otherwise `cells[f].k` is `"remote"` and it resolves
  `f` to `c` by ORD-PROM-3. A resolver another vat fulfills is registered for
  one listener and fulfilled once, so a second fulfill of it does not arise.

### Promise resolution (rules)

- **ORD-PROM-1** *Resolving a pending promise.* Vat `v` resolves its pending
  cell `p` to cell `c` (unless the step holds by ORD-PROM-5): `cells[p]`
  becomes `[k |-> "fwd", vat |-> v, to |-> c]`; the messages that were in
  `cells[p].q` are routed, in queue order, by `Route(v, c, ·)`; and each
  listener `l` that was in `cells[p].ls` is notified with `c` by ORD-RES-1
  to ORD-RES-4 (or ORD-RES-6, for a listener of `v`'s own) (CapTP:636-642,
  690-694; Model:441-445).
- **ORD-PROM-2** In ORD-PROM-1 the step **may** interleave the routings and
  the notifications in any way: the routings stay in queue order, the
  listeners are notified in any order, and any notification may come before,
  between or after the routings (hole `ordering-0003`). This is the weakest
  reading of the draft's silence. In the nine workloads every such
  interleaving reaches exactly the states that the two whole orders (all
  routings first, or all notifications first) reach, so implementing those
  two is enough here; that a single step can notify first and that one can
  route first is witnessed by ORD-SCN-15. The orders of several listeners
  are not witnessed separately: in `twolisten` they are two fulfills to the
  same vat, and no property of these workloads tells them apart (holes
  `ordering-0014`, `ordering-0018`).
- **ORD-PROM-3** *Resolving a remote promise.* When vat `v`'s resolver for
  its cell `c` runs with value `c2` (ORD-DLV-2), `cells[c]` becomes `[k |->
  "fwd", vat |-> v, to |-> c2]` and each listener in `cells[c].ls` is
  notified with `c2` by ORD-RES-1 to ORD-RES-4, in any order. From then on,
  ORD-REF-3 routes `v`'s messages on `c`, and on every cell resolved to `c`,
  by `c2`: this is shortening (CapTP:132-135, 158-161, 658-664).
- **ORD-PROM-4** *(guarantee)* In every step, every cell `c` with
  `cells[c].k = "fwd"` has `cells'[c] = cells[c]`. Checked as an action
  property in every workload.
- **ORD-PROM-5** *Holding the queue of a promise resolved to a promise.*
  When vat `v` resolves its pending cell `p` to cell `c` (ORD-DLV-1,
  ORD-DLV-2, ORD-GIFT-1, ORD-GIFT-2) and `e = End(cells, c)` is an
  unresolved promise (`cells[e].k = "pending"`, or `"remote"` with
  `cells[e].isProm`), the step **may**, instead of what ORD-PROM-1 says,
  hold: `cells[p]` stays as it is (still `"pending"`, its queue and its
  listeners kept, so messages routed on `p` later are queued on it too); it
  creates `r = <<"res", v, p>>` as `[k |-> "res", vat |-> v, for |-> p]` if
  that cell does not exist yet, and adds the listener `<<v, r>>` to
  `cells[e].ls`, with ORD-LSN-3. When `e` resolves, ORD-RES-6 notifies it,
  and its turn resolves `p` again (ORD-DLV-2), with the same choice. If
  `cells[e]` is not an unresolved promise, the step does what ORD-PROM-1
  says. CapTP:636-637 ("Messages sent to this promise MUST be delivered to
  the object when the promise resolves") allows both: forwarding at once
  pipelines the queue onto the promise; holding at every link of a chain
  delivers it only once the chain reaches an object, as Endo does (hole
  `ordering-0022`; decision
  `ordering-silence-is-nondeterminism`).

### Notification (rules)

Vat `v` notifies listener `<<u, r>>` with cell `c`: let `e = End(cells, c)`
and `ce = cells[e]`; "fulfill with `x`" is sending `[op |-> "fulfill", to |->
r, val |-> x]` from `v` to `u`; "defer" is adding `<<u, r>>` to
`cells[e].ls`, with ORD-LSN-3, so that the listener is notified when `e`
resolves (by ORD-PROM-1 or ORD-PROM-3). `ce.k` is never `"res"`
(ORD-REF-3). ORD-RES-1 to ORD-RES-4 apply when `u # v`; a listener of `v`'s
own (`u = v`, ORD-PROM-5) is notified by ORD-RES-6 instead.

- **ORD-RES-1** If `ce.k = "obj"`: fulfill with `[t |-> "import-object", pos
  |-> e]`.
- **ORD-RES-2** *A promise.* If `ce.k = "pending"` (a promise on the
  notifying vat), the step **may** fulfill with `[t |-> "import-promise", pos
  |-> e]` or **may** defer. CapTP:696-699 says a listener "should NOT" be
  notified when the promise is fulfilled with another promise on the same
  peer unless that promise has settled; a SHOULD NOT permits it, so both
  options stay (hole `ordering-0012`). If `ce.k = "remote"` and `ce.isProm`
  (a presence of a promise, or a question of `v`: a promise on another vat),
  the step **may** do what ORD-RES-3 or ORD-RES-4 says, or **may** defer
  (CapTP:658-664, whose case 4, at CapTP:664, is a notification "eventually
  fulfilled with a promise on a third peer"; holes `ordering-0005`,
  `ordering-0007`).
- **ORD-RES-3** *Handoff.* If `ce.k = "remote"` and `ce.peer = w # u` (and
  the step does not defer): with gift id `g = <<"g", r>>`, send `[op |->
  "deposit", gift |-> g, val |-> [t |-> ce.to.t, pos |-> ce.to.pos]]` from
  `v` to `w`, naming the gift as the Exporter's own cell (`export`, for a
  presence) or its own answer (`answer`, for a question; decision
  `ordering-answers-as-gifts`); then fulfill with `[t |-> "give", gift |->
  g, exporter |-> w]` (CapTP:323-368). The two sends go on different
  sessions, so their order within the step is not observable.
- **ORD-RES-4** *The listener's own reference.* If `ce.k = "remote"` and
  `ce.peer = u` (and the step does not defer): fulfill with `[t |->
  ce.to.t, pos |-> ce.to.pos]`, `u`'s own cell (`export`) or its own answer
  (`answer`) (CapTP:902-925).
- **ORD-RES-5** *Decoding a value* (of a fulfill or a deposit) at vat `v`,
  received from `u`: `import-object` and `import-promise` give the presence
  of ORD-REF-2; `[t |-> "export", pos |-> x]` gives `x`; `[t |-> "answer", pos |-> n]`
  gives `v`'s answer cell `<<"ans", v, u, n>>`; `[t |-> "give",
  gift |-> g, exporter |-> w]` (in a fulfill only) makes `v` the Receiver:
  the step **may** choose `rm` to be `None` or `<<"res", v, qg>>` with `qg =
  <<"q", v, g>>`; it creates `qg` as `[k |-> "remote", vat |-> v, peer |->
  w, to |-> [t |-> "answer", pos |-> g], isProm |-> TRUE, listened |-> (rm #
  None), ls |-> {}]` (and the resolver `rm`, if any, as `[k |-> "res", vat
  |-> v, for |-> qg]`), sends `[op |-> "withdraw", gift |-> g, rm |-> rm]`
  from `v` to `w`, and gives `qg` (CapTP:370-386; decision
  `ordering-handoff-abstraction`; hole `ordering-0006`).
- **ORD-RES-6** *A listener of the vat's own.* Vat `v` notifies its own
  listener `<<v, r>>` (ORD-PROM-5) with cell `c` by appending `[k |->
  "resolve", res |-> r, val |-> End(cells, c)]` to `runq[v]`, and nothing
  else: no wire message is sent, and there is no choice to defer.

### Listening (rules)

- **ORD-LSN-1** `Listen(v, c)` is enabled iff `cells[c].k = "remote"`,
  `cells[c].isProm` and `~cells[c].listened`: the vat **may** listen on any
  promise it references remotely, at any time. It creates `r = <<"res", v,
  c>>` as `[k |-> "res", vat |-> v, for |-> c]`, sets `cells[c].listened` to
  `TRUE` and sends `[op |-> "listen", to |-> cells[c].to, rm |-> r]` to
  `cells[c].peer` (CapTP:625-627, 680-687).
- **ORD-LSN-2** `Receive(u, v)` of `[op |-> "listen", to |-> d, rm |-> r]`:
  the target `t` is found as in ORD-RECV-1 and `e = End(cells, t)`. If `e =
  t`, `t` is a pending promise (ORD-REF-2 exports no remote cell of `v`, and
  a listen is sent only on a presence of a promise) and `<<u, r>>` is added
  to `cells[t].ls`; otherwise `v`
  notifies `<<u, r>>` with `e` by ORD-RES-1 to ORD-RES-4 (CapTP:688-694).
- **ORD-LSN-3** A step that adds a listener to `cells[e].ls` for a cell `e`
  with `cells[e].k = "remote"` and `~cells[e].listened` (a defer, or
  ORD-LSN-2) also listens on `e`, in the same step and after adding it,
  exactly as ORD-LSN-1 says. CapTP:690-692 requires that "a mechanism MUST be
  setup to fulfill … the provided resolver when a resolution is available";
  for a remote promise that mechanism is `v`'s own listen (decision
  `ordering-defer-listens`; hole `ordering-0011`).

### Gifts (rules)

- **ORD-GIFT-1** `Deliver(v)` with head `[k |-> "deposit", gift |-> g, cell
  |-> c]` adds `<<g, c>>` to `deposits[v]`; if `withdrawals[v]` holds `<<g,
  a>>`, it then resolves `a` to `c` by ORD-PROM-1 (CapTP:390-401).
- **ORD-GIFT-2** `Deliver(v)` with head `[k |-> "withdraw", gift |-> g, ans
  |-> a]` adds `<<g, a>>` to `withdrawals[v]`; if `deposits[v]` holds `<<g,
  c>>`, it then resolves `a` to `c` by ORD-PROM-1. So the withdraw answer
  resolves exactly when both have been processed, in either order
  (CapTP:400-401, 1088-1091).
- **ORD-GIFT-3** *(guarantee) The withdraw answer waits for the deposit.* In
  every reachable state, for every cell `a` with `a[1] = "ans"`, `a[4][1] =
  "g"` and `cells[a].k = "fwd"`, some `<<g, c>> \in deposits[a[2]]` has `g =
  a[4]`. Holds in every workload with a handoff (`handoff`, `chain`,
  `handoffp`; trivially elsewhere).

### Termination and history (rules)

- **ORD-TERM-1** `Terminating` is `Done /\ UNCHANGED vars`.
- **ORD-TERM-2** *(guarantee)* In every reachable state, `ENABLED
  Terminating` implies `Done`. Holds in every workload.
- **ORD-HIST-1** History records, appended in the order the step does what
  they record. For a wire message `M` (the record as sent) from `u` to `v`,
  the send appends `[type |-> "send", proc |-> u, peer |-> v, msg |-> <<u, v,
  M>>, label |-> L]` and the receipt `[type |-> "deliver", proc |-> v, peer
  |-> u, msg |-> <<u, v, M>>, label |-> L]`; for `M.op = "deliver"` of
  workload message `m`, `L` is `"op:deliver " \o m \o " on " \o F(m)` and
  both records also carry `flow |-> F(m)` and `seq |-> N(m)`; for other
  wire messages `L` begins with `"fulfill"`, `"op:listen"`, `"deposit-gift"`
  or `"withdraw-gift"`. Here `F(m) = Prog[m].from \o ":" \o
  NameStr(Prog[m].on)`, with `NameStr(Obj(o)) = o` and `NameStr(Ans(m0)) =
  "ans(" \o m0 \o ")"` (every hop of `z` reads `op:deliver z on A:ans(x)`),
  and `N(m)` is the index of `m` among the records of `sent[Prog[m].from]`
  whose `ref` is that of `m` (1 for the first). A routing that puts `m` on a
  run queue or a promise queue (ORD-REF-3, ORD-SEND-3's first case, and the
  receipt of a `"deliver"` with an answer, ORD-RECV-1) appends
  `[type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> "route
  " \o m, flow |-> F(m), seq |-> N(m)]`; the delivery of `m` to object `o`
  (ORD-DLV-1) appends `[type |-> "local", proc |-> v, peer |-> v, msg |->
  <<>>, label |-> "deliver " \o m \o " to " \o o, flow |-> F(m), seq |->
  N(m), final |-> TRUE]`. Other steps may append `"local"` records without
  `flow`. `<<u, v, M>>` identifies the message: no two wire messages of a
  behaviour have the same `u`, `v` and `M`, since each resolver is fulfilled
  at most once over a session (ORD-RES-6 sends nothing), each listen,
  deposit and withdraw is sent once, and no workload
  message crosses one session twice with the same `to`.

### Omitted and abstracted (rules)

- **ORD-OMIT-1** The model has no encodings, signatures, keys, session ids
  or locators; no session setup, `op:start-session` or `op:abort`; no
  `break`, broken promises or partitions; no `op:gc-exports`,
  `op:gc-answers` or position reuse; no `op:get`, `op:index`, `op:untag` or
  `fetch`; no references in message arguments other than resolution values;
  no `wants-partial`; one vat per peer. Each is left out because it cannot
  change the order in which still-deliverable messages on one reference reach
  their object (decision `ordering-omitted-mechanisms`, which gives the reason
  for each).
- **ORD-ABS-1** Third-party handoff keeps the sessions the deposit, the give
  and the withdraw travel on and the Exporter's either-order rule, and
  abstracts the certificates, their checks and the gift id's bytes (decision
  `ordering-handoff-abstraction`).

### Guarantees (checked only)

In these, "`m` precedes `m2` at `o`" means both occur in `delivered[o]` and
`m` at a smaller index. ORD-REF-4, ORD-REF-5, ORD-PROM-4, ORD-GIFT-3 and
ORD-TERM-2 are above.

- **ORD-E2E-1** *End-to-end reference FIFO* (decision `e2e-reference-fifo`,
  needs-owner). In every reachable state: for every vat `v`, all `i < j` in
  `1..Len(sent[v])` with `sent[v][i].ref = sent[v][j].ref`, and every object
  `o`, if `sent[v][j].msg` occurs in `delivered[o]` then `sent[v][i].msg`
  precedes it at `o`. This holds in `local`, `localchain` and `twolisten`
  and is **expected to be violated** in `bounce`, `bounce3`, `handoff`,
  `chain`, `handoffp` and `bouncep` (hole `ordering-0002`).
- **ORD-P2P-1** *Point-to-point FIFO.* ORD-E2E-1 restricted to references
  that never change path: those `sent[v][i].ref = r` with `r[1] = "obj"`, or
  `r[1] = "imp"` and `r[4][1] = "obj"`. Holds in every workload.
- **ORD-SAME-1** In every `Done` state, all messages one vat sent on one
  reference were delivered to the same object: for every `v` and `i, j` with
  `sent[v][i].ref = sent[v][j].ref`, the set of objects `o` whose
  `delivered[o]` contains `sent[v][i].msg` equals that for `sent[v][j].msg`.
  Holds in every workload.
- **ORD-NODUP-1** In every reachable state, each message occurs at most once
  in all of `delivered` together, and only messages in `SentMsgs` occur.
  Holds in every workload.
- **ORD-DONE-1** In every `Done` state, every `m \in Msgs` occurs in some
  `delivered[o]`. Holds in every workload.
- **ORD-DONE-2** Every reachable state has a successor under `Next` (TLC
  deadlock checking). The state graph is finite and, apart from
  `Terminating`'s stuttering, acyclic (every other step sends, receives or
  delivers something, or sets a `listened` flag), so every behaviour reaches
  a state where only `Terminating` is enabled, and by this guarantee that
  state is `Done`; with ORD-DONE-1 and ORD-DONE-3, every sent message is
  eventually delivered and every listener notified (decision
  `ordering-termination-check`). Holds in every workload.
- **ORD-DONE-3** *No notification is lost.* In every `Done` state: every
  cell `c` with `cells[c].k \in {"pending", "remote"}` has `cells[c].ls =
  {}`, and every cell `r` with `cells[r].k = "res"` has
  `cells[cells[r].for].k = "fwd"` (every listener registered was notified
  and its fulfill processed). Holds in every workload.
- **ORD-TYPE-1** *Shapes.* In every reachable state: `DOMAIN chan = Pairs`;
  `DOMAIN runq`, `DOMAIN sent`, `DOMAIN deposits` and `DOMAIN withdrawals`
  are `Vats`; `DOMAIN delivered = Objects`; every element of a `chan[p]` has
  `op \in WireOps` and exactly the fields of its row; every element of a
  `runq[v]` has `k \in ItemKinds` and exactly the fields of its row; for
  every `c \in DOMAIN cells`: `cells[c].k \in CellKinds` with exactly the
  fields of its row; `c[1] = "obj"` iff `cells[c].k = "obj"`, and `c[1] =
  "res"` iff `cells[c].k = "res"`; `cells[c].vat` is `Home[c[2]]` for `c[1]
  = "obj"` and `c[2]` otherwise; for `"fwd"` and `"res"` cells, `to` and
  `for` are in `DOMAIN cells` with the same `vat`; every `<<u, r>>` in an
  `ls` has `r \in DOMAIN cells`, `cells[r].k = "res"` and `cells[r].vat =
  u`; every `sent[v][i]` has `ref` and `via` in `DOMAIN cells` and
  `Prog[sent[v][i].msg].from = v`; every element of a `delivered[o]` is in
  `Msgs`; and the second element of every member of a `deposits[v]` or
  `withdrawals[v]` is in `DOMAIN cells`. Holds in every workload.

### Scenarios that must be reachable (checked only)

Each is shown by a property that denies it, in a cfg with `\* expect:
violation`; TLC must find the counterexample. Below, `q_x = <<"q", "A",
<<"m", "x">>>>`, `qy_B = <<"q", "B", <<"m", "y">>>>` and `ans_x = <<"ans",
"B", "A", <<"m", "x">>>>`; "`m` is in a sequence" means it is one of its
elements.

- **ORD-SCN-1** *Scenario A, three vats, handoff* (op-flush §2.1, variant
  A2). In `handoff`: a state violating ORD-E2E-1 is reachable, and so is a
  state in which `w` precedes `z` at `carol`. Vector V2 gives a behaviour.
- **ORD-SCN-2** *Scenario B, two vats, resolution to the holder's own object*
  (op-flush §2.2). In `bounce`: a state violating ORD-E2E-1 is reachable, and
  so is a state in which `w` precedes `z` at `a`. Vector V1.
- **ORD-SCN-3** *Scenario A through a promise chain, the gift a settled
  object* (op-flush §2.1, variant A2). In `chain`: a state violating
  ORD-E2E-1 is reachable, and so is a state in which `w` precedes `z` at
  `carol`.
- **ORD-SCN-4** *Shortening is exercised.* In every workload a state is
  reachable in which, for some `v`, `i` and `j`, `sent[v][i].ref =
  sent[v][j].ref` and `sent[v][i].via # sent[v][j].via`. Vector V3.
- **ORD-SCN-5** *A handoff completes.* In `handoff`, `chain` and `handoffp`
  a state is reachable in which some vat `v` has `<<g, c>> \in deposits[v]`
  and `<<g, a>> \in withdrawals[v]` for the same `g`.
- **ORD-SCN-6** *A message bounces back before the sender shortens.* In
  `bounce` a state is reachable in which `"z"` is in `delivered["a"]`, the
  record of `z` in `sent["A"]` has `via = q_x`, and `cells[q_x].k =
  "remote"`.
- **ORD-SCN-7** *A notification waits on a remote promise.* In `chain` a
  state is reachable in which some cell `c` with `cells[c].k = "remote"` has
  `cells[c].ls # {}`.
- **ORD-SCN-8** *A message bounces back after the sender shortened.* In
  `bounce` a state is reachable in which the record of `z` in `sent["A"]`
  has `via = q_x`, `cells[q_x].k = "fwd"`, and `runq["A"]` holds an `"app"`
  item with `msg = "z"`.
- **ORD-SCN-9** *Scenario A with a promise as the gift* (op-flush §2.1,
  variant A1: the slides' `deposit-gift(p2)`). In `handoffp`: a state
  violating ORD-E2E-1 is reachable; so is a state in which `w` precedes `z`
  at `c3`; and so is a state in which `deposits["C"]` holds `<<g, <<"q",
  "C", <<"m", "y2">>>>>>` for some `g` (ORD-RES-2's presence of an imported
  promise handed off by ORD-RES-3).
- **ORD-SCN-10** *Three messages on a bouncing reference.* In `bounce3`: a
  state violating ORD-E2E-1 is reachable, and so is a state in which `z`
  precedes `w` and `w2` precedes `w` at `a` (the middle message overtaken).
- **ORD-SCN-11** *Resolution to a pending local promise.* In `localchain`
  each of these is reachable: `<<"imp", "A", "B", qy_B>> \in DOMAIN cells`
  (ORD-RES-2's import-promise of a pending promise); `cells[qy_B].k =
  "pending"` with `cells[qy_B].ls # {}` (its defer); and a state in which
  `Head(chan[<<"A", "B">>])` is a `"deliver"` with `to = [t |-> "answer",
  pos |-> <<"m", "x">>]`, `cells[ans_x].k = "fwd"` and `cells[qy_B].k =
  "pending"` (the next receipt routes through a resolved promise to a
  pending one).
- **ORD-SCN-12** *Several listeners at once.* In `twolisten` a state is
  reachable in which some cell `c` with `cells[c].k \in {"pending",
  "remote"}` has `Cardinality(cells[c].ls) >= 2` (by ORD-DONE-3 they are
  then all notified).
- **ORD-SCN-13** *The race ORD-E2E-1 is about, order kept.* In `local` a
  state is reachable in which the records of `z` and `w` in `sent["A"]` have
  different `via` and `"z"` is not in `delivered["b2"]`; and one in which
  they have different `via` and `"w"` is in `delivered["b2"]`.
- **ORD-SCN-14** *Both Exporter orders* (V4). In `handoff` a state is
  reachable with `deposits["C"] # {}` and `withdrawals["C"] = {}`, and one
  with `withdrawals["C"] # {}` and `deposits["C"] = {}`.
- **ORD-SCN-15** *Both orders of ORD-PROM-2, in one step.* In `bounce`, let
  `R` be the step condition: `ans_x \in DOMAIN cells`, `cells[ans_x].k =
  "pending"`, `cells[ans_x].q # <<>>`, `cells[ans_x].ls # {}`,
  `cells'[ans_x].k = "fwd"` and `Len(chan'[<<"B", "A">>]) >=
  Len(chan[<<"B", "A">>]) + 2`; and let `F` be `chan'[<<"B",
  "A">>][Len(chan[<<"B", "A">>]) + 1].op`, the first wire message that step
  sends to A. Each of the action properties `[][~(R /\ F = "fulfill")]_vars`
  (no step notifies first) and `[][~(R /\ F = "deliver")]_vars` (no step
  routes first) is violated. A state invariant cannot tell the two orders
  apart: either prefix of `chan[<<"B", "A">>]` is also reached under the
  other order through later receipts (hole `ordering-0018`).
- **ORD-SCN-16** *A promise of the listener's own vat* (ORD-RES-4). In
  `bouncep`: a state violating ORD-E2E-1 is reachable; so is a state in
  which `cells[q_x] = [k |-> "fwd", vat |-> "A", to |-> <<"q", "A", <<"m",
  "y3">>>>]` (a presence of A's promise returned as `export`); and so is one
  in which `cells[q_x] = [k |-> "fwd", vat |-> "A", to |-> <<"ans", "A",
  "B", <<"m", "y">>>>]` (B's question to A returned as `answer`).
- **ORD-SCN-17** *An answer is the gift* (ORD-RES-3 for a question). In
  `chain` a state is reachable in which `deposits["C"]` holds `<<g, <<"ans",
  "C", "B", <<"m", "y">>>>>>` for some `g`. Vector V7.
- **ORD-SCN-18** *The Receiver is told of a pending promise* (ORD-RES-2 at
  the Exporter). In `handoffp` a state is reachable in which
  `chan[<<"C", "A">>]` holds a `"fulfill"` with `val = [t |->
  "import-promise", pos |-> <<"q", "C", <<"m", "y2">>>>]`. Vector V8.
- **ORD-SCN-19** *Each resolve-me choice is taken both ways* (ORD-SEND-3,
  ORD-RES-5). In `bounce` a state is reachable in which some `chan[p]` holds
  a `"deliver"` with `rm # None`, and one in which some `chan[p]` holds a
  `"deliver"` with `ans # None` and `rm = None`. In `handoff` a state is
  reachable in which some `chan[p]` holds a `"withdraw"` with `rm # None`,
  and one in which some `chan[p]` holds a `"withdraw"` with `rm = None`.
- **ORD-SCN-20** *Listening by choice* (ORD-LSN-1). In `bounce` a state is
  reachable in which `chan[<<"A", "B">>]` holds a `"listen"` (A listens on
  its question to the host); in `handoff`, one in which `chan[<<"A", "C">>]`
  holds a `"listen"` (the Receiver listens to the Exporter).
- **ORD-SCN-21** *Both options of ORD-PROM-5.* In `chain` a state is
  reachable in which `chan[<<"B", "C">>]` holds a `"deliver"` with `msg =
  "z"` and `to = [t |-> "answer", pos |-> <<"m", "y">>]` (the queue
  forwarded at once, pipelined on `y`'s answer); and one in which `ans_x`
  and `qy_B` are in `DOMAIN cells`, `cells[ans_x].k = "pending"`, `"z"` is in `cells[ans_x].q` and `<<"B",
  <<"res", "B", ans_x>>>> \in cells[qy_B].ls` (the queue held). Vector V9.

### Bounds

The bounds are the workloads: every state space is finite by construction
and no state constraint is used. Measured
with `VIEW View` and one TLC worker, every guarantee of the workload's cfg
checked in the run:

| Workload | Vats | Workload messages (on the reference under test) | Distinct states | Time | ORD-E2E-1 |
|---|---|---|---|---|---|
| `local` | 2 | 4 (`z`, `w`) | 609 | 1 s | passes |
| `bounce` | 2 | 3 (`z`, `w`) | 143 | 1 s | expected violation, 8 steps |
| `bounce3` | 2 | 4 (`z`, `w`, `w2`) | 364 | 2 s | expected violation, 8 steps |
| `handoff` | 3 | 3 (`z`, `w`) | 2 068 | 1 s | expected violation, 13 steps |
| `chain` | 3 | 4 (`z`, `w`) | 22 204 | 5 s | expected violation, 15 steps |
| `handoffp` | 3 | 5 (`z`, `w`) | 176 355 | 38 s | expected violation, 16 steps |
| `localchain` | 2 | 4 (`z`, `w`) | 537 | 2 s | passes |
| `twolisten` | 2 | 5 (`z`, `w`) | 13 866 | 3 s | passes |
| `bouncep` | 2 | 5 (`z`, `w`) | 17 904 | 4 s | expected violation, 11 steps |

ORD-PROM-5's option to hold adds states only in the workloads where a
promise with a queue or listeners resolves to a promise (`chain`, `handoffp`,
`localchain`, `twolisten`, `bouncep`); it changes no verdict and no length of
a shortest counterexample.

So the checks are: for every workload, a cfg with ORD-P2P-1, ORD-SAME-1,
ORD-NODUP-1, ORD-DONE-1, ORD-DONE-3, ORD-GIFT-3, ORD-TYPE-1, ORD-REF-4,
ORD-REF-5, ORD-PROM-4, ORD-TERM-2 and deadlock checking (ORD-DONE-2), all
passing; ORD-E2E-1 as an
ordinary passing invariant where the table says it passes, and with
`\* expect: violation` elsewhere (citing ORD-E2E-1 and the workload's
scenario: ORD-SCN-2, -10, -1, -3, -9, -16); and the witnesses of ORD-SCN-1
to ORD-SCN-21 in the workloads they name. Scenario B needs two vats and
Scenario A three (holder, host, third vat); a reordering needs two messages
on the reference under test, one sent before and one after the holder
learns of the resolution. Without `VIEW View` the `handoff` space did not
finish in two minutes. A cfg's `\* bound:` line names the workload and these
counts (vats, messages).

## Vectors

Behaviours the model must allow (V1 to V9) and steps it must not take (N1 to
N3). A step is written `Action(params)` with the choices it makes; `q_x`,
`qy_B` and `ans_x` are as in the scenarios, `r_x` is `<<"res", "A", q_x>>`,
`g` is `<<"g", r_x>>`. Each vector cites the requirements it exercises.

**V1 — Scenario B** (`bounce`; ORD-SCN-2, ORD-E2E-1; ORD-SEND-3, ORD-RECV-1,
ORD-DLV-1, ORD-PROM-1, ORD-PROM-2, ORD-RES-4, ORD-RES-5, ORD-PROM-3,
ORD-REF-3):

| # | Step | Effect |
|---|---|---|
| 1 | `AppSend("A", "x")`, `rm = r_x` | `chan[<<"A","B">>] = <<x>>`; `q_x` remote to B, listened |
| 2 | `AppSend("A", "z")` | `z` routed by `q_x`: `chan[<<"A","B">>] = <<x, z>>` |
| 3 | `Receive("A", "B")` (x) | `ans_x` pending, `ls = {<<"A", r_x>>}`; `runq["B"] = <<app bob x ans_x>>` |
| 4 | `Receive("A", "B")` (z) | `z` queued: `cells[ans_x].q = <<"z">>` |
| 5 | `Deliver("B")` | `delivered["bob"] = <<"x">>`; `ans_x` fwd to `<<"imp","B","A",Obj("a")>>`; notify first: fulfill `[t \|-> "export", pos \|-> Obj("a")]` to A; then `z` forwarded: `chan[<<"B","A">>] = <<fulfill, z>>` |
| 6 | `Receive("B", "A")` (fulfill) | `runq["A"] = <<resolve r_x Obj("a")>>` |
| 7 | `Deliver("A")` | `q_x` fwd to `Obj("a")` (shortened) |
| 8 | `AppSend("A", "w")` | `via = Obj("a")`; `runq["A"] = <<app a w>>` |
| 9 | `Receive("B", "A")` (z) | `runq["A"] = <<app a w, app a z>>` |
| 10 | `Deliver("A")`, `Deliver("A")` | `delivered["a"] = <<"w", "z">>`: ORD-E2E-1 false (it is already false after the first, with `z` undelivered) |

**V2 — Scenario A** (`handoff`; ORD-SCN-1, ORD-SCN-5, ORD-E2E-1; ORD-RES-3,
ORD-RES-5, ORD-GIFT-1, ORD-GIFT-2, ORD-PROM-2):

| # | Step | Effect |
|---|---|---|
| 1–4 | as V1 1–4 | `cells[ans_x].q = <<"z">>` |
| 5 | `Deliver("B")` | `delivered["bob"] = <<"x">>`; `ans_x` fwd to `<<"imp","B","C",Obj("carol")>>`; notify first, by handoff: `chan[<<"B","C">>] = <<deposit g [t \|-> "export", pos \|-> Obj("carol")]>>`, `chan[<<"B","A">>] = <<fulfill give g C>>`; then `z` forwarded: `chan[<<"B","C">>] = <<deposit, z>>` |
| 6 | `Receive("B", "A")`, `rm = None` | `q_g = <<"q","A",g>>` remote to C; `chan[<<"A","C">>] = <<withdraw g>>`; `runq["A"] = <<resolve r_x q_g>>` |
| 7 | `Receive("A", "C")` (withdraw), `Receive("B", "C")` (deposit) | `runq["C"] = <<withdraw g, deposit g Obj("carol")>>` |
| 8 | `Deliver("C")` (withdraw) | `withdrawals["C"] = {<<g, <<"ans","C","A",g>>>>}`; no deposit yet: answer stays pending |
| 9 | `Deliver("A")` | `q_x` fwd to `q_g` |
| 10 | `AppSend("A", "w")` | `via = q_g`: `chan[<<"A","C">>] = <<w>>` |
| 11 | `Receive("A", "C")` (w) | `w` queued on C's withdraw answer |
| 12 | `Deliver("C")` (deposit) | answer fwd to `Obj("carol")`; `w` forwarded: `runq["C"] = <<app carol w>>` |
| 13 | `Receive("B", "C")` (z) | `runq["C"] = <<app carol w, app carol z>>` |
| 14 | `Deliver("C")`, `Deliver("C")` | `delivered["carol"] = <<"w", "z">>` |

**V3 — order kept, path shortened** (`local`; ORD-SCN-4, ORD-SCN-13,
ORD-E2E-1 holding, ORD-RES-1): as V1 1–4 with `b2` for `a`; at step 5
`ans_x` resolves to `Obj("b2")`, `z` goes to `runq["B"]`, and A is fulfilled
with `[t |-> "import-object", pos |-> Obj("b2")]`; A's resolve turn sets
`q_x` fwd to `<<"imp","A","B",Obj("b2")>>`; `AppSend("A", "w")` has that
presence as `via` and sends `w` on A→B behind nothing of A's still in
flight; B delivers `z` before `w`. `delivered["b2"] = <<"z", "w">>`.

**V4 — the Exporter's either-order rule** (`handoff`; ORD-GIFT-1,
ORD-GIFT-2, ORD-GIFT-3, ORD-SCN-14): if C runs the deposit before the
withdraw, the withdraw's turn finds `<<g, Obj("carol")>> \in deposits["C"]`
and resolves the answer in that turn; if it runs the withdraw first (V2 step
8), the answer stays `"pending"` until the deposit's turn.

**V5 — deferral** (`chain`; ORD-SCN-7, ORD-RES-2, ORD-PROM-3): bob's turn for
`x` sends `y` to `carol` (`rm = <<"res","B",qy_B>>`) and resolves `ans_x` to
`qy_B`, a remote question; the notification of `<<"A", r_x>>` is deferred
onto it; when B's resolver for it runs with `<<"imp","B","C",Obj("carol")>>`,
B notifies A by handoff (ORD-RES-3).

**V6 — a defer listens** (`chain`; ORD-LSN-3, ORD-DONE-3): as V5 but `y` is
sent with `rm = None`; in the same `Deliver("B")` step the deferral of
`<<"A", r_x>>` onto `qy_B` creates `<<"res","B",qy_B>>`, sets
`cells[qy_B].listened`, and leaves `chan[<<"B","C">>] = <<deliver y, listen
qy_B>>`.

**V7 — an answer as the gift** (`chain`; ORD-SCN-17, ORD-RES-3, ORD-RES-5,
ORD-RECV-3): in V5's `Deliver("B")`, instead of deferring, B hands `qy_B`
off: it sends `[op |-> "deposit", gift |-> g, val |-> [t |-> "answer", pos
|-> <<"m", "y">>]]` to C and fulfills A with `[t |-> "give", gift |-> g,
exporter |-> "C"]`; C decodes the gift as its own answer `<<"ans", "C",
"B", <<"m", "y">>>>`, and its deposit turn adds `<<g, <<"ans", "C", "B",
<<"m", "y">>>>>>` to `deposits["C"]`. The deposit reaches C behind
`deliver y` on B→C, so C has run `y`'s turn, which resolves that answer to
`Obj("carol")`, before the deposit's turn; so when the withdraw answer
resolves and C notifies A (its withdraw's resolver, or a later listen), it
fulfills with `[t |-> "import-object", pos |-> Obj("carol")]` (ORD-RES-1).
The case of a gift that is still a promise there is V8.

**V8 — the Receiver told of a pending promise** (`handoffp`; ORD-SCN-18,
ORD-RES-2, ORD-RES-3, ORD-RES-5, ORD-GIFT-1, ORD-GIFT-2), with `qg_A =
<<"q", "A", g>>` and `qy2_C = <<"q", "C", <<"m", "y2">>>>` ("no hold": the
step takes ORD-PROM-1, not ORD-PROM-5):

| # | Step | Effect |
|---|---|---|
| 1 | `AppSend("A", "x")`, `rm = r_x` | `chan[<<"A","B">>] = <<x>>` |
| 2 | `Receive("A", "B")` | `runq["B"] = <<app bob x ans_x>>` |
| 3 | `Deliver("B")`, `y` with `rm = None`, no hold, notify by handoff | `y` sent to carol; `ans_x` fwd to `qy_B`; `chan[<<"B","C">>] = <<deliver y, deposit g [t \|-> "answer", pos \|-> <<"m","y">>]>>`; `chan[<<"B","A">>] = <<fulfill give g C>>` |
| 4 | `Receive("B", "A")`, `rm = <<"res","A",qg_A>>` | `chan[<<"A","C">>] = <<withdraw g>>`; `runq["A"] = <<resolve r_x qg_A>>` |
| 5 | `Receive("A", "C")`, `Receive("B", "C")`, `Receive("B", "C")` | `runq["C"] = <<withdraw g, app carol y, deposit g <<"ans","C","B",<<"m","y">>>>>>` |
| 6 | `Deliver("C")` (withdraw) | no deposit yet: the withdraw answer stays pending, its listener `<<"A", <<"res","A",qg_A>>>>` |
| 7 | `Deliver("C")` (y), no hold | `y2` sent to `c3` on C: `qy2_C` pending, `runq["C"] = <<deposit …, app c3 y2>>`; `<<"ans","C","B",<<"m","y">>>>` fwd to `qy2_C` |
| 8 | `Deliver("C")` (deposit), no hold, notify now | the withdraw answer fwd to `<<"ans","C","B",<<"m","y">>>>`, whose `End` is `qy2_C`, still pending: `chan[<<"C","A">>] = <<fulfill [t \|-> "import-promise", pos \|-> qy2_C]>>` |

**V9 — holding the queue** (`chain`; ORD-SCN-21, ORD-PROM-5, ORD-RES-6,
ORD-DLV-2, ORD-LSN-3): A sends `x` (`rm = None`) and `z`; B receives both,
so `cells[ans_x].q = <<"z">>`; bob's turn sends `y` to carol with `rm =
<<"res","B",qy_B>>` and resolves `ans_x` to `qy_B`, a remote question, and
holds: `ans_x` stays `"pending"` with `q = <<"z">>`, `<<"res","B",ans_x>>`
is created and `<<"B", <<"res","B",ans_x>>>> \in cells[qy_B].ls`
(`qy_B` is already listened, so no listen is sent); `chan[<<"B","C">>] =
<<deliver y>>` and no `z` follows it. When C fulfills B's resolver for
`qy_B` with `[t |-> "import-object", pos |-> Obj("carol")]`, B's resolve
turn sets `qy_B` fwd to `<<"imp","B","C",Obj("carol")>>` and appends
`[k |-> "resolve", res |-> <<"res","B",ans_x>>, val |->
<<"imp","B","C",Obj("carol")>>]` to `runq["B"]` (ORD-RES-6); that turn
resolves `ans_x` to the presence of carol (an object: no hold) and sends `z`
to C addressed `[t |-> "export", pos |-> Obj("carol")]`. Without the hold,
the same turn of bob sends `z` behind `y` addressed `[t |-> "answer", pos
|-> <<"m", "y">>]`.

**N1 — no receipt out of order** (ORD-SES-1): in V1 after step 2, no step
removes `z` from `chan[<<"A","B">>]` while `x` is ahead of it.

**N2 — no turn out of order** (ORD-VAT-3): in V1 after step 9, no step
appends `"z"` to `delivered["a"]` while `app a w` is ahead of it in
`runq["A"]`.

**N3 — no silent deferral** (ORD-LSN-3): in V6, no step leads to a state in
which `<<"A", r_x>> \in cells[qy_B].ls` and `~cells[qy_B].listened`.

## Decisions

- **D1: The pinned draft as it is, no flush (decided:
  `ordering-pinned-draft-no-flush`).** No `op:flush`, embargo or other fix.
- **D2: The message-ordering guarantee is checked (decided:
  `ordering-check-message-order`); its wording is end-to-end reference FIFO
  (needs-owner: `e2e-reference-fifo`).** The draft states none (hole
  `ordering-0001`); ORD-E2E-1 follows op-flush §1.4.
- **D3: Only the relevant parts (decided: `tla-model-relevant-parts`).** What
  is left out and why: ORD-OMIT-1, ORD-ABS-1 (convention:
  `ordering-omitted-mechanisms`, `ordering-handoff-abstraction`).
- **D4: Steps and run queues (convention: `ordering-atomic-steps`).**
  ORD-VAT-1 to ORD-VAT-3.
- **D5: Sessions are reliable FIFO and exist from the start (convention:
  `ordering-sessions-fifo`).** ORD-SES-1, ORD-SES-2; hole `ordering-0004`.
- **D6: Workloads (convention: `ordering-workloads`).** One constant picks a
  fixed application program; the protocol and the scheduler stay fully
  nondeterministic.
- **D7: Silence is nondeterminism (convention:
  `ordering-silence-is-nondeterminism`).** ORD-SEND-3, ORD-PROM-2,
  ORD-PROM-5, ORD-RES-2, ORD-RES-5, ORD-LSN-1; holes `ordering-0003`,
  `ordering-0005`, `ordering-0022`.
- **D8: Positions are cell ids; a reference is a cell of the sending vat
  (convention: `ordering-positions`).** ORD-REF-1, ORD-REF-2.
- **D9: Eventual delivery as termination (convention:
  `ordering-termination-check`).** ORD-TERM-1, ORD-DONE-1 to ORD-DONE-3.
- **D10: The history is outside the view (convention:
  `ordering-history-outside-view`).** ORD-HIST-1; every cfg uses `VIEW View`;
  no property reads `history`, so ORD-HIST-1 is checked only by reading the
  diagrams (hole `ordering-0021`).
- **D11: Promises and answers can be gifts; an answer in a value is
  `desc:answer` toward its session peer and a local answer is re-exported
  as a promise (decided: `ordering-answers-as-gifts`).** ORD-REF-2,
  ORD-RES-2 to ORD-RES-5, ORD-RECV-3; holes `ordering-0007`,
  `ordering-0017`.
- **D12: A deferral onto a remote promise listens at once (convention:
  `ordering-defer-listens`).** ORD-LSN-3.

## Open questions

- **Q1 (ORD-E2E-1):** the owner's ruling on decision `e2e-reference-fifo`.
- **Q2: Scenario C** (the Tribble four-way race, op-flush §2.3) is not a
  workload. A four-vat workload (`x` → `y` → a third answer on D, with `z`,
  `w`) had more than 3.9 million distinct states at depth 35 and had not
  finished after three minutes with four TLC workers, beyond the time these
  checks aim for. Adding it needs either a longer TLC budget
  (`spec/config.json` `tla.workers`, `tla.timeoutSeconds`) or a reduction
  the owner accepts (for example fixing the resolve-me choices); it would add
  an ORD-SCN requirement and a row to ORD-WL-1.
- **Q3 (ORD-OMIT-1):** whether a later generation should model `break` and
  `op:abort`, which would make the "can never be delivered" clause of the
  intended guarantee non-vacuous.
- **Q4 (ORD-PROM-2, ORD-PROM-5, ORD-RES-2):** whether the owner wants any of
  the draft's silences pinned (holes `ordering-0003`, `ordering-0005`,
  `ordering-0022`) rather than left open.
- **Q5: Orderings these workloads cannot exhibit** (hole `ordering-0023`):
  an answer-requesting message sent on a promise, which a host must forward
  with an answer of its own (ORD-WL-1 sends every one on `Obj(o)`); a
  reference under test that is an imported promise rather than the sender's
  own question; a gift handed on a second time; two senders on one target;
  Scenario C (Q2); `break` and `op:abort` (Q3). The first is cheap in states
  (a `bounce` variant in which `z` asks for an answer and A then sends on
  `z`'s answer: about 15 000 distinct states with ORD-PROM-5, in a scratch
  prototype) but needs a rule for routing an answer-requesting message
  through a promise (ORD-REF-3, ORD-RECV-1, ORD-SEND-3) and a new workload
  name in the Contract's `Workload` constant, so it waits for the next
  change of the Contract. The others need more vats or messages, or
  mechanisms ORD-OMIT-1 leaves out.
- **Q6 (ORD-HIST-1):** whether the next change of the Contract should let
  dedicated properties read `history` (decision
  `ordering-history-outside-view`, hole `ordering-0021`).
