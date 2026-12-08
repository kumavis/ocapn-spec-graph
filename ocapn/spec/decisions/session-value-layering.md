---
id: session-value-layering
kind: decision
status: needs-owner
affects: [SES-VAL-1, SES-VAL-2, SES-VAL-3, SES-OBJ-1, SES-API-6]
sources: []
---
# The session engine's values are Syrup values with `Ref` objects for references, and objects are plain handler functions; it imports no npm package

## Decision

The `session` unit represents every value it receives or sends as the
`syrup` unit's values, with each reference replaced by one of its own `Ref`
objects and each handoff descriptor kept as the messages unit's typed
descriptor (SES-VAL-1 to SES-VAL-3). A local object is a function
`(args) => Value` that the embedder supplies (SES-API-6, SES-OBJ-1), called
synchronously in a turn; there are no JS promises, no eventual-send and no
passable-value classification (Undefined, Null, Tagged and Error are
ordinary records here). The unit imports no npm package (NODEPS-1).

Reason: decision `endo-pass-style-runtime` puts `@endo/pass-style` and
`@endo/eventual-send` in the units above the wire layer, as an exception to
NODEPS-1, which allows no npm package. Keeping this unit below the passable
layer makes it independent of how that conflict is settled: a passable-value unit can map between its
own representation and these values at its boundary, in either direction.
Synchronous handlers make every effect of one delivery observable before the
next (the embedder runs turns), which the ordering model's trace replay
needs; a JS-promise handler would put the settle point in the microtask
queue. Peers observe nothing of this choice: the wire forms are the same.

## Alternatives

- **Values as `@endo/pass-style` passables and objects as Far objects with
  eventual-send**: the Contract's `Value`, `Ref`, `Handler` and the
  SES-VAL and SES-OBJ requirements change, the unit depends on two npm
  packages against NODEPS-1, and handler results arrive as JS promises, so
  a test needs an asynchronous settle point per delivery. This is the shape
  decision `endo-pass-style-runtime` describes for the units above.
- **Handlers that return JS promises**: SES-OBJ-1 resolves the answer when
  the promise settles, in a microtask; deliveries interleave with other
  turns in an order the engine does not control, and one model step no
  longer maps to one turn.
