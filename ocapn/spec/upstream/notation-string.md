---
id: notation-string
kind: upstream
source: ocapn:draft-specifications/Notation.md
section: String
lines: 102-120
sha256: 1b80200ce685c3afaa5ffbd96b6b175c5680a54f76834d695ed0133a8dc6259e
affects: [SYRUP-ENC-5, SYRUP-ENC-7, SYRUP-DEC-4, SYRUP-DEC-7]
---
Strings exclude surrogates and are encoded as a byte length (integer-digits), `"`, and UTF-8 bytes.
