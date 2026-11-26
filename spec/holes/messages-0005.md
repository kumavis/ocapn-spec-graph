---
id: messages-0005
kind: hole
about: [MSG-REC-1, MSG-CONST-1, MSG-SIG-2]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Which crypto-version string does op:start-session carry?

This is Q2 of the messages node (an owner decision, starred). CapTP:499 and
CapTP:521 give different `crypto-version` strings. This node accepts both on
decode and emits one, which is the interoperable reading of an upstream
document that contradicts itself.

The vectors that tell the readings apart are OP1–OP3 (the emitted string)
and a start-session carrying the other string, which is accepted today.

## Resolution

The owner asks upstream which string is meant. If it settles on one, record a
decision node that affects MSG-REC-1 (the set of versions), MSG-CONST-1 and
MSG-SIG-2 (the emitted string). Then OP1–OP3, SG1, SG2 and SV5 change, and
decoding the other string becomes an `UNSUPPORTED_VERSION` vector.

Resolved (2026-11-26, messages revision 2): void: `op:start-session` has no `crypto-version` at d05fd19 (decision `crypto-version-strings`, final Ruling). `CRYPTO_VERSION` and the `cryptoVersion` field are removed; MF47 shows the November 5-field form is `WRONG_ARITY`.

## Endo

See decisions/crypto-version-strings: Endo's op:start-session has no crypto-version field at all, verdict conflicts-with-drafts.
