---
id: sign-canonical-encoding
kind: decision
status: decided
affects: [CRYPTO-SIGN-3, CRYPTO-VER-4, CRYPTO-VER-5, MSG-SIG-3, MSG-SIG-4, MSG-SIG-5, MSG-SIG-6]
sources: [upstream:captp-desc-sig-envelope]
---
# A signature covers the canonical Syrup encoding of a value; a received signature is verified over the re-encoding of the decoded value, never over the received bytes

## Decision

`signValue(privateKey, value)` signs the bytes `encode(value)` (CRYPTO-SIGN-3),
so the entry order of a struct in `value` does not change the signature
(vectors SV4, SV5). `verifyValue(publicKey, value, signature)` re-encodes
`value` with `encode` and verifies the signature over those bytes, never over
bytes that were received (CRYPTO-VER-4). For every byte string `b` that syrup
`decode` accepts with default options, `verifyValue(pk, decode(b), s)` equals
`verify(pk, b, s)` (CRYPTO-VER-5). messages applies this to both signed
structures: the location signature of `op:start-session` covers the encoding
of `<my-location LOC>` (MSG-SIG-3), and a `desc:sig-envelope` signature covers
the encoding of the `signed` descriptor, on signing and on verifying
(MSG-SIG-4, MSG-SIG-5). In both, the signed bytes are the canonical encoding
of the inner record, equal to its bytes as they arrived (MSG-SIG-6).

Reason: the pinned CapTP draft (upstream `captp-desc-sig-envelope`) signs
the serialized object, carries the object itself and relies on Syrup's
canonical form: "1. Fully serialize to a CapTP object to Syrup octets. 2.
Sign the result of step 1 using the private key", and "The value of `signed`
should be the object itself (opposed to the binary data produced via
serialization in step 1). Syrup itself provides canonicalization, which
allows for serialization to always produce the same result." Syrup decoding
here accepts only canonical input (decision `strict-syrup-decoding`,
SYRUP-DEC-17), so re-encoding a decoded value gives exactly the received
bytes, and a verified signature covers exactly what the signer signed. No
codec has to keep the raw bytes of signed sub-records. A peer that signs a
non-canonical encoding fails earlier: its bytes do not decode. Endo at
04974c8 (read from source, not run) also signs the re-encoding and verifies by
re-encoding the decoded value, so a signature either side makes over a
canonically encoded value verifies on the other.

## Alternatives

- **Verify over the received bytes**: CRYPTO-VER-4, CRYPTO-VER-5, MSG-SIG-3,
  MSG-SIG-5 and MSG-SIG-6 change, and the decoders of syrup and messages must
  return the raw byte slice of every signed sub-record (a contract change).
  It lost because, with strict decoding, it gives the same answer as
  re-encoding while adding raw-byte plumbing through every codec.
