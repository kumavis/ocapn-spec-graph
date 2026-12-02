---
id: public-id-preimage-syrup
kind: decision
status: decided
affects: [CRYPTO-ID-1]
sources: [upstream:captp-public-identifier]
---
# The Public Identifier is SHA-256(SHA-256(P)), where P is the 96-byte Syrup encoding of the gcrypt-style public-key list

## Decision

`publicId(publicKey)` is SHA-256(SHA-256(P)), where P is syrup
`encode(publicKeyToSyrup(publicKey))`, the 96 bytes
`[10'public-key[3'ecc[5'curve7'Ed25519][5'flags5'eddsa][1'q32:` ‖ key ‖
`]]]` (CRYPTO-ID-1, CRYPTO-WIRE-1; vectors W1, I1 to I9). For RFC 8032's
TEST 1 public key (I1) the result is
`1759110845e57d2058d531c139077e9cac59b03f118a42f7e83dd2259ec3038c`.

Reason: the pinned CapTP draft (upstream `captp-public-identifier`) defines
the Public Identifier as "1. Serialize the per session public key [as
described here](#public-key). 2. SHA256 hash of the result produced in step
1. 3. SHA256 hash of the result produced in step 2.", and its Public Key
section gives the key as
`['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q q_value]]]`.
"Serialize" is read as Syrup encoding, the sense in which
`desc:sig-envelope` says "Fully serialize to a CapTP object to Syrup
octets". Every peer observes the result: the Session ID is computed from
both Public Identifiers (CRYPTO-SID-1), and crossed-hellos resolution
compares them, so two peers with different preimages compute different
Session IDs and disagree on which session survives. The ocapn-test-suite at
31f0b80 (`utils/captp.py`, which hashes `self.public_key.to_syrup()`) and
Endo at endojs/endo 04974c8 (read from source; I1's identifier was derived
from that code, not run in Endo) hash these 96 bytes, so the identifiers in
table I are the ones both compute.

## Alternatives

- **Hash `32:` followed by the key (35 bytes), the Syrup encoding of a key
  given as a bare 32-byte ByteArray**: CRYPTO-ID-1 changes, I1's identifier
  becomes `51a54b65…2a0487`, and tables I, D and C and vector SV6 change. The
  pinned draft's key is the list, not a bare ByteArray, and every Public
  Identifier and Session ID would differ from the test suite's and Endo's.
- **Hash the raw 32 key bytes**: CRYPTO-ID-1 changes and I1's identifier
  becomes `88d25bd4…c958be`, with the same tables changing and the same loss.
