---
id: messages-0015
kind: hole
about: [MSG-FRAME-7, MSG-FRAME-9, NQ-1]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/messages/mutation-2026-12-06/kill-MSG-FRAME-7-MSG-FRAME-9-onop-throw-backlog-linear.test.ts]
---
# No check times push while frames stay undelivered because onOp throws

Four mutants of the frame decoder's buffer handling survive the full
mutation run of 2026-12-06: `cond-606f2a10` and `cmp-48877adf`
(`frame.ts:114`, the condition for reallocating the backlog forced true or
inverted), `num-78db75a2` (`frame.ts:115`, the backlog grown to exactly the
live bytes instead of twice them) and `cond-f60d4330` (`frame.ts:229`, the
compaction after an `onOp` exception done every time). With each, when many
complete frames are left undelivered by an `onOp` that throws, every `push`
or every `onOp` exception copies the whole undelivered rest, so the total
time of the pushes is quadratic in the bytes pushed. MSG-FRAME-7 bounds that
time by O(|S| + number of calls). The checks measure memory on this path, not
time.

The killing test pushes one chunk of n frames of about 1,000 bytes each to a
decoder whose `onOp` always throws, then n − 1 chunks of one byte, and
asserts that every `push` rethrows the `onOp` exception, that `onOp` was
called n times, and that `pending` ends at n − 1. It measures CPU time for
n = 200 and for 8n (a warm-up, the minimum of 5 interleaved runs, a failing
comparison repeated) and asserts that the ratio is under 24. Measured by the
adversary: 36 to 77 on the four mutants, 8 to 9 on the locked unit.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/messages/check/adv-MSG-FRAME-7-MSG-FRAME-9-onop-throw-backlog-linear.test.ts`,
test "MSG-FRAME-6, MSG-FRAME-7, MSG-FRAME-9, NQ-1: onOp throwing on every call, then one-byte pushes: push time linear in |S|", and locked with the unit (464 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
a stated property at the node's next revision.
