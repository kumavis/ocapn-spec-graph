---
id: locations-are-peer-locators
kind: decision
status: decided
affects: [MSG-REC-1, MSG-REC-2, LOC-SYR-5]
sources: [upstream:captp-op-start-session, upstream:captp-desc-handoff-give, upstream:ts-op-start-session]
---
# `acceptable-location` and `exporter-location` are `ocapn-peer` records; a sturdyref record or a URI string there is `BAD_LOCATOR`

## Decision

The `acceptableLocation` field of `op:start-session` and the
`exporterLocation` field of `desc:handoff-give` have the kind *peer*
(MSG-REC-1). On decode, a field of that kind is passed to the locators
contract's `peerFromSyrup`, and any `LocatorError` it throws is reported as
`BAD_LOCATOR` with that error as `cause`; on emit it is built with
`peerToSyrup`, with the same wrapping (MSG-REC-2). So a URI string there is
`BAD_LOCATOR` with cause `NOT_RECORD` (vectors MF59, MF115), and a sturdyref
record is `BAD_LOCATOR` with cause `WRONG_LABEL` (MF60). In the locators
contract a URI string in place of a peer record, including the peer field of
a sturdyref, is rejected (LOC-SYR-5; F1, F37).

Reason: the pinned CapTP draft describes both fields as locators:
"`exporter-location` This is the [OCapN Locator][Locators] of the Exporter"
(upstream `captp-desc-handoff-give`), and "The `acceptable-location` is a
OCapN Locator which represents the location where the session is accessable"
(upstream `captp-op-start-session`). The same draft's grammar comment for
`op:start-session` calls the field "OCapN Reference type"; read as a
sturdyref, that would name an object, which the prose above excludes. The
pinned Implementation Guide's handoff example writes `exporter-location` as
the string `"ocapn://machine-c.foo"`, and its `op:start-session` example
writes a record; this choice departs from the string example. Both fields
are signed, the location inside `<my-location LOC>` and the give inside a
`desc:sig-envelope`, so one encoding per location gives one signed byte form.
The test suite at 31f0b80 sends an `ocapn-peer` record there and signs
`<my-location LOCATOR>` (upstream `ts-op-start-session`), and Endo at 04974c8
(read from source, not run) reads and writes both fields with its
`ocapn-peer` codec and rejects a URI string or a sturdyref record there; so
messages each writes are accepted by the other, and a peer that writes the
URI string of the guide's example fails with every one of them.

## Alternatives

- **Accept a URI string as well**: the kind *peer* in MSG-REC-2 gains a
  string branch that calls `parseUri`, and LOC-SYR-5 changes; MF59 and MF115
  succeed. It lost because a signed location or give would then have two
  encodings, the signature check would have to keep which one arrived, and
  messages written with the string are rejected by the test suite and Endo.
- **Read "OCapN Reference type" as a sturdyref, or accept one and use its
  peer**: MSG-REC-2 changes and MF60 succeeds. It lost because a location
  names where a session is accepted, not an object, and the swiss number
  would be carried and signed for no use.
