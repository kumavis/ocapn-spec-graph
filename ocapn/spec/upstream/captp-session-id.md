---
id: captp-session-id
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Session ID
lines: 278-287
sha256: 43ba3f2cb6e6061714cced3b22e3d575b449d429893b2fc34e13a17e2d700275
affects: [CRYPTO-CONST-1, CRYPTO-SID-1, CRYPTO-SID-2, MSG-REC-1]
---
The Session ID of a session is "a ByteArray of length 32": compute the Public
Identifier of each side, sort the two "based on the resulting octets",
concatenate them in that order, prepend the string "prot0", hash the result
with SHA256, and hash that with SHA256 again.
