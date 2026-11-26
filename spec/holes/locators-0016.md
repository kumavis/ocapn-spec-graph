---
id: locators-0016
kind: hole
about: [LOC-CTOR-2, LOC-VAL-5]
found-by: adversary-code
class: clarification
status: open
blocks: false
evidence: []
---
# The Determinism bullet is unqualified; hint order can change the error code

The Contract's Determinism bullet says "The order of hint entries given to any
function never affects its output". LOC-CTOR-2 says that for invalid arguments
the reported code may depend on entry order, and LOC-VAL-5 checks entries in
the order given. `peerLocator('t','d',[['a','1'],['a','2'],['k'.repeat(65),'']])`
gives `DUPLICATE_HINT`; the same hints reversed give `BAD_HINT`. The code
follows LOC-VAL-5.

## Resolution

Proposed: the bullet says "for valid arguments". Add the pair above as a C
vector so the order dependence of the code is pinned.
