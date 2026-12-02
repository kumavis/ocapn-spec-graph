---
id: frozen-returned-values
kind: decision
status: decided
affects: [SYRUP-TYPE-3, SYRUP-PREFIX-1, SYRUP-STREAM-2, SYRUP-HELP-3, SYRUP-HELP-4, LOC-TYPE-1, LOC-TYPE-2, LOC-TYPE-3, MSG-TYPE-1, MSG-WALK-4, MSG-WALK-5, MSG-FRAME-5, CRYPTO-KEY-3, CRYPTO-WIRE-1, CRYPTO-WIRE-3]
sources: []
---
# Every object and array a unit returns is new and frozen; byte arrays are new but not frozen

## Decision

Each container, record and result object a unit returns is a new object
that satisfies `Object.isFrozen`, never `===` to an argument:

- **syrup**: every decoded list, struct, record, `entries` array, entry pair
  and `fields` array, and what `struct` and `record` return (SYRUP-TYPE-3,
  SYRUP-HELP-3, SYRUP-HELP-4);
  every `decodePrefix` result (SYRUP-PREFIX-1); every value a stream decoder
  delivers (SYRUP-STREAM-2).
- **crypto**: every `KeyPair` (CRYPTO-KEY-3; vector K7), and every list
  `publicKeyToSyrup` and `signatureToSyrup` return, inner lists included
  (CRYPTO-WIRE-1, CRYPTO-WIRE-3; W11).
- **locators**: every `PeerLocator` and `SturdyRef`, every hints array and
  each of its entries (LOC-TYPE-1 to LOC-TYPE-3).
- **messages**: every typed operation and descriptor, nested ones included,
  a plain object with prototype `Object.prototype`, and its gc lists
  (MSG-TYPE-1); the array `collectDescriptors` returns (MSG-WALK-4); every
  container `mapDescriptors` rebuilds (MSG-WALK-5); every operation a frame
  decoder delivers (MSG-FRAME-5).

Byte arrays are new but not frozen, since a typed array with elements cannot
be frozen (LOC-TYPE-2; `fresh-byte-arrays`). A value a requirement keeps by
identity is returned as given, neither copied nor frozen: a message's `args`
(MSG-TYPE-1), and the keys, values and label the syrup helpers keep.

Reason: a value one layer returns can be held and shared by later layers
without a defensive copy (a locator, for example, by every message that
carries it), and no holder can change what another sees. The choice is local to the JS API and changes no
byte on the wire.

## Alternatives

- **Mutable results, or class instances**: every listed requirement changes,
  with SYRUP-TYPE-3's and LOC-TYPE-1's checks and K7; each later layer would
  have to copy what it keeps.
