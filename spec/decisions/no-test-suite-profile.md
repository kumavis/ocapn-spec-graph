---
id: no-test-suite-profile
kind: decision
status: needs-owner
affects: [MSG-REC-1, MSG-ENC-1, MSG-CONST-1, MSG-SIG-2, CRYPTO-ID-1, CRYPTO-SIGN-1]
sources: [upstream:ts-op-start-session, upstream:ts-op-deliver, upstream:ts-op-listen, upstream:ts-captp-public-key, upstream:ts-desc-sig-envelope, crypto#D1, messages#D1, messages#Q1, locators#D1, divergences#13, divergences#18, divergences#19, divergences#20, divergences#37, divergences#38, divergences#58]
---
# No test-suite compatibility wire profile

## Decision

Only the draft wire shapes are emitted; there is no second encoder for the
ocapn-test-suite dialect. Chosen as a default by the PM and the crypto/messages
authors (both nodes mislabel it "owner"); divergences item 58 had instead
proposed an owner-confirmed per-session `ts-2026-08` profile. Consequence: an
implementation fails every test-suite test at the handshake.

Triage: needs-owner — rejects a test-suite compatibility profile, so every test-suite handshake fails.

## Alternatives

- **A per-session `ts-2026-08` encoder profile (item 58)**: MSG-ENC-1 and
  MSG-SIG-2 gain a profile switch (4-field start-session and deliver,
  `op:deliver ... f f` for deliver-only, Boolean wants-partial), MSG-REC-1 and
  MSG-CONST-1 gain the gcrypt key/signature encodings, and crypto needs a
  Public ID over gcrypt bytes (CRYPTO-ID-1). Vectors MF46, MF47, MF56, MF79,
  MF85, MF92, MF133 change. Not chosen: a second encoder path for an older
  dialect.
