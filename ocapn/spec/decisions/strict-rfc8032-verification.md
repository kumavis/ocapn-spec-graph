---
id: strict-rfc8032-verification
kind: decision
status: decided
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [upstream:captp-signature]
---
# Ed25519 verify requires S < L, decodes the public key strictly and checks the cofactorless equation against R's exact bytes

## Decision

For a 32-byte public key `A` and a 64-byte signature `R` ‖ `Sb`, `verify`
returns `true` only if, besides the small-order test of
`reject-small-order-keys` (CRYPTO-VER-1 condition 1):

- S, the little-endian integer of `Sb`, is less than L (condition 2);
- `A` decodes strictly by RFC 8032 section 5.1.3: decoding fails if
  y ≥ p, if no square root exists, or if x = 0 with the sign bit x₀ = 1
  (condition 3);
- the 32-byte encoding of [S]B − [k]A′ equals `R` byte for byte, with
  k = SHA-512(`R` ‖ `A` ‖ message) mod L: the cofactorless equation
  (condition 4).

It returns `false` otherwise and makes no other check (CRYPTO-VER-1). So it
returns `false` when S ≥ L (vectors N7 to N11), for an off-curve key (N17),
for a non-canonical encoding of R (N23, N24), for a signature that satisfies
only the cofactored equation (N25), and for the 40 non-canonical key
encodings (N19 to N22), which CRYPTO-VER-2 also states as a byte test.

Reason: with strict decoding each curve point has exactly one accepted key
encoding. The Public Identifier hashes the key's bytes (CRYPTO-ID-1), so a
lenient decoder would accept several encodings of one point, each with its
own Public Identifier, that verify the same signatures. Only crafted inputs
are affected: every signature RFC 8032 signing produces verifies
(CRYPTO-VER-5). The pinned CapTP draft gives only the signature's structure
(upstream `captp-signature`: `['sig-val ['eddsa ['r r_value] ['s
s_value]]]`) and says the keys are "generated EdDSA with a SHA512 hash"; it
sets no verification rule, so this choice fills a gap and is observable by
any peer that sends crafted signatures or keys. Endo at endojs/endo 04974c8
(read from source) verifies with `@noble/curves` 1.9.0 in its default ZIP-215
mode: it requires S < L, decodes keys and R leniently (y < 2^256), checks the
cofactored equation and compares R as a point. So N19 to N22 and N25 are
`true` in Endo and `false` here; on every signature an RFC 8032 signer
produces, the two agree.

## Alternatives

- **Cofactored or ZIP-215 verification, or lenient key decoding**:
  CRYPTO-VER-1, CRYPTO-VER-2 and the contract's comment on `verify` change,
  and N19 to N22 and N25 become `true`. A point would then have several
  accepted key encodings with different Public Identifiers.
