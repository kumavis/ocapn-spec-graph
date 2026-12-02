---
id: args-stay-raw
kind: decision
status: convention
affects: [MSG-TYPE-1, MSG-REC-2, MSG-ENC-2, MSG-BYTES-1]
sources: []
---
# `op:deliver` args pass through the codec as the same raw Syrup list, unchecked

## Decision

The `args` field of `op:deliver` has the kind `args` (MSG-REC-2): on decode, a
value that is not a Syrup List is `BAD_FIELD_TYPE` (MF70, MF71); a List is
returned as the very object found in the input (`===`), neither copied, frozen
nor examined (MSG-TYPE-1, O10), so a List whose elements no passable-value rule
would accept decodes successfully (MF72). On encode the typed `args` is placed
in the record as the same array object (MSG-ENC-2, O11) without examining its
contents; the only checks on them are those `encode` makes, whose
`SyrupError` (a lone surrogate, nesting beyond `maxDepth`, `LIMIT_SIZE`) is
thrown as `SYRUP` (MSG-BYTES-1, O63 to O66, O75). Only `collectDescriptors`
and `mapDescriptors` look inside `args`, and only when called.

Reason: the codec's requirements do not depend on how passable values
(Undefined, Null, Tagged, Error and the rest of the Model) are represented in
JS, so a change to those rules leaves this unit's requirements, code and tests
unchanged. Decoding costs O(1) in the size of
`args` (Contract, Resources), so a large argument list is not walked twice.
Which unit rejects a bad argument is invisible on the wire: the session that
interprets `args` decides whether a message with such arguments is accepted,
and only callers of this unit see where the check happens.

## Alternatives

- **Decode `args` into passable values in this unit**: MSG-TYPE-1, the `args`
  kind of MSG-REC-2, MSG-ENC-2 and MSG-BYTES-1 change, `OpDeliver.args` in the
  Contract gets a passable-value type, MF72 depends on the passable rules, and
  `messages` depends on a passable-value node; every change to the
  passable-value rules then changes the codec too.
- **Copy and freeze `args`**: MSG-TYPE-1 and MSG-ENC-2 change, O10 and O11
  become `false`, and every decode and encode costs time and memory linear in
  the size of `args`, against the Contract's Resources bound.
