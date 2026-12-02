---
id: ordering-defer-listens
kind: decision
status: convention
affects: [ORD-LSN-3, ORD-RES-2, ORD-LSN-2, ORD-DONE-3]
sources: [upstream:captp-d05-op-listen]
---
# A vat that registers a listener on a remote promise it has not listened on sends `op:listen` on it in the same step

## Decision

When a step adds a listener to `cells[e].ls` for a cell `e` with
`cells[e].k = "remote"` and `~cells[e].listened` (a defer of ORD-RES-2, or
the receipt of an `op:listen` for a cell whose chain ends at such a promise,
ORD-LSN-2), the same step, after adding the listener, listens on `e` exactly
as ORD-LSN-1 says: it creates the resolver `<<"res", v, e>>`, sets
`cells[e].listened` and sends `op:listen` to `cells[e].peer` (ORD-LSN-3).
A vat therefore never holds a listener on a remote promise it is not itself
listening on. Vector V6 shows it in `chain`; N3 is the state it excludes. The
guarantee ORD-DONE-3 (in every `Done` state no listener is pending and
every resolver's cell has resolved) depends on it.

Reason. CapTP:690-692 (record `captp-d05-op-listen`): "When receiving this
message, providing `to-desc` matches a promise exported to this session, a
mechanism MUST be setup to fulfill or break the provided resolver when a
resolution is available". For a promise hosted on another vat, the vat's own
`op:listen` is that mechanism, and the draft sets it up when the request is
received, so in the same step. Without it a deferred listener on a promise
nobody listens on is never notified: in `chain`, with `y` sent with no
resolve-me and no `Listen` step, A's question would stay unresolved in a
`Done` state, and ORD-DONE-3 would be violated in `chain` and `handoffp`.
Listening in the step keeps every step one event of one vat (decision
`ordering-atomic-steps`) and keeps `Done` as quiescence.

## Alternatives

- **A later `Listen` step that must happen before `Done`**: ORD-LSN-3 is
  withdrawn and `Done` gains a conjunct excluding unlistened deferrals. It
  adds only behaviours in which the listen is sent behind later messages of
  the same vat, which the deferring vat has no reason to delay, and no
  change to what ORD-E2E-1 shows.
- **Defer without listening** (ORD-LSN-3 withdrawn, nothing in its place):
  ORD-DONE-3 is violated in `chain` and `handoffp`, against the draft's
  MUST.
