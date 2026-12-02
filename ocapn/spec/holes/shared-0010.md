---
id: shared-0010
kind: hole
about: [crypto, messages, LOC-VAL-6, LOC-SYR-4, LOC-SYR-6]
found-by: spec-author
class: clarification
status: resolved
blocks: false
evidence: []
---
# Upstream records cite and summarise a later draft than the pinned one

`spec/sources.json` pins `ocapn` at d05fd192be530b448e6d80c14714b9ff16644c4e,
and the nodes follow that text (decision `target-pre-september-drafts`). 25
records under `spec/upstream/` (23 citing
`ocapn:draft-specifications/CapTP Specification.md`, 2 citing
`ocapn:implementation-guide/Implementation Guide.md`) carried line ranges,
hashes and summaries taken from 5b68f2c, so `status` reported each as
`upstream-changed`, and their summaries stated rules that the requirements
they `affects` reject. For example `captp-public-key` read "Ed25519 public
keys are a ByteArray of length 32", while the pinned Public Key section gives
`['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q q_value]]]`, the
form CRYPTO-WIRE-1 and the `pubkey` kind of MSG-REC-2 use; `captp-op-deliver`
read "`<op:deliver to-desc args answer-pos resolve-me-desc listen-mode>`", a
fifth field the pinned `op:deliver` does not have and MSG-DEC-3 rejects; and
`captp-op-deliver-only` cited an `op:deliver-only` section that does not
exist at the pin. Besides crypto and messages requirements, the records
touched the locators requirements LOC-VAL-6 and LOC-SYR-6
(`captp-bootstrap-fetch`, `ig-sturdyrefs`) and LOC-SYR-4
(`ig-starting-sessions`).

## Resolution

Each of the 25 records now cites its section at the pinned commit (`lines`
and `sha256` from `upstream-hash`), and its summary describes only those
lines: `captp-public-key`, `captp-public-identifier`, `captp-session-id`,
`captp-signature`, `captp-depositing-the-gift`, `captp-sending-handoff-give`,
`captp-bootstrap-fetch`, `captp-bootstrap-deposit-gift`,
`captp-bootstrap-withdraw-gift`, `captp-op-start-session`,
`captp-op-deliver`, `captp-op-abort`, `captp-op-listen`,
`captp-op-gc-exports`, `captp-op-gc-answers`, `captp-desc-import-object`,
`captp-desc-import-promise`, `captp-desc-export`, `captp-desc-answer`,
`captp-desc-sig-envelope`, `captp-desc-handoff-give`,
`captp-desc-handoff-receive`, `ig-starting-sessions` and `ig-sturdyrefs`.
`captp-op-deliver-only` now cites the `answer-pos` subsection of
`op:deliver`, which says "If no result is expected from the message being
sent, then this value MUST be false". `affects` changed on three records:
`captp-public-key` drops CRYPTO-KEY-2 and CRYPTO-KEY-3 and adds CRYPTO-WIRE-1
and CRYPTO-WIRE-2; `captp-public-identifier` drops CRYPTO-ID-2;
`captp-signature` drops CRYPTO-VER-1 and adds CRYPTO-WIRE-3 and
CRYPTO-WIRE-4. Nine of the records cite the same lines as a `captp-d05-*`
record, and each pair now carries the same summary.

No vector is needed: upstream records are not normative, and the check is
the hash comparison `status` makes, which reports
`upstream records: 110 (0 changed)`.
