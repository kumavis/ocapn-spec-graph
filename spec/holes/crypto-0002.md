---
id: crypto-0002
kind: hole
about: [CRYPTO-KEY-3]
found-by: implementer
class: clarification
status: open
blocks: false
evidence: []
---
# KeyPair: non-enumerable own properties are not excluded

CRYPTO-KEY-3 says a `KeyPair` has "exactly the own enumerable properties
`publicKey` and `privateKey`". An object that also has a non-enumerable own
property (for example a hidden `seed` or symbol-keyed cache) satisfies it.
For a value that holds secret material, that matters.

- Reading A: `Reflect.ownKeys(kp)` is exactly `['publicKey', 'privateKey']`.
- Reading B: only `Object.keys(kp)` is pinned.

The test that tells them apart is `Reflect.ownKeys(generateKeyPair()).length === 2`.

## Resolution

Restate CRYPTO-KEY-3 with `Reflect.ownKeys` (reading A), as CRYPTO-PRIV-2
already does for keys. Add a G vector:
`Reflect.ownKeys(keyPairFromSeed(seed))` deep-equals
`['publicKey', 'privateKey']`.
