---
id: session-0005
kind: hole
about: [SES-HOOK-1, SES-HOOK-2, SES-HOOK-3, SES-EXP-3, SES-VAL-3, SES-ERR-4, SES-FL-3]
found-by: differential
class: check-gap
status: resolved
evidence: []
---
# Two checks of the second generation fail on the third generation's code while citing only unchanged requirements

`compare session` (third generation against the second, at 7598e7e) reports
two findings in part B, the old checks run on the new code: the random
scenarios "with declining hooks" and "with answering hooks" of the second
generation's `property.test.ts` fail, and their names cite only SES-HOOK-1,
SES-HOOK-2, SES-HOOK-3, SES-EXP-3 and SES-VAL-3, none of which changed.

## Resolution

Dismissed: the failures come from a requirement that did change. The
coordinator ran the second generation's `property.test.ts` on the third
generation's code. In each of its four tests the first divergence between
the code and that generation's model is the same: a peer's `op:flush`, which
the random scenarios send among their faulty operations, ends the session
with `UNSUPPORTED_FLUSH` in the old model and with `FLUSH_NOT_RESOLVER` in
the new code (seeds 59, 1309, 2025 and 5013). The second generation aborted
on every received `op:flush` (SES-ERR-4 as it was); the node now answers one
and aborts only a malformed one (SES-FL-3, SES-ERR-2). The two tests the
tool calls expected failures diverge at the same point. The tests' names do
not cite SES-ERR-4 because their scenarios exercise every kind of operation.

What this leaves unshown: each of these tests stops at its first divergence,
so the old checks say nothing about the new code's hook behaviour after a
flush. The third generation's own property checks compare the code with a
new model over scenarios with declining and with answering hooks, and pass.

The rest of the comparison is clean: 2,000 comparison cases, 881 the same
and 1,119 differing where the node changed, none unexplained; 30 of the new
checks fail on the old code, all on changed requirements. The benchmark of
a chain of answers takes 2.4 times the CPU time of the second generation at
n = 8,000 (36 ms against 15 ms); the scaling check passes.
