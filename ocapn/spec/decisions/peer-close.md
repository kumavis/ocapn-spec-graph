---
id: peer-close
kind: decision
status: convention
affects: [PEER-CLOSE-1, PEER-CLOSE-2]
sources: []
---
# `close(reason)` aborts every session with that reason, fails every pending request with it, and refuses connections and dials from then on

## Decision

The first `close(reason)` stops every pending dial, aborts every session
that has not ended with `abort(reason)`, then fails the dials' requests
with `err(reason)`; later calls do nothing (PEER-CLOSE-1). After it, an
accepted or newly opened connection is closed at once without a session,
`enliven` returns a promise broken with `err(reason)`, and a handoff turn
breaks its promise the same way (PEER-CLOSE-2). The vat stays usable for
local objects.

Reason: a peer that is shutting down tells each remote peer why (the
reason of its `op:abort`) and the application why each pending request
failed, and opens nothing it would have to close again.

## Alternatives

- **Close only the links, without `op:abort`**: remote peers see
  `disconnected` instead of a reason.
- **Make the vat unusable**: the application loses local objects it may
  still use.
