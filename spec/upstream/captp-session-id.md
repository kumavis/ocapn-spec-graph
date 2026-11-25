---
id: captp-session-id
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Session ID
lines: 270-280
sha256: 6dfdabb564eb0293137c0c3e8fc23ec590b4a7e12d1651d4a2267119eefa87ae
affects: [CRYPTO-CONST-1, CRYPTO-SID-1, CRYPTO-SID-2, MSG-REC-1]
---
Session ID = SHA256(SHA256("prot0" + sorted Public Identifiers)), a ByteArray of length 32.
