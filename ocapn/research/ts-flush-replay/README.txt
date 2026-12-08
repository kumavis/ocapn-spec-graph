Flush revision of the session node: transcription, scheduler and runs (scratch; not project files).

ref.ts        session transcription (ref2.ts + SES-FL-1..6); createVat({..., __mode: 'pr277'}) switches the
              Holder/Shortener to PR #277's concurrent rule (control only).
peer-ref.ts   peer transcription on ref.ts; createPeer options sessionExtra / vatExtra, acceptWith(link, extra).
sched.ts      World: several vats (peers), one FIFO queue per ordered pair, steps recv/turn/app;
              build/replay(scenario, opts, steps); explore() = DFS over all interleavings, states identified
              by each vat's local event sequence; e2eViolation() = ORD-E2E-1 over sent/delivered.
scenarios.ts  bounce, handoff, pingpong, pingpong3, bounceq (ORD-WL-1) and fourVat (pr277-four-party).
scripts.ts    row-by-row replays: diagrams (a), REPLACEMENT-RUN(-2) (b), REVIEW.md section 5 (c). `--trace` prints wire.
t1.ts         node t1.ts <workload> on|off [pr]  -> exhaustive exploration.
sample.ts     node sample.ts <workload> on|off [pr] <runs> <seed> -> seeded random complete interleavings.
extract2.ts   node extract2.ts <node.md> ./ref.ts -> runs every vector table of the node.
server.ts/run.ts  conformance run (SESSION_FLUSH=1 enables flush on every session).
Logs: explore.log, sample.log, conformance.log, conformance-flush.log.
