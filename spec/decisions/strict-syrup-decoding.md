---
id: strict-syrup-decoding
kind: decision
status: needs-owner
affects: [SYRUP-DEC-4, SYRUP-DEC-5, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, SYRUP-TYPE-5, SYRUP-ERR-2, SYRUP-PREFIX-4, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, MSG-FRAME-4, LOC-RT-2]
sources: [upstream:syrup-overview, upstream:notation-integer, upstream:syrup-dictionaries, syrup#D3, divergences#4, divergences#5, divergences#6]
---
# Strict Syrup decoding: only canonical encodings are accepted

## Decision

The decoder rejects leading zeros in integers and lengths, `0-`, unsorted or
duplicate struct keys and trailing bytes, so `encode(decode(b))` is
byte-identical to `b`. Chosen by the PM (items 4-6) and the syrup author (D3);
upstream decoders check none of this and the drafts never say decoders must
reject. Whitespace and NaN are separate records.

Triage: needs-owner — rejects non-canonical encodings that the reference decoders accept and the drafts never require rejecting.

## Alternatives

- **Lax decoding like the reference implementations**: SYRUP-DEC-4/5/14/16 lose
  their errors and SYRUP-DEC-17 weakens to "re-encodes to the canonical form";
  CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6 and LOC-RT-2 (decoded bytes equal
  re-encoded bytes) no longer hold. Not chosen: alternate encodings of one
  value would confuse signatures and bytewise comparisons.
