---
id: captp-op-start-session
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: op:start-session
lines: 487-567
sha256: 5f16627d665c12212d37b487bee1f6875d7c45f6f5a1a4e8aa2fe4e0fa641f27
affects: [MSG-REC-1, MSG-REC-2, MSG-CONST-1, MSG-DEC-1, MSG-SIG-1, MSG-SIG-2, MSG-SIG-3, CRYPTO-CMP-1, SES-HS-6, PEER-CONN-1, PEER-KEY-1]
---
For a new session "a EdDSA key pair should be generated", and both parties
MUST send
`<op:start-session captp-version session-pubkey acceptable-location acceptable-location-sig>`
(commented String, CapTP public key, OCapN Reference type, CapTP signature).
Only one active session between two peers should exist: an implementation
MUST use an active session with a peer rather than open a new one.
Sending: `captp-version` "MUST be `1.0`"; `session-pubkey` is the per-session
public key, serialized as in Cryptography; `acceptable-location` is an OCapN
Locator; `acceptable-location-sig` is "the signature of the serialized
`acceptable-location`" made with the per-session private key. Receiving: a
session that has already received an `op:start-session` MUST be aborted; a
`captp-version` not equal to `1.0` MUST abort the connection; the signature
MUST be valid; a new session duplicating an active one should be aborted;
"Detection and (if needed) mitigation" of crossed hellos MUST be performed.
A peer that both received and opened a session with the same peer computes
the Public Identifier "for its outbound connection and the other side's
inbound connection"; the two "(in their syrup serialization) should be
compared bytewise", and "The lower of the two has its connection aborted".
