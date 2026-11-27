---
id: ordering-0023
kind: hole
about: [ORD-WL-1, ordering]
found-by: adversary-checks
class: check-gap
status: open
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

Proposed, not applied in this revision. The first is cheap in states: a
`bounce` variant (`z` asks for an answer, resolved to `a`; A then sends
`u` on `z`'s answer) has 11 013 distinct states, 15 401 with ORD-PROM-5,
all guarantees holding, ORD-E2E-1 violated in 8 steps (scratch prototype).
It is not adopted now because it needs (a) a rule the node does not have,
how a host routes an answer-requesting message that reaches a promise
(queue it with its answer; forward it with a question of its own and
resolve its answer to that question; or hold it, ORD-PROM-5), touching
ORD-REF-3, ORD-RECV-1 and ORD-SEND-3, and (b) a new name in the Contract's
`Workload` constant, which closes the selective path. It belongs with the
next change of the Contract (the ordering fix). The others need more vats
or messages (Scenario C: more than 3.9 million states, Q2), or mechanisms
ORD-OMIT-1 leaves out (Q3); they stay in the node's Open questions (Q5).
