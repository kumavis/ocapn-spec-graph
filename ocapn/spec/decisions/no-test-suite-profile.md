---
id: no-test-suite-profile
kind: decision
status: decided
affects: [MSG-REC-1, MSG-ENC-1, MSG-SIG-2, MSG-DEC-3, CRYPTO-ID-1]
sources: [upstream:ts-op-start-session, upstream:ts-op-deliver, upstream:ts-op-listen, upstream:ts-captp-public-key, upstream:ts-desc-sig-envelope]
---
# messages and crypto emit and accept one wire dialect, with no per-session profile

## Decision

The only shapes `messages` emits and accepts are the rows of MSG-REC-1, the
dialect of the CapTP draft at ocapn/ocapn d05fd19 (decision
`target-pre-september-drafts`): a 4-field `op:start-session` whose key and
signature are gcrypt-style lists, a 4-field `op:deliver` whose
`resolve-me-desc` may be `false`, and `op:listen` emitted with a Boolean third
field (decision `op-listen-third-field-optional`).
`opToSyrup` builds those shapes and no other (MSG-ENC-1), and
`buildStartSession` signs `<my-location LOC>` with them (MSG-SIG-2). The
November 2026 draft shapes (a 5-field `op:start-session` with a
`crypto-version`, raw ByteArray keys and signatures, a 5-field `op:deliver`
with a listen-mode, `op:deliver-only`) are malformed (MSG-DEC-3). The Public
Identifier is computed over the 96-byte encoding of the gcrypt-style key only
(CRYPTO-ID-1). No option, argument or per-session setting selects another
dialect.

Reason: the test suite at 31f0b80 sends exactly this dialect: the 4-field
`op:start-session`, gcrypt-style keys and `sig-val` signatures, the 4-field
`op:deliver` with `f` as resolver and `op:listen` with a Boolean
`wants-partial` (upstream `ts-op-start-session`, `ts-captp-public-key`,
`ts-desc-sig-envelope`, `ts-op-deliver`, `ts-op-listen`). Endo at 04974c8
(read from source, not run) has only this dialect's codecs and computes the
Public Identifier as SHA-256 twice over the gcrypt key encoding. With the one
dialect, sessions with both start, and there is one encoder and one decoder
path to test; a peer that speaks the November 2026 drafts fails at
`op:start-session`.

## Alternatives

- **A per-session profile for the November 2026 draft shapes**: MSG-ENC-1
  and MSG-SIG-2 gain a profile switch, MSG-REC-1 a second set of rows,
  MSG-DEC-3 accepts the November shapes under that profile, and CRYPTO-ID-1 a
  second preimage, the Syrup encoding of the raw key (`32:` followed by its 32
bytes). It lost because no implementation
  or test suite found speaks those shapes, so the second path could be
  checked against nothing, and every operation would carry a dialect choice.
