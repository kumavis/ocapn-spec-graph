---
id: fresh-byte-arrays
kind: decision
status: convention
affects: [SYRUP-TYPE-4, SYRUP-ENC-8, SYRUP-ENC-16, SYRUP-OPT-3, SYRUP-STREAM-4, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-KEY-4, CRYPTO-RAND-3, LOC-TYPE-2, LOC-CTOR-3, LOC-SYR-2, LOC-SYR-6, MSG-TYPE-1, MSG-ENC-2, MSG-FRAME-5]
sources: [crypto#D14]
---
# Byte arrays: accept any view, return fresh plain Uint8Arrays

## Decision

A `Uint8Array` argument means exactly the bytes of its view, and `Buffer` or
any subclass is accepted; every returned byte array is a new plain `Uint8Array`
that owns its whole buffer and shares memory with no argument or other result,
and no unit retains a caller's array. Stated as a choice in crypto D14
(results); the input half is contract prose in every node without a D-item.

Triage: convention — memory ownership of TypeScript byte arrays; no wire effect.

## Alternatives

- **Return `Buffer`s or views into the input (zero-copy)**: SYRUP-TYPE-4,
  CRYPTO-OUT-1, LOC-TYPE-2, MSG-TYPE-1 and the others change; a caller mutating
  input after decoding could alter decoded values. Not chosen.
- **Reject subclasses / non-zero offsets**: SYRUP-ENC-8, CRYPTO-OUT-2,
  LOC-CTOR-3 change. Not chosen.
