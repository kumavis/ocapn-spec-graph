---
id: op-listen-third-field-optional
kind: decision
status: decided
affects: [MSG-REC-1, MSG-RT-1, MSG-DEC-1, MSG-DEC-3]
sources: [upstream:captp-d05-op-listen, upstream:ts-op-listen]
---
# `op:listen` is emitted with three fields, the third a Boolean `wants-partial`; a two-field `op:listen` is accepted as `wants-partial` false

## Decision

`op:listen` is `<op:listen to resolver wantsPartial>`, `wantsPartial` a
Boolean (MSG-REC-1). Every typed `op:listen` is emitted with all three fields
(OP13 to OP15). On decode, three fields are accepted, and so are two: a
two-field `op:listen` decodes as if a third field `false` followed (MSG-DEC-1
step 3, MSG-DEC-3, O67), its two fields still checked by kind (MF94). One or
four fields are `WRONG_ARITY` (MF26, MF27), and a third field that is not a
Boolean is `BAD_FIELD_TYPE` (MF92, MF93). A two-field `op:listen` re-encodes
with three fields, ending `f`; it is the one exception to the byte-identical
round trip (MSG-RT-1, O68).

Reason: the pinned draft has two fields,

```text
<op:listen to-desc           ; desc:export | desc:answer
           listen-desc>      ; desc:import-object | desc:import-promise
```

(section `op:listen`, upstream record `captp-d05-op-listen`), but the
programs that speak that draft send and require a third. The ocapn-test-suite
(31f0b80) asserts `len(record.args) == 3` and reads `wants_partial` from the
third field (upstream record `ts-op-listen`); Endo at 04974c8 reads
`wantsPartial: 'boolean'` and always sends `false`; decision
`target-pre-september-drafts` records that Goblins (d42d3a4, 2771da6) also
sends and requires it. Emitting three fields makes every `op:listen` sent
here acceptable to them; accepting two keeps a peer that follows the draft's
text understood. Every peer that listens to a promise observes the choice.

## Alternatives

- **Exactly three fields; two is `WRONG_ARITY`**: MSG-DEC-1 step 3 and
  MSG-DEC-3 lose the exception, MSG-RT-1 has none, and O67 and O68 throw
  `WRONG_ARITY`. A peer that follows the pinned draft's text cannot listen.
- **Two fields, as the pinned draft has them**: MSG-REC-1's row loses
  `wantsPartial`, the `OpListen` type changes, and OP13 to OP15, MF26, MF27,
  MF92 and MF93 change. The test suite, Endo and Goblins reject every
  `op:listen` sent, so no promise can be listened to across those sessions.
