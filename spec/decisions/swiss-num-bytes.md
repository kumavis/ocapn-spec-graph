---
id: swiss-num-bytes
kind: decision
status: needs-owner
affects: [LOC-VAL-6, LOC-SYR-2, LOC-SYR-5, LOC-SYR-6, LOC-TYPE-2, LOC-CTOR-3, LOC-URIP-11]
sources: [upstream:captp-bootstrap-fetch, upstream:locators-sturdyref, upstream:locators-sturdyref-syrup, upstream:ig-sturdyrefs, locators#D7, divergences#28, divergences#47]
---
# The swiss number is a ByteArray

## Decision

In-band the swiss number is a Syrup ByteArray (a `Uint8Array` in TS) and a
String swiss is BAD_FIELD_TYPE (vector F29); in a URI it is bytes, never
UTF-8-decoded. CapTP's `fetch` ("Binary Data") and the test suite agree;
Locators.md's "String" is read as "byte string". Proposed by the PM (item 47,
labelled "owner") and adopted by the locators author (D7, labelled "spec-owner
decision"); never confirmed by the owner. No messages requirement depends on it
(messages does not encode `fetch`).

Triage: needs-owner — reads Locators.md's "String" as bytes, departing from its literal text.

## Alternatives

- **String swiss numbers (Locators.md, IG examples)**: LOC-VAL-6,
  LOC-SYR-2/5/6, LOC-TYPE-2, LOC-CTOR-3 and LOC-URIP-11 change; test-suite
  sturdyrefs fail. Not chosen.
