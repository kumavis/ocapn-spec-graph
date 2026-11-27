---
id: codec-shape-not-policy
kind: decision
status: convention
affects: [MSG-SIG-3, MSG-SIG-4, MSG-SIG-5, MSG-WALK-2, MSG-DEC-3]
sources: [messages#D9, messages#D15, divergences#12, divergences#25, divergences#55]
---
# The codec checks shape only, never protocol policy

## Decision

messages checks labels, arities, types, ranges and lengths. Whether a message
is allowed now, whether a key or location is the expected one, where a
descriptor may appear (`desc:answer` or a bare handoff record in args is
reported, not judged), and what a bad signature does all belong to the session
and handoff layers; the verify helpers return booleans. Chosen by the messages
author (D9, D15).

Triage: convention — layering of checks between units; what is ultimately accepted is decided by the session nodes.

## Alternatives

- **Policy in the codec (reject desc:answer in args, check expected keys)**:
  MSG-WALK-2, MSG-SIG-3..5 change and the codec gains session state. Not
  chosen.
