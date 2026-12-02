---
id: fresh-byte-arrays
kind: decision
status: convention
affects: [SYRUP-TYPE-4, SYRUP-ENC-8, SYRUP-ENC-16, SYRUP-OPT-3, SYRUP-STREAM-4, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3, CRYPTO-KEY-4, CRYPTO-RAND-3, LOC-TYPE-2, LOC-CTOR-3, LOC-SYR-2, LOC-SYR-6, MSG-TYPE-1, MSG-ENC-2, MSG-FRAME-5]
sources: []
---
# A byte argument may be any Uint8Array view, Buffer included; every byte array returned is a new plain Uint8Array that owns its buffer

## Decision

- **Arguments.** A `Uint8Array` argument means exactly the bytes of its view,
  from `byteOffset` for `byteLength` bytes, and a `Buffer` or any other
  subclass is accepted (SYRUP-ENC-8, SYRUP-OPT-3, CRYPTO-OUT-2, LOC-CTOR-3,
  MSG-FRAME-5; vectors E5, E6, O8, O24, T22, T23, G7, G8).
- **Results.** Every `Uint8Array` a unit returns, alone or inside a returned
  value, is a new plain `Uint8Array` (prototype `Uint8Array.prototype`, never
  a `Buffer`) with `byteOffset === 0` and `byteLength === buffer.byteLength`,
  sharing memory with no argument and no other result (SYRUP-TYPE-4,
  SYRUP-ENC-16, CRYPTO-OUT-1, LOC-TYPE-2, LOC-SYR-2, LOC-SYR-6, MSG-TYPE-1,
  MSG-ENC-2; O38, G6, G8, W11, W12, C45). The one exception is a value a
  requirement keeps by identity, such as a message's `args` (MSG-TYPE-1).
- **No retention, no mutation.** No function mutates its arguments, and
  none keeps a reference to a caller's array: a stream `push` behaves as if
  it copied its chunk (SYRUP-STREAM-4, MSG-FRAME-5; S26, S27), a private key
  holds its own copy of the seed (CRYPTO-KEY-4; K8), the bytes a
  `RandomSource` returns are copied (CRYPTO-RAND-3; G6), and mutating an
  argument after a call changes no result (CRYPTO-OUT-3).

Reason: a caller that reuses or mutates its buffer after a call cannot
alter a decoded or returned value,
and a returned value can be kept or shared without a copy. Accepting any
view lets a caller pass a `Buffer` or a slice of a larger buffer without
copying it first. `node:crypto` returns `Buffer`s, so crypto results are
copied into plain arrays; every unit then returns the same kind of array.
The choice is about memory ownership in the JS API and changes no byte on
the wire.

## Alternatives

- **Return `Buffer`s, or views into the input (zero-copy)**: SYRUP-TYPE-4,
  SYRUP-ENC-16, CRYPTO-OUT-1, LOC-TYPE-2, MSG-TYPE-1 and the other result
  requirements change, and O38 and W11 fail; a caller mutating its input
  after decoding would alter decoded values.
- **Reject subclasses and views with a non-zero offset**: SYRUP-ENC-8,
  SYRUP-OPT-3, CRYPTO-OUT-2 and LOC-CTOR-3 change, and E5, E6, O8, O24, T22,
  T23, G7 and G8 throw; a caller holding a `Buffer` or a subarray would have
  to copy it first.
