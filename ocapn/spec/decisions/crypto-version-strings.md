---
id: crypto-version-strings
kind: decision
status: decided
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

## Endo

Endo's `op:start-session` has no `crypto-version` field at all: four fields,
`captpVersion: 'string', sessionPublicKey: OcapnPublicKeyCodec, location:
OcapnPeerCodec, locationSignature: OcapnSignatureCodec`
(`packages/ocapn/src/codecs/operations.js:31-40`). It sends `captpVersion`
`'1.0'` (`packages/ocapn/src/client/index.js:187`, `captpVersion = '1.0'`) and
aborts on anything else (`packages/ocapn/src/client/handshake.js:150-155`,
`sendAbortAndClose(connection, 'invalid-version')`). The drafts have five fields,
with `crypto-version ; String value` second (CapTP:477-481). So Endo neither
sends nor accepts either string, and a 5-field start-session is rejected by its
exact-arity record codec.

Endo-verdict: conflicts-with-drafts
Endo-change: matching Endo means dropping `cryptoVersion` from the
`op:start-session` row of MSG-REC-1 (and from MSG-CONST-1, MSG-SIG-2, MSG-SIG-3),
which is the test-suite dialect (see no-test-suite-profile). Vectors OP1-OP3,
SG1, SG2 and SV5 change.

Ruling (2026-11-26, PM judgment at the owner's direction): keep. The draft contradicts itself, so send `Ed25519_SHA256` (the 'constructing' text) and accept either string (the 'receiving' text says `Ed25519`).

Ruling (2026-11-26, owner): superseded by `target-pre-september-drafts` (CapTP draft pinned at d05fd19). VOID: `op:start-session` has no `crypto-version` field at this pin.
