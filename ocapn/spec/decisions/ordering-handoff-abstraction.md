---
id: ordering-handoff-abstraction
kind: decision
status: convention
affects: [ORD-ABS-1, ORD-RES-3, ORD-RES-5, ORD-GIFT-1, ORD-GIFT-2]
sources: [upstream:captp-d05-handoff-gifter, upstream:captp-d05-handoff-receiver, upstream:captp-d05-handoff-exporter, upstream:captp-d05-deposit-gift, upstream:captp-d05-withdraw-gift, upstream:captp-d05-handoff-give, upstream:captp-d05-handoff-receive, upstream:captp-d05-receiving-handoff-receive]
---
# Third-party handoff keeps the sessions its three messages travel and the Exporter's either-order rule, and abstracts certificates, their checks and the gift id's bytes

## Decision

Kept in the model (ORD-ABS-1, ORD-RES-3, ORD-RES-5, ORD-GIFT-1, ORD-GIFT-2):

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
  (CapTP:390-401, 1083-1091; vector V4, ORD-SCN-14, ORD-GIFT-3).

Abstracted:

- the `desc:handoff-give` and `desc:handoff-receive` certificates, their
  signatures, keys, session ids, `gifter-side`, `receiving-side` and
  `handoff-count`, and the checks of CapTP:1031-1080: the model's give
  carries only the gift id and the Exporter's name, and every check passes;
- the 32 random bytes of the gift id: the id is `<<"g", r>>`, with `r` the
  Receiver's resolver that the handoff notifies, unique within a behaviour
  (ORD-RES-3);
- the Receiver's "local promise ... [that] should eventually resolve to the
  remote reference" (CapTP:376-377) and the promise of its withdraw send
  (CapTP:385) are one cell, the withdraw question `<<"q", v, g>>`
  (ORD-RES-5);
- establishing the Receiver–Exporter session: every session exists from the
  start (ORD-SES-2; decision `ordering-sessions-fifo`).

Reason. What is kept decides on which session, and in what order relative to
other messages, each handoff message travels; Scenario A's reordering
(ORD-SCN-1, V2) is made of exactly those orders. What is abstracted decides
none of it. A failed certificate check aborts the handoff, which only
prevents deliveries (decision `ordering-omitted-mechanisms`); only the gift
id's uniqueness matters to routing; the draft links the Receiver's two
promises by "should eventually resolve to" and "SHOULD resolve to the
deposited gift" (CapTP:376-377, 385-386), and nothing can be sent on one but
not the other.

## Alternatives

- **Model the certificates and their checks**: more state and a failure
  path, and no change to where or when any message travels.
- **Let the Exporter resolve the withdraw answer before the deposit has
  been processed**: ORD-GIFT-2 and ORD-GIFT-3 change. It contradicts
  CapTP:400-401 ("If the gift has already been deposited return the gift;
  otherwise return the gift when it is received") and CapTP:1089-1091.
- **Keep the Receiver's local promise and its withdraw question as two
  cells**: one more cell and resolution step per handoff, with no message
  that could be sent on one but not the other.
