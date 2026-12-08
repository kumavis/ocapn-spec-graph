---
id: session-value-depth
kind: decision
status: decided
affects: [SES-VAL-1, SES-VAL-4, SES-DLV-1, SES-API-7, SES-NQ-2, PEER-API-1]
sources: []
---
# The greatest nesting depth of a Value is an option of the vat: 1000 unless the embedder sets less

## Decision

The vat has an option for the greatest number of containers a Value may
nest, a whole number from 1 to 1000; without it the limit is 1000
(SES-VAL-1). Received `args` nested deeper than the limit are
`INVALID_MESSAGE` (SES-DLV-1); `send`, `resolve` and `breakPromise` throw
`TOO_DEEP` for a deeper Value (SES-API-7), and a deeper handler result
breaks its promise (SES-VAL-4).

Reason: the protocol sets no depth, so the number is the embedder's to
choose. Some limit must exist: it keeps every walk the engine makes bounded,
so no input, received or supplied, can make it recurse without limit
(NQ-2). 1000 is the greatest value possible, because the messages unit's
traversal limit and the syrup codec's own maximum are 1000; an embedder
that wants to bound the work a peer can cause sets less. A peer observes
the limit as an abort when it sends arguments nested deeper.

## Alternatives

- **A fixed 1000** (the earlier rule): the embedder cannot lower it.
- **The syrup default, 128, as the default here**: arguments a peer may
  legitimately send under a larger decoder setting abort the session unless
  the embedder raises the option.
- **No limit**: SES-NQ-2 cannot hold; a deep Value overflows the stack or
  the walk needs unbounded memory.
