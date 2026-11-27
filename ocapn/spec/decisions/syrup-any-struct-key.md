---
id: syrup-any-struct-key
kind: decision
status: decided
affects: [SYRUP-ENC-12, SYRUP-ENC-13, SYRUP-DEC-14]
sources: [upstream:notation-struct, upstream:model-struct, upstream:syrup-dictionaries, syrup#D1, divergences#2]
---
# The Syrup codec accepts any value as a struct key

## Decision

The codec encodes and decodes structs with keys of any type; String-only keys
are enforced by the layers above (locator hints, future model layer). Chosen by
the PM (item 2) to satisfy both Notation.md (any key) and Model.md (String
keys).

Triage: needs-owner — resolves the Notation.md / Model.md disagreement on struct keys at the codec layer.

## Alternatives

- **String keys only in the codec**: SYRUP-ENC-13 (struct validity) and
  SYRUP-DEC-14 (key position) gain a type check, and SYRUP-ENC-12's NaN and
  0/-0 key examples disappear; vector V42 becomes invalid. Not chosen: the
  CapTP surrounding data may use any key (Notation.md).

## Endo

Endo's OCapN struct codec allows String keys only. On read,
`packages/ocapn/src/codecs/subtypes.js:122-124` `// OCapN Structs are always string keys.` …
`const key = syrupReader.readString();`, so a key of any other type throws `Unexpected type`
(`packages/ocapn/src/syrup/decode.js:166-169`). On write it iterates `Object.keys(value)`
(`subtypes.js:148`) of a `copyRecord`. Endo's debug Syrup codec, which the OCapN wire does not use,
allows strings and selectors only (`packages/ocapn/src/syrup/js-representation.js:165-166`
`Syrup dictionary keys must be strings or selectors`). Its README says "Future versions cannot support
Syrup Dictionaries with non-string keys" (`packages/ocapn/src/syrup/README.md:18`). Notation.md:
"the notation and representation allow any value" for keys.

Endo-verdict: conflicts-with-drafts
Endo-change: the record's own "String keys only in the codec" alternative: type checks in SYRUP-ENC-13 and SYRUP-DEC-14, SYRUP-ENC-12's NaN and 0/-0 key examples removed, vector V42 invalid. An "Endo debug" variant would also allow symbol keys.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo differs because it follows an older dialect or is narrower than the drafts; the drafts win, so the working choice stands.
