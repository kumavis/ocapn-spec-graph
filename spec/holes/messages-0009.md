---
id: messages-0009
kind: hole
about: [MSG-OPT-1]
found-by: spec-author
class: upstream-gap
status: open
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

## Endo

See decisions/frame-size-default: Endo's syrup-frame default is 999,999,999 bytes with at most 9 header digits, verdict differs-big.
