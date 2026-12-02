---
id: unattested-passable-encodings
kind: decision
status: decided
affects: [MSG-WALK-2]
sources: []
---
# Undefined, Null, Tagged and Error are sent as `<void>`, `<null>`, `<desc:tagged tag payload>` and `<desc:error message>`

## Decision

Four Model types with no wire encoding in any pinned text are encoded as
Syrup records:

- Undefined: `<void>`, with no fields;
- Null: `<null>`, with no fields;
- Tagged: `<desc:tagged tag payload>`, two fields, the payload any passable
  value;
- Error: `<desc:error message>`, one field.

A promise may be broken with any passable value as its reason. A record with
any other label in a position that takes a passable value is a protocol
error. None of these records is a descriptor: in this unit, `desc:error` and
`desc:tagged` are ordinary containers that the traversal walks into, and a
descriptor inside one is an occurrence (MSG-WALK-2, TR5). The rest of the
choice applies to the representation of passable values, which no
requirement of this unit states.

Reason: the pinned Model defines these types and their equality but gives no
Syrup form for them, and neither the pinned CapTP draft nor the pinned Syrup
draft does; without a form, no message can carry an `undefined`, a `null`, a
tagged value or an error. These labels and arities are what Endo at 04974c8
reads and writes, and its passable record union holds only these four labels
and the reference descriptors, rejecting any other label; so values encoded
this way are accepted by Endo, and Endo's values are read as the same types
under this choice. Endo reads
`desc:tagged`'s tag as a Symbol and `desc:error`'s one field as a String,
breaks promises with arbitrary passable values, and rejects Syrup Sets in
passable positions.

## Alternatives

- **No encoding until a pinned upstream text gives one**: MSG-WALK-2 is
  unchanged, and no message can carry these four types, so a passable value
  holding one cannot be sent at all.
- **Other labels or arities**: MSG-WALK-2's example of an ordinary record may
  change. Endo rejects any record label outside its passable union, so values
  encoded another way fail at Endo, and Endo's encodings would not be read
  as these types.
