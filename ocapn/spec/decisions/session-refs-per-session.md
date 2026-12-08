---
id: session-refs-per-session
kind: decision
status: convention
affects: [SES-API-4, SES-API-7, SES-VAL-2, SES-VAL-3]
sources: [upstream:captp-d05-third-party-handoffs]
---
# Every `Ref` belongs to one session; a Ref of another session is refused, and handoff descriptors pass through values unchanged

## Decision

Local objects and promises are created through a Session and belong to it,
as do the imports and questions it creates (SES-API-4). A Ref of another
Session given to a method throws `FOREIGN_REF` (SES-API-7), and one that a
handler returns breaks the result (SES-VAL-4). Received handoff
descriptors reach the application as the messages unit's typed descriptors,
and handoff descriptors the application puts in a value are sent as
`descToSyrup` of them (SES-VAL-2, SES-VAL-3); the engine neither checks nor
counts them.

Reason: a reference that crosses from one session to another needs a
third-party handoff (record `captp-d05-third-party-handoffs`), which belongs
to another unit, one holding several sessions. With session-owned Refs and
handoff descriptors as plain data, that unit can build a handoff around
this one: it replaces a foreign Ref by a signed `desc:handoff-give` before
calling `send`, and sees each received give or receive in the arguments it
handles through `bootstrapMethods` or a handler. Only the embedder observes
the choice.

## Alternatives

- **Vat-wide local objects shared by several sessions**: the Contract gains
  a vat object that creates Refs, and SES-API-4 changes; it is the shape a
  multi-session unit may want, but nothing in one session needs it.
- **Convert handoff descriptors through hooks**: the Contract gains two
  options; their call order and failures would need requirements for a
  feature this unit does not implement.
