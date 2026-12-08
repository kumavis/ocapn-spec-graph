---
id: session-0001
kind: hole
about: [SES-VAL-1, SES-API-7, SES-VAL-4, SES-VAL-3, SES-SND-2, SES-OUT-2, SES-SET-1, SES-TURN-1, SES-NQ-2, SES-HS-2, SES-END-2]
found-by: implementer
class: clarification
status: resolved
evidence: []
---
# Points the node leaves unstated, reported by the implementer and the check writer at the first generation

The first generation's code and checks agreed: 247 of 247 checks passed when
they first met, 400 random scenarios compared step by step with the check
writer's own model among them. Both agents reported points where the node is
silent. None changed the outcome of a check; no check asserts any of them.
They are listed for the node's next revision. The first was reported by both
agents independently.

- SES-VAL-1, SES-API-7, SES-VAL-4: whether a leaf counts toward
  `MAX_VALUE_DEPTH`. The implementation counts containers only, so 1000
  nested lists with a leaf inside are accepted, as SES-DLV-1 accepts them on
  receipt. The checks use only nested lists without a leaf, where both
  readings agree.
- SES-VAL-1, SES-VAL-3, SES-DLV-1: the walk order inside structs and records
  follows MSG-WALK-1, which the node does not restate. The implementation
  visits a record's label before its fields; the checks compute the order
  from `collectDescriptors` at run time.
- SES-SND-2: what `send` with `answer: true` does when the target is a
  remote target and the arguments are not passable. The implementation
  returns a new promise broken with `err('unpassable value')`.
- SES-OUT-2 and the Contract's "Throws": the reason an answer is broken with
  when `options.fetch` throws. The implementation uses `err('handler
  failed')`.
- SES-SET-1: whether the settlement given to a callback is taken when its
  turn is enqueued or when it runs, and what happens when the Ref is
  released in between. Also what `whenSettled` does for a pending
  import-promise whose import entry is gone: the implementation sends no
  `op:listen` and keeps the callback until the session ends.
- SES-TURN-1: whether the embedder must run turns in the order they were
  enqueued. One check runs them in reverse and expects each turn to deliver
  its own message.
- SES-NQ-2: values far deeper than `MAX_VALUE_DEPTH`. The checks expect
  `TOO_DEEP` on `send` and `INVALID_MESSAGE` on receipt for a value 100,000
  deep, with no stack overflow, which the node promises only up to the limit.
- SES-HS-2: `verifyStartSession` or `samePeer` throwing is treated as
  `BAD_SIGNATURE` or `WRONG_PEER`.
- Vector row H3 cites SES-END-2, but its abort comes from a peer fault
  (SES-HS-5, SES-ERR-2). The row's expected output is right.

## Resolution

Each point is now a requirement or outside the contract:

- Leaf depth: SES-VAL-1 defines the depth of a Value as the largest number
  of containers on one path down to a leaf or an empty container (a leaf
  has depth 0), which is what `collectDescriptors` counts on receipt.
  Vectors S15 (`[nest(999, 1n)]` accepted by `send`, `[nest(1000, 1n)]`
  `TOO_DEEP`) and X15 (the same 1000 containers accepted on receipt).
- Walk order inside structs and records: SES-VAL-1 states the children and
  walk order itself (a struct entry's key then value, a record's label then
  fields), and SES-VAL-2 states what a descriptor occurrence is, without
  pointing at the messages unit's requirements.
- `send` with `answer: true` to a remote target with unpassable arguments:
  SES-SND-2 returns a new promise broken with `err('unpassable value')`;
  vector HK5.
- `fetch` throwing: SES-BOOT-1 breaks the answer with `err('handler
  failed')`; vector HB11.
- SES-SET-1: the settlement is taken when the callback turn is enqueued and
  releasing the Ref before the turn runs does not change it (vectors SR2,
  SR3); a pending import-promise whose entry is gone gets no `op:listen`
  and keeps the callback until it is resolved, which only its session's end
  does (vectors SR4, SR5).
- SES-TURN-1: each turn performs the delivery or callback it was created
  for, in whatever order the embedder runs the turns; vector B11 runs two
  turns in reverse.
- SES-NQ-2: no stack overflow for a Value of any depth; vectors S15 (a
  Value 100,000 deep throws `TOO_DEEP` on `send`) and X16 (aborts with
  `INVALID_MESSAGE` on receipt).
- SES-HS-2, `verifyStartSession` or `samePeer` throwing: outside the
  contract (closed world). The Contract assumes every received `Op` is
  deep-equal to one the messages decoders return and every embedder locator
  valid, and for such arguments neither function throws (messages and
  locators contracts).
- Row H3 now cites SES-HS-5 and SES-ERR-2.
