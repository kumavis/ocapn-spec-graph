---
id: shared-0010
kind: hole
about: [crypto, messages]
found-by: spec-author
class: clarification
status: open
blocks: false
evidence: []
---
# Upstream records for CapTP sections are pinned to the superseded November draft

The records under spec/upstream/ whose `source` is
`ocapn:draft-specifications/CapTP Specification.md` (and the two Implementation
Guide records) carry line ranges and hashes computed at 5b68f2c. The spec now
targets d05fd19 (decision `target-pre-september-drafts`), where that file
differs: sections moved, `op:deliver-only` is absent, `op:get`/`op:index`/
`op:untag` exist, the Cryptography section describes gcrypt-style structures.

## Resolution

Proposed: after the crypto and messages nodes are revised, re-derive those
records at d05fd19 (line ranges, hashes, `affects`), add records for the three
pipelining ops, and drop the `op:deliver-only` record.
