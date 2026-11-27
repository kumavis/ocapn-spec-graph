---
id: locators-0015
kind: hole
about: [LOC-ERR-3, LOC-CTOR-3]
found-by: adversary-code
class: outside-contract
status: open
blocks: false
evidence: [spec/holes/evidence/locators/LOC-ERR-3_LOC-CTOR-3_detached-swiss.test.mjs]
---
# "Nothing else is thrown" does not hold for detached or out-of-bounds byte views

The adversarial code review of generation 2 found that a swiss number whose
buffer has been detached, or a view on a resizable ArrayBuffer shrunk until
the view is out of bounds, makes `sturdyRef`, `formatUri`, `sturdyRefToSyrup`
and `sturdyRefFromSyrup` throw a raw `TypeError` (the copy calls
`Uint8Array.prototype.set` on it). LOC-ERR-3 and the Throws bullet say
absolutely that nothing but `LocatorError` is thrown.

Adjudication: not a code fault. These units are called only by our own layers
(decision `closed-world-contracts`), which never pass detached or resizable
views. The defect is the absolute wording. The same review found that a
`Uint8Array` from another realm is accepted by `sturdyRef` but refused by
`sturdyRefFromSyrup`; that is outside the contract for the same reason.

## Resolution

Proposed: narrow LOC-ERR-3 and the Throws bullet to "for arguments whose byte
arrays are attached, in-bounds views created in this realm", and say that
detached, out-of-bounds and cross-realm arrays are outside the contract. No
vector is added.
