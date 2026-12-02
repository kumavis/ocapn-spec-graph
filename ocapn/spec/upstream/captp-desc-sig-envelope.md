---
id: captp-desc-sig-envelope
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: desc:sig-envelope
lines: 928-951
sha256: b7328dcfd45a84c3aa2aa68416948633f5971d0f43fd8da427144b3aac34cc9d
affects: [MSG-REC-1, MSG-SIG-4, MSG-SIG-5, MSG-SIG-6, CRYPTO-SIGN-3, CRYPTO-VER-4]
---
`<desc:sig-envelope signed signature>` (`captp-object`; Signature) carries a
CapTP object and a signature on "the binary data of the serialized CapTP
object": serialize the object fully to Syrup octets, sign them with the
private key, and build the envelope with "the (original, unserialized) CapTP
object" and the signature. On receipt the signature must be valid under the
corresponding public key, otherwise the operation should be aborted.
`signed` is the object itself, since Syrup's canonicalization "allows for
serialization to always produce the same result".
