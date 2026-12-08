# Replay: the TypeScript runtime against the TLA+ model of message ordering

Project tooling, like `../conformance/`: not a generated unit, not part of the
spec. It drives the CapTP runtime (the `session` and `peer` units) through the
same schedules as the `ordering` model (`../gen/ordering/Ordering.tla`) and
compares what is delivered. It answers the owner's request for "a diff between
the typescript implementation and the TLA+ implementation", and replays the
failure modes of the old protocol (CapTP PR #277's concurrent-shortening rule)
on the runtime with `flush: true`.

It stands on the Contracts only (`## Contract` of `spec/nodes/session.md` and
`spec/nodes/peer.md`, and the messages, locators and syrup units for carrying
operations). Where it needed something the Contracts do not state, that is
listed under "What the Contracts did not state".

## What one step is

The scheduler holds one peer per model vat (`createPeer`, each with its own
vat), joins every pair of peers by two `accept`ed connections whose links
append to one FIFO queue per ordered pair, and does nothing on its own. A
schedule is a sequence of exactly three kinds of step:

| Harness step | Model action (`Ordering.tla`) | Where it is not one to one |
|---|---|---|
| `app v:m`: the application calls `vat.send(ref, [m], { answer })` for a workload message whose `after` is `<<"start">>` or `<<"sent", m0>>` | `AppSend(v, m)` (ORD-SEND-1 to -4) | The model chooses per send whether the deliver carries a resolve-me (`rm`, ORD-SEND-3); the engine always attaches one to an answer-requesting send, so a model behaviour with `rm = None` has no counterpart (the engine's answer is always listened to, and the fulfil the model never sends is extra traffic). Messages whose `after` is `<<"turn", m0>>` are sent inside the handler's turn on both sides. |
| `recv u>v`: the oldest operation on queue u>v is handed to v's `Connection.receive` | `Receive(u, v)` | The engine's queues also carry `op:gc-exports` / `op:gc-answers`, which the model omits (ORD-OMIT-1): their receipts are steps with no model counterpart. The model's Receiver sends `withdraw-gift` inside the receipt of the give (ORD-RES-5); the peer sends it from a turn it enqueues (PEER-TURN-1), one step later. The engine also fulfils resolvers the model does not have: the resolve-me of every answer-requesting send and of every withdraw. |
| `turn v`: v runs the oldest turn its peer handed to `enqueue` | `Deliver(v)` | A delivery to an application object is observable (the object's handler records it); the engine's other turns (a resolver's fulfilment, a flush answer, a deposit or withdraw, a handoff turn of the peer, the release of messages queued at a flushed promise) are opaque closures. The peer adds turns the model has no item for (the Receiver's withdraw, above). |
| — (the application calls `vat.whenSettled`; used only by the trace translation, as `app v:listen(n)`) | `Listen(v, c)` (ORD-LSN-1) | The model may listen on any remote promise cell at any time; the application can only call `whenSettled` on a reference it holds, so only cells its references end at have a counterpart. The listens of ORD-LSN-3 are the engine's own. |
| — | `Terminating` | nothing |
| setup: objects made and registered under swiss numbers, each presence fetched through the peer's bootstrap object, everything run to quiescence | `Init` (ORD-WL-2, ORD-SES-2) | Session handshakes, the fetches and their answers happen before step 0; the model starts with the presences. |

The model also abstracts what the engine has concretely: positions (the model
uses cell ids and `<<"m", m>>`), descriptors, handoff certificates, gift ids
and signatures (ORD-ABS-1). And the model allows choices the engine, being
deterministic, makes one way: the order of routing and notifying when a
promise resolves (ORD-PROM-2: the engine routes the queued messages first),
holding a queue at a promise resolved to a promise (ORD-PROM-5), notifying a
listener of a pending local promise at once or deferring (ORD-RES-2: the
engine defers), and the resolve-me choices above. So the engine's behaviours
can at best be a subset of the model's; the comparison checks that they are
inside it where it can, and that both sides reach the same verdict.

An engine "state" in the searches below is not a state of the runtime (which
cannot be read or copied) but the class of schedules with the same sequence
of local events at every vat (what it received from whom, its turns, its
application actions); since every vat is deterministic (DET-1, PEER-DET-1),
schedules in one class reach the same state. These counts are larger than
TLC's distinct states and not comparable with them.

## The workloads as scenarios

All twelve workloads of ORD-WL-1 are expressed: `workloads.ts` transcribes the
`WL` record field for field, and one function, `scenarioOf`, maps every
workload the same way: model vat `v` is peer `v`; object `o` with `Home[o] = v`
is an object made by `v`'s vat and registered under swiss number `o`; each
`o` in `Holds[v]` with another home is `v`'s presence of `o`, fetched in
setup; the reference name `Obj(o)` at `v` is `o` or `v`'s presence of it,
`Ans(m)` is the promise `v.send` returned for `m`; a workload message `m` is a
send whose first argument is the string `m`, an application action when its
`after` is `start` or `sent`, and a send from inside the handler that
`m0` is delivered to when its `after` is `<<"turn", m0>>` (sends first, the
result last, ORD-DLV-1); the handler returns `RefCell(v, result)`. Every
object records the first argument of each delivery: the model's `delivered`.
The four-vat scenario of `research/pr277-four-party` (bob@B, c1@C, c2@C, d1@D;
x, y1, y2, y3, then z and w on x's answer) is written in the same form.
None of the twelve needed anything the runtime's surface lacks.

## Results

Measured on 2026-12-08 against the **generated units** (`gen/session` as
collected at 09:33, the same sources later locked with its 247 checks in commit
1acf249, and `gen/peer`), 4 cores shared with
other work. The same runs against the transcriptions gave the same tables
(every verdict, every trace result and every delivery set), and
`node replay/differential.ts 300` found the two runtimes identical operation
for operation, positions included, on all 7 810 schedules it tried (300
seeded random runs of each of the 13 scenarios with flush off and on, and the
ten hand-built schedules): see "Generated units against the transcriptions".

### 1. Verdicts

The model's verdict is read from the unit's configurations: with flush off,
an `\* expect: violation E2EFifo…` in `OrderingProps.<w>.off.witness.cfg`
whose counterexample is saved in `traces/` (order lost), or `E2EFifo` as an
ordinary invariant (order kept); with flush on, `E2EFifo` as an invariant of
`OrderingProps.<w>.on.cfg` (kept). These verdicts were re-checked with TLC
(`node replay/compare.ts --parts=model`: `E2EFifo` as the only invariant,
`VIEW View`, one worker; 17 min): all 24 agree with the configurations, and
the depth of every flush-off counterexample is the node's (8, 8, 13, 15, 16,
11, 12, 14, 12 steps for bounce, bounce3, handoff, chain, handoffp, bouncep,
pingpong, pingpong3, bounceq).

The engine's verdict, default budgets (`npm run replay`): flush off is a
breadth-first search stopped at the first violation (so the schedule is a
shortest one), falling back to a seeded sample after 45 s; flush on is a
depth-first exhaustive search for 75 s, then 25 s of seeded sampling (seed 7).

| workload | flush | model | engine | agree | engine method |
|---|---|---|---|---|---|
| local | off | order kept | order kept | yes | exhaustive, 8685 states, 978 terminal; 22 s |
| local | on | order kept | order kept | yes | exhaustive, 8685 states, 978 terminal; 6 s |
| bounce | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 103 states; 0 s |
| bounce | on | order kept | order kept | yes | exhaustive, 12739 states, 2132 terminal; 12 s |
| bounce3 | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 136 states; 0 s |
| bounce3 | on | order kept | order kept | yes | sampled: 9337 runs (seed 7), after an exhaustive search stopped at 97216 states; 100 s |
| handoff | off | order lost | order lost | yes | sampled (seed 7) after 6192 states breadth-first without a violation; 47 s |
| handoff | on | order kept | order kept | yes | sampled: 3274 runs (seed 7), after an exhaustive search stopped at 37440 states; 100 s |
| chain | off | order lost | order lost | yes | sampled (seed 7) after 6338 states breadth-first without a violation; 45 s |
| chain | on | order kept | order kept | yes | sampled: 3121 runs (seed 7), after an exhaustive search stopped at 37376 states; 100 s |
| handoffp | off | order lost | order lost | yes | sampled (seed 7) after 6018 states breadth-first without a violation; 46 s |
| handoffp | on | order kept | order kept | yes | sampled: 2773 runs (seed 7), after an exhaustive search stopped at 35520 states; 100 s |
| localchain | off | order kept | order kept | yes | exhaustive, 681 states, 78 terminal; 2 s |
| localchain | on | order kept | order kept | yes | exhaustive, 681 states, 78 terminal; 1 s |
| twolisten | off | order kept | order kept | yes | NOT exhaustive: 17451 states breadth-first, then 8549 sampled runs (seed 7); 70 s |
| twolisten | on | order kept | order kept | yes | exhaustive, 32679 states, 3282 terminal; 23 s |
| bouncep | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 1436 states; 4 s |
| bouncep | on | order kept | order kept | yes | sampled: 10042 runs (seed 7), after an exhaustive search stopped at 79552 states; 100 s |
| pingpong | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 2728 states; 7 s |
| pingpong | on | order kept | order kept | yes | sampled: 9134 runs (seed 7), after an exhaustive search stopped at 108160 states; 100 s |
| pingpong3 | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 13188 states; 36 s |
| pingpong3 | on | order kept | order kept | yes | sampled: 7336 runs (seed 7), after an exhaustive search stopped at 103936 states; 100 s |
| bounceq | off | order lost | order lost | yes | exhaustive (breadth-first, stopped at the first violation), 1629 states; 5 s |
| bounceq | on | order kept | order kept | yes | sampled: 9468 runs (seed 7), after an exhaustive search stopped at 95360 states; 100 s |
| four-vat | off | - | order lost | (no model workload) | sampled (seed 7) after 2765 states breadth-first without a violation; 46 s |
| four-vat | on | - | order kept | (no model workload) | sampled: 1717 runs (seed 7), after an exhaustive search stopped at 17216 states; 100 s |

No disagreement. With flush off the engine loses the order in exactly the
nine workloads where the model does (`bounce`, `bounce3`, `handoff`, `chain`,
`handoffp`, `bouncep`, `pingpong`, `pingpong3`, `bounceq`) and keeps it in
`local`, `localchain`, `twolisten`; with flush on it never lost it.

Shortest violating schedules, flush off (engine, breadth-first) beside the
length of the model's shortest counterexample (the node's Bounds table):

| workload | engine steps | model steps | engine schedule |
|---|---|---|---|
| bounce | 8 | 8 | app A:x; app A:z; recv A>B; turn B; recv B>A; turn A; app A:w; turn A |
| bounce3 | 8 | 8 | app A:x; app A:z; recv A>B; turn B; recv B>A; turn A; app A:w; turn A |
| handoff | 14 (shrunk) | 13 | app A:x; recv A>B; turn B; recv B>A; recv B>C; app A:z; turn A; recv A>C; turn A; turn C; app A:w; recv A>C; turn C; turn C |
| chain | 16 (shrunk) | 15 | app A:x; recv A>B; turn B; recv B>C; recv B>A; app A:z; recv B>C; turn A; turn C; recv A>C; turn A; turn C; app A:w; recv A>C; turn C; turn C |
| handoffp | 17 (shrunk) | 16 | app A:x; recv A>B; turn B; recv B>A; turn A; app A:z; recv A>C; recv B>C; turn A; recv B>C; turn C; turn C; turn C; turn C; app A:w; recv A>C; turn C |
| bouncep | 11 | 11 | app A:x; app A:z; recv A>B; turn B; recv B>A; recv B>A; turn A; turn A; app A:w; turn A; turn A |
| pingpong | 13 | 12 | app A:x; app A:z; recv A>B; recv A>B; turn B; recv B>A; turn A; app A:w; recv A>B; recv A>B; turn B; recv A>B; turn B |
| pingpong3 | 15 | 14 | app A:x; recv A>B; turn B; recv B>A; recv B>A; recv B>A; turn A; app A:z; recv A>B; turn A; turn B; recv B>A; turn A; app A:w; turn A |
| bounceq | 12 | 12 | app A:x; app A:z; app A:u; recv A>B; recv A>B; turn B; recv B>A; recv B>A; turn A; turn A; app A:w; turn A |
| four-vat | 24 (shrunk) | - | app A:x; app A:z; app A:w; recv A>B; recv A>B; turn B; recv A>B; recv B>A; turn A; recv A>C; recv B>C; turn C; turn C; recv C>D; recv B>C; turn D; recv D>C; turn C; recv D>C; recv B>C; turn C; turn C; recv B>C; turn C |

The engine's shortest schedules are as long as the model's shortest
counterexamples in `bounce`, `bounce3`, `bouncep` and `bounceq`, and one step
longer in `pingpong` and `pingpong3` (the engine's step counts include the
receipts of operations the model does not have and the turns the model folds
into receipts; the extra step was not attributed further).
`handoff`, `chain`, `handoffp` and the four-vat scenario were found by
sampling and shrunk greedily, not by breadth-first search, so their lengths
are upper bounds.

Longer searches (`npm run replay -- --long`: 1 200 s exhaustive for flush on,
300 s breadth-first for flush off, then 120 s of sampling; 3 jobs at once, on
the generated units). Same verdicts everywhere; what the longer budget
changed is how much is exhaustive:

| workload | flush | engine | method |
|---|---|---|---|
| bounce3 | on | kept | **exhaustive**, 167 394 states, 27 816 terminal (499 s) |
| twolisten | off | kept | **exhaustive**, 32 679 states (83 s) |
| bouncep | on | kept | **exhaustive**, 1 034 774 states, 127 576 terminal (915 s) |
| handoff | on | kept | 318 720 states without a loss, then 13 981 sampled runs |
| chain | on | kept | 431 744 states, then 15 358 sampled runs |
| handoffp | on | kept | 503 040 states, then 13 598 sampled runs |
| pingpong | on | kept | 1 626 944 states, then 47 628 sampled runs |
| pingpong3 | on | kept | 1 765 568 states, then 42 285 sampled runs |
| bounceq | on | kept | 1 459 968 states, then 45 021 sampled runs |
| four-vat | on | kept | 308 544 states, then 7 978 sampled runs |
| handoff, chain, handoffp, four-vat | off | lost | breadth-first found no violation within 6 068 / 25 614 / 26 245 / 22 428 states (the shortest is long); sampling found one |

So with flush on, the order is kept on **every** schedule of `local`, `bounce`,
`bounce3`, `localchain`, `twolisten` and `bouncep` (exhaustive), and on every
schedule tried of the other six and of the four-vat scenario.

### 2. Traces

All 88 saved traces of `gen/ordering/traces/` belong to expressible workloads
(every workload is expressible). Each is read as a sequence of actions whose
parameters are recovered from the difference between consecutive states (the
trace names the action only; `Next` for the two `Listen` steps), translated
step by step (`translate.ts`), replayed, and its deliveries compared with the
deliveries the trace's `history` records.

| result | traces |
|---|---|
| replayed step for step, same deliveries | 31 |
| replayed to the end with stated differences, same deliveries | 45 |
| not translated to the end | 12 |
| deliveries equal (over the steps translated) | 80 of 88 |

**Every expected counterexample to ORD-E2E-1** (the nine `E2EFifo*` witness
traces of the flush-off configurations) **is replayed to its end on the
engine with the same deliveries**: `bounce` and `bounce3` step for step, the
other seven with stated differences of the kinds below. So each reordering the
model shows is one the code really performs, in the same steps.

The stated differences, by kind (occurrences, and in how many traces;
"queue" and "turn count" differences are recorded once per queue or vat per
trace, at the first step where they appear, and are mostly consequences of the
kinds above them):

| difference | occurrences | traces | what it is |
|---|---|---|---|
| the model chose no resolve-me for an answer-requesting deliver or a withdraw; the engine sent one | 42 | 34 | ORD-SEND-3 / ORD-RES-5 option; the engine always attaches one |
| receipt of `op:gc-exports` / `op:gc-answers` | 13 | 12 | traffic the model omits (ORD-OMIT-1) |
| a turn of the Receiver run early to send `withdraw-gift` | 10 | 10 | the model sends it in the receipt of the give (ORD-RES-5), the peer from a turn |
| another turn run early (a fulfil the model sent in a receipt or earlier turn: 6; a `z` the model routed at once and the engine released from a flushed promise in a turn: 1) | 7 | 7 | step granularity |
| receipt of an operation the model's channel does not hold (one `op:flush`, one flush confirmation, one fulfil) | 3 | 1 | the engine took a notification the model's trace deferred |
| an extra engine turn that delivers nothing, before a delivery | 1 | 1 | as above |
| queue contents differ after a step (the engine's queue, gc left out, against the model's channel) | 71 | 47 | consequences: extra fulfils for the engine's resolvers, the withdraw one step later, the order of routing and notifying |
| turn counts differ after a step | 19 | 18 | the peer's handoff turn; the resolver turns of extra resolvers |

The twelve traces not translated to the end, with the first model step that
has no counterpart:

| trace | first step without a counterpart | why |
|---|---|---|
| `bounce.off.witness.BounceNoWBeforeZ`, `NoBounceAfterShorten` | 6, `Receive(B, A)` of the fulfil | the model's bob turn notified A before routing the queued `z` (ORD-PROM-2 allows either order); the engine queues `z` before the fulfil |
| `bounce3.off.witness.NoMiddleOvertaken` | 9, `Receive(B, A)` of the fulfil | the same choice, with `w` |
| `handoff.off.witness.HandoffNoWBeforeZ` | 6, `Receive(B, C)` of the deposit | the model's B sent the deposit before forwarding the queued `z` (ORD-PROM-2 again: the notification by handoff comes first); the engine forwards `z` first |
| `chain.off.witness.ChainNoWBeforeZ`, `handoffp.off.witness.HandoffPNoWBeforeZ` | 7, `Receive(B, C)` of the deposit | the same |
| `localchain.off.witness.NoImportOfPending`, `localchain.off.witness.NoShortening`, `twolisten.off.witness.NoShortening` | 4 / 5 / 6, `Receive(B, A)` of the fulfil | the model's B told A of its pending local promise at once (ORD-RES-2's `import-promise` option); the engine defers until `y` is delivered |
| `bouncep.off.witness.NoOwnPromiseExport` | 6, `Receive(A, B)` of the fulfil | the same option, at A for `y3`'s answer |
| `handoffp.off.witness.NoPromiseGift` | 6, `Receive(C, B)` of the fulfil | the same option, at C for `y2`'s answer |
| `handoff.off.witness.NoReceiverListen` | 5, `Listen(A, q_g)` | the model's Receiver listens on its gift question by choice; no application reference designates that cell, and the engine (having sent a resolve-me with the withdraw) does not listen there |

In all twelve the model took a "may" the deterministic engine does not take;
none is a case where the engine does something the model forbids. Several of
these traces are witnesses of exactly such options (ORD-SCN-15's
`NoNotifyFirstStep`, ORD-SCN-11's `NoImportOfPending`, ORD-SCN-20's
`NoReceiverListen`), so their failure to translate is expected.
`NoNotifyFirstStep` itself translates (its last step is the notifying step,
and the engine's order then shows up only as a queue difference).

### 3. Delivery sets

The model's set: `replay/tlc/ReplayFinals.tla` prints `delivered` in every
`Done` state (TLC, `VIEW View`, every reachable state). The engine's: every
terminal state of the exhaustive search, continuing past violations.

| workload | flush | model | engine | relation |
|---|---|---|---|---|
| local | off | 1 | 1 (8 685 states) | equal |
| local | on | 1 | 1 (8 685 states) | equal |
| bounce | off | 2 | 2 (830 states) | equal |
| bounce | on | 1 | 1 (12 739 states) | equal |
| localchain | off | 1 | 1 (681 states) | equal |
| localchain | on | 1 | 1 (681 states) | equal |

With `--long` (generated units) the sets were also obtained, and are equal,
for `bounce3` (flush off: 5 orders on each side; on: 1), `twolisten` (1 and
1), `pingpong` with flush off (2) and `bouncep` (off: 2; on: 1, after an
exhaustive search of 1 034 774 engine states). `pingpong` with flush on did
not finish on the engine side (1 624 320 states in 1 200 s; the model has 1
order).

| workload | flush | model | engine | relation |
|---|---|---|---|---|
| bounce3 | off | 5 | 5 | equal |
| bounce3 | on | 1 | 1 | equal |
| twolisten | off | 1 | 1 | equal |
| twolisten | on | 1 | 1 | equal |
| pingpong | off | 2 | 2 | equal |
| pingpong | on | 1 | unfinished | - |
| bouncep | off | 2 | 2 | equal |
| bouncep | on | 1 | 1 | equal |

The sets agree wherever both were obtained: 13 of 14 (workload, flush) pairs,
in 7 workloads. Most have one element (the order is never lost and the
deliveries to other objects are fixed); the informative ones are flush off:
`bounce` (both sides reach exactly {a: z,w} and {a: w,z}), `bounce3` (five
orders of z, w, w2 at a), `pingpong` and `bouncep` (two each). This is
equality of the reachable final delivery orders, the strongest statement
here, for those seven small workloads only.

### 4. The old protocol's failure modes (`old-protocol.test.ts`, 12 tests, all pass)

On the generated units with `flush: true` on every session, the object receives
`z` before `w` in: the two diagram scenarios (rows of
`object-on-holders-own-vat.json`, two vats, and `object-on-third-peer.json`,
three vats); the 22 rows of REVIEW.md section 5 (the four-vat schedule on
which PR #277's rule delivers `w` first); the 20 rows of REPLACEMENT-RUN.md and
the 22 of REPLACEMENT-RUN-2.md; and the first violating schedules of PR #277's
rule that `research/ts-flush-replay/sample.log` records for `pingpong3` and the
four-vat scenario (replayed leniently: under the project's rule the queues
differ from the first flush on, so steps that are not enabled are skipped and
the run is finished to quiescence; the notes say which). The converse
control: with flush off the diagram rows lose the order (`w` reaches `a` and
`carol` first), and seeded sampling finds a loss in `pingpong3` and in the
four-vat scenario.

`node replay/control-pr277.ts` (transcription only, **not the product**):
under PR #277's rule REVIEW.md section 5 delivers `w, z` at c2, and the two
sample.log schedules replay strictly (every step enabled, the behaviour the
log recorded) and deliver `w, z` at a2 and c2; under the project's rule in the
same transcription all three keep the order.

### Generated units against the transcriptions

`node replay/differential.ts [runs]` runs every scenario's seeded random
schedules and the hand-built ones on both runtimes, in separate processes, and
compares, step by step, the operations each step put on the queues and the
deliveries it made. With 300 runs per scenario and value of flush: 7 810
schedules, all identical, positions included. No schedule behaves differently.

### Run time

`npm run replay` on the generated units: 6 min 23 s wall clock (20.5 min of CPU over 4 jobs at once) (tests about 5 s; the
verdicts take most of it).

## What is and is not established

- **A finite set of scenarios.** Twelve workloads and one four-vat scenario,
  each with two to four vats and three to six messages: the model's bounds,
  not more.
- **Exhaustive where it finished, sampled elsewhere.** With flush on, the
  engine's search is exhaustive for `local`, `bounce`, `localchain`,
  `twolisten` (default budget) and also `bounce3` and `bouncep` (`--long`).
  Elsewhere the "order kept" verdicts with flush on are from seeded samples
  (thousands of complete runs each) after partial exhaustive searches: no
  loss found, not a proof. The flush-off losses are each shown by a concrete
  schedule.
- **The verdicts agree everywhere.** With flush off the code loses the order
  exactly where the model does; with flush on it was never seen to.
- **The model's counterexamples are the code's.** All nine expected
  counterexamples replay on the code with the same deliveries.
- **Inclusion, partly.** Every trace step the engine could follow led to the
  same deliveries; the steps it could not follow are all model options the
  engine does not take. Delivery sets were compared, and are equal, for seven workloads (three in the default run).
- **No counterpart.** The model's choices of ORD-PROM-2, ORD-PROM-5, ORD-RES-2
  and the resolve-me options are each taken one way by the engine, so the
  traces that exercise the other way cannot be replayed, and nothing here
  says how a runtime that took them would behave. The engine's
  garbage-collection operations, its extra resolvers and the peer's handoff
  turns have no model counterpart; they are received or run as extra steps
  and never changed a delivery. Session setup, aborts, broken promises,
  `op:get`/`op:index`/`op:untag` and references in message arguments other
  than resolution values are outside both.
- **The generated session unit** was measured as collected (09:33); its
  sources did not change when it was locked afterwards with its checks.

## What the Contracts did not state

- **Enabling flush through a peer** (closed later on 2026-12-08). When the
  tables above were measured the peer Contract had no option for `flush`,
  and the harness reached the session Contract's option by intercepting the
  peer's import of its session module (`load.ts`, `session-shim.ts`). The
  peer node now has `flush` on `createPeer` (PEER-CONN-6), and the harness
  passes it to the generated peer; the shim acts only for the transcription
  of the peer, which has no such option. The whole of `npm run replay` was
  re-run that way against the peer's second generation as locked (380 s):
  12 tests pass, 24 of 24 verdicts agree, the 88 traces give 31, 45 and 12
  as above, and the six delivery sets are equal.
- **Joining two peers** (changed later on 2026-12-08). An accepted
  connection's session now sends its `op:start-session` second (PEER-CONN-2),
  so two generated peers cannot be joined by two accepted connections. For
  the generated peer, one side of each pair dials: it enlivens an object the
  other registers for that only, in setup, before step 0. The whole of
  `npm run replay` was re-run on the session's fourth and the peer's third
  generation (387 s): the same results.
- **Answers after a flush** (added later on 2026-12-08). `answers.test.ts`
  pins what hole `session-0026` records: with flushing on, the asker's
  answer is still pending at quiescence in `pingpong`, `pingpong3` and the
  four-vat scenario, and settles once the application calls `whenSettled`.
  `npm run replay` now runs 18 tests. Re-run on the session's corrected
  fourth and the peer's fourth generation: 18 pass, and the comparison
  gives the same results as above.
- **What a turn is.** Turns are opaque closures; neither Contract says how
  many turns a receipt or a turn enqueues, or which is which. The trace
  translation can identify only turns that deliver to an application object.
- **Which choices the engine makes** where the model leaves options: whether
  an answer-requesting `send` carries a resolve-me, the order of routing and
  notifying on resolution, deferring the notification of a pending local
  promise, whether the Receiver listens. Measured here, not stated.
- **When garbage-collection operations are sent** (they appear after
  resolutions); the Contract states only the resources bound.
- **That operations may be carried as decoded objects.** The harness carries
  each through `encodeOp` / `decodeOp`, as a transport does, which the
  Contract (an `Op` deep-equal to a decoded one) allows.

## Files

| File | What |
|---|---|
| `load.ts` | loads the session and peer modules (defaults `../gen/session/index.ts`, `../gen/peer/index.ts`; overridden by `OCAPN_REPLAY_SESSION`, `OCAPN_REPLAY_PEER`) and redirects the peer's import of its session module to `session-shim.ts` |
| `session-shim.ts` | the session module unchanged, except that for a peer without the `flush` option (the transcription) `openSession` receives the `flush` the harness chooses |
| `sched.ts` | the scheduler: a `World` of peers, one FIFO queue per ordered pair, the three steps, ORD-E2E-1 over what was sent and delivered, exhaustive search (breadth-first and depth-first) and seeded sampling |
| `workloads.ts` | ORD-WL-1's `WL` record transcribed field for field, the four-vat scenario in the same form, and the one mapping from a workload to an engine scenario |
| `model.ts` | the model's side: verdicts read from the unit's cfgs, saved traces read as parameterised actions, TLC runs |
| `tlc/ReplayFinals.tla` | a harness module (`EXTENDS Ordering`) that prints `delivered` in every `Done` state |
| `translate.ts` | translates a model trace into an engine schedule and replays it |
| `schedules.ts` | the hand-built schedules: the two diagrams, REVIEW.md section 5, REPLACEMENT-RUN(-2).md, the sample.log schedules |
| `old-protocol.test.ts` | `node:test`: the old protocol's failure modes with flush on (order kept) and the flush-off control (order lost) |
| `control-pr277.ts` | PR #277's rule itself, against the transcription only (not the product) |
| `job.ts`, `compare.ts` | the comparison: three parts, each printing a table; jobs run in parallel child processes |
| `differential.ts` | the generated units against the transcriptions: every schedule run on both, the first operation that differs |

## Running

```
npm run replay                     # the tests, then the three tables (default budgets)
npm run replay -- --long[=S]       # longer searches (S s exhaustive per job, default 1200) and more delivery sets
npm run replay -- --tlc            # also re-check every model verdict with TLC in the verdict table (about 17 min more)
node replay/compare.ts --parts=model   # TLC's verdicts alone, beside the unit's cfgs
node replay/differential.ts 300    # generated units against the transcriptions, schedule by schedule
npm run replay -- --parts=traces   # one part (verdicts, traces, sets); --only=bounce,pingpong; --jobs=N
node replay/control-pr277.ts       # the PR #277 control, against the transcription (not the product)

# against the transcriptions (research/ts-flush-replay) instead of the generated units:
OCAPN_REPLAY_SESSION=research/ts-flush-replay/ref.ts OCAPN_REPLAY_PEER=research/ts-flush-replay/peer-ref.ts npm run replay
```

`compare.ts` writes every detail (each schedule found, each trace's first step
without a counterpart and every stated difference, each final delivery order)
to `replay/out/details.txt` (`details-long.txt` with `--long`); `out/` is not
committed. TLC is the jar at `/tmp/specgraph-tla-tools-cache/.tools/` (override
with `OCAPN_REPLAY_TLA_JAR`); without it the delivery-set part reports the model
side as unavailable.
