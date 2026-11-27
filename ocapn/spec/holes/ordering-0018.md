---
id: ordering-0018
kind: hole
about: [ORD-PROM-2, ORD-SCN-15]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen2-witnesses/Adv.tla, research/reviews/ordering-gen2-witnesses/MUTANT-SUMMARY.txt]
---
# ORD-SCN-15's state witnesses do not pin the two orders of ORD-PROM-2

Found by the model adversary of generation 2 (mutants M07, M08): a model
that always notifies before routing the queue, or always routes first,
passes the whole suite, with the same reachable states as the full model in
every workload. In `bounce` either prefix of `chan[<<"B", "A">>]` that
ORD-SCN-15 asked for is also reached under the other order, through later
receipts, so no state invariant can tell the orders apart. This refutes the
resolution of hole `ordering-0014`, which claimed ORD-SCN-15 witnessed
each order. The reviewer also showed that allowing every interleaving of the
routings and the notifications gives the same distinct-state counts in all
nine workloads.

## Resolution

ORD-SCN-15 rewritten as two step witnesses (the reviewer's
`NoNotifyFirstStep` and `NoRouteFirstStep`, promoted): action properties
`[][~(R /\ F = "fulfill")]_vars` and `[][~(R /\ F = "deliver")]_vars`
over one step that resolves `ans_x` with a non-empty queue and a listener,
each expected to be violated. ORD-PROM-2 now takes the weakest reading,
any interleaving (routings in queue order, notifications in any order),
and says that the two whole orders reach the same states in these
workloads (re-measured in a scratch prototype: identical counts in all
nine, and each forced order loses exactly one of the new witnesses while
keeping 143 states in `bounce`). Its sentence claiming each order was
witnessed is corrected; hole `ordering-0014` carries a correction note.
Promoted: ORD-SCN-15.
