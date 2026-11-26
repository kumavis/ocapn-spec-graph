---
id: crypto-0006
kind: hole
about: [CRYPTO-ID-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# What exactly is hashed to make a Public Identifier?

This is Q1 of the crypto node (decision D4, an owner decision still to be
confirmed). CapTP §Public Identifier says to "serialize the per session public
key" and then hash twice. "Serialize" is not defined.

- Reading A (chosen): hash the Syrup encoding, `32:` followed by the key.
- Reading B: hash the raw 32 bytes.

For vector I1, reading A gives `51a54b65…2a0487` and reading B gives
`88d25bd4…c958be`. Through the IDs, the answer affects all of table I, all of
table D, C1–C3 and SV6.

## Resolution

Settled by decision `target-pre-september-drafts` (decided, 2026-11-26), which overrides `public-id-preimage-syrup`: neither reading A (`32:`‖key) nor B (raw key) — the preimage is the 96-byte Syrup encoding of the pinned draft's public-key list, as the test suite (`utils/captp.py`) and Endo (`cryptography.js`) compute it. CRYPTO-ID-1 rewritten; new CRYPTO-WIRE-1; tables I, D, C1–C3 and SV6 recomputed. I1 is the distinguishing vector (`1759110845…3038c`; the old readings' values are listed after I9 as non-normative).
