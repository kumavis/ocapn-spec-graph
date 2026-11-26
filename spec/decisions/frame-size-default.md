---
id: frame-size-default
kind: decision
status: needs-owner
affects: [MSG-OPT-1, MSG-FRAME-3, MSG-FRAME-7]
sources: [messages#D16, messages#Q6, divergences#49, divergences#60]
---
# Maximum frame size: default 16 MiB, cap 2^30

## Decision

`maxFrameBytes` defaults to 16 MiB (item 49's suggestion, equal to syrup's
`maxValueBytes` default) with a cap of 2^30 that keeps buffers allocatable by
Node and bounds the header to 11 bytes. Chosen by the PM (item 49) and the
messages author (D16); no upstream limit exists.

Triage: needs-owner — sets a frame-size default and cap a remote peer can hit, with no upstream limit.

## Alternatives

- **Another default**: the contract comment behind MSG-OPT-1 changes; vectors
  FR20, FR21 change. Not chosen: no interop data.
- **Another cap**: MSG-FRAME-3 (11-byte header bound) and MSG-FRAME-7 change.
  Not chosen.
