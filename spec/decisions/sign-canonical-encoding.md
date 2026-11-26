---
id: sign-canonical-encoding
kind: decision
status: decided
affects: [CRYPTO-SIGN-3, CRYPTO-VER-4, CRYPTO-VER-5, MSG-SIG-3, MSG-SIG-4, MSG-SIG-5, MSG-SIG-6]
sources: [upstream:captp-desc-sig-envelope, crypto#D10, divergences#6, divergences#25]
---
# Sign the canonical encoding of a value; verify by re-encoding, never the received bytes

## Decision

Signing a value means signing `encode(value)`; verifying a received value means
re-encoding the decoded value. With strict decoding this is byte-identical to
what arrived. Chosen by the PM (item 6) and the crypto author (D10), reading
CapTP's "The OCapN encoding provides canonicalization"; messages applies it to
both signed structures.

Triage: needs-owner — security-relevant: fixes what a signature covers and how received signatures are checked.

## Alternatives

- **Verify over the received bytes**: CRYPTO-VER-4/VER-5 and MSG-SIG-3/5/6
  change; the codec would have to keep raw slices of signed sub-records. Not
  chosen: re-encoding needs no raw-byte plumbing and, with strict decoding,
  gives the same answer.

## Endo

Endo signs the re-encoding of the value and verifies by re-encoding the decoded
value, never the received bytes. `assertHandoffGiveSignatureValid` calls
`serializeHandoffGive(handoffGive)` and then `publicKey.assertSignatureValid(...)`
(`packages/ocapn/src/cryptography.js:281-282`). The receive and location checks do
the same (`packages/ocapn/src/cryptography.js:307-308`, `:227-228`).
`serializeHandoffGive` re-runs the record codec (`packages/ocapn/src/codecs/descriptors.js:414-418`).
How strict Endo's Syrup reader is lies outside this area. If it accepts a
non-canonical form, re-encoding gives different bytes, so the check fails closed.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
