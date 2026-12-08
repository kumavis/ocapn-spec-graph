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

RESULTS

## Files

| File | What |
|---|---|
| `load.ts` | loads the session and peer modules (defaults `../gen/session/index.ts`, `../gen/peer/index.ts`; overridden by `OCAPN_REPLAY_SESSION`, `OCAPN_REPLAY_PEER`) and redirects the peer's import of its session module to `session-shim.ts` |
| `session-shim.ts` | the session module unchanged, except that `openSession` receives the `flush` the harness chooses (the peer Contract has no way to pass it) |
| `sched.ts` | the scheduler: a `World` of peers, one FIFO queue per ordered pair, the three steps, ORD-E2E-1 over what was sent and delivered, exhaustive search (breadth-first and depth-first) and seeded sampling |
| `workloads.ts` | ORD-WL-1's `WL` record transcribed field for field, the four-vat scenario in the same form, and the one mapping from a workload to an engine scenario |
| `model.ts` | the model's side: verdicts read from the unit's cfgs, saved traces read as parameterised actions, TLC runs |
| `tlc/ReplayFinals.tla` | a harness module (`EXTENDS Ordering`) that prints `delivered` in every `Done` state |
| `translate.ts` | translates a model trace into an engine schedule and replays it |
| `schedules.ts` | the hand-built schedules: the two diagrams, REVIEW.md section 5, REPLACEMENT-RUN(-2).md, the sample.log schedules |
| `old-protocol.test.ts` | `node:test`: the old protocol's failure modes with flush on (order kept) and the flush-off control (order lost) |
| `control-pr277.ts` | PR #277's rule itself, against the transcription only (not the product) |
| `job.ts`, `compare.ts` | the comparison: three parts, each printing a table; jobs run in parallel child processes |

## Running

```
npm run replay                     # the tests, then the three tables (default budgets)
npm run replay -- --long           # longer exhaustive searches (30 min per job) and more delivery sets
npm run replay -- --tlc            # also re-check every model verdict with TLC (about 6 min more)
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
