---
id: ordering-0019
kind: hole
about: [ORD-SCN-17, ORD-RES-2, ORD-SCN-18]
found-by: adversary-checks
class: contradiction
status: resolved
evidence: [research/reviews/ordering-gen2-witnesses/Adv.tla]
---
# Vector V7's last sentence describes a state `chain` cannot reach

V7 said that when the withdraw answer notifies A while the gift (C's answer
for `y`) is pending, C may fulfill with `import-promise` of that answer.
In `chain` that state is unreachable (the reviewer's
`NoV7ImportPromise` holds exhaustively): the deposit travels behind
`deliver y` on B→C, so C runs y's turn, which resolves that answer to
`carol`, before the deposit's turn. The reviewer found the import-promise
case in `handoffp`, at position `<<"q", "C", <<"m", "y2">>>>`.

## Resolution

V7 now ends with the `import-object` fulfill of `carol`, with the reason.
The import-promise case is a new vector V8 in `handoffp` (a ten-step
behaviour, checked in a scratch prototype) and a new witness ORD-SCN-18
(the reviewer's `NoV7pImportPromiseQY2`, promoted). Re-checked in scratch:
`NoV7ImportPromise` holds in `chain` with and without ORD-PROM-5.
Promoted: ORD-SCN-18.
