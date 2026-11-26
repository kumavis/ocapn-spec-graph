---
id: syrup-0010
kind: hole
about: [syrup, SYRUP-ENC-11]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# Resources prose: reordering a struct re-copies values too, not only keys

Contract, **Resources**: "A struct key that itself contains structs is
re-compared, and may be re-copied, once per enclosing struct level." When
generation 2 reorders a struct into canonical order, it copies the whole
encoded content of every entry once per enclosing reordered level: keys
*and values*. The prose mentions keys only.

- Reading A: copying values per level breaks the per-key statement.
- Reading B: it is allowed, because the overall bound,
  O(n · min(depth, maxDepth) · log n), still holds.

The two readings differ only in cost, not in output. The pending item records
that the overall bound holds.

## Resolution

Restate the sentence: "A byte nested inside k struct levels may be compared
and copied once per level, whether it lies in a key or a value." The bound is
unchanged. Add an NQ-1 scaling case: a 64-deep chain of structs, each with
two entries given out of canonical order and values of growing size (n and
8n bytes). Its time ratio must stay within the O(n log n) allowance.

Resolved (2026-11-26, syrup node revision 3): Resources prose restated: a byte nested inside several struct levels may be compared and copied once per level, whether in a key or a value; bound unchanged. Scaling case R5.
