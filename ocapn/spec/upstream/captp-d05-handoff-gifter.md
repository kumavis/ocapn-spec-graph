---
id: captp-d05-handoff-gifter
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Handoffs from the Gifter's perspective
lines: 323-368
sha256: ec460d47677d420d7f8638791524f9fd117b311ab167be5a44c78b986f958266
affects: [ORD-RES-3, ORD-ABS-1, PEER-GIVE-1, PEER-GIVE-2]
---
A handoff MUST occur; the Gifter deposits the gift by op:deliver to the Exporter bootstrap (deposit-gift, gift-id, reference; no answer) and sends a signed desc:handoff-give to the Receiver in place of the reference. At d05fd19.
