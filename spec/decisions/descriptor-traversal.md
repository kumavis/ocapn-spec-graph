---
id: descriptor-traversal
kind: decision
status: needs-owner
affects: [MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5, MSG-WALK-6]
sources: [upstream:captp-sending-handoff-give, messages#D15, divergences#33]
---
# Descriptor traversal: every occurrence counts, envelopes are opaque, validate before mapping

## Decision

Every descriptor-labelled record anywhere (including labels and struct keys) is
an occurrence, counted per occurrence; a malformed one fails the whole call;
envelope contents are not walked (a handoff is one reference); `mapDescriptors`
validates everything before the first `fn` call; the walk uses an explicit
stack. Chosen by the messages author (D15) so a session never miscounts or
half-applies reference counts.

Triage: needs-owner — fills an upstream gap in what counts as a reference (keys, labels, envelopes) and rejects messages with malformed descriptors, which affects GC counting between peers.

## Alternatives

- **Skip malformed descriptors as data**: MSG-WALK-3 changes; references could
  be hidden. Not chosen.
- **Walk into envelopes**: MSG-WALK-2 changes. Not chosen.
