---
id: ordering-0009
kind: hole
about: [ORD-GIFT-2, ORD-GIFT-3]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen1-witnesses/Adv.tla, research/reviews/ordering-gen1-witnesses/Adv.h-wait.cfg, research/reviews/ordering-gen1-witnesses/Adv.c-wait.cfg]
---
# Nothing checked that the Exporter answers a withdraw only after the deposit

Found by the model adversary of generation 1. ORD-GIFT-2 (CapTP:400-401,
1089-1091) makes the withdraw answer resolve only once the deposit of the same
gift has been processed, but no property checked it: a model whose withdraw
turn resolved the answer at once passed every check. The reviewer's
`WithdrawWaits` (Adv.tla) states the missing property and holds on the
generation-1 model in `handoff` and `chain`.

## Resolution

New guarantee ORD-GIFT-3 (checked only, over `cells` and `deposits`): every
resolved withdraw answer `<<"ans", w, u, g>>` has a deposit of `g` in
`deposits[w]`; an ordinary passing check in every workload with a handoff
(`handoff`, `chain`, `handoffp`). Promoted: ORD-GIFT-3 (from
`WithdrawWaits`). Vector V4 cites it.
