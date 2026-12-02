---
id: validate-at-every-entry-point
kind: decision
status: convention
affects: [LOC-VAL-8, LOC-CTOR-1, LOC-CTOR-3, MSG-ENC-1, MSG-ENC-3, MSG-RT-2, MSG-SIG-3, MSG-SIG-5, SYRUP-ENC-13, SYRUP-ENC-15]
sources: []
---
# Every function that takes a typed locator, operation or Syrup value validates it by the rules its decoder applies, so nothing it emits is rejected on the way back

## Decision

Every function that takes a typed value checks it, before doing anything
else, by the same rules the matching decoder applies to the wire form,
including value-level checks the TypeScript type cannot express, and accepts
any object of the right type, built by this unit or not, frozen or not:

- locators: `peerLocator`, `sturdyRef`, `peerToSyrup`, `sturdyRefToSyrup`,
  `locatorToSyrup`, `formatUri`, `samePeer` and `peerKey` validate each
  locator by LOC-VAL-7, with hints in any order, and compute their result
  from its normal form (LOC-VAL-8, LOC-CTOR-1, LOC-CTOR-3; vectors C32 to C38,
  K7, K8);
- messages: `opToSyrup` and `descToSyrup` check every field by the typed
  column of its kind, the version string, byte lengths and position ranges
  included (MSG-ENC-1; TE19), and `verifyStartSession` and
  `verifyEnvelope` validate their argument the same way first (MSG-SIG-3,
  MSG-SIG-5); so every accepted typed value has a normal form that the
  decoder returns (MSG-ENC-3, MSG-RT-2);
- syrup: `encode` identifies every value by its runtime type and checks it,
  reporting the first fault of a depth-first walk (SYRUP-ENC-13,
  SYRUP-ENC-15).

Reason: typed values are often built by callers from untrusted input, as
object literals or by copying fields, and the TypeScript type does not
exclude invalid content. Validating where they enter means this
implementation never emits a record, message or URI that its own decoder,
or a peer applying the same rules, rejects, and the round-trip requirements
(LOC-RT-1, LOC-RT-3, MSG-ENC-3, MSG-RT-2) hold for every accepted input
without a precondition. The choice is visible only to callers of these
units: an invalid typed value throws at the call instead of producing output.

## Alternatives

- **Trust typed inputs and validate only on decode**: LOC-VAL-8, MSG-ENC-1
  and SYRUP-ENC-13 shrink to type-level contracts, and MSG-ENC-3 and MSG-RT-2
  need a precondition; C32, C35 to C38, K7, K8 and TE19 return output instead
  of throwing. It lost because code building values from untrusted input
  could then emit messages that this implementation's decoder, and peers,
  reject.
