---
id: no-test-suite-profile
kind: decision
status: decided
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

## Endo

Endo implements the test-suite dialect only. It has no draft-shape encoder, so the
draft shapes are not just absent but rejected. Endo's own messages:
`<op:start-session "1.0" (public-key (ecc (curve Ed25519) (flags eddsa) (q 32B)))
<ocapn-peer transport designator hints> (sig-val (eddsa (r 32B) (s 32B)))>`
(`packages/ocapn/src/codecs/operations.js:31-40`,
`packages/ocapn/src/codecs/components.js:69-151`). Then a 4-field `op:deliver`, with
`false false` for deliver-only (`packages/ocapn/src/client/ocapn.js:335-342`), and
`op:listen` with Boolean `wantsPartial`, always sent as `false`
(`packages/ocapn/src/client/ocapn.js:398-403`). The Public ID is double SHA-256 over
the gcrypt key encoding: `serializeOcapnPublicKeyDescriptor` then `sha256` twice
(`packages/ocapn/src/cryptography.js:77-84`). Endo's CI runs the upstream
`ocapn/ocapn-test-suite`, pinned to `ref: 74db78f08a40efba1e2b975d809374ff0e7acf60`
(`.github/workflows/ci.yml:412-417` at 04974c8). It uses the unframed TCP mode
(`packages/ocapn/test/python-test-suite/index.js:173`, `framing: 'none'`). A second
CI job interoperates with Guile Goblins over WebSocket
(`.github/workflows/ocapn-guile-interop.yml`).

Endo-verdict: conflicts-with-drafts
Endo-change: matching Endo means adopting the `ts-2026-08` dialect (item 58) as the
emitted shape, or as a per-session profile: MSG-REC-1, MSG-ENC-1, MSG-CONST-1,
MSG-SIG-2, CRYPTO-ID-1, CRYPTO-SIGN-1, and vectors MF46, MF47, MF56, MF79, MF85,
MF92 and MF133. Without it, we cannot start a session with Endo.

Ruling (2026-11-26, owner): superseded by `target-pre-september-drafts` (CapTP draft pinned at d05fd19). The question is moot: the spec's single dialect is now the one the test suite speaks.
