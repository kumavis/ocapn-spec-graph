---
id: gc-ops-plural-equal-lists
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-ENC-1]
sources: [upstream:captp-op-gc-exports, upstream:captp-op-gc-answers, upstream:captp-d05-op-gc-exports, upstream:captp-d05-op-gc-answers, upstream:captp-d05-op-deliver]
---
# The GC operations are `op:gc-exports` and `op:gc-answers` only; `op:gc-exports` lists must have equal lengths; duplicates and empty lists are kept

## Decision

The two GC operations are `<op:gc-exports exportPositions wireDeltas>` and
`<op:gc-answers answerPositions>` (MSG-REC-1). The singular labels
`op:gc-export` and `op:gc-answer` are not operations and are `UNKNOWN_OP`
(MSG-DEC-1 step 2, MF10, MF11). In `op:gc-exports`, after every element of
both lists has been checked, lists of different lengths are
`LIST_LENGTH_MISMATCH`, on decode (MSG-DEC-1 step 5, MF95, MF96; element
errors win, MF100) and on encode (MSG-ENC-1, TE14). A position listed more
than once is kept, in order, and empty lists are valid (MSG-DEC-3; OP17,
OP18, OP20, OP21). The minimum of each element is decided elsewhere:
positions may be 0 (`positions-allow-zero`), wire-deltas may not
(`reject-zero-wire-delta`).

Reason: the pinned draft defines the two plural operations,

```text
<op:gc-exports export-pos-list   ; list of positive integers
               wire-delta-list>  ; list of positive integers
<op:gc-answers answer-pos-list>  ; answer-pos-list: list of positive integers
```

(sections `op:gc-exports` and `op:gc-answers`, upstream records
`captp-d05-op-gc-exports` and `captp-d05-op-gc-answers`). The singular
`op:gc-answer` appears only as link text, "[`op:gc-answer`](#opgc-answer)",
pointing to an anchor no section has (section `op:deliver`, upstream record
`captp-d05-op-deliver`); no text gives it fields. The two `op:gc-exports`
lists are paired entry by entry, "one list containing the `export-pos` of
each reference … and another list containing the corresponding `wire-delta`",
so lists of different lengths leave some count without a delta. Each entry
decrements its reference's count by its delta, so two entries for one
position decrement it twice, and an empty pair of lists decrements nothing.

A peer observes the choice when its GC message is rejected. Endo at 04974c8
has only the plural labels, aborts the session when the `op:gc-exports` lists
differ in length, applies duplicate entries one at a time and does nothing
for empty lists, and sends single-element lists; every GC message it sends is
accepted here and every one this unit sends is accepted by it.

## Alternatives

- **Accept `op:gc-answer` (and `op:gc-export`) as aliases**: MSG-REC-1 and
  MSG-DEC-1 gain rows, and MF10 and MF11 are accepted, with fields no pinned
  text defines.
- **Pair lists of different lengths up to the shorter one**: MSG-DEC-1 step 5
  and MSG-ENC-1 lose `LIST_LENGTH_MISMATCH`, and MF95, MF96 and TE14 are
  accepted. The unpaired positions keep their counts, so the exporter keeps
  objects the peer has released, and Endo aborts on the same message.
- **Reject duplicate positions or empty lists**: MSG-DEC-3 changes, and OP17,
  OP18, OP20 and OP21 become errors. A peer that lists one position twice, or
  sends an empty `op:gc-exports`, has its message rejected though the
  draft's per-entry rule gives it a meaning.
