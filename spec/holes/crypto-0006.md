---
id: crypto-0006
kind: hole
about: [CRYPTO-ID-1]
found-by: spec-author
class: upstream-gap
status: open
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

Confirm the reading with upstream and with the Goblins and Endo
implementations, then record the result as a decision node (`status:
decided`) that affects CRYPTO-ID-1. I1 is the distinguishing vector. If
reading B wins, regenerate the I and D tables.
