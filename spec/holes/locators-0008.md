---
id: locators-0008
kind: hole
about: [LOC-VAL-1, LOC-URIP-7, LOC-URIF-2, LOC-ID-2]
found-by: spec-author
class: decision
status: open
blocks: false
evidence: []
---
# Which transport names are allowed, and is upper case folded?

This is Q2 of the locators node. Locators.md literally allows any symbol
without `.` as the in-band transport, with percent-encoding in the URI. The
node accepts only a restricted lower-case set, and rejects upper case rather
than folding it.

Two inputs tell the readings apart:
- `parseUri('ocapn://d.TCP')`: today `BAD_TRANSPORT`. If case is folded, it
  is `peerLocator('tcp', 'd')`.
- `peerLocator('tcp+tls', 'd')`: today `BAD_TRANSPORT`. If any symbol
  without `.` is allowed, it is valid, and its URI is
  `ocapn://d.tcp%2Btls`.

Either change affects LOC-VAL-1, LOC-URIP-7, LOC-URIF-2 and LOC-ID-2, and
vectors C2–C7, F18–F20, M16–M21, M66, M78 and M79.

## Resolution

The owner decides. The decision node records two choices, the character set
and folding, and adds the two vectors above.

## Endo

Answered (Endo silent; no transport validation, case-sensitive) in decision record spec/decisions/transport-charset.md.
