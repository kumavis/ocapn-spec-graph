---
id: ordering-0003
kind: hole
about: [ORD-PROM-2]
found-by: spec-author
class: upstream-gap
status: open
evidence: []
---
# At a resolution, the order of forwarding queued messages and sending notifications is unspecified

When a host's promise resolves, it must deliver the messages queued on it to
the resolution (CapTP:636-637) and notify its listeners (CapTP:641-642,
690-694); for a resolution on a third vat the notification is a handoff,
which sends a deposit to the Exporter (CapTP:329). The draft does not say
which comes first. The order matters: queued messages forwarded to the
Exporter's object before the deposit (op-flush §2.1 variant A3, "Lucky
Scenario") are ahead of the deposit on the Host–Exporter session, so they
reach the object before anything the holder sends after the withdraw; after
it, they need not.

Readings: (1) forward first; (2) notify first; (3) either. A behaviour that
tells them apart: workload `handoff` with `z` received by B before x's
delivery turn: under (1) `z` precedes the deposit on B→C.

## Resolution

Proposed: the model takes reading (3), every order (decision
`ordering-silence-is-nondeterminism`, ORD-PROM-2), which keeps both
behaviours reachable. The owner may pin one order; a fix such as `op:flush`
is the later change that makes the question moot for ORD-E2E-1.
