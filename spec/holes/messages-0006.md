---
id: messages-0006
kind: hole
about: [MSG-SIG-1, MSG-SIG-2, MSG-SIG-3]
found-by: spec-author
class: decision
status: resolved
blocks: false
evidence: []
---
# What does the location signature cover?

This is Q3 of the messages node (an owner decision, starred). This node signs
`<my-location <ocapn-peer …>>`. CapTP:508-509, read literally, signs the bare
locator.

The input that tells the readings apart is vector OP3. Its location signature
verifies over one encoding and not the other, so `verifyStartSession(OP3)`
(SV1) is `true` today and `false` under the literal reading.

## Resolution

The owner decides, ideally with upstream, and records a decision node that
affects MSG-SIG-1 to MSG-SIG-3. If the literal reading wins, SG1, SG2,
SV1–SV5 and OP3 are regenerated, and one SV vector is kept that signs the
other form and expects `false`.

Resolved (2026-11-26, messages revision 2): decided by `location-sig-my-location` (Endo and the suite agree). MSG-SIG-1 to MSG-SIG-3 unchanged in substance; SG1, SG2, SV1–SV5 and OP3 regenerated (OP3's location signature is unchanged).

## Endo

See decisions/location-sig-my-location: Endo signs <my-location <ocapn-peer …>>, verdict same.
