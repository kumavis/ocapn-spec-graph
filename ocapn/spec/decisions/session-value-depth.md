---
id: session-value-depth
kind: decision
status: needs-owner
affects: [SES-VAL-1, SES-VAL-4, SES-DLV-1, SES-API-7, SES-NQ-2]
sources: []
---
# A Value may nest 1000 containers deep; deeper received arguments abort the session, and deeper application values throw `TOO_DEEP`

## Decision

`MAX_VALUE_DEPTH` is 1000 (SES-VAL-1). Received `args` are walked with
`collectDescriptors` at `maxDepth: 1000`, and deeper ones are
`INVALID_MESSAGE` (SES-DLV-1); `send`, `resolve` and `breakPromise` throw
`TOO_DEEP` for a deeper Value (SES-API-7), and a deeper handler result
breaks its promise (SES-VAL-4).

Reason: the bound keeps every walk the engine makes within the messages
unit's largest traversal limit, so no input, received or supplied, can make
it recurse without limit (NQ-2). A received operation cannot reach it with
any decoder setting the messages unit allows (its `maxDepth` is at most
1000, and the `args` list is already at depth 2), so a peer reaches the
abort only through an embedder that builds operations by other means. Values
deeper than 1000 cannot be encoded by syrup at its own maximum either.

## Alternatives

- **The syrup default, 128**: SES-VAL-1 changes, and arguments a peer may
  legitimately send under a larger decoder setting abort the session.
- **No limit**: SES-NQ-2 cannot hold; a deep Value overflows the stack or
  the walk needs unbounded memory.
