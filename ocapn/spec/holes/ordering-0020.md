---
id: ordering-0020
kind: hole
about: [ORD-REF-2, ORD-SEND-3, ORD-RES-5, ORD-LSN-1, ORD-TERM-1]
found-by: adversary-checks
class: check-gap
status: resolved
evidence: [research/reviews/ordering-gen2-witnesses/Adv.tla, research/reviews/ordering-gen2-witnesses/MUTANT-SUMMARY.txt]
---
# Choices taken one way only, the presence kind and Terminating's guard pass the checks

Mutants that survived generation 2's suite: `isProm` FALSE for an
`import-promise` (M43), a pending promise fulfilled as `import-object`
(M40), an object fulfilled at the unshortened cell (M41); ORD-SEND-3's
resolve-me always or never given (M13, M14); the give's resolve-me always
or never given (M15, M16); `Listen` never enabled (M17); the give's
`listened` TRUE without a resolver (M25, which removes the Receiver's
listen to the Exporter); `Terminating` enabled in every state (M50).

## Resolution

Added and promoted from the reviewer's properties: ORD-REF-5
(`ImportKindOK`, a guarantee in every workload; kills M40, M41 and M43);
ORD-TERM-2 (`TermOnlyDone`, a guarantee in every workload; M50); ORD-SCN-19
(`NoDeliverWithRm`, `NoDeliverAnsWithoutRm` in `bounce`,
`NoWithdrawWithRm`, `NoWithdrawWithoutRm` in `handoff`; M13 to M16);
ORD-SCN-20 (`NoSpontaneousListen` in `bounce`, `NoListenToExporter` in
`handoff`; M17, M25). Each checked in a scratch prototype: the guarantees
hold in all nine workloads, the witnesses are violated. The history checks
of the same review are hole `ordering-0021`.
Promoted: ORD-REF-5, ORD-TERM-2, ORD-SCN-19, ORD-SCN-20.
