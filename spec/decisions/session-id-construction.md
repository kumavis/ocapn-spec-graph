---
id: session-id-construction
kind: decision
status: decided
affects: [CRYPTO-SID-1, CRYPTO-SID-2]
sources: [upstream:captp-session-id, crypto#D5, divergences#40]
---
# Session ID: raw ASCII "prot0", ascending bytewise order, equal IDs allowed

## Decision

Session ID = SHA-256(SHA-256("prot0" ‖ lower ‖ higher)) with "prot0" as 5 raw
bytes and the order unsigned bytewise ascending; equal IDs are computed, not
rejected. Chosen by the PM (item 40, matching the test suite) and the crypto
author (D5, mislabelled "owner").

Triage: needs-owner — fills a hash-preimage and ordering gap in CapTP's Session ID.

## Alternatives

- **Syrup string `5"prot0` prefix, or descending order**: CRYPTO-SID-1 and
  table D change. Not chosen: the test suite agrees with the raw reading.
- **Reject equal IDs**: CRYPTO-SID-2 changes; deferred to the session node.

## Endo

Endo builds the Session ID the same way. `packages/ocapn/src/cryptography.js:33`
`const sessionIdHashPrefixBytes = textEncoder.encode('prot0');` gives 5 raw bytes. `cryptography.js:178-185`
sorts with `compareUint8Arrays` (unsigned bytewise, `syrup/compare.js:69-82`):
`result < 0 ? [peerIdOneBytes, peerIdTwoBytes] : [peerIdTwoBytes, peerIdOneBytes];` and then
`concatBytes([sessionIdHashPrefixBytes, ...peerIds])`. The result is double-SHA-256 (`cryptography.js:187-188`).
Equal IDs give `result === 0` and are hashed without error. The caller passes the two Public IDs
(`packages/ocapn/src/client/handshake.js:218-221`). Those IDs come from Endo's different Public ID
preimage (see public-id-preimage-syrup), so the Session ID bytes differ from ours even though the
construction is the same.

Endo-verdict: same
Endo-change: none (the D table values change only if public-id-preimage-syrup is switched to Endo).

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
