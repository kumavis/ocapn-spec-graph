---
id: positions-allow-zero
kind: decision
status: decided
affects: [MSG-TYPE-2, MSG-DEC-3, MSG-REC-1]
sources: [upstream:captp-desc-import-object, upstream:captp-bootstrap-withdraw-gift, upstream:captp-establishing-connection, upstream:captp-d05-descriptors, upstream:captp-d05-withdraw-gift, upstream:captp-d05-bootstrap, upstream:captp-d05-op-get]
---
# 0 is valid in every `position` field; only `new-answer-pos` and wire-deltas start at 1

## Decision

A field of kind `position` accepts 0 to `MAX_POSITION` (MSG-TYPE-2 with
m = 0; MSG-DEC-3). By MSG-REC-1 those fields are: the position of
`desc:import-object`, `desc:import-promise`, `desc:export` and `desc:answer`
(DE1, DE4, DE7, DE10); `op:deliver`'s `answerPos` when it is not `false`
(OP9); `op:index`'s `index` (OP24); every element of `op:gc-exports`'
`exportPositions` and of `op:gc-answers`' `answerPositions` (OP18, OP19); and
`desc:handoff-receive`'s `handoffCount` (DE16). The fields of kind `positive`
accept 1 to `MAX_POSITION`, and 0 is `OUT_OF_RANGE` there: `newAnswerPos` of
`op:get`, `op:index` and `op:untag` (MF138, MF148, TE22), and each wire-delta
(decided in `reject-zero-wire-delta`).

Reason: the pinned draft calls positions "positive integer" (for example
"`<desc:import-object position>  ; position: positive integer`") yet uses 0:
"Position `0` is reserved for the bootstrap object" (section Descriptors,
upstream record `captp-d05-descriptors`), "The bootstrap object MUST be
exported on each newly initialized CapTP session at export position `0`"
(upstream record `captp-d05-bootstrap`), and its `withdraw-gift` example
labels the answer position "Non-negative integer (>=0)" (upstream record
`captp-d05-withdraw-gift`). Reading "positive" as "at least 1" would reject
`<desc:export 0>`, the target of every `fetch`, `deposit-gift` and
`withdraw-gift` message. For `new-answer-pos` the draft gives no use of 0 and
types it "Positive Integer" (section `op:get`, upstream record
`captp-d05-op-get`; the same for `op:index` and `op:untag`), so 0 is not
accepted there.

A peer observes this on every message. Endo at 04974c8 reads every
descriptor position, `op:deliver`'s answer position and the GC lists as
non-negative and sends answer position 0 first, so its messages are accepted
here; it reads `new-answer-pos` of `op:get`, `op:index` and `op:untag` as
positive, rejecting 0, which this unit also rejects and never emits.

## Alternatives

- **At least 1 everywhere, except 0 in `desc:export`** (the draft's
  "positive" read literally, with the bootstrap exception): MSG-TYPE-2 and
  MSG-DEC-3 change and most MSG-REC-1 fields become `positive`; DE1, DE4,
  DE10, DE16, OP9, OP18, OP19 and OP24 become `OUT_OF_RANGE`. Endo's first
  answer position, 0, would be rejected, so the first Endo message that asks
  for an answer fails.
- **0 also valid for `new-answer-pos`**: the `newAnswerPos` kind of the
  `op:get`, `op:index` and `op:untag` rows of MSG-REC-1 becomes `position`,
  and MF138, MF148 and TE22 are accepted. This unit could then emit an
  `op:get`, `op:index` or `op:untag` with answer position 0, which Endo
  rejects.
