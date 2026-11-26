---
id: empty-gift-id-allowed
kind: decision
status: decided
affects: [MSG-REC-1]
sources: [messages#D8, messages#Q4, divergences#53]
---
# A 0-byte gift-id is accepted

## Decision

The lower bound of the gift-id range is 0. Chosen by the messages author (D8)
from "any ByteArray" wording; the PM (item 53) had recommended "any non-empty
ByteArray".

Triage: needs-owner — decides whether a peer's 0-byte gift-id is accepted, against the PM's recommendation.

## Alternatives

- **Non-empty gift-ids only (item 53)**: MSG-REC-1 (bytes(1..1024)) changes;
  vector DE15 flips. Not chosen.

## Endo

`desc:handoff-give`'s `giftId` is a bare `'bytestring'` with no length check
(`packages/ocapn/src/codecs/descriptors.js:91`, `giftId: 'bytestring',`). The
`deposit-gift` and `withdraw-gift` bootstrap methods only hex-encode it into a table
key (`packages/ocapn/src/client/ocapn.js:539`, `` `${toHex(sessionId)}:${toHex(giftId)}` ``).
So Endo accepts a 0-byte gift-id.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
