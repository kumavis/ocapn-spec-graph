---
id: target-pre-september-drafts
kind: decision
status: decided
affects: [crypto, messages]
sources: []
---
# messages and crypto follow the CapTP draft at ocapn/ocapn d05fd19, the dialect Endo, Goblins and the test suite speak

## Decision

The CapTP draft and the Implementation Guide are those of ocapn/ocapn commit
d05fd192be530b448e6d80c14714b9ff16644c4e, the last commit before PR #288. At
that commit:

- `op:start-session` has 4 fields and no `crypto-version`;
- public keys and signatures are gcrypt-style Syrup lists,
  `['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q …]]]` and
  `['sig-val ['eddsa ['r …] ['s …]]]`, and the Public Identifier is SHA-256
  applied twice to the Syrup encoding of that public-key list (CRYPTO-ID-1);
- `op:deliver` has 4 fields and its `resolve-me-desc` may be `false`; there
  is no `op:deliver-only` and no listen-mode;
- `op:get`, `op:index` and `op:untag` exist.

messages emits and accepts exactly these shapes (MSG-REC-1) and rejects the
November 2026 draft shapes as malformed (MSG-DEC-3); crypto builds and parses
the list forms. Model.md, Notation.md, Locators.md and Netlayers.md are the
same at this commit as in the November 2026 drafts, so syrup and locators are
unaffected. Where the pinned draft is silent or ambiguous, the requirements
follow what Endo at 04974c8, Goblins at d42d3a4 and 2771da6 and the test suite
at 31f0b80 send and accept where they agree.

Reason: these three implementations speak this dialect, and none speaks the
changes made upstream between September and November 2026: PR #288 (the
crypto representation), PR #293 (`op:deliver-only` restored and the
pipelining operations removed) and PR #294 (`listen-mode`). With this
target, the test suite can be run against this implementation and sessions
with Endo and Goblins can start; with the November drafts, none can. A peer
that implements those later PRs cannot start a session with this
implementation. The pinned draft says of its key and signature lists:
"These representations are considered temporary and we are anticipating
replacing them, probably with record-based representations"; when they are
replaced upstream, CRYPTO-WIRE-1 to CRYPTO-WIRE-4 and CRYPTO-ID-1 are the
requirements that move.

## Alternatives

- **Follow the November 2026 drafts**: MSG-REC-1, MSG-DEC-1, MSG-DEC-3, the
  crypto wire requirements and CRYPTO-ID-1 change (5-field
  `op:start-session` with `crypto-version`, raw ByteArray keys and
  signatures, `op:deliver-only`, listen-mode). It lost because no
  implementation or test suite speaks that dialect, so there would be nothing
  to interoperate with or test against.
- **The November 2026 drafts plus a compatibility profile for this
  dialect**: messages and crypto carry two dialects and a per-session switch.
  It lost because a single dialect gives the same interoperation with one
  encoder and decoder path.
