---
id: ordering-0011
kind: hole
about: [ORD-RES-2, ORD-LSN-2, ORD-LSN-3, ORD-DONE-2, ORD-DONE-3]
found-by: adversary-checks
class: contradiction
status: resolved
evidence: [research/reviews/ordering-gen1-witnesses/Adv.tla, research/reviews/ordering-gen1-witnesses/Adv.la-chain.cfg]
---
# A deferred listener on a remote promise the vat never listened on is never notified

Found by the model adversary of generation 1. ORD-RES-2's defer adds a
listener to a remote promise's `ls`; if the vat has not listened on it (in
`chain`, `y` sent with `rm = None` and no `Listen`), nothing ever
resolves it, and the model reaches `Done` with the listener registered and
A's question unresolved. Every check passed. This contradicts CapTP:690-692
("a mechanism MUST be setup to fulfill … the provided resolver when a
resolution is available"). Also: `Listen` may stay enabled in `Done`
states, so `Done` is not a final state.

## Resolution

New rule ORD-LSN-3: registering a listener on an unlistened remote promise
(defer, or ORD-LSN-2) listens on it in the same step (decision
`ordering-defer-listens`, which says why this formulation). New guarantee
ORD-DONE-3 (no pending listener, every resolver's promise resolved, in every
`Done` state; promoted from the reviewer's `ListenersAnswered`); without
ORD-LSN-3 it is violated in `chain` and `handoffp`, with it it holds in
every workload. The Contract now says `Done` is quiescence, not finality,
and ORD-DONE-2 says why every behaviour still ends in `Done`. Vectors V6,
N3.
