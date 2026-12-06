---
id: crypto-0010
kind: hole
about: [CRYPTO-WIRE-2, CRYPTO-WIRE-4]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/crypto/mutation-2026-12-06/kill-CRYPTO-WIRE-2-CRYPTO-WIRE-4-list-is-array.test.ts]
---
# No check gives publicKeyFromSyrup or signatureFromSyrup an array-like object that is not an array

Mutants `cond-6223bedf` and `guard-b17fc2b8` (`wire.ts:22`) survive the full
mutation run of 2026-12-06. Each removes the `Array.isArray` test from the
helper that reads a list, so a record-shaped or struct-shaped object that
also has `length` and index properties is read as a list. The node defines a
list as a value for which `Array.isArray` is true. The checks give the two
functions arrays of the wrong length or content, and never a non-array with
the right `length` and elements.

The killing test builds such an object from a record (`kind`, `label`,
`fields`) and from a struct (`kind`, `entries`), puts it in each list
position of an otherwise valid public-key value and of an otherwise valid
signature value, and asserts that `publicKeyFromSyrup` and
`signatureFromSyrup` throw a `CryptoError` with code `MALFORMED_STRUCTURE`
each time. It fails on both mutants and passes on the locked unit.

## Resolution

Port the killing test into `gen/crypto/check/` as an `adv-` check, and promote
it into the node as vectors at the node's next revision.
