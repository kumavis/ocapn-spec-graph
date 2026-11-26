---
id: locators-0013
kind: hole
about: [LOC-URIP-13, LOC-URIF-2]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Are there query parameters that are not hints?

This is Q7 of the locators node. The 2025-02 minutes float application
"intents" carried as query parameters that are not hints. Today every query
parameter is a hint (LOC-URIP-13).

The input that tells the readings apart is
`parseUri('ocapn://d.tcp?intent=x')`:
- today it gives the hint `['intent', 'x']`;
- with a separate namespace it gives no hint, and the parameter is kept
  elsewhere or rejected.

The answer affects LOC-URIP-13 and LOC-URIF-2.

## Resolution

The owner follows the upstream discussion, and records a decision node once
the drafts specify intents. Until then, today's behaviour stands. A
separate namespace would add a field to `PeerLocator`, which changes the
contract.

Resolved (2026-11-26) by decision `all-query-params-are-hints` (Ruling: keep). LOC-URIP-13 and LOC-URIF-2 unchanged; node D19. `parseUri('ocapn://d.tcp?intent=x')` gives the hint `['intent', 'x']`, as N9 and U3 already show for other keys.

## Endo

Answered (Endo silent; no URI query parser) in decision record spec/decisions/all-query-params-are-hints.md.
