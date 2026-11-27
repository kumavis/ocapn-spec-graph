---
id: locators-0006
kind: hole
about: [LOC-URIF-1, LOC-URIF-3, LOC-URIP-11]
found-by: spec-author
class: upstream-gap
status: resolved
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

Resolved (2026-11-26) by decision `swiss-uri-percent-encoding` (final Ruling: unpadded base64url, as Goblins does). LOC-URIF-3 and the new LOC-URIF-5 format the segment as `B64U`; LOC-URIP-11 and the new LOC-URIP-16 decode it with no percent-decoding and reject characters outside the alphabet, `=` padding, a length of 1 mod 4 and non-zero unused bits (`BAD_SWISS`). The `00 ff` sturdyref is vector U36 (`ocapn://d.tcp/s/AP8`); U24–U30 and N22 were rewritten; U44, U45, M45–M48, M83–M88, M92, M93 and L8/L9 pin the decoder.

## Endo

Answered (Endo silent; has no sturdyref URI form) in decision record spec/decisions/swiss-uri-percent-encoding.md.
