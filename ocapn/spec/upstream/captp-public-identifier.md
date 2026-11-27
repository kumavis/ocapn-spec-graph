---
id: captp-public-identifier
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Public Identifier
lines: 262-269
sha256: 57e864e00010d5a500b8ae26c917da3fa633044151e4872f04bf0711cc033149
affects: [CRYPTO-CONST-1, CRYPTO-ID-1, CRYPTO-ID-2, MSG-REC-1]
---
Public Identifier = SHA256(SHA256(serialized public key)), a ByteArray of length 32.
