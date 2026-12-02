---
id: swiss-num-bytes
kind: decision
status: decided
affects: [LOC-VAL-6, LOC-SYR-2, LOC-SYR-5, LOC-SYR-6, LOC-TYPE-2, LOC-CTOR-3, LOC-URIP-11]
sources: [upstream:captp-bootstrap-fetch, upstream:locators-sturdyref, upstream:locators-sturdyref-syrup, upstream:ig-sturdyrefs]
---
# The swiss number is a byte string: a Syrup ByteArray in-band, a `Uint8Array` in the API, decoded bytes in a URI

## Decision

A sturdyref's `swissNum` is a `Uint8Array`: `sturdyRef` copies exactly the
bytes of the argument's view into a fresh plain `Uint8Array` (LOC-CTOR-3,
LOC-TYPE-2), and any byte values are allowed (LOC-VAL-6). `sturdyRefToSyrup`
writes it as a Syrup ByteArray (LOC-SYR-2). `sturdyRefFromSyrup` throws
`BAD_FIELD_TYPE` when the second field is not a `Uint8Array`, so a String
swiss number is rejected (LOC-SYR-6 step 5, LOC-SYR-5; vectors F29, F30). In a
URI the segment after `/s/` is decoded to bytes and never decoded as UTF-8
(LOC-URIP-11; the encoding is decision `swiss-uri-percent-encoding`).

Reason: the swiss number exists to be passed to the bootstrap object's
`fetch`, and the pinned CapTP draft says it "need[s] a `swiss-number` which is
a Binary Data type" (upstream `captp-bootstrap-fetch`); the pinned
Implementation Guide gives `swiss-num> ; Binary data which identifies a
specific object` (upstream `ig-sturdyrefs`). The pinned Locators.md calls it
"Swiss number: string used to obtain an object" and "swiss-num: String which
identifies the object" (upstream `locators-sturdyref`,
`locators-sturdyref-syrup`); this choice departs from that text and reads it
as a byte string, because a String would need a conversion to the bytes
`fetch` takes that no draft defines. The test suite at 31f0b80 fetches with
byte strings such as `b"gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB"` (the bytes of
vector U27), and Endo at 04974c8 (read from source, not run) reads and writes
the field as a Syrup bytestring and rejects a String there; so their
sturdyrefs are accepted here and ours there. A peer that writes a String swiss
number, as Locators.md's text suggests, gets `BAD_FIELD_TYPE`.

## Alternatives

- **String swiss numbers, as Locators.md's text reads**: `swissNum` becomes a
  `string`, and LOC-VAL-6, LOC-SYR-2, LOC-SYR-5, LOC-SYR-6, LOC-TYPE-2,
  LOC-CTOR-3 and LOC-URIP-11 change; F29 succeeds, and every sturdyref vector
  of tables U, S and C changes. It lost because `fetch` takes Binary Data, and
  the sturdyrefs of the test suite and of Endo would be rejected.
