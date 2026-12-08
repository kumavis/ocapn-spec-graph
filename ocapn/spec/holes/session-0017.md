---
id: session-0017
kind: hole
about: [SES-LSN-2, SES-NOT-1]
found-by: spec-author
class: upstream-gap
status: resolved
blocks: false
evidence: []
---
# The pinned suite sends a third field of `op:listen`, `wants-partial`, that the pinned draft does not have; what does it ask for?

The pinned draft's `op:listen` has two fields: "`<op:listen to-desc ;
desc:export | desc:answer listen-desc> ; desc:import-object |
desc:import-promise`" (CapTP Specification.md:669-674, record
`captp-d05-op-listen`). Searched CapTP, Model and the Implementation Guide
for "partial": none.

The pinned conformance suite (31f0b80) sends three fields, the third a
Boolean: `OpListen(to, resolve_me_desc, wants_partial)`, encoded as
`[to, resolve_me_desc, want_partial]` (utils/captp_types.py:413-441, record
`ts-op-listen`). Its `op:listen` tests send `False`
(tests/op_listen.py:61, 91 and 131), and it sends `True` when it re-listens on a
promise it was given (utils/captp.py:234-238,
tests/third_party_handoffs.py:274-278). Its name suggests a notification
for each partial step (a promise fulfilled with another promise) when
true, but no pinned text says so.

Readings of `<op:listen <desc:export 3> <desc:import-object 5> #t>` on a
promise that is fulfilled with a promise of a third peer, which later
settles to an object:

1. `wants-partial` has no effect: the listener is notified as with `#f`.
2. `#t` asks for every step: the listener is notified with the
   intermediate promise and again at settlement; `#f` only at settlement.
3. The three-field form is rejected (the draft's arity).

Under reading 3 every suite listen fails; readings 1 and 2 differ in the
number of notifications 5 receives.

The project accepts both arities and emits three fields, ending `#f`
(decision `op-listen-third-field-optional`, messages unit), so a peer that
holds to the draft's arity rejects its listens; it gives the field no effect (reading 1): decision
`session-resolver-messages` (SES-LSN-2), with the notification rule of
decision `session-promise-propagation` (SES-NOT-1).

## Resolution

Settled locally by decisions `op-listen-third-field-optional` and
`session-resolver-messages` (decided): the third field is accepted and
changes nothing (SES-LSN-2). Whether `op:listen` has a third field and
what it means is for the owner to raise; the suite and the pinned draft
disagree on the arity.
