---
id: swiss-num-bytes
kind: decision
status: decided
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

## Endo

Endo treats the swiss number as bytes: on the wire a Syrup bytestring
(packages/ocapn/src/codecs/descriptors.js:316 "syrupReader.readBytestring()", :332
"syrupWriter.writeBytestring(swissNum)"); a String in that position fails the type assert
(packages/ocapn/src/syrup/decode.js:166). In JS it is an immutable `ArrayBuffer`
(packages/ocapn/src/client/types.js:15 "ArrayBufferLike & { _brand: 'SwissNum' }"), not a `Uint8Array`
(API style only). Internally Endo keys its swissnum table by a decoded string
(packages/ocapn/src/client/util.js:51 "new TextDecoder('ascii', { fatal: true })"; WHATWG maps 'ascii'
to windows-1252, so this never throws). `fetch` passes the bytes (packages/ocapn/src/client/sturdyrefs.js:79).

Endo-verdict: same
Endo-change: none

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
