---
id: ordering-0022
kind: hole
about: [ORD-PROM-1, ORD-PROM-5, ORD-REF-3, ORD-RES-6, ORD-DLV-2]
found-by: adversary-checks
class: upstream-gap
status: open
evidence: [research/reviews/ordering-gen2-witnesses/MUTANT-SUMMARY.txt]
---
# Are messages queued on a promise forwarded when it resolves to another promise?

CapTP:636-637 says messages sent to an answer promise "MUST be delivered to
the object when the promise resolves". When the promise resolves to another
unresolved promise (a question to a third vat, a presence of a promise, a
pending local promise), the draft does not say whether the host forwards
its queue onto that promise at once (pipelining it on) or keeps it until
the chain reaches an object. Generation 2 forwarded at once only. Endo
(packages/ocapn/src at 04974c80) keeps it: `client/ocapn.js` around line
747 awaits `Promise.resolve(to)` before invoking, `client/ref-kit.js`
around 430 settles a local answer only to a non-promise, and around 782
notifies resolvers only on settlement. Readings: (1) forward at once; (2)
hold until settled; (3) either. The behaviour that tells them apart: in
`chain`, with `z` queued on B's answer for `x`, under (1) B sends `z` to C
addressed to the answer of `y`; under (2) B sends `z` only after C fulfills
B's question, addressed to carol's export.

This matters most for the coming ordering fix: a fix whose argument relies
on the host forwarding (or not forwarding) its queue at the resolution must
hold under both.

## Resolution

Applied the working default, reading (3) (decision
`ordering-silence-is-nondeterminism`): new rule ORD-PROM-5 (the step may
hold: the promise stays pending and registers a resolver of its own on the
promise it resolved to) and ORD-RES-6 (such a resolver is notified by a run
queue item, without a wire message); ORD-PROM-1 and ORD-DLV-2 adjusted;
witness ORD-SCN-21 and vector V9 show both options in `chain`. Checked in a
scratch prototype: every guarantee still holds in all nine workloads, no
deadlock, the ORD-E2E-1 verdict and the length of its shortest
counterexample are unchanged in every workload, and the shortest
counterexamples TLC prints for `chain`, `bouncep` and `handoffp` are
identical with and without the option. States grow in `chain` (19 995 to
22 204), `handoffp` (105 729 to 176 355), `localchain`, `twolisten` and
`bouncep`; the largest run takes 38 s with one worker. Left open for the
owner, who may pin one reading (Open question Q4).

With `Flush = TRUE` (`op:flush` revision, 2026-11-27) both options stay
reachable (ORD-SCN-28) and ORD-E2E-1 holds under both, as this hole asked of
a fix. The hold option also stays at the Holder's new promise (ORD-SCN-29;
decision `ordering-flush-mechanics`, O6).
