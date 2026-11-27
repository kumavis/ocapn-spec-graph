---
id: shared-0005
kind: hole
about: [SYRUP-LIM-3, SYRUP-STREAM-6, MSG-FRAME-7, NQ-1]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-STREAM-6.memory-follows-pending.test.ts, spec/holes/evidence/syrup/SYRUP-LIM-3.default-limit-no-preallocation.test.ts, spec/holes/evidence/syrup/SYRUP-STREAM-6.failed-decoder-memory.test.ts]
---
# Allocation and memory rules can be tested only heuristically

These requirements bound memory, but the contracts give no way to observe it:
- SYRUP-LIM-3 ("payload buffers are never allocated ahead of the bytes
  arriving");
- SYRUP-STREAM-6 ("buffered memory is O(`pending`)");
- MSG-FRAME-7 (the same, and no allocation from the declared length).

The messages pending list says MSG-FRAME-7 "is only testable heuristically".
The syrup pilot's killing tests show the only method available: enable
`--expose-gc` at run time, take `process.memoryUsage().arrayBuffers` after
settling GC, keep many decoders alive, and compare against a generous
threshold. Two examples:
- 12 decoders with `pending` 1 must hold < 96 MiB;
- 72 decoders with `pending` 9 must hold < 128 MiB.

Without a stated method, every checker invents its own, and generation-2's
checker used none, so syrup-0013 and syrup-0016 survived.

## Resolution

State one measurement convention, in `non-quadratic.md` or a new constraint,
that every memory requirement refers to: "measured as retained `ArrayBuffer`
bytes after forced GC, across k ≥ 10 live instances, against c × the bound,
with c = 8". Restate SYRUP-LIM-3, SYRUP-STREAM-6 and MSG-FRAME-7 in those
terms. The check is the syrup pilot tests, adopted as written, plus a
frame-decoder twin of each.

## Applied in syrup

The syrup Contract's Resources prose states the measurement convention (retained `ArrayBuffer` growth after forced GC via `--expose-gc` / `vm.runInNewContext('gc')`, ≥ 10 live instances, threshold ≥ 8 × the bound and no higher than the faulty retention). Cases: table R (R1, R2, R3) for SYRUP-STREAM-6 and SYRUP-LIM-3. Left open for the messages frame decoder.

## Applied in messages

MSG-FRAME-7 cites the syrup contract's measurement convention, and table R gives the frame-decoder twins: R1 (10 decoders with `pending` 10 after the header `268435456:`, < 64 MiB; a decoder that allocates from the declared length retains 2.5 GiB) and R2 (10 failed decoders after a 16 MiB faulty frame, < 16 MiB; one that keeps its buffer retains 160 MiB). Resolved.
