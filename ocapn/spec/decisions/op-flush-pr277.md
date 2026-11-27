---
id: op-flush-pr277
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-1, MSG-DEC-3]
sources: [upstream:captp-pr277-op-flush]
---
# `op:flush` is added with PR #277's wire shape

## Decision

Decided by the owner (relayed by the coordinator, 2026-11-27). Asked whether
`op:flush` should take upstream PR #277's shape `<op:flush to-desc
confirm-desc>` or the Endo draft PR's `<op:flush position resolve-me-desc>`,
the owner answered: "follow pr" (PR #277).

The `messages` codec gains a tenth operation, pinned to ocapn/ocapn PR #277 at
its head 054a40016da0c587e867be542bf5fcff64d78fb9 (2026-09-09), section
`op:flush` of `draft-specifications/CapTP Specification.md` (upstream record
`captp-pr277-op-flush`; source `ocapn-pr277` in spec/sources.json):

- `<op:flush to-desc confirm-desc>`, exactly two fields;
- `to-desc` is a `desc:export` ("MUST be a `desc:export`"); a `desc:answer`
  or anything else there is malformed;
- `confirm-desc` is `desc:import-object` or `desc:import-promise` (the PR's
  grammar comment), accepted either way on decode and on encode.

This is an extension beyond the pinned draft. It qualifies decision
`target-pre-september-drafts` (the d05fd19 dialect, which has no `op:flush`)
and decision `exact-record-shapes` (d05fd19's shapes exactly): every other
shape stays as those decisions say, and `op:flush` is the one record taken
from a later text. Those records are not rewritten; this one says so.

Not part of the owner's ruling, chosen by the coordinator (convention): the
typed field names are `to` and `confirm`, the PR's names without the `-desc`
suffix as for `op:deliver`'s `to`. Also not the owner's: that the codec
accepts both import descriptors in `confirm` while the session layer emits
`desc:import-object`, and that whether `to` names a resolver exported on the
session is session policy, not codec shape (decision `codec-shape-not-policy`).

## Alternatives

- **The Endo draft PR's `<op:flush position resolve-me-desc>`** (a bare
  position, then a resolver): `MSG-REC-1`'s row and vectors OP30, OP31,
  MF151 and MF153 change. Not chosen by the owner.
- **No `op:flush`** (d05fd19 exactly): `op:flush` stays `UNKNOWN_OP`. Not
  chosen: the ordering change that adopts a flush needs it on the wire
  (decision `ordering-pinned-draft-no-flush` deferred it to this change).
- **`confirm` only `desc:import-object`** (a resolver is an object): MF row
  for a promise `confirm` replaces OP31. Not chosen: the PR's grammar lists
  both.
