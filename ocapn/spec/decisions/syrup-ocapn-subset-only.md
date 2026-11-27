---
id: syrup-ocapn-subset-only
kind: decision
status: decided
affects: [SYRUP-DEC-3, SYRUP-DEC-10, SYRUP-TYPE-1, SYRUP-ENC-13]
sources: [upstream:notation-value, upstream:syrup-sets, upstream:syrup-float, upstream:model-float64, syrup#D7, divergences#1]
---
# Only the Notation.md subset: no sets, no single floats, no csexp delimiters

## Decision

Sets (`#...$`) and single floats (`F`) are UNSUPPORTED_TYPE wherever a value
may begin and are never emitted; the legacy bencode/csexp delimiters `( l d e`
accepted by the reference readers are UNEXPECTED_BYTE. Chosen by the PM (item
1) and the syrup author (D7).

Triage: needs-owner — rejects sets, single floats and legacy delimiters that the reference readers accept.

## Alternatives

- **Full Syrup (sets and single floats)**: SYRUP-TYPE-1 and SYRUP-ENC-13 gain
  types, SYRUP-DEC-3/10 accept them. Not chosen: Notation.md is the normative
  subset and Model.md excludes other float precisions.

## Endo

On the OCapN wire, Endo has no sets, no single floats and no csexp delimiters. The passable read
table has no `set` entry (`packages/ocapn/src/codecs/passable.js:183-193`: boolean, float64,
number-prefix, record, list, dictionary only), so `#` throws `Unexpected type hint "set"`
(`packages/ocapn/src/syrup/codec.js:608-615`). `F`, `(`, `l`, `d` and `e` fail in `peekTypeHint`
with `Unexpected character` (`packages/ocapn/src/syrup/decode.js:296-299`). The Syrup layer itself
can still read and write sets (`codec.js:256-276` `makeSetCodecFromEntryCodec`), and the debug codec
maps them to JS `Set` (`js-representation.js:115,131-133`). OCapN does not use either. The README
gives the reason for leaving out `F`: "JavaScript cannot canonically write any kind of floating point
number except a double" (`packages/ocapn/src/syrup/README.md:11-13`). Endo's errors carry no codes,
so UNSUPPORTED_TYPE and UNEXPECTED_BYTE look the same there.

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
