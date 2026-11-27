---
id: exact-record-shapes
kind: decision
status: decided
affects: [LOC-SYR-4, LOC-SYR-5, LOC-SYR-6, LOC-SYR-7, MSG-DEC-1, MSG-DEC-3, MSG-REC-2]
sources: [locators#D1, locators#D17, messages#D1, messages#D10]
---
# Record shapes are exact: Symbol labels, exact arity, no coercion

## Decision

Locator and message records are recognised only by a Symbol label with the
exact name, exact arity and exact field kinds; nothing is defaulted, coerced or
ignored, and an inner record's error propagates unchanged (a sturdyref reports
exactly what its peer reports). Chosen by the locators and messages authors.

Triage: needs-owner — rejecting extra fields and String labels decides which peer records are accepted where a tolerant implementation could differ.

## Alternatives

- **Tolerant parsing (String labels, extra trailing fields ignored, missing
  fields defaulted)**: LOC-SYR-4/6/7 and MSG-DEC-1 steps 2-3 lose their
  WRONG_LABEL/UNKNOWN_OP for String labels and their WRONG_ARITY; MSG-DEC-3 and
  LOC-SYR-5 invert. Not chosen: two parsers could disagree on what a signed
  record means.
- **Translate inner errors (e.g. a sturdyref's bad peer becomes one sturdyref
  code)**: LOC-SYR-6 step 4 changes. Not chosen: one rule is simpler than a
  translation table.

## Endo

Endo's record codecs are exact. The label must be a Selector (Symbol): packages/ocapn/src/codecs/util.js:32
"Syrup Records as used in OCapN are always labeled with selectors", enforced at
packages/ocapn/src/syrup/codec.js:380 "if (labelInfo.type !== labelType)" and :389 "if (labelString !== label)".
Fields are read in definition order with exact kinds (packages/ocapn/src/syrup/codec.js:445-447;
packages/ocapn/src/syrup/decode.js:166 "if (type !== expectedType)"), and extra fields fail because
`exitRecord` demands the `>` byte next (packages/ocapn/src/syrup/decode.js:367-368
"this.#readAndAssertByte(RECORD_END)"); missing fields fail on the type assert. The sturdyref reads its
peer with the same codec (packages/ocapn/src/codecs/descriptors.js:315 "OcapnPeerCodec.read(syrupReader)").
Differences in style only: errors are plain `Error`s wrapped per codec with `cause`
(packages/ocapn/src/syrup/codec.js:56-58 "read failed at index ${start}"), not codes; nothing is defaulted.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
