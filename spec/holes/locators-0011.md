---
id: locators-0011
kind: hole
about: [LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-VAL-5, LOC-VAL-6, LOC-URIP-1, LOC-LIM-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Are the locator size limits right for interoperability?

This is Q5 of the locators node (decision D13). The limits are 64 / 1024 /
32 / 64 / 1024 / 1024 / 131072: transport, designator, hint count, hint key,
hint value, swiss bytes and URI length (see D13). The upstream
drafts give none. Prelay hints may hold several introducer keys, so the hint
count and value sizes are the likeliest to need raising.

The inputs that tell old and new limits apart:
- a peer with 33 hints, which today throws `TOO_MANY_HINTS` (LOC-VAL-5);
- a hint value of 1025 UTF-8 bytes, which today throws `BAD_HINT`
  (LOC-VAL-4).

The answer affects LOC-VAL-1 to LOC-VAL-6, LOC-URIP-1 and LOC-LIM-1, and
vectors C1, C2, C10–C13, C16–C22, C29–C31, F27, F32 and L1–L17.

## Resolution

The owner records the limits as a decision node, ideally after surveying
Goblins and Endo. Then move every boundary vector to the new values: one
vector at the limit that succeeds, and one just past it that fails.

Resolved (2026-11-26) by decision `locator-limits` (Ruling: keep). The values stand; the transport limit is now 64 UTF-8 bytes (`maxTransportBytes`, renamed from `maxTransportLength`) because the transport may now be non-ASCII. The longest valid locator under the new encodings formats to 109154 characters (LOC-LIM-1, LOC-URIF-4, vectors L17 and L19), below `maxUriLength` 131072. Boundary vectors: C1/C2, C41/C42, C10–C13, C16–C22, C30/C31, F27, F32, F47, L1–L21.

## Endo

Answered (Endo silent; sets no limits) in decision record spec/decisions/locator-limits.md.
