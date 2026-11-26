---
id: locators-0003
kind: hole
about: [LOC-TYPE-3]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# The prototype of each `[key, value]` hint entry is unstated

LOC-TYPE-3 says that a returned `hints` array has prototype
`Array.prototype`, and that each element is "a frozen array of length 2
holding two strings". It does not give the element's prototype.

- Reading A: each entry is a plain array.
- Reading B: an entry may be a frozen tuple-like object whose prototype is
  some other array subclass.

Callers that use `Array.isArray`, spread, or `instanceof Array` behave
differently between the two. The test that tells them apart is
`Object.getPrototypeOf(parseUri('ocapn://d.tcp?k=v').hints[0]) === Array.prototype`.
Attributed to the implementer (the source does not say).

## Resolution

Add to LOC-TYPE-3: "each element has prototype `Array.prototype` and no
holes." Add a check on a hint entry from each of `parseUri`, `peerFromSyrup`
and `peerLocator`.

Resolved (2026-11-26) by decision `closed-world-contracts`: prototype of a hint entry is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
