---
id: codec-shape-not-policy
kind: decision
status: convention
affects: [MSG-SIG-3, MSG-SIG-4, MSG-SIG-5, MSG-WALK-2]
sources: []
---
# The codec checks labels, arities, kinds, ranges and lengths, and no session rule

## Decision

The `messages` unit rejects a value only for its shape: an unknown label, a
wrong arity, a field of the wrong kind, an integer out of range, a byte array
of the wrong length, or a malformed locator, key or signature structure. It
never rejects a value for a session rule, and so:

- `verifyStartSession` returns `false` for a bad signature or an invalid key
  and never throws for an operation that passes validation; it does not check
  that the location or key is the one the caller expected (MSG-SIG-3).
- `signEnvelope` does not verify the give envelope inside a receive it signs
  (MSG-SIG-4). `verifyEnvelope` checks the outer signature only, verifying a
  receive's `signedGive` is a separate call, and this unit never calls
  `isValidPublicKey` on a handoff's `receiverKey` or on the `publicKey`
  argument (MSG-SIG-5).
- The traversal reports every descriptor occurrence wherever it is: a
  `desc:answer` inside `args`, or a `desc:handoff-give` or
  `desc:handoff-receive` outside an envelope, is an occurrence like any other
  (MSG-WALK-2, TR9).
- Whether a message is allowed in the session's current state, whether a
  position names an existing table entry, whether an `op:flush`'s `to` names a
  resolver, and what follows a failed verification are not checked here.

Reason: each of these rules needs session state (the tables, the expected
peer and key, which messages came before), and this unit is pure and
stateless apart from the frame decoder's buffer. With the rules in the session
and handoff units, each is stated once, next to the state it reads, and the
codec's requirements and vectors are the same for every session. A peer
cannot observe where a rule is enforced, only whether its message is
accepted, which the session units decide; the verify helpers return booleans
so that the session chooses what a failure does (for example, aborting).

## Alternatives

- **Enforce session rules in the codec** (reject a `desc:answer` in `args`,
  compare the start-session location and key with expected values, throw on a
  bad signature): MSG-SIG-3 to MSG-SIG-5 take expected values or throw,
  MSG-WALK-2 rejects some occurrences, the Contract's verify signatures
  change, and SV2 to SV4, SV7 and TR9 change outcome. The codec would then
  take session state as arguments, and each rule would be stated in two units
  that can drift apart.
