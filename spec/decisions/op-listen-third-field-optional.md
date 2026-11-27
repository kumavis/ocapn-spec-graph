---
id: op-listen-third-field-optional
kind: decision
status: decided
affects: [MSG-REC-1, MSG-RT-1]
sources: []
---
# `op:listen` is emitted with three fields; the third is optional on receipt

## Decision

Decided by the owner (2026-11-27). `op:listen` is emitted as
`<op:listen to-desc listen-desc wants-partial>` with a Boolean third field,
which is what Endo, Goblins and the Python test suite send and require. On
receipt the third field is optional: a two-field `op:listen`, the form in the
pinned draft (d05fd19), is accepted and means `wants-partial` false.

This is the working choice the messages node already implements (its D2 and
MSG-REC-1 / MSG-DEC-1), now confirmed. A two-field listen re-encodes with
three fields, so it is the one stated exception to the byte-identical round
trip (MSG-RT-1).

History: the owner first said to accept three to match the other clients; a
three-only revision of the node was drafted and then dropped, uncommitted,
when the owner said the optional argument is fine.

## Alternatives

- **Exactly three fields; a two-field listen is malformed**: no round-trip
  exception, but rejects a peer that follows the pinned draft. Considered and
  dropped.
- **Two fields, as the pinned draft says**: cannot interoperate with any
  existing implementation. Rejected.
