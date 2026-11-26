---
id: public-id-preimage-syrup
kind: decision
status: decided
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

## Endo

Endo hashes the Syrup encoding of the whole legacy public-key descriptor, not `32:` followed by the
key. `packages/ocapn/src/cryptography.js:77-81` `const publicKeyDescriptorBytes =
serializeOcapnPublicKeyDescriptor(publicKeyDescriptor); const hash1 = sha256(publicKeyDescriptorBytes);
const hash2 = sha256(hash1);`. The descriptor is a list (`packages/ocapn/src/codecs/components.js:131`
`// ['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q q_value]]]`), so the 96-byte preimage is
`[10'public-key[3'ecc[5'curve7'Ed25519][5'flags5'eddsa][1'q32:` ‖ key ‖ `]]]`. The ocapn-test-suite does
the same (`utils/captp.py:115` `self.public_key.to_syrup()`). Re-derived for the I1 key (not run in
Endo): 1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c. Endo also sends this
descriptor as `op:start-session`'s key (`codecs/operations.js:36`). The drafts instead say
"Ed25519 public keys are represented by a ByteArray of length 32" (CapTP Specification.md, Public Key).

Endo-verdict: conflicts-with-drafts
Endo-change: to match Endo, CRYPTO-ID-1's P becomes the 96-byte descriptor encoding above, and all of tables I, D, C1-C3 and SV6 change. Doing so means adopting Endo's pre-draft key representation, which the messages unit would also be affected by.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo differs because it follows an older dialect or is narrower than the drafts; the drafts win, so the working choice stands.

Ruling (2026-11-26, owner): superseded by `target-pre-september-drafts` (CapTP draft pinned at d05fd19). REVERSED: the Public Identifier hashes the Syrup encoding of the gcrypt-style public-key structure, as the d05fd19 draft, the test suite and Endo do.
