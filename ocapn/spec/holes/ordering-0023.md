---
id: ordering-0023
kind: hole
about: [ORD-WL-1, ordering]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: []
---
# Orderings the nine workloads cannot exhibit

The generation-2 review lists orderings no workload exhibits, so a model
fault confined to them passes every check: an answer-requesting message
sent on a promise (a forwarded `deliver` with an answer and a resolve-me);
a reference under test that is an imported promise rather than the sender's
own question; a gift handed on a second time; two senders on one target;
Scenario C (four vats); `break` and `op:abort`.

## Resolution

Applied in the `op:flush` revision (2026-11-27), the coordinator's ruling O7.
The first ordering is now exhibited: rule ORD-REF-6 (a host forwards an
answer-requesting message to a remote reference with a question of its own,
and resolves its answer cell to it; decision
`ordering-forward-answer-requests`), the `[msg, ans]` queue entries of
ORD-REF-3 and ORD-PROM-1, ORD-SEND-3's case of a vat's own pending promise,
and workload `bounceq` (`z` asks for an answer on `x`'s answer, then `u` and
`w` are sent on `z`'s answer). It is witnessed by ORD-SCN-30 and ORD-SCN-31.
ORD-E2E-1 is violated there with `Flush = FALSE` (12 steps) and holds with
`Flush = TRUE` (11 559 and 26 115 distinct states).

Ruling on the rest: not exhibited in this generation, and recorded as limits
of the checks in the node's Open question Q5. These are a reference under
test that is an imported promise, a gift handed on a second time, two
senders on one target, Scenario C (Q2), `break` and `op:abort` (Q3), and a
promise cycle (Q8).
