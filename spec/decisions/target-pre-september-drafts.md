---
id: target-pre-september-drafts
kind: decision
status: decided
affects: [crypto, messages]
sources: []
---
# The spec targets the protocol as drafted before September 2026

## Decision

Decided by the owner (2026-11-26). The CapTP draft is pinned at ocapn/ocapn
commit d05fd192be530b448e6d80c14714b9ff16644c4e (2026-08-16), the last commit
before PR #288. This supersedes decision `follow-nov-2026-drafts`.

Reason: every implementation found speaks this dialect and none speaks the
September to November changes yet: Endo (04974c8), Goblins (d42d3a4 and the
newest reachable commit, 2771da6) and the Python test suite (main, 31f0b80).
Targeting it gives external checks we otherwise lack: the test suite, and live
sessions with Endo and Goblins.

What differs from the November drafts (only `CapTP Specification.md` and the
Implementation Guide changed between the two pins; Model, Notation, Locators
and Netlayers are identical):

- `op:start-session` has 4 fields, no `crypto-version`.
- Public keys and signatures are gcrypt-style nested lists
  (`['public-key ['ecc ['curve 'Ed25519] ['flags 'eddsa] ['q …]]]`,
  `['sig-val ['eddsa ['r …] ['s …]]]`), and the Public Identifier hashes the
  Syrup encoding of that public-key structure.
- `op:deliver` has 4 fields; `resolve-me-desc` may be `false`; there is no
  `op:deliver-only` and no `listen-mode`.
- `op:get`, `op:index` and `op:untag` exist.

Where this draft is silent or ambiguous, the three implementations are the
reference (they agree with each other).

Known conflict, awaiting the owner: at this pin `op:listen` has two fields, but
all three implementations send and require a third, a Boolean `wants-partial`.
Working choice: emit three fields, accept two or three.

The three later upstream changes (PR #288 crypto representation, #293
`op:deliver-only` restored and pipelining ops removed, #294 `listen-mode`) are
to be adopted when the implementations and the test suite adopt them.

## Alternatives

- **Follow the November drafts** (the previous decision): nothing to
  interoperate with or test against today. Superseded.
- **November drafts plus a compatibility profile**: two dialects in `messages`
  and `crypto`. Considered; the owner chose a single dialect instead.
