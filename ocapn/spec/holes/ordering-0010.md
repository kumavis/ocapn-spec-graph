---
id: ordering-0010
kind: hole
about: [ORD-WL-1, ORD-RES-2, ORD-PROM-1, ORD-PROM-2, ORD-REF-3, ORD-SCN-3, ORD-SCN-4]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen1-witnesses/Adv.tla, research/reviews/ordering-gen1-witnesses/Adv.local-race.cfg, research/reviews/ordering-gen1-witnesses/Adv.local-short.cfg, research/reviews/ordering-gen1-witnesses/Adv.h-dep.cfg, research/reviews/ordering-gen1-witnesses/Adv.h-wd.cfg]
---
# Rule branches no workload reached; ORD-SCN-3 named the wrong variant

Found by the model adversary of generation 1 (branch coverage). No workload
reached: ORD-RES-2's "pending" case; ORD-RES-2's second sentence (a presence
of an imported promise handed off by ORD-RES-3 or returned by ORD-RES-4);
several listeners notified at once (ORD-PROM-2); routing through a resolved
promise to a pending one (ORD-REF-3). ORD-SCN-3 (`chain`) is op-flush §2.1
variant A2 (the gift is a settled object), not A1 (the gift is a promise, the
slides' `deposit-gift(p2)`). The reviewer also had non-vacuity witnesses
not in the node: in `local`, `w` sent on the shortened path while `z` is
undelivered (`LocalRace`) and delivered there (`LocalShortDelivered`);
in `handoff`, both Exporter orders (`DepositFirst`, `WithdrawFirst`).

## Resolution

New workloads in ORD-WL-1, measured with TLC on a model of the revised rules
(`VIEW View`, one worker; node, Bounds): `handoffp` (variant A1; 105 729
distinct states, 30 s, ORD-E2E-1 violated, ORD-SCN-9), `localchain`
(pending local promise; 423, E2E holds, ORD-SCN-11), `bounce3` (three
messages; 364, E2E violated, ORD-SCN-10), `twolisten` (two listeners on
one promise; 6 547, E2E holds, ORD-SCN-12), `bouncep` (a promise of the
listener's own vat returned by ORD-RES-4; 9 548, E2E violated, ORD-SCN-16).
ORD-SCN-3 now says variant A2. Promoted: ORD-SCN-13 (`LocalRace`,
`LocalShortDelivered`), ORD-SCN-14 (`DepositFirst`, `WithdrawFirst`).
The `handoffp` count differs from the reviewer's 84 992 because of ORD-LSN-3
(hole `ordering-0011`) and answers as gifts (hole `ordering-0007`).
