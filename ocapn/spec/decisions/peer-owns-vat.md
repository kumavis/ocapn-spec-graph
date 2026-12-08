---
id: peer-owns-vat
kind: decision
status: convention
affects: [PEER-API-1]
sources: [upstream:captp-d05-third-party-handoffs]
---
# The peer creates its vat, with its own hooks, and exposes it; the application uses the vat's methods directly

## Decision

`createPeer` calls `createVat` once, passing the embedder's `enqueue` and
the peer's export and import hooks, and exposes the vat as `peer.vat`
(PEER-API-1). The application makes objects, sends messages and settles
promises through the vat's own methods; the peer adds only what the vat
lacks (connections, dialling, sturdyrefs, handoffs).

Reason: the hooks are fixed when a vat is created, and third-party
handoffs (record `captp-d05-third-party-handoffs`) need the peer's hooks on
every session of the vat, so the peer must create it. Exposing the vat
rather than wrapping it keeps one application surface, the session
contract's, with no second set of methods to keep in step with it.

## Alternatives

- **The application creates the vat and passes it in**: the peer cannot
  install its hooks, so the vat's hooks would be the application's to
  forward, and a vat could be shared by two peers.
- **The peer wraps every vat method**: the same behaviour behind a second
  surface that must follow every change of the session contract.
