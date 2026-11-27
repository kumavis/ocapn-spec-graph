---
id: strict-rfc8032-verification
kind: decision
status: decided
affects: [CRYPTO-VER-1, CRYPTO-VER-2]
sources: [upstream:captp-signature, crypto#D3, crypto#Q2, divergences#38]
---
# Ed25519 verification is strict RFC 8032, cofactorless

## Decision

Verification enforces S < L, decodes the public key strictly (y < p, no x = 0
with sign bit; a byte test in front of OpenSSL's lenient decoding) and checks
the cofactorless equation by R's canonical encoding. Chosen by the PM (item 38)
and the crypto author (D3); the drafts are silent and other implementations'
rules were not surveyed.

Triage: needs-owner — security-relevant and changes which signatures verify; the drafts are silent and peers were not surveyed.

## Alternatives

- **Cofactored or ZIP-215 verification, or lenient key decoding**: CRYPTO-VER-1
  and CRYPTO-VER-2 change; vectors N19-N22, N25 and possibly P1-P5 flip. Not
  chosen: strictness gives each key point one accepted encoding, which matters
  because the Public ID hashes key bytes. Only adversarial signatures are
  affected.

## Endo

Endo calls `ed25519.verify(sigBytes, msgUint8, pkUint8)` with no options
(`packages/ocapn/src/cryptography.js:106`). The library is `@noble/curves` `^1.9.0`
(`packages/ocapn/package.json:50`), which yarn.lock resolves to 1.9.0. Its default there is ZIP-215
(`esm/abstract/edwards.js:16` `const VERIFY_DEFAULT = { zip215: true };`). That means:
- S < L is enforced (`edwards.js:397` `SB = G.multiplyUnsafe(s); // 0 <= s < l is done inside`);
- the key and R decode leniently, with y < 2^256 allowed (`edwards.js:393` `zip215=true: 0 <= y < MASK`);
- the equation is cofactored (`edwards.js:406-408` `// [8][S]B = [8]R + [8][k]A'` …
  `.clearCofactor().equals(Point.ZERO)`);
- R is compared as a point, not by its encoding.

Endo-verdict: differs-big
Endo-change: CRYPTO-VER-1/VER-2 and the Contract comment "Strict RFC 8032 verification, cofactorless" become ZIP-215: vectors N19-N22 and N25 (non-canonical key/R, cofactored-only) flip to true. Drafts are silent.

Ruling (2026-11-26, owner): keep strict RFC 8032 verification; Endo's ZIP-215 behaviour is not copied.
