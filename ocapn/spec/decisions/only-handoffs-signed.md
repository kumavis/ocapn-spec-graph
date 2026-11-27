---
id: only-handoffs-signed
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-2, MSG-ENC-1, MSG-SIG-4]
sources: [upstream:captp-desc-sig-envelope, upstream:captp-desc-handoff-give, upstream:captp-desc-handoff-receive, messages#D12]
---
# A sig-envelope may only hold a handoff-give or handoff-receive

## Decision

CapTP says the signed field is a "captp-object" but only ever envelopes gives
and receives, and a receive's `signed-give` must envelope a give; restricting
the set keeps descriptor nesting constant (at most 5 records), so parsing needs
no depth limit. Chosen by the messages author (D12).

Triage: needs-owner — narrows CapTP's "captp-object" and so rejects envelopes another implementation may accept.

## Alternatives

- **Any CapTP object inside an envelope**: MSG-REC-1 (*A*), MSG-DEC-2,
  MSG-ENC-1 and MSG-SIG-4 change, and descriptor parsing needs a depth limit.
  Not chosen.

## Endo

The envelope content is a union of exactly `DescHandoffGiveCodec` and
`DescHandoffReceiveCodec` (`packages/ocapn/src/codecs/descriptors.js:124-139`). A
receive's `signedGive` is typed as a give envelope,
`signedGive: DescHandoffGiveSigEnvelopeCodec` (`packages/ocapn/src/codecs/descriptors.js:111`).
Anything else in an envelope is "Unexpected record type". The envelope's
`signature` is the gcrypt `sig-val` structure, not 64 bytes
(`packages/ocapn/src/codecs/descriptors.js:100`).

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
