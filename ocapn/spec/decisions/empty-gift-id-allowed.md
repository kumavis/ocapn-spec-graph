---
id: empty-gift-id-allowed
kind: decision
status: decided
affects: [MSG-REC-1]
sources: [upstream:captp-d05-handoff-give]
---
# A `desc:handoff-give` with a 0-byte gift-id is accepted

## Decision

The lower bound of the `giftId` field of `desc:handoff-give` is 0 bytes: its
kind is bytes(0..1024) (MSG-REC-1), so a give whose `gift-id` is the empty
ByteArray decodes, encodes, and can be signed and verified like any other
(DE15, DE21, SG5, SV12). The upper bound is decided in `gift-id-length-range`.

Reason: the pinned draft types the field as a ByteArray with no length,
"`gift-id>           ; Gift ID (ByteArray)`", and constrains only how a
Gifter makes one: "This gift ID should be a randomly generated 32 byte
bytearray" (section `desc:handoff-give`, upstream record
`captp-d05-handoff-give`). A minimum of 1 byte would be a rule no pinned text
states. This unit never produces an empty gift-id itself: the crypto unit
generates 32 bytes (CRYPTO-GIFT-1). The choice is observable only by a Gifter
that sends an empty gift-id: its handoff is accepted here, where under a
minimum of 1 the Receiver could not read the give and the handoff would fail.
Endo at 04974c8 also reads the gift-id with no length check and uses it only
as part of a table key, so a give it accepts is accepted here.

## Alternatives

- **Require at least 1 byte**: MSG-REC-1's `giftId` becomes bytes(1..1024);
  DE15 and DE21 become `BAD_LENGTH` and SG5 and SV12 throw `BAD_LENGTH`. A
  handoff from a peer that sends an empty gift-id would fail, for a length the
  pinned draft does not forbid.
