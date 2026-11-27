---
id: captp-establishing-connection
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: Establishing a connection
lines: 80-102
sha256: 7f2e7c7fbf081c0b381a2a2f96b919d37c1faa0d9451a8f3ede9bb579b8e4a16
affects: [CRYPTO-KEY-6, MSG-DEC-3]
---
Each side creates a per-session key pair, exchanges op:start-session, and exports bootstrap at position 0.
