---
id: positions-allow-zero
kind: decision
status: decided
affects: [MSG-TYPE-2, MSG-DEC-3]
sources: [upstream:captp-desc-import-object, upstream:captp-bootstrap-withdraw-gift, upstream:captp-establishing-connection, messages#D5, messages#D6, divergences#31]
---
# Positions are non-negative; 0 is valid in every position field

## Decision

CapTP calls positions "positive integers" but reserves 0 for bootstrap and uses
answer-pos 0; the codec accepts 0 everywhere. Chosen by the PM (item 31:
rejecting 0 breaks every test-suite `fetch`) and the messages author.

Triage: needs-owner — departs from CapTP's literal "positive integers" to accept 0 in every position.

## Alternatives

- **Positive positions only (minimum 1) except desc:export 0**: MSG-TYPE-2
  minimum and MSG-DEC-3 change. Not chosen.

## Endo

Every position in our records uses `NonNegativeIntegerCodec`, which allows 0: the
`desc:import-object`, `desc:import-promise`, `desc:export` and `desc:answer` reads
(`packages/ocapn/src/codecs/descriptors.js:151,166,181,196`), `op:deliver`'s answer
position (`packages/ocapn/src/codecs/operations.js:155-158`), and the gc lists
(`packages/ocapn/src/codecs/operations.js:50,59`). Endo itself sends answer position
0 first, `let nextAnswerPosition = ZERO_N;`
(`packages/ocapn/src/client/ref-kit.js:234`). The exception is Endo's extra ops
`op:get`, `op:index` and `op:untag`, which use `PositiveIntegerCodec` for
`answerPosition` (`packages/ocapn/src/codecs/operations.js:171-195`).

Endo-verdict: same
Endo-change: none (op:get, op:index and op:untag are not in our spec)

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
