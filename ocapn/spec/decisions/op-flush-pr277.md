---
id: op-flush-pr277
kind: decision
status: decided
affects: [MSG-REC-1, MSG-DEC-1, MSG-DEC-3]
sources: [upstream:captp-pr277-op-flush]
---
# `op:flush` is a tenth operation, `<op:flush to-desc confirm-desc>` with a `desc:export` and an import descriptor

## Decision

The codec has a tenth operation, beyond the d05fd19 draft:
`<op:flush to confirm>`, typed `{ type: 'op:flush', to, confirm }`
(MSG-REC-1, Contract `OpFlush`):

- exactly two fields; one or three is `WRONG_ARITY` (MSG-DEC-1 step 3, MF149,
  MF150);
- `to` is a `desc:export`; a `desc:answer` or any other value is
  `BAD_FIELD_TYPE` (MF151);
- `confirm` is a `desc:import-object` or a `desc:import-promise`, on decode
  and on encode (OP30, OP31); `false` or a `desc:export` is `BAD_FIELD_TYPE`
  (MF152, MF154);
- positions inside follow MSG-TYPE-2 (MF155, TE29);
- a first field that is a bare position, as in
  `<op:flush 4 <desc:import-object 12>>`, is `BAD_FIELD_TYPE` (MSG-DEC-3,
  MF153).

The typed field names are `to` and `confirm`: the upstream names without the
`-desc` suffix, as `op:deliver`'s `to-desc` is `to`. Whether `to` names a
resolver exported on the session, whether `confirm` names a resolver, and
which import descriptor a sender emits are session rules
(`codec-shape-not-policy`).

Reason: the shape is that of ocapn/ocapn PR #277 at 054a400, which the
upstream record `captp-pr277-op-flush` pins:

```text
<op:flush   to-desc             ;; <desc:export>
            confirm-desc>       ;; <desc:import-object> | <desc:import-promise>
```

with "`to-desc` MUST be a `desc:export` which corresponds to a resolver on the
remote side". The same section says `confirm-desc` "MUST be a `desc:import`
representing a resolver", a label that does not exist; the grammar comment
lists both import descriptors, so both are accepted. The operation exists so
that the ordering model's flush configuration (ORD-FL-1 to ORD-FL-5), which
sends `op:flush` with a `desc:export` of the receiver's resolver and an import
descriptor of the sender's, has a wire form. It departs from the pinned
d05fd19 draft, which has no `op:flush`: a peer that follows d05fd19 alone has
no such operation.

## Alternatives

- **`<op:flush position resolve-me-desc>`, the shape of an Endo draft
  pull request** (a bare position, then a resolver): MSG-REC-1's `op:flush`
  row and the `OpFlush` type change, OP30, OP31 and MF151 change and MF153 is
  accepted. The ordering model's flush (ORD-FL-1 to ORD-FL-5) is written
  against PR #277's descriptors, and that pull request's text is not pinned.
- **No `op:flush`** (d05fd19 exactly): `op:flush` is `UNKNOWN_OP`, OP30 and
  OP31 become errors, and the ordering model's flush configuration has no
  message to send.
- **`confirm` only `desc:import-object`** (a resolver is an object): MSG-REC-1's
  `confirm` kind narrows and OP31 becomes `BAD_FIELD_TYPE`, against the
  grammar comment that lists both.
