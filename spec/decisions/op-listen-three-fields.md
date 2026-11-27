---
id: op-listen-three-fields
kind: decision
status: decided
affects: [MSG-REC-1, MSG-RT-1]
sources: []
---
# `op:listen` has exactly three fields, as the other implementations send it

## Decision

Decided by the owner (2026-11-27): match the other clients. `op:listen` is
`<op:listen to-desc listen-desc wants-partial>` with a Boolean third field. It
is emitted with three fields and accepted ONLY with three; a two-field
`op:listen` is malformed (wrong arity).

The pinned draft (d05fd19) shows two fields: the `wants-partial` field was
removed from the draft in March 2026 (PR #252), but Endo, Goblins and the
Python test suite never followed and all send and require three. This is the
one place the spec follows the implementations against the pinned draft.

The messages node does not yet reflect this: it accepts two or three fields
(the earlier working choice), which made a two-field listen the one exception
to the byte-identical round trip. See hole messages-0012.

## Alternatives

- **Emit three, accept two or three**: the earlier working choice; tolerant of
  a draft-following peer, at the cost of a round-trip exception. Rejected.
- **Two fields, as the pinned draft says**: cannot interoperate with any
  existing implementation. Rejected.
