---
id: session-explicit-release
kind: decision
status: convention
affects: [SES-REL-1, SES-REL-2, SES-GC-1, SES-GC-2, SES-GC-3, SES-IMP-3, SES-API-7]
sources: [upstream:captp-d05-op-gc-exports, upstream:captp-d05-op-gc-answers]
---
# A remote reference is released by an explicit `release` call, never by JavaScript garbage collection; resolver-only imports are released by the engine after their notification

## Decision

The application gives up an import Ref or a question by calling
`release(ref)`; the engine then sends `op:gc-exports` for the import, with
the wire count received since its last `op:gc-exports`, once no
notification it owes on that import is pending, or `op:gc-answers` for the
question at once (SES-REL-1, SES-REL-2, SES-GC-1). An import that only ever
arrived as a `resolveMe` or `op:listen` resolver is never seen by the
application; the engine releases it right after sending the notification it
was given for (SES-GC-3). Nothing else releases a reference: an import that
arrived in the arguments of a message the application never received (its
target broke) stays until the session ends.

Reason: constraint DET-1 requires the same sequence of observable effects
for the same inputs, and when a FinalizationRegistry callback runs is not
deterministic, so `op:gc-exports` driven by JS garbage collection would
make the emitted sequence vary from run to run. An explicit call gives each
test, and each replay of an ordering-model trace, the same messages. Peers
observe only when the messages are sent: the counts are those the pinned
draft defines ("the number of times the reference has been received since
the last `op:gc-exports` message for that reference", record
`captp-d05-op-gc-exports`).

A Ref the application released while its import entry was still live, and
that the peer then sends again in arguments, is held again and is no longer
marked released: the application may use it and release it once more, so the
entry can always be collected (SES-IMP-3, SES-REL-1, SES-API-7; vectors GR1
to GR6). Under the first generation's text such a Ref stayed released and
its entry could never be collected (hole `session-0002`).

## Alternatives

- **FinalizationRegistry on `Ref` objects**: SES-REL-1 and SES-REL-2 lose
  their call and SES-GC-1 is driven by the collector; no vector can show
  when `op:gc-exports` is sent, and DET-1 is broken.
- **Also release the imports of a message whose delivery failed**: SES-GC-1
  gains a case; the engine would have to know that no other value the
  application holds contains the same Ref, which it cannot without
  counting the application's references.
- **A new Ref for the entry when its old one was released:** SES-IMP-2 and
  SES-IMP-3 change. The old Ref stays dead, and reference identity per
  position holds only between releases.
