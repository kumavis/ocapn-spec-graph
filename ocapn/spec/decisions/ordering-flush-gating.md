---
id: ordering-flush-gating
kind: decision
status: decided
affects: [ORD-FL-1, ORD-FL-2, ORD-E2E-1]
sources: [upstream:captp-pr277-shortening-shortener, upstream:captp-pr277-op-flush]
---
# `op:flush` is always accepted and sent only where enabled per session; the model has it on everywhere or nowhere

## Decision

Decided by the owner (relayed by the coordinator, 2026-11-27). Asked
"always accept an incoming flush; emit only when enabled per session", the
owner answered "yes". Then asked whether "enabled" should be local
configuration only, off by default, set per session, optionally switched on
once the peer has itself sent an `op:flush`, with no handshake change, the
owner answered "ok".

So a vat always handles a received `op:flush` (ORD-FL-2, ORD-FL-3) and sends
one (ORD-FL-1) only on a session where its local configuration enables it.
Nothing about flush is negotiated on the wire.

Not part of the owner's ruling, chosen by the reviser (convention, a
model-checking scope): the `ordering` model has one boolean constant,
`Flush`. `TRUE` means every session of the workload is enabled, `FALSE` means
none is. Mixed configurations (some sessions on, some off) and the switch
after the peer's first `op:flush` are not modelled. With `Flush = FALSE` no
`op:flush` is ever sent, so the "always accept" half has nothing to act on.
ORD-E2E-1 is claimed only for `Flush = TRUE`, that is, where every Shortener
on a message's path has flush enabled toward its Holder. Where a Shortener
has it off, that Shortener notifies as the pinned draft does (ORD-RES-3,
ORD-RES-4), and the reorderings of the `Flush = FALSE` checks apply (hole
`ordering-0002`).

## Alternatives

- **Mixed per-session settings in the model** (a constant set of enabled
  pairs): more cfgs; would show which paths keep ORD-E2E-1. Not done in this
  revision (node Open questions).
- **Handshake negotiation** (a `captp-version` string, a fifth
  `op:start-session` field, a location hint): every current peer rejects or
  ignores it (research note `flush-design.md` §5). Not chosen by the owner.
