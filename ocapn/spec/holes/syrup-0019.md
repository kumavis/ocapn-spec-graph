---
id: syrup-0019
kind: hole
about: [SYRUP-TYPE-2, SYRUP-TYPE-4]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-TYPE-4.SYRUP-TYPE-2.buffer-input.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Checks never decode a byte array from a Buffer that contains bytes

These mutants survive at `parser.ts:296`:
- S120: the decoded byte array is `view.slice()`, which for a `Buffer` input
  is a `Buffer` sharing the input's memory;
- S122: the decoded byte array has the input's subclass.

No check decodes a byte string out of a `Buffer`.

The killing test decodes `3:abc` from a `Buffer` through `decode`, through
`decodePrefix` (input `3:abcXYZ`), nested in a list (`[3:abc]`), and through a
stream `push`. Each result must:
- have prototype `Uint8Array.prototype`;
- have `byteOffset` 0 and own its buffer;
- have a `buffer` different from the input's;
- be unchanged after `input.fill(0x7a)`.

## Resolution

Add the test to `gen/syrup/check/`. It kills S120 and S122.

Resolved (2026-11-26, syrup node revision 3): Vector O38 (decode, decodePrefix, nested, and stream from a `Buffer`: plain, own buffer, not aliasing); SYRUP-TYPE-2, SYRUP-TYPE-4.
