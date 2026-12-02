---
id: locator-passable-extension
kind: decision
status: decided
affects: [LOC-SYR-7]
sources: [upstream:locators-peer-syrup, upstream:locators-sturdyref-syrup]
---
# A sturdyref record is a passable value and a peer locator record is not; there is no decoder that dispatches on the locator label

## Decision

An `ocapn-peer` record occurs only in fixed protocol fields: the
`acceptable-location` of `op:start-session`, the `exporter-location` of
`desc:handoff-give`, and the `peer` field of an `ocapn-sturdyref` record.
Each is decoded with `peerFromSyrup` by the code that reads that field. An
`ocapn-peer` record in the position of a passable value is not a passable
value. An `ocapn-sturdyref` record may appear wherever a passable value may,
and is decoded there with `sturdyRefFromSyrup`. The locators contract
therefore has no function that accepts either record and dispatches on its
label: LOC-SYR-7 is withdrawn, and every caller names the record it expects
(`peerFromSyrup` or `sturdyRefFromSyrup`).

Reason: the pinned drafts use `ocapn-peer` only inside those fields and
inside a sturdyref (upstream `locators-peer-syrup`,
`locators-sturdyref-syrup`), and define no passable peer value. A sturdyref
is a capability a peer may hand to another as data: the test suite at
31f0b80 sends an `ocapn-sturdyref` record as a message argument to its
sturdyref enlivener (`tests/third_party_handoffs.py`), so an implementation
that refused it in argument position would fail that test. Endo at 04974c8
(read from source, not run) accepts an `ocapn-sturdyref` record among
passable values and rejects a bare `ocapn-peer` argument with "Unexpected
record type", so arguments this implementation sends are accepted there.
Without a dispatching decoder, a peer record cannot be accepted where a
sturdyref is expected, or the reverse.

## Alternatives

- **Both records are passable values, read by a `locatorFromSyrup` that
  dispatches on the label**: the contract regains `locatorFromSyrup` and
  LOC-SYR-7 is restored. It lost because no draft defines a passable peer, and
  Endo rejects a bare `ocapn-peer` argument, so a peer sent as an argument
  fails there.
- **Neither record is passable (a sturdyref travels some other way, such as a
  URI string)**: the passable-value unit rejects an `ocapn-sturdyref`
  argument. It lost because the test suite's enlivener test sends the record
  as an argument and would fail.
