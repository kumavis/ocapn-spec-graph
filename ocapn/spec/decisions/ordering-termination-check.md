---
id: ordering-termination-check
kind: decision
status: convention
affects: [ORD-TERM-1, ORD-DONE-1, ORD-DONE-2, ORD-DONE-3]
sources: []
---
# Eventual delivery is checked as termination with safety properties, and `Spec` has no fairness

## Decision

The node defines `Done` (every workload message sent, every session and
every run queue empty) and the action `Terminating`, which is `Done /\
UNCHANGED vars` (ORD-TERM-1). Instead of a liveness property it checks:

- ORD-DONE-2: every reachable state has a successor under `Next` (TLC
  deadlock checking on, `CHECK_DEADLOCK TRUE`, in at least one cfg per
  workload and value of `Flush`);
- ORD-DONE-1: in every `Done` state every workload message has been
  delivered;
- ORD-DONE-3: in every `Done` state no listener is pending and every
  resolver's cell has resolved;
- ORD-TERM-2: `Terminating` is enabled only in `Done` states.

`Spec` is `Init /\ [][Next]_vars`, with no fairness, and no property is a
liveness property.

Every workload's state graph is finite, and apart from `Terminating`'s
stuttering it is acyclic: every other step sends, receives or delivers
something, or sets a `listened` flag. So every behaviour reaches a state in
which only `Terminating` is enabled; by ORD-DONE-2 and ORD-TERM-2 that state
is `Done`, and by ORD-DONE-1 and ORD-DONE-3 every sent message has then been
delivered and every listener notified. On these finite acyclic graphs the
safety checks imply the liveness statement "every sent message is eventually
delivered" for every complete behaviour, without fairness.

Reason. TLC checks safety properties much faster than liveness properties,
and every cfg uses a `VIEW` that leaves out `history` (decision
`ordering-history-outside-view`), with which TLC's liveness checking is not
sound. The equivalence rests on every workload's graph being finite and
acyclic apart from `Terminating`.

## Alternatives

- **Weak fairness on every action, with `PROPERTY <>(Done)` or `m sent ~> m
  delivered`**: `Spec` gains fairness conjuncts and ORD-DONE-1 and
  ORD-DONE-2 become one temporal property. The same conclusion on these
  graphs; slower to check, and not usable soundly under the history
  `VIEW`.
