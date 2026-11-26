---
id: strict-unicode-text
kind: decision
status: decided
affects: [SYRUP-ENC-5, SYRUP-ENC-7, SYRUP-DEC-7, LOC-URIP-9, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-DEF-1]
sources: [upstream:model-string, upstream:model-symbol, upstream:notation-string, syrup#D8, divergences#9]
---
# Text must be well-formed Unicode; invalid UTF-8 is rejected, not repaired

## Decision

Lone surrogates fail on encode and in locator fields; invalid UTF-8 (overlong,
encoded surrogates, > U+10FFFF, truncated) fails on decode and in
percent-decoded URI parts. Nothing is normalised; a leading U+FEFF is content,
U+0000 and noncharacters are allowed, and the empty symbol is valid. Chosen by
the PM (item 9) and the syrup and locators authors.

Triage: needs-owner — decides which byte sequences are accepted as text, where a replacing decoder would differ.

## Alternatives

- **Replace invalid sequences with U+FFFD**: SYRUP-DEC-7 and LOC-URIP-9 lose
  their errors and the bijection breaks. Not chosen.
- **Strip a leading BOM / normalise to NFC**: SYRUP-ENC-5, SYRUP-DEC-7,
  LOC-URIP-9 and LOC-DEF-1 change; identities would collide. Not chosen.

## Endo

Decode is strict but not exact: Strings and Selectors use one fatal decoder
(packages/ocapn/src/syrup/decode.js:28 "new TextDecoder('utf-8', { fatal: true })", used at :145 and :150),
so overlong, encoded-surrogate, > U+10FFFF and truncated UTF-8 are rejected; but `ignoreBOM` is left at
its default, so a leading U+FEFF (EF BB BF) is silently stripped (re-derived with Node's TextDecoder:
`EF BB BF 41` decodes to "A"). Encode: `writeString` rejects lone surrogates
(packages/ocapn/src/syrup/encode.js:63-71, range 0xD800-0xDFFF at :13-14), but because it tests
`char.charCodeAt(0)` of each code point it also rejects every non-BMP character (e.g. U+1F600);
`writeSelectorFromString` has no check, so TextEncoder replaces lone surrogates with U+FFFD (encode.js:80-82).
No normalisation. There is no URI percent-decoding.

Endo-verdict: differs-small
Endo-change: matching Endo would make SYRUP-DEC-7 strip a leading BOM (and SYRUP-ENC-5/7 reject astral characters in Strings and repair surrogates in Symbols); these look like Endo bugs, not design.

Ruling (2026-11-26, owner): keep the working choice. Endo stripping a leading BOM and rejecting characters above U+FFFF is not copied.
