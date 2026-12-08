---
id: ordering-flush-gating
kind: decision
status: decided
affects: [ORD-FL-1, ORD-FL-2, ORD-E2E-1, PEER-ORD-1, PEER-ORD-2]
sources: [upstream:captp-pr277-shortening-shortener, upstream:captp-pr277-op-flush]
---
# A vat always handles a received `op:flush` and sends one only on sessions its local configuration enables; the model enables every session or none

## Decision

- **Receiving.** A vat handles every `op:flush` it receives (ORD-FL-2,
  ORD-FL-3), whatever its configuration.
- **Sending.** A vat sends `op:flush` (ORD-FL-1) only on a session where its
  local configuration enables it. The setting is per session and off by
  default; an implementation may switch it on for a session once the peer
  has itself sent an `op:flush` on that session. On a session where it is
  off, the vat notifies as the pinned draft does (ORD-RES-3, ORD-RES-4).
- **No negotiation.** Nothing about flush is on the wire at session start:
  `op:start-session` and its `captp-version` are as the pinned draft has
  them.
- **In the model.** The constant `Flush` enables every session of the
  workload (`TRUE`) or none (`FALSE`). Mixed settings, and switching a
  session on after the peer's first `op:flush`, are not modelled. With
  `Flush = FALSE` no `op:flush` is ever sent, so the receiving rule has
  nothing to act on.
- **Scope of the guarantee.** ORD-E2E-1 is claimed with `Flush = TRUE`
  only, that is, for paths on which every Shortener has flush enabled toward
  its Holder. On a path through a Shortener that has it off, the reorderings
  the `Flush = FALSE` checks show (ORD-SCN-1, ORD-SCN-2, ORD-SCN-3,
  ORD-SCN-9, ORD-SCN-10, ORD-SCN-16) can occur.

Reason. `op:flush` is not in the pinned draft (record `captp-pr277-op-flush`:
"absent at d05fd19"), so a peer that implements only that draft has no
`op:flush` to decode; a vat can send one safely only to a peer it knows
handles it, and its local configuration is where that knowledge is kept.
Handling a received `op:flush` costs a peer that does not send any nothing,
so receiving needs no setting. A peer that sends `op:flush` evidently
handles it, which is why a session may be switched on by the peer's first
one. Negotiating in the handshake is ruled out by the pinned draft's session
start, at d05fd19: "The `captp-version` MUST be `1.0`" (CapTP:515) and
"If the version does not match, the connection MUST be aborted" (CapTP:534), and `op:start-session` has a fixed field list, which
this project's decoder enforces (MSG-DEC-3 rejects a five-field
`op:start-session`). Because a Shortener that does not flush notifies as the
draft does, the guarantee holds only where every Shortener flushes.

In the model, two settings keep one cfg per workload and value of `Flush`
(decision `ordering-flush-mechanics`); the cost is that the checks do not
show which paths keep ORD-E2E-1 when some sessions are on and others off.

## Alternatives

- **Mixed per-session settings in the model** (a constant set of enabled
  ordered pairs of vats): the Contract gains that constant, ORD-FL-1 applies
  only on enabled pairs, and ORD-E2E-1 is stated per configuration. It would
  show on which paths the guarantee survives a mixed deployment, at the cost
  of several cfgs per workload and larger state spaces.
- **Negotiate flush in the handshake** (a different `captp-version`, or a
  fifth `op:start-session` field): the `messages` unit's `op:start-session`
  record and MSG-DEC-3 change. A peer following the pinned draft aborts a
  session whose version is not `1.0` (CapTP:534), and an exact-arity decoder,
  this project's included, rejects the fifth field, so every such peer loses
  the session.
- **Send `op:flush` on every session**: no setting is needed, but every
  session with a peer that implements only the pinned draft receives an
  operation that draft does not define.
