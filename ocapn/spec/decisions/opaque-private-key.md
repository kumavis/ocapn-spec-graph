---
id: opaque-private-key
kind: decision
status: convention
affects: [CRYPTO-PRIV-1, CRYPTO-PRIV-2, CRYPTO-PRIV-3, CRYPTO-PRIV-4, CRYPTO-PRIV-5, CRYPTO-KEY-3, CRYPTO-KEY-4, CRYPTO-KEY-5, CRYPTO-SIGN-2, CRYPTO-SIGN-3]
sources: []
---
# A private key is an opaque PrivateKey instance from which no property, serialisation, clone, rendering or encoding yields the key material

## Decision

A private key is an instance of the class `PrivateKey`, created only by
`keyPairFromSeed` and `generateKeyPair` (CRYPTO-PRIV-1, CRYPTO-KEY-3). Only
such a *genuine* key is accepted: `sign`, `signValue` and `publicKeyOf` throw
`TypeError` for any other value, a `structuredClone` of a genuine key
included (CRYPTO-PRIV-1, CRYPTO-SIGN-2, CRYPTO-SIGN-3, CRYPTO-KEY-5; vectors
T18, T20, K6). A genuine key:

- has no own properties, and `structuredClone` of it has none either
  (CRYPTO-PRIV-2; K1, K6);
- throws `CryptoError` `PRIVATE_KEY_EXPORT` from `toJSON`, so
  `JSON.stringify` of anything containing it throws (CRYPTO-PRIV-3; K2);
- renders, through `util.inspect`, `util.format` and `String`, to text that
  contains none of the seed, hash or scalar fragments of vector K3
  (CRYPTO-PRIV-4);
- is rejected by syrup `encode` with `INVALID_VALUE` (CRYPTO-PRIV-5; K5);
- holds its own copy of what it needs, so mutating the seed or the returned
  `publicKey` afterwards changes nothing (CRYPTO-KEY-4; K8).

No function returns the seed or the private scalar; `publicKeyOf` returns
only a new copy of the public key (CRYPTO-KEY-5; K9). The exact
`util.inspect` text, the prototype's shape and whether the instance is
frozen are not specified.

Reason: a seed held in a `Uint8Array` is indistinguishable from data, so it
could be logged, stringified, Syrup-encoded and sent to a peer by accident;
with an opaque key every such path fails or prints nothing of the key. The
key never travels on the wire, and the choice is the shape of the key
object in the JS API.

## Alternatives

- **The raw 32-byte seed in a `Uint8Array`**: CRYPTO-PRIV-1 to CRYPTO-PRIV-5
  and CRYPTO-KEY-3 to CRYPTO-KEY-5 change and table K goes; the seed could
  be logged, stringified or encoded like any byte array.
- **A `node:crypto` `KeyObject`**: CRYPTO-PRIV-1 to CRYPTO-PRIV-5 change; a
  `KeyObject` can be inspected and exported, so the key material could be
  read back.
