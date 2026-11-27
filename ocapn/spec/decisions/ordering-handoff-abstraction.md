---
id: ordering-handoff-abstraction
kind: decision
status: convention
affects: [ORD-ABS-1, ORD-RES-3, ORD-RES-5, ORD-GIFT-1, ORD-GIFT-2]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-d05-handoff-receiver, upstream:captp-d05-handoff-exporter, upstream:captp-d05-deposit-gift, upstream:captp-d05-withdraw-gift, upstream:captp-d05-handoff-give, upstream:captp-d05-handoff-receive, upstream:captp-d05-receiving-handoff-receive]
---
# How far third-party handoff is abstracted

## Decision

Kept, because each one orders messages:

- the deposit travels from the Gifter to the Exporter on the Gifter–Exporter
  session, behind everything the Gifter sent there before it and ahead of
  everything it sends there after it (CapTP:329, 335-351);
- the give travels from the Gifter to the Receiver as the value of a
  `fulfill` on the Gifter–Receiver session (CapTP:330, 365-368);
- the withdraw travels from the Receiver to the Exporter on the
  Receiver–Exporter session, with an answer position, ahead of every message
  the Receiver then pipelines on that answer (CapTP:379-386, 472-483);
- the Exporter processes deposit and withdraw in either order and resolves
  the withdraw answer to the gift only once both have been processed
  (CapTP:390-401, 1083-1091).

Abstracted:

- the `desc:handoff-give` and `desc:handoff-receive` certificates, their
  signatures, keys, session ids, `gifter-side`, `receiving-side` and
  `handoff-count`, and the checks of CapTP:1031-1080: a check that fails
  aborts the handoff, which only prevents deliveries (decision
  `ordering-omitted-mechanisms`); the model's give carries only the gift id
  and the Exporter's name;
- the 32 random bytes of the gift id: replaced by an id unique within a
  behaviour (ORD-RES-3), since only uniqueness matters;
- the Receiver's "local promise ... [that] should eventually resolve to the
  remote reference" (CapTP:376-377) and the promise of its withdraw send
  (CapTP:385) are one cell, the withdraw question: the draft links them by
  "SHOULD resolve to" and nothing can be sent on one but not the other
  (hole `ordering-0006`);
- establishing the Receiver–Exporter session: decision
  `ordering-sessions-fifo`.

None of the abstracted parts decides on which session, or in what order
relative to other messages, a message travels, so they cannot hide or create
a reordering.

Triage: convention — follows from decision `tla-model-relevant-parts`.

## Alternatives

- **Model certificates and their checks**: no change to routing; more state.
- **Let the Exporter resolve the withdraw answer before the deposit is
  processed**: contradicts CapTP:400-401 and 1089-1091.
