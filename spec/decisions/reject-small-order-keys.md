---
id: reject-small-order-keys
kind: decision
status: decided
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [crypto#D3, crypto#Q3]
---
# Small-order public keys are rejected

## Decision

Decided by the owner: reject small-order public keys, and keep requiring the
key length (32 bytes). This reverses the crypto author's working choice (D3),
which accepted them because RFC 8032 does not require the check and
`node:crypto` does not offer it. With the identity key, R = identity and S = 0
verifies every message.

The crypto node does NOT yet reflect this decision: CRYPTO-VER-1 and
CRYPTO-VER-2 still accept small-order keys, and vectors P1-P5 expect `true`.
See hole crypto-0008.

Not yet settled by the owner: whether mixed-order keys (a prime-order point
plus a small-order component) are also rejected, and whether the check lives
in `verify` or where a session starts.

## Alternatives

- **Accept small-order keys (the previous working choice)**: no change to the
  current node. Rejected by the owner.
- **Reject only the 8 small-order points**: a byte comparison against their
  canonical encodings; no arithmetic.
- **Also reject mixed-order keys**: needs multiplication by the group order L,
  so BigInt point arithmetic in the unit.
- **Reject at op:start-session instead of in `verify`**: no crypto requirement
  changes; a future session requirement is added.

## Endo

Endo has no small-order or mixed-order check, either in `verify` or at session start. At
`op:start-session` it builds the key directly from the received bytes:
`packages/ocapn/src/client/handshake.js:166` `const peerPublicKey = makeOcapnPublicKey(sessionPublicKey.q);`.
It then verifies with `ed25519.verify(sigBytes, msgUint8, pkUint8)` (`packages/ocapn/src/cryptography.js:106`),
from `@noble/curves` 1.9.0. That library's default is `zip215: true`
(`esm/abstract/edwards.js:16`), and it skips its own small-order test in that mode:
`edwards.js:402` `if (!zip215 && A.isSmallOrder()) return false;`. The cofactored equation (`edwards.js:407-408`)
also ignores any torsion component, so small-order and mixed-order keys are both accepted.
Key length is checked: the codec requires 32 bytes (`packages/ocapn/src/codecs/components.js:127`
`bytestringWithLength('OcapnPublicKeyEccQValue', 32)`), as does `cryptography.js:161-162`
`if (publicKeyDescriptor.q.byteLength !== 32)`. noble throws on any other length (`edwards.js:384`).

Endo-verdict: differs-small
Endo-change: Endo matches the reversed working choice: accept small-order keys (CRYPTO-VER-1/VER-2 unchanged, P1-P5 stay `true`). The owner's decision goes beyond Endo, so this is highlighted rather than changed.

Ruling (2026-11-26, owner): as proposed by the PM and accepted with the other choices: `verify` returns false for a public key that is one of the 8 small-order points (a comparison against their canonical encodings). Mixed-order keys are not checked. Endo has no such check; this goes beyond it.

Ruling (2026-11-26, owner): the owner left this to judgment: expect well-generated keys and reject anything odd. So: `verify` returns false for the 8 small-order points (a byte comparison), and the unit gains `isValidPublicKey(key)`, a full check (canonical encoding, on the curve, in the prime-order subgroup, so mixed-order keys fail) meant to be run once when a key is first received (session start, handoff), since the subgroup test needs a scalar multiplication. This supersedes the earlier 'mixed-order keys are not checked'.
