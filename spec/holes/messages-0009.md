---
id: messages-0009
kind: hole
about: [MSG-OPT-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Is a 16 MiB default frame size right for interoperability?

This is Q6 of the messages node. `maxFrameBytes` defaults to 16 MiB, and
upstream states no limit. The vectors at the boundary are FR20 and FR21: the
header `16777217:` throws `FRAME_TOO_LARGE` @0 with the defaults.

## Resolution

The owner records the default as a decision node that affects MSG-OPT-1 and
the contract comment, ideally after a survey of other implementations. FR20
and FR21 then move to the new boundary, with one vector at the limit and one
just past it.

Resolved (2026-11-26, messages revision 2): decided by `frame-size-default` (Ruling: 256 MiB). The `maxFrameBytes` default is 268435456, cap 2^30 kept; MSG-FRAME-3 states the header bound (10 bytes by default, 11 at the cap). FR20 (`268435457` → `FRAME_TOO_LARGE`) and FR21 (`268435456` → pending 9) moved to the new boundary; FR28 and FR29 cover 2^30.

## Endo

See decisions/frame-size-default: Endo's syrup-frame default is 999,999,999 bytes with at most 9 header digits, verdict differs-big.
