---
id: public-id-preimage-syrup
kind: decision
status: needs-owner
affects: [CRYPTO-ID-1]
sources: [upstream:captp-public-identifier, crypto#D4, crypto#Q1, divergences#39]
---
# Public Identifier hashes the Syrup encoding 32: followed by the key

## Decision

Public ID = SHA-256(SHA-256("32:" ‖ key)), 35 bytes of preimage, reading
CapTP's "serialize the per session public key" as Syrup-encoding it (as CapTP
uses "serialize" for sig-envelopes; it is the test suite's rule applied to the
draft key value). Proposed by the PM (item 39, labelled "owner" there; it also
miscounts 34 bytes) and adopted by the crypto author (D4); never confirmed by
the owner or upstream.

Triage: needs-owner — fills a hash-preimage gap; the raw-bytes reading is equally plausible and gives different IDs.

## Alternatives

- **Hash the raw 32 key bytes**: CRYPTO-ID-1 changes; for I1 the ID becomes
  88d25bd4...c958be instead of 51a54b65...2a0487, and all of table I, table D,
  C1-C3 and SV6 change. Not chosen, but equally plausible: confirm with
  Goblins/Endo.
