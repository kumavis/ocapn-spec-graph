---
id: session-refs-per-session
kind: decision
status: convention
affects: [SES-API-4, SES-API-7, SES-VAL-2, SES-VAL-3, SES-EXP-3, SES-HOOK-1, SES-HOOK-2, SES-HOOK-3]
sources: [upstream:captp-d05-third-party-handoffs]
---
# Refs belong to the vat; imports and questions also to their session; a Ref crossing sessions is written through an export hook and a received handoff descriptor is replaced through an import hook

## Decision

Local objects, promises and resolvers are created by the Vat and may be
written on any of its sessions, each session keeping its own export entry
(SES-API-4, SES-EXP-3). Import and question Refs belong to the session that
created them. A Ref of another Vat is refused with `FOREIGN_REF`
(SES-API-7). When a Ref of session T must be written on another session S,
in arguments, in a result or in a notification to a listener, the engine
asks `exportHook(ref, T, S)` for a handoff descriptor to write in its place;
with no hook, or when the hook declines, the Value is treated as unpassable
(SES-HOOK-1, SES-VAL-3). A received handoff descriptor is replaced by what
`importHook(desc, S)` returns, or kept unchanged when there is no hook or it
declines (SES-HOOK-2, SES-VAL-2). SES-HOOK-3 says what a hook may call.

Reason: a promise exported on one session can be fulfilled with an import of
another, and the messages pipelined on it must then be forwarded on that
other session (upstream `captp-d05-third-party-handoffs`). That needs
promises, routing and turns to belong to the vat. The hooks let a separate
handoff unit supply the signed `desc:handoff-give` and deposit the gift
without this unit implementing handoffs. Only the embedder observes the
shape of the hooks; a peer sees a handoff descriptor or a broken promise.

The first generation of the unit gave every Ref to one session and refused
a Ref of another session. With that rule the nine tests of the pinned suite
that need a second session could not pass (run of 2026-12-08: 15 of 24).

## Alternatives

- **Every Ref owned by one session, a Ref of another session refused:**
  SES-API-4, SES-EXP-3 and SES-RTE-1 change and the hooks go. A promise
  cannot be fulfilled with an import of another session, so messages
  pipelined on it cannot be forwarded, and third-party handoffs need a
  second engine above this one with its own promises and queues.
- **The engine writes handoff descriptors itself, with no hooks:**
  SES-HOOK-1 to SES-HOOK-3 are replaced by the handoff rules (certificates,
  gift tables, dialling), and the unit depends on a transport to dial. The
  node grows past its size limit.
- **Hooks only for arguments the application sends:** SES-HOOK-1 changes.
  The handoff unit could not intervene when the engine itself writes a
  notification to a listener whose promise resolved to another session's
  import.
