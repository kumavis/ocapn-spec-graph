---
id: session-0021
kind: hole
about: [SES-GC-4, SES-GC-6, SES-API-1]
found-by: differential
class: clarification
status: resolved
evidence: []
---
# The comparison of the fourth generation with the third reports two findings; both are the changed requirements, seen through checks that do not cite them

`compare session --ref fc32d33` (the third generation) reports 0
unexplained behaviour cases, 13 expected failures of the old checks on the
new code and 29 of the new checks on the old code, and two findings: a
failing check whose name cites no changed requirement.

- **B, old check on new code:** "a vat that is Shortener and Holder at once
  for one chain agrees with the reference model" (SES-FL-3 to SES-FL-6,
  SES-RSV-1). Run in a scratch copy, it first differs at seed 2001, step
  55: the generated peer sends `op:gc-exports` with positions `[3, 0]` and
  deltas `[1, 3]`. The third generation ignored entries for position 0; the
  fourth counts position 0 like any other, finds a delta of 3 against a
  count of 1 and aborts with `GC_DELTA`. That is SES-GC-4 and SES-GC-6 as
  revised. The old check's random traffic includes garbage collection of
  position 0 without citing those requirements.
- **C, new check on old code:** "ending during the handshake, in random
  orders (model)" (SES-END-1, SES-END-2, SES-END-5, SES-ERR-1, SES-HS-4).
  It first differs at seed 1001, at the opening of a session with
  `accepted: true`: the third generation, which has no such option, emits
  its `op:start-session` at once; the check expects none. That is
  SES-API-1 as revised. The new check opens accepting sessions without
  citing it.

## Resolution

Both findings are behaviour the revised requirements changed (the
coordinator ran each check in a scratch copy and read the first
difference, 2026-12-08). Nothing is pinned or declared outside the
contract. The comparison names a finding by the IDs in a check's name, so
a property check over random traffic that reaches a changed requirement it
does not cite is reported this way.
