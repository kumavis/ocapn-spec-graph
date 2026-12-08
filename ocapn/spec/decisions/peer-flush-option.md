---
id: peer-flush-option
kind: decision
status: convention
affects: [PEER-CONN-6]
sources: []
---
# A peer is created with flushing on or off, and opens every one of its sessions that way

## Decision

`createPeer` takes an option `flush`. When it is `true`, every session the
peer opens, on an accepted link or a dialled one, is opened with the
session contract's `flush: true`; otherwise every session is opened without
it. The option is fixed for the life of the peer and is off when absent. It is
temporary, like the session option it sets (decision
`session-received-flush`).

Reason: the session contract sends `op:flush` only on sessions opened with
`flush: true` (decisions `ordering-flush-gating`, `session-received-flush`),
and the peer opens every session itself, so without an option of the peer no
application can turn flushing on. A received `op:flush` is answered whatever
the option says; that is the session engine's.

## Alternatives

- **An option per connection**, given to `accept` and to `dial` or
  `enliven`: lets one peer flush toward peers that understand `op:flush` and
  not toward others. Nothing on the wire says which peers do, so the
  application would have to know; and the ordering guarantee is claimed only
  where every Shortener on a path has flushing on (decision
  `ordering-flush-gating`), which a mixed peer cannot promise. Left for when
  a use needs it.
- **Switching a session on once the other side has sent an `op:flush`**
  (allowed by decision `ordering-flush-gating`): needs the session engine to
  change a session's setting after it is opened, which its contract does not
  offer.
- **On by default**: every peer of the pinned draft would receive an
  operation it does not know.
