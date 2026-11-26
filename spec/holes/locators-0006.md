---
id: locators-0006
kind: hole
about: [LOC-URIF-1, LOC-URIF-3, LOC-URIP-11]
found-by: spec-author
class: upstream-gap
status: open
blocks: false
evidence: []
---
# How is a swiss number encoded in a URI?

This is Q1 (first part) of the locators node (decision D7). The node
percent-encodes the raw swiss bytes. The upstream drafts do not say whether
Goblins and other implementations emit and accept that, base64url, or raw
ASCII only.

The input that tells the readings apart is a sturdyref whose swiss number is
the bytes `00 ff`:
- percent encoding gives `…/s/%00%FF`;
- base64url gives `…/s/AP8`;
- "raw ASCII only" rejects it.

The answer affects LOC-URIF-1 (as applied in LOC-URIF-3) and LOC-URIP-11, and
vectors U24–U30, N17–N22, M38, M45–M48, M71, M72, L8 and L9.

## Resolution

The owner asks upstream or checks Goblins, and records a decision node that
affects these IDs. Then add the `00 ff` sturdyref above as a U vector in the
chosen form.

## Endo

Answered (Endo silent; has no sturdyref URI form) in decision record spec/decisions/swiss-uri-percent-encoding.md.
