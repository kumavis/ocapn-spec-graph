---
id: follow-nov-2026-drafts
kind: decision
status: decided
affects: [MSG-REC-1, MSG-REC-2, MSG-DEC-1, MSG-DEC-3, MSG-CONST-1, CRYPTO-CONST-1, CRYPTO-SIGN-1, CRYPTO-ID-1, CRYPTO-SID-1, CRYPTO-WIRE-1, CRYPTO-WIRE-2, CRYPTO-WIRE-3, CRYPTO-WIRE-4]
sources: [upstream:captp-op-start-session, upstream:captp-public-key, upstream:captp-signature, upstream:locators-peer-syrup, upstream:notation-value]
---
# CapTP messages, keys and signatures take the shapes of the draft at ocapn/ocapn d05fd19, not those of the November 2026 drafts

## Decision

The CapTP wire shapes are those of `draft-specifications/CapTP
Specification.md` at ocapn/ocapn d05fd192be530b448e6d80c14714b9ff16644c4e,
the commit `spec/sources.json` pins:

- `op:start-session` has 4 fields (version, session key, location, location
  signature) and no `crypto-version`; `op:deliver` has 4 fields and no
  listen-mode; there is no `op:deliver-only`; `op:get`, `op:index` and
  `op:untag` exist (MSG-REC-1, MSG-REC-2, MSG-DEC-1).
- A public key travels as
  `['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q q]]]` and a
  signature as `['sig-val ['eddsa ['r r] ['s s]]]`, with `q`, `r` and `s`
  32-byte ByteArrays (CRYPTO-WIRE-1 to CRYPTO-WIRE-4), and the Public
  Identifier hashes the Syrup encoding of that key list (CRYPTO-ID-1).
- The November 2026 draft shapes, 5-field `op:start-session` with a
  crypto-version, 5-field `op:deliver` with a listen-mode, raw ByteArray keys
  and signatures, and `op:deliver-only`, are malformed (MSG-DEC-3).

Model.md, Notation.md, Locators.md and Netlayers.md are the same at both
draft commits, so the syrup and locators units do not depend on this choice.

Reason: the peers and checks that exist speak this dialect: Endo at
endojs/endo 04974c8, Goblins at d42d3a4 and 2771da6, and the ocapn-test-suite
at 31f0b80, and none of them speaks the November changes. Targeting it lets
this implementation be checked against the test suite and hold sessions with
Endo and Goblins. A peer that follows the November drafts gets
`WRONG_ARITY`, `UNKNOWN_OP` or a field error for its messages.

## Alternatives

- **The November 2026 drafts**: MSG-REC-1, MSG-REC-2, MSG-DEC-1, MSG-DEC-3,
  CRYPTO-ID-1 and CRYPTO-WIRE-1 to CRYPTO-WIRE-4 change (5-field
  `op:start-session` and `op:deliver`, `op:deliver-only`, keys and signatures
  as bare ByteArrays, a Public Identifier over the bare key). No known
  implementation or test suite speaks that dialect, so nothing could check
  this one against another.
- **Both dialects, the November drafts plus a compatibility profile**: the
  messages and crypto units carry two sets of shapes, with requirements and
  vectors for each, and the November set still has no peer to check it
  against.
