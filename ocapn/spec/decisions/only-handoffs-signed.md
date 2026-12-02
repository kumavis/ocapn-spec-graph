---
id: only-handoffs-signed
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-2, MSG-ENC-1, MSG-SIG-4]
sources: [upstream:captp-desc-sig-envelope, upstream:captp-desc-handoff-give, upstream:captp-desc-handoff-receive, upstream:captp-d05-handoff-give, upstream:captp-d05-handoff-receive]
---
# A `desc:sig-envelope` signs only a `desc:handoff-give` or a `desc:handoff-receive`

## Decision

The `signed` field of `desc:sig-envelope` is a descriptor from the set *A*
(MSG-REC-1): *A* is {`desc:handoff-give`, `desc:handoff-receive`} for an
envelope decoded or encoded at top level or found in arguments (MSG-DEC-2,
MSG-ENC-1), and {`desc:handoff-give`} for the envelope in a receive's
`signedGive`. Anything else in `signed` is `BAD_FIELD_TYPE`: another
descriptor (MF130, TR12), the signed bytes instead of the record (MF131), an
envelope inside an envelope (MF132), or a receive inside a receive's
`signedGive` (MF128). The Contract's `Signable` type is the union of the two
handoff descriptors, so `signEnvelope` signs only those (MSG-SIG-4). Parsing a
descriptor therefore nests at most a fixed number of records (envelope,
receive, envelope, give, peer) plus the key and signature structures, and
needs no depth limit (Contract, Resources).

Reason: the pinned draft types the field loosely: its grammar comment for
`signed` is "captp-object", and the section opens "This encapsulates a CapTP
object and provides a signature" (section `desc:sig-envelope`, upstream record
`captp-desc-sig-envelope`), but every use it describes wraps a handoff:
"This message MUST always be encapsulated in a `desc:sig-envelope`" for the
give (upstream record `captp-d05-handoff-give`) and for the receive, whose
`signed-give` is a "desc:sig-envelope containing desc:handoff-give" (upstream
record `captp-d05-handoff-receive`). Narrowing "captp-object" to these two is
a departure from the wording, observable by a peer that envelopes anything
else: its message is rejected. Endo at 04974c8 reads an envelope's content as
exactly a give or a receive, types a receive's `signedGive` as a give
envelope, and rejects anything else in an envelope, so every envelope Endo
sends is accepted here and every envelope this unit sends is accepted by Endo.

## Alternatives

- **Any CapTP object in an envelope**: *A* in MSG-REC-1 becomes every
  descriptor or operation, MSG-DEC-2, MSG-ENC-1 and MSG-SIG-4 change, the
  `Signable` type widens, and MF130, MF132 and TR12 are accepted. Envelopes
  could nest without bound, so descriptor parsing would need a depth limit and
  an error for exceeding it, for signed objects the draft never describes and
  Endo rejects.
