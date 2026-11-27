---
id: ordering-silence-is-nondeterminism
kind: decision
status: convention
affects: [ORD-PROM-2, ORD-PROM-5, ORD-RES-2, ORD-SEND-3, ORD-RES-5, ORD-LSN-1]
sources: [upstream:captp-d05-op-listen, upstream:captp-d05-op-deliver, upstream:captp-d05-handoff-receiver, upstream:captp-d05-deposit-gift]
---
# Where the pinned draft leaves a choice to the implementation, the model allows every option

## Decision

The pinned draft does not fix these, so the model makes each one a
nondeterministic choice of the step concerned, and no option is excluded:

- whether an answer-requesting send carries a `resolve-me-desc`, whether a
  vat later sends `op:listen` on a promise it holds, and whether a withdraw
  carries a `resolve-me-desc` (CapTP:620-627, 682-687, 379-386;
  ORD-SEND-3, ORD-LSN-1, ORD-RES-5);
- when a promise resolves to something that is itself a promise, whether the
  host notifies its listeners now, with a descriptor for that promise, or
  waits and notifies them when that promise resolves (CapTP:658-664 against
  696-699; hole `ordering-0005`; ORD-RES-2);
- whether a host whose promise resolves to its own question to a third vat
  hands that question off to the listener now (as the gift, named as the
  Exporter's answer: decision `ordering-answers-as-gifts`) or waits (hole
  `ordering-0007`; ORD-RES-2, ORD-RES-3);
- at a resolution, how the host interleaves forwarding the messages queued
  on the promise (in queue order) with sending the notifications, the
  deposit of a handoff among them, in any order of the listeners: every
  interleaving is allowed (holes `ordering-0003`, `ordering-0018`;
  ORD-PROM-2);
- when a promise resolves to something that is itself an unresolved promise,
  whether the host forwards its queued messages (and later ones) onward at
  once or keeps them queued until that promise resolves further, as Endo
  does (CapTP:636-637; hole `ordering-0022`; ORD-PROM-5).

A model that fixed any of these would hide the behaviours of implementations
that choose otherwise (the Lucky Scenarios of op-flush §2.1 A3 are one
ordering of ORD-PROM-2, the nightmare another).

Triage: convention — allowing every reading of a silence is the faithful
model of it; it chooses no behaviour for an implementation.

## Alternatives

- **Fix one option per choice (as Endo does: it holds queued messages and
  notifications until a chain settles)**: a model of one
  implementation, not of the draft.
