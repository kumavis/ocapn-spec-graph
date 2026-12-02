---
id: no-legacy-shape-decoding
kind: decision
status: decided
affects: [MSG-DEC-3, MSG-DEC-1, MSG-REC-1, MSG-REC-2]
sources: [upstream:ts-op-deliver, upstream:ts-op-listen, upstream:ts-op-start-session, upstream:captp-d05-op-deliver, upstream:captp-d05-op-listen]
---
# The decoder accepts only the d05fd19 message shapes; the November 2026 draft shapes are malformed

## Decision

`opFromSyrup` and `descFromSyrup` accept exactly the shapes of MSG-REC-1 and
MSG-REC-2, which are those of the CapTP draft at d05fd19 (with `op:flush`
added by `op-flush-pr277` and the two-field `op:listen` of
`op-listen-third-field-optional`). The shapes of the November 2026 draft are
rejected like any other malformed record, with the code the first failing
check gives (MSG-DEC-1, MSG-DEC-3):

- a five-field `op:deliver` ending in a listen-mode Integer: `WRONG_ARITY`
  (MF46);
- a five-field `op:start-session` with a crypto-version and raw keys:
  `WRONG_ARITY` (MF47);
- a raw 32-byte ByteArray as a public key, or a raw 64-byte ByteArray as a
  signature, where the d05fd19 key and signature structures belong:
  `BAD_CRYPTO` with cause `MALFORMED_STRUCTURE` (MF52, MF113, MF133);
- an Integer listen-mode as `op:listen`'s third field: `BAD_FIELD_TYPE`
  (MF92);
- `op:deliver-only`: `UNKNOWN_OP` (MF137).

Nothing is translated from one dialect to the other: the encoder emits only
the d05fd19 shapes and the decoder accepts no alternative arity or kind
beyond the two-field `op:listen`.

Reason: one dialect is accepted, so every accepted message has one typed form
and re-encodes to the bytes it arrived as (MSG-RT-1), which the signed
structures rely on (MSG-SIG-6). The pinned draft and the programs this unit
exchanges messages with use the d05fd19 shapes: the draft's `op:deliver` has
four fields,
"`<op:deliver to-desc args answer-pos resolve-me-desc>`" (upstream record
`captp-d05-op-deliver`), the ocapn-test-suite (31f0b80) asserts
`len(record.args) == 4` for `op:deliver` and `op:start-session` and
`len(record.args) == 3` for `op:listen` (upstream records `ts-op-deliver`,
`ts-op-start-session`, `ts-op-listen`), and Endo at 04974c8 decodes and emits
only these shapes, with exact-arity record codecs. Decision
`target-pre-september-drafts` records that no implementation speaking the
November shapes was found, so rejecting them loses no known peer.

## Alternatives

- **Also decode the November 2026 shapes**: MSG-REC-1 and MSG-REC-2 gain
  alternative arities and kinds (a listen-mode field, a crypto-version, raw
  key and signature ByteArrays, `op:deliver-only`), MSG-DEC-1 step 3 accepts
  two arities for several rows, MSG-DEC-3 inverts, and MF46, MF47, MF52, MF92,
  MF113, MF133 and MF137 are accepted. A message decoded from the November
  form re-encodes in the d05fd19 form, so MSG-RT-1's byte identity fails for
  it and a signature over it no longer verifies against the re-encoded bytes.
- **Emit and accept the November 2026 shapes instead**: every MSG-REC-1 row
  that differs, the Contract's typed operations, and the OP, DE and SG vectors
  of those rows change. The test suite and Endo reject every such message (wrong arity), so
  no session starts with either.
