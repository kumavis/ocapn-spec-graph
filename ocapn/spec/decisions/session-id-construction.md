---
id: session-id-construction
kind: decision
status: decided
affects: [CRYPTO-SID-1, CRYPTO-SID-2]
sources: [upstream:captp-session-id]
---
# The Session ID is SHA-256(SHA-256(ASCII "prot0" ‖ lower ID ‖ higher ID)), the IDs in ascending unsigned byte order; equal IDs are hashed, not rejected

## Decision

`sessionId(a, b)` is SHA-256(SHA-256(Q)), where Q is the 69 bytes
`70 72 6f 74 30` (ASCII `prot0`, 5 raw bytes with no length prefix), then the
lower of the two Public Identifiers, then the higher, lower and higher by
syrup `compareBytes`, unsigned and bytewise (CRYPTO-SID-1; vectors D1 to D7).
So `sessionId(a, b)` and `sessionId(b, a)` are byte-identical. When `a` and
`b` are equal, Q is `prot0` followed by that ID twice, and no error is
raised (CRYPTO-SID-2; D8).

Reason: the pinned CapTP draft (upstream `captp-session-id`) says "2. Sort
both IDs based on the resulting octets. 3. Concatinate the Public
Identifiers in the order determined in step 2. 4. Prepend the string
"prot0" to the beginning. 5. SHA256 hash the result from step 4. 6. SHA256
hash the result from step 5." It does not say whether "the string" is
Syrup-encoded or which way the sort runs; this spec reads it as the 5 raw
bytes and ascending order. Both peers of a session must compute the same
bytes, so every peer observes the reading. The ocapn-test-suite (31f0b80)
uses the same reading, and Endo at endojs/endo 04974c8 (read from source)
encodes `'prot0'` as 5 raw bytes, sorts the IDs ascending by unsigned bytes
and hashes equal IDs without error; since both also compute Public
Identifiers from the same 96-byte preimage (`public-id-preimage-syrup`),
they compute the same Session ID as this unit. Equal IDs mean a peer
presented this side's own key; whether that is an error depends on the
session, which the crypto unit does not see, so it is left to the session
layer.

## Alternatives

- **Prefix the Syrup string `5"prot0`**: CRYPTO-SID-1 and table D change;
  the Session ID then differs from the test suite's and Endo's, and no
  session with them could agree on it.
- **Descending order**: CRYPTO-SID-1 and D1 to D7 change, with the same
  loss.
- **Reject equal IDs**: CRYPTO-SID-2 changes and D8 throws; the crypto unit
  would decide a session-level question without knowing the session.
