---
id: crypto-0011
kind: hole
about: [CRYPTO-PRIV-1]
found-by: adversary-checks
class: clarification
status: open
blocks: false
evidence: []
---
# The node does not say what calling the PrivateKey constructor does

Mutants `cond-bdbdac42` and `guard-6851d9e4` (`keys.ts:30`) survive the full
mutation run of 2026-12-06 and were classified `unpromised`. Each removes the
constructor's guard. In the locked unit `Reflect.construct(PrivateKey, [])`
throws a `TypeError`; with either mutant it returns an object for which
`instanceof PrivateKey` is `true`. That object is not a genuine key: `sign`,
`signValue` and `publicKeyOf` still throw `TypeError` for it, as
CRYPTO-PRIV-1 requires.

The node's contract comment says that only `keyPairFromSeed` and
`generateKeyPair` create instances, and CRYPTO-PRIV-1 says a genuine key
satisfies `instanceof PrivateKey`. No requirement says what calling the
constructor does, and none says that `instanceof PrivateKey` implies a
genuine key. A caller that uses `instanceof PrivateKey` as its test for a
genuine key depends on the unstated behaviour.

## Resolution

Proposed: CRYPTO-PRIV-1 states that calling the `PrivateKey` constructor,
with or without `new` and by `Reflect.construct`, throws a `TypeError`, with
a vector for it. To be applied at the node's next revision.
