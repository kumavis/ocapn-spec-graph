---
id: tla-model-relevant-parts
kind: decision
status: decided
affects: [ordering]
sources: []
---
# A TLA+ unit models only the parts relevant to what it checks

## Decision

Said by the owner (relayed by the coordinator, 2026-11-27): a TLA+ unit need
not be a full implementation, just the relevant parts. The `ordering` model
keeps what can change the order in which messages reach objects (sessions,
turns, references, pipelining, resolution, listening, handoff) and leaves
everything else out; each omission is listed with its reason in decision
`ordering-omitted-mechanisms` and in the node (ORD-OMIT-1, ORD-ABS-1).

## Alternatives

- **Model the whole protocol (encodings, signatures, GC, aborts)**: a much
  larger state space for no change in the property checked. Not chosen by the
  owner.
