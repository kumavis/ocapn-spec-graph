---
id: captp-public-identifier
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Public Identifier
lines: 270-276
sha256: 2132ca4004391abbfd31cbf4393fe65738767e4dced5c87c0c843ea71e5ef822
affects: [CRYPTO-CONST-1, CRYPTO-ID-1, MSG-REC-1]
---
The Public Identifier of a peer is "a ByteArray of length 32": serialize the
per-session public key as the Public Key section describes, hash the result
with SHA256, and hash that with SHA256 again.
