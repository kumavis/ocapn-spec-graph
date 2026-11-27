---
id: shared-0007
kind: hole
about: [syrup, LOC-VAL-2, LOC-SYR-4]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# Is a SyrupValue holding an ill-formed string inside dependants' contracts?

Syrup's `SyrupValue` type comment says a `string` "must be well-formed
Unicode". The locators contract puts "a `SyrupValue` argument that is not a
value the `syrup` contract's types describe" outside its contract. But
locators vector F22,
`peerFromSyrup(record(symbol('ocapn-peer'), [symbol('tcp'), '\uD800', false]))`
→ `BAD_DESIGNATOR`, passes exactly such a value. So does any decoded or
caller-built value in messages.

- Reading A: the comment is part of the type, so F22 is outside the contract
  and checks must not run it.
- Reading B: the type is `string`, and the comment only restates
  SYRUP-ENC-7, so F22 is inside the contract.

(The pending item also names C9, `peerLocator('tcp', '\uD800')`. That is a
plain string argument and does not involve a SyrupValue. It is inside the
contract in either reading.)

## Resolution

Choose B. Reword syrup's comment as "`string` → Syrup string (`encode` rejects
ill-formed strings: SYRUP-ENC-7)". This is a comment in the Contract, so it
regenerates syrup's dependants. In each dependant, state that ill-formed
strings inside a SyrupValue are inside its contract. F22 stays as the
distinguishing vector.

## Applied in syrup

Reading B in syrup: the `SyrupValue` comment now reads "encode rejects ill-formed strings: SYRUP-ENC-7", and the Contract's Helpers bullet states that ill-formed strings and symbol names, unregistered symbols and duplicate keys inside a `SyrupValue` are inside the contract of every function that takes one; only `encode` rejects them (vector H23). Left open for the dependants.

## Applied in locators

Reading B. The locators Contract's Closed-world bullet states that every `SyrupValue`, including one holding ill-formed strings or symbol names, unregistered symbols or duplicate struct keys, is inside the contract, and the requirements give its code: F22 (`BAD_DESIGNATOR`), F46 (`BAD_TRANSPORT` for an ill-formed symbol name), F44 (`BAD_FIELD_TYPE` for an unregistered symbol), F26 and F51 (`DUPLICATE_HINT`). Locators is the last node this hole lists, so it is resolved.
