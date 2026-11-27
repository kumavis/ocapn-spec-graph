---
id: opaque-private-key
kind: decision
status: convention
affects: [CRYPTO-PRIV-1, CRYPTO-PRIV-2, CRYPTO-PRIV-3, CRYPTO-PRIV-4, CRYPTO-PRIV-5, CRYPTO-KEY-3, CRYPTO-KEY-4, CRYPTO-KEY-5, CRYPTO-SIGN-2, CRYPTO-SIGN-3]
sources: [crypto#D8]
---
# A private key is an opaque, branded class instance

## Decision

Key material lives in `#private` state of a frozen `PrivateKey` with no own
properties; `toJSON` throws, `util.inspect` shows `PrivateKey <redacted>`,
`structuredClone` loses it, `encode` rejects it, and forged look-alikes fail a
brand check. Nothing exports the key. Chosen by the crypto author (D8).

Triage: convention — TypeScript key object shape; keys never travel.

## Alternatives

- **Raw 32-byte seed in a `Uint8Array`**: all CRYPTO-PRIV-* and KEY-3..5
  change; the seed would be indistinguishable from data and could be logged or
  sent. Not chosen.
- **Node `KeyObject`**: CRYPTO-PRIV-* change; it is inspectable and exportable.
  Not chosen.
