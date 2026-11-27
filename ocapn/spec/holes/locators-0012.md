---
id: locators-0012
kind: hole
about: [LOC-VAL-2, LOC-VAL-3, LOC-VAL-6]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# Are empty hint keys, empty swiss numbers and empty designators allowed?

This is Q6 of the locators node (decisions D5 and D14, and LOC-VAL-2). The
drafts are silent, and the node rejects all three.

Three inputs tell the readings apart:
- `peerLocator('tcp', '')` (C8): today `BAD_DESIGNATOR`;
- a sturdyref with `swissNum: new Uint8Array(0)`: today rejected by
  LOC-VAL-6;
- `ocapn://d.tcp?=v` (an empty hint key): today rejected by LOC-VAL-3.

If any of them must be allowed in-band, LOC-VAL-2, LOC-VAL-3 and LOC-VAL-6
change, along with vectors C8, C14, C29, F21, F25, F31, M15, M38, M53, M69,
M72 and M74.

## Resolution

The owner asks upstream and records one decision node covering all three
choices. Each choice keeps its vector above, flipped if it is allowed.

Resolved (2026-11-26) by decisions `designator-any-nonempty-string`, `nonempty-hint-keys` and `nonempty-swiss-num` (owner Rulings: all three accepted, as each round-trips). LOC-VAL-2, LOC-VAL-3 and LOC-VAL-6 now allow the empty value. The vectors flip: C8 and U32 (`ocapn://.tcp`), C14, U34 (`ocapn://d.tcp?=v`) and U42, C29, U35 (`ocapn://d.tcp/s/`) and U40. Retired: F21, F25, F31, M15, M38, M53, M74 (now L18); M69 and M72 rewritten.

## Endo

Answered (Endo silent; checks none of the three) in decision records spec/decisions/designator-any-nonempty-string.md, spec/decisions/nonempty-hint-keys.md and spec/decisions/nonempty-swiss-num.md.
