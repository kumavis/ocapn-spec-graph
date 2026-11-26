---
id: no-legacy-shape-decoding
kind: decision
status: decided
affects: [MSG-DEC-3, MSG-DEC-1, MSG-REC-1, MSG-REC-2]
sources: [upstream:ts-op-deliver, upstream:ts-op-listen, upstream:ts-op-start-session, messages#D1, divergences#18, divergences#20]
---
# Reject the test suite's older message shapes on decode

## Decision

The decoder rejects, like any malformed record, a 4-field `op:deliver` or
`op:start-session`, `f` as `resolve-me-desc`, Boolean listen modes and gcrypt
key/signature lists. Chosen by the messages author (D1), overriding the PM's
recommendation (items 18, 20) to decode leniently.

Triage: needs-owner — rejects a compatibility path for the test suite's older message shapes, against the PM's recommendation.

## Alternatives

- **Lenient decode (items 18, 20)**: MSG-REC-1/MSG-REC-2 gain alternative
  arities and kinds (4-field deliver with listen-mode 3 implied, `f` resolver
  as deliver-only, `f`/`t` mapped to modes 2/3), MSG-DEC-1 step 3 accepts two
  arities, and MSG-DEC-3 inverts. Not chosen: it breaks the byte round trip
  (MSG-RT-1) and the typed shapes.

## Endo

Endo decodes and emits *only* the older shapes that this decision rejects:
- `op:start-session` has 4 fields with no crypto-version
  (`packages/ocapn/src/codecs/operations.js:31-40`). Drafts: 5 fields (CapTP:477-481).
- `op:deliver` has 4 fields, `to, args, answerPosition (false | non-negative int),
  resolveMeDesc (false | import desc)`, with no listen-mode
  (`packages/ocapn/src/codecs/operations.js:160-169`). Deliver-only is sent as
  `op:deliver … false false` (`packages/ocapn/src/client/ocapn.js:335-342`), and there
  is no `op:deliver-only` codec. Drafts: 5 fields ending `listen-mode` (CapTP:585-589),
  plus `op:deliver-only` (CapTP:565-566).
- `op:listen` is `to, resolveMeDesc, wantsPartial: 'boolean'`
  (`packages/ocapn/src/codecs/operations.js:112-120`). Drafts: `listen-mode ; Postive
  integer (1, 2, or 3)` (CapTP:701-703).
- Keys are gcrypt `(public-key (ecc (curve Ed25519) (flags eddsa) (q <32 bytes>)))`
  and signatures are `(sig-val (eddsa (r <32>) (s <32>)))`
  (`packages/ocapn/src/codecs/components.js:69-151`). Drafts: "a ByteArray of length
  32" and "of length 64" (CapTP:260, CapTP:283).

Endo-verdict: conflicts-with-drafts
Endo-change: to talk to Endo, the decoder (MSG-REC-1, MSG-REC-2, MSG-DEC-1, MSG-DEC-3)
would have to accept these shapes, and the encoder would have to emit them. That
is the item 58 profile, which goes further than this decision's lenient-decode
alternative, because Endo rejects the draft shapes in turn.

Ruling (2026-11-26, PM judgment at the owner's direction): keep. The codec emits and accepts only the Nov 2026 draft shapes. If interoperability with the older dialect is wanted, it is a separate profile, not leniency in this codec.

Ruling (2026-11-26, owner): superseded by `target-pre-september-drafts` (CapTP draft pinned at d05fd19). REVERSED: the shapes this record called legacy are now the target shapes; the November shapes are the ones not accepted.
