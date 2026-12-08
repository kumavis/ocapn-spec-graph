---
id: tcp-dial-hints
kind: decision
status: needs-owner
affects: [TCP-DIAL-1, TCP-DIAL-4]
sources: [upstream:ts-testing-only-tcp]
---
# Dialling requires transport `tcp-testing-only`, a non-empty `host` hint and a `port` hint of canonical decimal digits from 1 to 65535; other hints and the designator are ignored

## Decision

`connect(peer)` accepts a locator whose transport is exactly
`tcp-testing-only` (case-sensitive), which has a hint with key `host` whose
value is not empty, and a hint with key `port` whose value is ASCII decimal
digits with no leading zero and a value from 1 to 65535. It checks, in this
order, the transport (`WRONG_TRANSPORT`), the presence of `host`, the presence
of `port` (`MISSING_HINT`), an empty `host`, then the `port` value
(`BAD_HINT`) (TCP-DIAL-1). Every other hint is ignored, and the designator is
neither checked nor used: two locators that differ only there reach the same
address, and every `connect` call opens a new TCP connection (TCP-DIAL-4).
The host is handed to Node's resolver as given, so a name or an IPv4 or IPv6
literal is accepted, and a host Node cannot reach is `CONNECT_FAILED`.

Reason: the pinned test suite (31f0b80, upstream record `ts-testing-only-tcp`)
writes the port with `str(listen_port)`, always canonical decimal, and the
host as the address string it bound; its `connect` reads exactly the hints
`host` and `port` and ignores the designator, since tcp-testing-only has no
authentication. A strict port rule makes a hint that two readers would read
differently a local error: Python's `int` accepts `080`, `+80`, ` 80` and
non-ASCII digits, and JS `Number` accepts `8e1` and `0x50`. Port 0 cannot be
dialled. The designator cannot be checked, because the protocol has no step
in which the listener proves it; checking it is a session concern.

## Alternatives

- **Parse the port as Python's `int` does**: TCP-DIAL-1 accepts D10 to D12
  and D15; locators that the suite never writes would be accepted with a
  reading other parsers may not share.
- **Default a missing `host` to `127.0.0.1`**: D5 connects instead of
  failing; a locator without `host` would reach a different machine for each
  dialler.
- **Reuse an open connection to the same peer**: TCP-DIAL-4 changes; the
  netlayer would have to decide peer identity, which needs the designator it
  cannot verify, and two connections between one pair of peers (the suite's
  crossed-hellos tests make them on purpose) must both reach the session
  layer, which decides which one to keep.
