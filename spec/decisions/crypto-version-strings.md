---
id: crypto-version-strings
kind: decision
status: needs-owner
affects: [MSG-CONST-1, MSG-REC-1, MSG-SIG-2, MSG-SIG-3]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions, messages#D2, messages#Q2, crypto#D15, divergences#14]
---
# crypto-version: send "Ed25519_SHA256", accept it or "Ed25519"

## Decision

CapTP contradicts itself (MUST be `Ed25519_SHA256` when sending, MUST equal
`Ed25519` when receiving); we emit the construction rule's string and accept
both, with a dedicated UNSUPPORTED_VERSION code for anything else. Proposed by
the PM (item 14, labelled "owner" there) and adopted by the messages author
(D2, labelled "owner"); never confirmed by the owner.

Triage: needs-owner — resolves a CapTP self-contradiction on a wire version string and decides which peers can start a session.

## Alternatives

- **Accept only "Ed25519_SHA256"**: MSG-REC-1 (version set), MSG-SIG-3 and the
  OpStartSession type change; vectors OP1-OP3 change. Not chosen: a receiver
  following CapTP:521 would abort a sender following CapTP:499.
- **Send "Ed25519"**: MSG-CONST-1 and MSG-SIG-2 change, vectors SG1, SG2, SV5.
  Not chosen.
