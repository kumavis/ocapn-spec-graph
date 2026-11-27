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
checked-only: [ORD-E2E-1, ORD-P2P-1, ORD-SAME-1, ORD-NODUP-1, ORD-DONE-1, ORD-DONE-2, ORD-DONE-3, ORD-GIFT-3, ORD-REF-4, ORD-PROM-4, ORD-TYPE-1, ORD-SCN-1, ORD-SCN-2, ORD-SCN-3, ORD-SCN-4, ORD-SCN-5, ORD-SCN-6, ORD-SCN-7, ORD-SCN-8, ORD-SCN-9, ORD-SCN-10, ORD-SCN-11, ORD-SCN-12, ORD-SCN-13, ORD-SCN-14, ORD-SCN-15, ORD-SCN-16, ORD-SCN-17]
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
| `"deposit"` | `[op, gift, val : Val]` | `op:deliver` to the receiver's bootstrap object, `['deposit-gift gift val]`, no answer; `val.t` is `"export"` or `"import-promise"` (ORD-RES-3) |
| `"withdraw"` | `[op, gift, rm : CellId \cup {None}]` | `op:deliver` to the receiver's bootstrap object, `['withdraw-gift <handoff-receive for gift>]`, answer position `gift`, `resolve-me-desc` `rm` |

`Val` is `[t |-> "import-object" | "import-promise", pos |-> k]` (the
sender's cell `k`, exported at position `k`), `[t |-> "export", pos |-> k]`
(the receiver's own cell `k`) or `[t |-> "give", gift |-> g, exporter |-> w]`
(a `desc:handoff-give`). `AnswerPos` is `<<"m", m>>` or a gift id. No value
is ever a `desc:answer` (ORD-REF-2).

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
  of the withdraw for gift `g` is `g` (decision `ordering-positions`). A
  `desc:answer` appears only as the target (`to`) of a message on the session
  that created the answer. Wherever a vat refers in a value (a fulfill, a
  deposit) to a promise it hosts or a question it holds, it exports that
  cell at its own export position, the cell id, and describes it as
  `import-promise`; a presence is referred to toward its exporter as
  `export` (ORD-RES-3, ORD-RES-4) (decision `ordering-answers-as-gifts`;
  CapTP:902-915).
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
  c]`: resolves `cells[r].for` to `c` by ORD-PROM-3. `cells[cells[r].for].k`
  is `"remote"` here: each resolver is registered for one listener and
  notified once, so a second fulfill of a resolver does not arise.

### Promise resolution (rules)

- **ORD-PROM-1** *Resolving a pending promise.* Vat `v` resolves its pending
  cell `p` to cell `c`: `cells[p]` becomes `[k |-> "fwd", vat |-> v, to |->
  c]`; the messages that were in `cells[p].q` are routed, in queue order, by
  `Route(v, c, ·)`; and each listener `l` that was in `cells[p].ls` is
  notified with `c` by ORD-RES-1 to ORD-RES-4 (CapTP:636-642, 690-694;
  Model:441-445).
- **ORD-PROM-2** In ORD-PROM-1 the step **may** route the queued messages
  before or after sending the notifications, and **may** notify several
  listeners in any order (hole `ordering-0003`). The two orders of routing
  and notifying are each witnessed in `bounce` (ORD-SCN-15); the orders of
  several listeners are not witnessed separately: in `twolisten` they are
  two fulfills to the same vat, and no property of these workloads tells
  them apart (hole `ordering-0014`).
- **ORD-PROM-3** *Resolving a remote promise.* When vat `v`'s resolver for
  its cell `c` runs with value `c2` (ORD-DLV-2), `cells[c]` becomes `[k |->
  "fwd", vat |-> v, to |-> c2]` and each listener in `cells[c].ls` is
  notified with `c2` by ORD-RES-1 to ORD-RES-4, in any order. From then on,
  ORD-REF-3 routes `v`'s messages on `c`, and on every cell resolved to `c`,
  by `c2`: this is shortening (CapTP:132-135, 158-161, 658-664).
- **ORD-PROM-4** *(guarantee)* In every step, every cell `c` with
  `cells[c].k = "fwd"` has `cells'[c] = cells[c]`. Checked as an action
  property in every workload.

### Notification (rules)

Vat `v` notifies listener `<<u, r>>` with cell `c`: let `e = End(cells, c)`
and `ce = cells[e]`; "fulfill with `x`" is sending `[op |-> "fulfill", to |->
r, val |-> x]` from `v` to `u`; "defer" is adding `<<u, r>>` to
`cells[e].ls`, with ORD-LSN-3, so that the listener is notified when `e`
resolves (by ORD-PROM-1 or ORD-PROM-3). `ce.k` is never `"res"`
(ORD-REF-3).

- **ORD-RES-1** If `ce.k = "obj"`: fulfill with `[t |-> "import-object", pos
  |-> e]`.
- **ORD-RES-2** *A promise.* If `ce.k = "pending"`, the step **may** fulfill
  with `[t |-> "import-promise", pos |-> e]` or **may** defer. CapTP:696-699
  says a listener "should NOT" be notified with another promise unless it
  has settled; a SHOULD NOT permits it, so both options stay (hole
  `ordering-0012`). If `ce.k = "remote"` and `ce.to.t = "answer"` (a
  question of `v`), the step **may** fulfill with `[t |-> "import-promise",
  pos |-> e]`, **may** defer, or, when `ce.peer # u`, **may** hand the
  question off by ORD-RES-3. If `ce.k = "remote"`, `ce.to.t = "export"` and
  `ce.isProm`, the step **may** do what ORD-RES-3 or ORD-RES-4 says, or
  **may** defer (CapTP:658-664; holes `ordering-0005`, `ordering-0007`).
- **ORD-RES-3** *Handoff.* If `ce.k = "remote"`, `ce.peer = w # u`, and
  either `ce.to.t = "export"` (a presence) or the step chose to hand off a
  question (ORD-RES-2): with gift id `g = <<"g", r>>`, send `[op |->
  "deposit", gift |-> g, val |-> d]` from `v` to `w`, where `d = [t |->
  "export", pos |-> ce.to.pos]` for a presence (the Exporter's own cell) and
  `d = [t |-> "import-promise", pos |-> e]` for a question (ORD-REF-2;
  decision `ordering-answers-as-gifts`); then fulfill with `[t |-> "give",
  gift |-> g, exporter |-> w]` (CapTP:323-368). The two sends go on
  different sessions, so their order within the step is not observable.
  *Bound*: when `r` is the resolver of a withdraw question (`r[3]` is
  `<<"q", u, g0>>` with `g0[1] = "g"`), the step does not hand off: for a
  presence of a promise it defers, and for a question the other options of
  ORD-RES-2 remain; a presence of an object does not arise there (decision
  `ordering-handoff-depth-bound`).
- **ORD-RES-4** *The listener's own reference.* If `ce.k = "remote"`,
  `ce.to.t = "export"` and `ce.peer = u` (and the step does not defer):
  fulfill with `[t |-> "export", pos |-> ce.to.pos]` (CapTP:902-908).
- **ORD-RES-5** *Decoding a value* (of a fulfill or a deposit) at vat `v`,
  received from `u`: `import-object` and `import-promise` give the presence
  of ORD-REF-2; `[t |-> "export", pos |-> x]` gives `x`; `[t |-> "give",
  gift |-> g, exporter |-> w]` (in a fulfill only) makes `v` the Receiver:
  the step **may** choose `rm` to be `None` or `<<"res", v, qg>>` with `qg =
  <<"q", v, g>>`; it creates `qg` as `[k |-> "remote", vat |-> v, peer |->
  w, to |-> [t |-> "answer", pos |-> g], isProm |-> TRUE, listened |-> (rm #
  None), ls |-> {}]` (and the resolver `rm`, if any, as `[k |-> "res", vat
  |-> v, for |-> qg]`), sends `[op |-> "withdraw", gift |-> g, rm |-> rm]`
  from `v` to `w`, and gives `qg` (CapTP:370-386; decision
  `ordering-handoff-abstraction`; hole `ordering-0006`).

### Listening (rules)

- **ORD-LSN-1** `Listen(v, c)` is enabled iff `cells[c].k = "remote"`,
  `cells[c].isProm` and `~cells[c].listened`: the vat **may** listen on any
  promise it references remotely, at any time. It creates `r = <<"res", v,
  c>>` as `[k |-> "res", vat |-> v, for |-> c]`, sets `cells[c].listened` to
  `TRUE` and sends `[op |-> "listen", to |-> cells[c].to, rm |-> r]` to
  `cells[c].peer` (CapTP:625-627, 680-687).
- **ORD-LSN-2** `Receive(u, v)` of `[op |-> "listen", to |-> d, rm |-> r]`:
  the target `t` is found as in ORD-RECV-1 and `e = End(cells, t)`. If `e =
  t`, `<<u, r>>` is added to `cells[t].ls`, with ORD-LSN-3; otherwise `v`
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
  run queue or a promise queue (ORD-REF-3, ORD-SEND-3's first case) appends
  `[type |-> "local", proc |-> v, peer |-> v, msg |-> <<>>, label |-> "route
  " \o m, flow |-> F(m), seq |-> N(m)]`; the delivery of `m` to object `o`
  (ORD-DLV-1) appends `[type |-> "local", proc |-> v, peer |-> v, msg |->
  <<>>, label |-> "deliver " \o m \o " to " \o o, flow |-> F(m), seq |->
  N(m), final |-> TRUE]`. Other steps may append `"local"` records without
  `flow`. `<<u, v, M>>` identifies the message: no two wire messages of a
  behaviour have the same `u`, `v` and `M`, since each resolver is fulfilled
  once, each listen, deposit and withdraw is sent once, and no workload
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
`m` at a smaller index. ORD-REF-4, ORD-PROM-4 and ORD-GIFT-3 are above.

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
- **ORD-SCN-15** *Both orders of ORD-PROM-2.* In `bounce` a state is
  reachable in which `Len(chan[<<"B", "A">>]) >= 2` and its first two
  elements have `op` `"fulfill"` then `"deliver"`, and one in which they
  have `op` `"deliver"` then `"fulfill"`.
- **ORD-SCN-16** *A promise of the listener's own vat* (ORD-RES-2's presence
  of an imported promise returned by ORD-RES-4). In `bouncep`: a state
  violating ORD-E2E-1 is reachable, and so is a state in which `cells[q_x] =
  [k |-> "fwd", vat |-> "A", to |-> <<"q", "A", <<"m", "y3">>>>]`.
- **ORD-SCN-17** *A question is handed off* (ORD-RES-3 for a question). In
  `chain` a state is reachable in which `deposits["C"]` holds `<<g, <<"imp",
  "C", "B", qy_B>>>>` for some `g`. Vector V7.

### Bounds

The bounds are the workloads and the handoff bound of ORD-RES-3: every state
space is finite by construction and no state constraint is used. Measured
with `VIEW View` and one TLC worker, every guarantee of the workload's cfg
checked in the run:

| Workload | Vats | Workload messages (on the reference under test) | Distinct states | Time | ORD-E2E-1 |
|---|---|---|---|---|---|
| `local` | 2 | 4 (`z`, `w`) | 609 | 2 s | passes |
| `bounce` | 2 | 3 (`z`, `w`) | 143 | 1 s | expected violation, 8 steps |
| `bounce3` | 2 | 4 (`z`, `w`, `w2`) | 364 | 1 s | expected violation, 8 steps |
| `handoff` | 3 | 3 (`z`, `w`) | 2 068 | 2 s | expected violation, 13 steps |
| `chain` | 3 | 4 (`z`, `w`) | 48 804 | 11 s | expected violation, 17 steps |
| `handoffp` | 3 | 5 (`z`, `w`) | 300 716 | 70 s | expected violation, 18 steps |
| `localchain` | 2 | 4 (`z`, `w`) | 423 | 1 s | passes |
| `twolisten` | 2 | 5 (`z`, `w`) | 6 547 | 2 s | passes |
| `bouncep` | 2 | 5 (`z`, `w`) | 21 863 | 5 s | expected violation, 13 steps |

So the checks are: for every workload, a cfg with ORD-P2P-1, ORD-SAME-1,
ORD-NODUP-1, ORD-DONE-1, ORD-DONE-3, ORD-GIFT-3, ORD-TYPE-1, ORD-REF-4,
ORD-PROM-4 and deadlock checking (ORD-DONE-2), all passing; ORD-E2E-1 as an
ordinary passing invariant where the table says it passes, and with
`\* expect: violation` elsewhere (citing ORD-E2E-1 and the workload's
scenario: ORD-SCN-2, -10, -1, -3, -9, -16); and the witnesses of ORD-SCN-1
to ORD-SCN-17 in the workloads they name. Scenario B needs two vats and
Scenario A three (holder, host, third vat); a reordering needs two messages
on the reference under test, one sent before and one after the holder
learns of the resolution. Without `VIEW View` the `handoff` space did not
finish in two minutes. A cfg's `\* bound:` line names the workload and these
counts (vats, messages).

## Vectors

Behaviours the model must allow (V1 to V7) and steps it must not take (N1 to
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

**V7 — a question handed off** (`chain`; ORD-SCN-17, ORD-RES-3, ORD-RECV-3):
in V5's `Deliver("B")`, instead of deferring, B hands `qy_B` off: it sends
`[op |-> "deposit", gift |-> g, val |-> [t |-> "import-promise", pos |->
qy_B]]` to C and fulfills A with `[t |-> "give", gift |-> g, exporter |->
"C"]`; C's receipt of the deposit creates `<<"imp","C","B",qy_B>>`
(remote, `isProm`), and its deposit turn adds `<<g, <<"imp","C","B",qy_B>>>>`
to `deposits["C"]`.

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
  ORD-RES-2, ORD-RES-5, ORD-LSN-1; holes `ordering-0003`, `ordering-0005`.
- **D8: Positions are cell ids; a reference is a cell of the sending vat
  (convention: `ordering-positions`).** ORD-REF-1, ORD-REF-2.
- **D9: Eventual delivery as termination (convention:
  `ordering-termination-check`).** ORD-TERM-1, ORD-DONE-1 to ORD-DONE-3.
- **D10: The history is outside the view (convention:
  `ordering-history-outside-view`).** ORD-HIST-1; every cfg uses `VIEW View`.
- **D11: Promises and answers can be gifts (decided:
  `ordering-answers-as-gifts`; its reading of how an answer is referred to
  in a value is the coordinator's, pending the owner's confirmation).**
  ORD-REF-2, ORD-RES-2, ORD-RES-3, ORD-RECV-3; hole `ordering-0007`.
- **D12: A deferral onto a remote promise listens at once (convention:
  `ordering-defer-listens`).** ORD-LSN-3.
- **D13: A Receiver's gift is not handed off again (convention:
  `ordering-handoff-depth-bound`).** The bound of ORD-RES-3, which keeps the
  state spaces finite.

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
- **Q4 (ORD-PROM-2, ORD-RES-2):** whether the owner wants any of the
  draft's silences pinned (holes `ordering-0003`, `ordering-0005`) rather
  than left open.
- **Q5 (ORD-REF-2, ORD-RES-3):** the owner's confirmation of the reading in
  decision `ordering-answers-as-gifts` (a question is deposited as the
  Gifter's own export, not as a `desc:answer`; hole `ordering-0017`), and
  whether the bound of decision `ordering-handoff-depth-bound` is acceptable
  or should be raised with a larger TLC budget.
