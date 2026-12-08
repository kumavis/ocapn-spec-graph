---
id: session-0023
kind: hole
about: [SES-VAL-2, SES-HOOK-2, SES-SET-2, SES-RSV-1]
found-by: adversary-code
class: code-fault
status: resolved
evidence: [spec/holes/evidence/session/adv-frozen-values.test.ts.txt]
---
# Two kinds of Value are handed out without being deeply frozen: one an import hook returned, and a handoff descriptor the application passed

The Contract's *Values* says: "Every Value it hands out (handler
arguments, settlement values and reasons, the Values passed to the hooks)
is deeply frozen except its `Uint8Array`s". The fourth generation's code
hands out two unfrozen:

- a Value the import hook returned is put in the descriptor's place
  (SES-HOOK-2) as returned, so a handler's arguments can hold an unfrozen
  list or record;
- a handoff descriptor inside a Value the application passed to `send`,
  `resolve` or `breakPromise` is kept by reference when the Value is
  copied, so a settlement value or a handler's arguments can hold the
  application's own unfrozen descriptor object.

The evidence file holds two checks that fail on the code as locked (run by
the reviewer and again by the coordinator, 2026-12-08). The unit's 257
checks do not catch it: they freeze-check received Values and Values with
no descriptors.

Who is affected: a handler or a settlement callback can change an object
the engine promised was immutable, and that object is shared with the
hook's or the application's own data. A remote peer cannot cause it.

## Resolution

A fault of the code against the Contract as written; the node is right and
is unchanged.

The two checks are ported as `adv-` tests in
`gen/session/check/adv-frozen-values.test.ts` ("SES-HOOK-2, SES-VAL-2: a
Value the import hook returned is deeply frozen in the handler's
arguments"; "SES-SET-2, SES-RSV-1: a settlement value holding a handoff
descriptor the application passed is deeply frozen"). They failed on the
code as locked and pass on the corrected code.

The code was corrected under the unchanged node (53 lines in `values.ts`,
`session.ts` and `vat.ts`): a handoff descriptor at a leaf of a Value the
embedder passes in or a handler returns is handed out as a deeply frozen
copy, and a Value an import hook returns is rebuilt frozen. The embedder's
own objects are copied, not frozen in place: the node does not say the
engine may change them. Run by the coordinator on the corrected code,
2026-12-08: the unit's 259 checks pass, the peer's 119 pass, conformance
24 of 24. Locked with `lock --regenerated`.

`compare session` against the code before the correction: 2,000 behaviour
cases the same, no old check fails on the new code, and two findings, the
two `adv-` tests failing on the old code. Those are this fault.

To promote at the node's next revision: a vector row or a stated property
for each of the two cases (the frozen rule is in the Contract's prose and
no requirement's check exercised a hook-returned Value or a descriptor
passed in).
