---
id: strict-syrup-decoding
kind: decision
status: decided
affects: [SYRUP-DEC-4, SYRUP-DEC-5, SYRUP-DEC-14, SYRUP-DEC-16, SYRUP-DEC-17, SYRUP-TYPE-5, SYRUP-ERR-2, SYRUP-PREFIX-4, CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6, MSG-FRAME-4, LOC-RT-2]
sources: [upstream:syrup-overview, upstream:notation-integer, upstream:syrup-dictionaries, syrup#D3, divergences#4, divergences#5, divergences#6]
---
# Strict Syrup decoding: only canonical encodings are accepted

## Decision

The decoder rejects leading zeros in integers and lengths, `0-`, unsorted or
duplicate struct keys and trailing bytes, so `encode(decode(b))` is
byte-identical to `b`. Chosen by the PM (items 4-6) and the syrup author (D3);
upstream decoders check none of this and the drafts never say decoders must
reject. Whitespace and NaN are separate records.

Triage: needs-owner — rejects non-canonical encodings that the reference decoders accept and the drafts never require rejecting.

## Alternatives

- **Lax decoding like the reference implementations**: SYRUP-DEC-4/5/14/16 lose
  their errors and SYRUP-DEC-17 weakens to "re-encodes to the canonical form";
  CRYPTO-VER-5, MSG-RT-1, MSG-SIG-6 and LOC-RT-2 (decoded bytes equal
  re-encoded bytes) no longer hold. Not chosen: alternate encodings of one
  value would confuse signatures and bytewise comparisons.

## Endo

Endo is only partly strict. **Accepted:** leading zeros in integers and lengths, and `0-`. The digit
run goes straight to `BigInt`/`parseInt` (`packages/ocapn/src/syrup/decode.js:125-134`
`const integer = BigInt(numberString); ... return { type: 'integer', value: -integer };` and
`Number.parseInt(numberString, 10)`), so `007+` gives 7n, `0-` gives 0n and `03"abc` gives "abc".
**Trailing bytes** are never checked: `decodeSyrup` returns after one value
(`packages/ocapn/src/syrup/js-representation.js:284-287`), and on the wire the remaining bytes are
read as the next message (`packages/ocapn/src/client/ocapn.js:1209`
`while (syrupReader.index < data.length) {`). **Whitespace** is rejected as `Unexpected character`
(`decode.js:107-111`). **Struct keys:** unsorted and duplicate keys are rejected. On the OCapN path
(`packages/ocapn/src/codecs/subtypes.js:124-136`) the check is `if (key < lastKey)`, a JS UTF-16
comparison of the raw strings, and the encoder uses `keys.sort()` (`subtypes.js:148-149`). That is not
the bytewise order of encoded keys. So Endo writes `{2"aa1+1"b2+}` and rejects the bytewise-canonical
`{1"b2+2"aa1+}`. Only the debug codec (`js-representation.js:197-213`) compares encoded key bytes.

Endo-verdict: differs-big
Endo-change: matching Endo drops LEADING_ZERO, NEGATIVE_ZERO and TRAILING_BYTES (SYRUP-DEC-4/5/16), weakens SYRUP-DEC-17, CRYPTO-VER-5, MSG-RT-1 and LOC-RT-2, and changes the struct key order of SYRUP-ENC-11/DEC-14/TYPE-5 to JS string order. That last change alters the wire format, departs from the Syrup spec ("sorted by the serialized keys") and is probably an Endo bug.

Ruling (2026-11-26, owner): keep the working choice. Endo's key ordering by JS string order and its lenient integer forms are not copied.
