---
id: session-0014
kind: hole
about: [SES-VAL-1, SES-DLV-1, SES-VAL-4, SES-API-7]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# The protocol sets no greatest nesting depth for a value, so a message one peer sends may abort a session at another

The pinned Syrup repository allows any depth: "Arbitrary nesting is
allowed, including in keys and sets, if the platform supports it"
(syrup README.org:74-75, at the commit `sources.json` pins). Searched the
pinned CapTP, Model, Notation and Netlayers drafts and the Implementation
Guide for "depth", "nest", "limit", "maximum" and "recurs": no limit and no
rule for a value too deep to handle (Model.md:545 uses "recursive" only
for equality).

Every implementation must still stop somewhere (a recursive walk overflows
its stack), so each picks a limit, and the limits differ. Readings, for
`op:deliver` whose `args` hold a list nested d deep, where one peer's
limit is below d and the other's is not:

1. The receiver treats it as an invalid message and aborts the session.
2. The receiver breaks only that message's answer and keeps the session.
3. The receiver has no limit and fails in an implementation-specific way.

Two peers interoperate only for values below the smaller of their limits,
and neither can learn the other's.

The pinned conformance suite sends no deeply nested values.

The project's session layer limits a Value to 1000 nested containers by
default, an option the embedder may lower; deeper received `args` abort
the session with `INVALID_MESSAGE` (reading 1), and a deeper value this
side would send is refused locally: decision `session-value-depth`
(SES-VAL-1, SES-DLV-1, SES-VAL-4, SES-API-7). The Syrup decoder's own
default depth is a separate choice (hole `syrup-0024`, decision
`syrup-limit-defaults`).

## Resolution

Settled locally by decision `session-value-depth` (decided): a vat option
from 1 to 1000, 1000 when absent (SES-VAL-1); deeper received `args` are
`INVALID_MESSAGE` (SES-DLV-1). Whether the protocol should set a minimum
depth every implementation accepts, and what a receiver does beyond its
own limit, is for the owner to raise.
