---
id: ocapn-peer-field-order
kind: decision
status: decided
affects: [LOC-SYR-1, LOC-SYR-3, LOC-SYR-4]
sources: [upstream:locators-peer-syrup, upstream:minutes-2025-12-peer-fields-hints, upstream:ig-starting-sessions, upstream:ts-ocapn-peer]
---
# `ocapn-peer` fields are in the order transport, designator, hints

## Decision

`peerToSyrup` returns `record(symbol('ocapn-peer'), [symbol(transport),
designator, hints])` (LOC-SYR-1), whose encoding is `<10'ocapn-peer`
transport-symbol designator-string hints `>` (LOC-SYR-3; vectors U1 to U46).
`peerFromSyrup` requires the first field to be a registered symbol and the
second a string, else `BAD_FIELD_TYPE` (LOC-SYR-4 steps 4 and 5), so a
designator-first record such as `<ocapn-peer "d" 'onion f>` is
`BAD_FIELD_TYPE` (F11), as is a String transport (F10).

Reason: the pinned Locators.md gives `<ocapn-peer transport ; symbol (cannot
contain ".") designator ; string hints> ; struct | false` (upstream
`locators-peer-syrup`), and the test suite at 31f0b80 writes and reads
`[self.transport, self.address, self.hints]` in that order (upstream
`ts-ocapn-peer`); Endo at 04974c8 (read from source, not run) encodes and
decodes the same order. So records from the suite and Endo are accepted here
and records written here are accepted by them. The pinned Implementation
Guide's examples write `(ocapn-peer "..." 'onion #f)`, designator first
(upstream `ig-starting-sessions`), and the pinned minutes on PR #220 say "We
are switching transport, designator, hints, and we propose to reverse
designator, transport, hints" (upstream `minutes-2025-12-peer-fields-hints`),
which does not say which order was merged; this choice departs from the
guide's examples. A peer that writes the guide's order gets
`BAD_FIELD_TYPE` here, reported by messages as `BAD_LOCATOR`.

## Alternatives

- **Designator, transport, hints (the Implementation Guide's examples)**:
  LOC-SYR-1, LOC-SYR-3 and LOC-SYR-4 steps 4 and 5 change, with every Syrup
  string in vectors U and S; F11 succeeds. It lost because the pinned
  Locators.md and the test suite put the transport first, so records from the
  suite and from Endo would be rejected.
