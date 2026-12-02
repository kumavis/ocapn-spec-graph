---
id: strict-unicode-text
kind: decision
status: decided
affects: [SYRUP-ENC-5, SYRUP-ENC-7, SYRUP-DEC-7, LOC-URIP-9, LOC-VAL-1, LOC-VAL-2, LOC-VAL-3, LOC-VAL-4, LOC-DEF-1]
sources: [upstream:model-string, upstream:model-symbol, upstream:notation-string]
---
# Text must be well-formed Unicode: a lone surrogate fails on encode, ill-formed UTF-8 fails on decode, and nothing is repaired, normalised or stripped

## Decision

In syrup, `encode` throws `LONE_SURROGATE` for a string or symbol name that is
not well-formed (a UTF-16 code unit in 0xD800 to 0xDFFF that is not part of a
pair) (SYRUP-ENC-7). The decoder throws `INVALID_UTF8` for string and symbol
payloads that are not well-formed UTF-8: overlong forms, encoded surrogates
U+D800 to U+DFFF, code points above U+10FFFF, truncated sequences and stray
continuation bytes (SYRUP-DEC-7). A leading U+FEFF is content, encoded like
any other code point and kept on decode; U+0000 and noncharacters such as
U+FFFE are accepted; the empty symbol is valid (SYRUP-ENC-5, SYRUP-DEC-7).

In locators, a transport, designator, hint key or hint value that is not
well-formed is `BAD_TRANSPORT`, `BAD_DESIGNATOR` or `BAD_HINT` (LOC-VAL-1 to
LOC-VAL-4; vectors C9, C15, C43, F22, F46). Percent-decoded URI parts must be
well-formed UTF-8, by the same definition, or `parseUri` throws `BAD_UTF8`;
a leading EF BB BF is kept as U+FEFF (LOC-URIP-9; M31 to M35, M57, M58, M67,
M68, M81; U16). Strings are copied unchanged, with no Unicode normalisation,
no case folding and no trimming (LOC-DEF-1), so `'é'` precomposed and
decomposed are different designators (K6).

Reason: the pinned Model.md defines a String as "A sequence of Unicode code
points excluding surrogates (U+D800-U+DFFF)", says "if a string does not pass
the `isWellFormed` predicate, then it is not a Passable string", and makes two
Strings equal iff they "have the same respective Unicode code points in
order" (upstream `model-string`); Notation.md encodes "The bytes of the string
in UTF-8 encoding" (upstream `notation-string`). A lone surrogate therefore
has no encoding to send, and bytes that are not UTF-8 are no String. Rejecting
rather than repairing keeps the bytes-to-value mapping one-to-one, which
signature checking by re-encoding relies on (decision
`sign-canonical-encoding`): a decoder that replaced bad sequences with U+FFFD
would map several byte strings to one value, and re-encoding would not give
the received bytes. Not normalising and not stripping a BOM follows the
equality rule above, so two designators the model calls different stay
different peers. Endo at 04974c8 (read from source, not run; the BOM case
re-derived with Node's `TextDecoder`) decodes text strictly but strips a
leading U+FEFF, and its String encoder rejects every character above U+FFFF:
a String this unit sends with a leading U+FEFF is read there without it, and
a String with a character above U+FFFF fails in Endo's encoder before it is
sent.

## Alternatives

- **Replace ill-formed sequences with U+FFFD**: SYRUP-DEC-7 and LOC-URIP-9
  lose their errors, and SYRUP-DEC-17's bijection between bytes and values
  breaks. It lost because a signature could no longer be checked by
  re-encoding, and the model excludes such text.
- **Strip a leading BOM, or normalise to NFC**: SYRUP-ENC-5, SYRUP-DEC-7,
  LOC-URIP-9 and LOC-DEF-1 change; U16 and K6 change. It lost because values
  the model calls different would become equal, so distinct designators would
  collide and re-encoding would not give the received bytes.
