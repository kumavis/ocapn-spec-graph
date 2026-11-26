---
id: strict-rfc8032-verification
kind: decision
status: needs-owner
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [upstream:captp-signature, crypto#D3, crypto#Q2, divergences#38]
---
# Ed25519 verification is strict RFC 8032, cofactorless

## Decision

Verification enforces S < L, decodes the public key strictly (y < p, no x = 0
with sign bit; a byte test in front of OpenSSL's lenient decoding) and checks
the cofactorless equation by R's canonical encoding. Chosen by the PM (item 38)
and the crypto author (D3); the drafts are silent and other implementations'
rules were not surveyed.

Triage: needs-owner — security-relevant and changes which signatures verify; the drafts are silent and peers were not surveyed.

## Alternatives

- **Cofactored or ZIP-215 verification, or lenient key decoding**: CRYPTO-VER-1
  and CRYPTO-VER-2 change; vectors N19-N22, N25 and possibly P1-P5 flip. Not
  chosen: strictness gives each key point one accepted encoding, which matters
  because the Public ID hashes key bytes. Only adversarial signatures are
  affected.
