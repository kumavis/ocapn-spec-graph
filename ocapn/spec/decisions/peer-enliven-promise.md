---
id: peer-enliven-promise
kind: decision
status: convention
affects: [PEER-REF-1, PEER-REF-2, PEER-REF-3]
sources: [upstream:ig-sturdyrefs, upstream:captp-bootstrap-fetch]
---
# `enliven` always returns a local promise of the vat, resolved with the `fetch` question as soon as a session with the peer exists; this peer's own sturdyrefs are served from its table

## Decision

`enliven(sturdyRef)` returns a new promise Ref of the vat. When a session
with the sturdyref's peer is established, the peer sends `[fetch
swissNum]` to that session's bootstrap object asking for an answer and
resolves the promise with the question, within the call; otherwise it does
so when the session is established, or breaks the promise when the dial
fails (PEER-REF-2). A sturdyref naming this peer's own location is served
from the swiss-number table at once, with `err('unknown swiss number')`
when absent, without a dial (PEER-REF-3). The table is shared by every
session's `fetch` (PEER-REF-1).

Reason: the application can use the result before the session exists:
messages sent to the promise wait in its queue and are pipelined on the
fetch's answer once it is sent, so they follow the `fetch` on the wire
(record `ig-sturdyrefs`: the object "is obtained with the bootstrap
object's `fetch` method"). One shape whatever the connection state keeps
the application's code the same. Dialling oneself would open a session
with oneself, which the engine refuses as a reflected key or a duplicate.

## Alternatives

- **Return the question itself when the session already exists**: the
  result's type depends on connection state (`question` or `promise`); no
  message order changes.
- **Resolve only once the fetch's answer arrives**: messages sent to the
  promise are not pipelined, and a gift of the result is the import, not
  the question.
