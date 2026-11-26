---
id: no-legacy-shape-decoding
kind: decision
status: needs-owner
affects: [MSG-DEC-3, MSG-DEC-1, MSG-REC-1, MSG-REC-2]
sources: [upstream:ts-op-deliver, upstream:ts-op-listen, upstream:ts-op-start-session, messages#D1, divergences#18, divergences#20]
---
# Reject the test suite's older message shapes on decode

## Decision

The decoder rejects, like any malformed record, a 4-field `op:deliver` or
`op:start-session`, `f` as `resolve-me-desc`, Boolean listen modes and gcrypt
key/signature lists. Chosen by the messages author (D1), overriding the PM's
recommendation (items 18, 20) to decode leniently.

Triage: needs-owner — rejects a compatibility path for the test suite's older message shapes, against the PM's recommendation.

## Alternatives

- **Lenient decode (items 18, 20)**: MSG-REC-1/MSG-REC-2 gain alternative
  arities and kinds (4-field deliver with listen-mode 3 implied, `f` resolver
  as deliver-only, `f`/`t` mapped to modes 2/3), MSG-DEC-1 step 3 accepts two
  arities, and MSG-DEC-3 inverts. Not chosen: it breaks the byte round trip
  (MSG-RT-1) and the typed shapes.
