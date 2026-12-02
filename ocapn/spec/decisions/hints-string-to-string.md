---
id: hints-string-to-string
kind: decision
status: decided
affects: [LOC-VAL-3, LOC-VAL-4, LOC-VAL-5, LOC-SYR-4, LOC-URIP-13]
sources: [upstream:minutes-2025-12-peer-fields-hints, upstream:model-struct, upstream:ts-testing-only-tcp, upstream:ts-ocapn-peer]
---
# Hints map unique String keys to String values; a repeated key is `DUPLICATE_HINT` in every form

## Decision

Every hint key and every hint value is a string (a Syrup String on the
wire). In-band, `peerFromSyrup` throws `BAD_HINT` for a struct entry whose key
or value is not a `string` (LOC-SYR-4 step 7; vectors F23, a symbol key, and
F24, an integer value), and `DUPLICATE_HINT` for a key `===` to an earlier
entry's key (F26, F51). A typed `HintEntry` is `[string, string]`, checked by
LOC-VAL-3 and LOC-VAL-4, and LOC-VAL-5 rejects a repeated key with
`DUPLICATE_HINT` (C19, C35). In a URI the comparison is on decoded keys: a
pair whose decoded key equals an earlier pair's is `DUPLICATE_HINT`
(LOC-URIP-13; M54, M55, M56, M91), so `?a=1&%61=2` and `?a+b=1&a%20b=2` are
rejected.

Reason: the pinned meeting minutes on PR #220 record "changing hashmap to
Struct with stringy keys and stringy values ... the values should be strings
only" (upstream `minutes-2025-12-peer-fields-hints`), and Model.md requires
struct keys to be Strings, "non-Equal to any other key within a Struct"
(upstream `model-struct`). The test suite's `tcp-testing-only` locator at
31f0b80 carries `{"port": str(listen_port), "host": listen_address}` (upstream
`ts-testing-only-tcp`), so its hints are accepted. A peer that sends a
non-String hint value, such as an integer port, gets `BAD_HINT`. A Syrup
struct cannot hold two equal keys, so a URI repeating a key has no in-band
form; keeping the first or the last value would let two readers take
different hints from one URI. The test suite's `from_uri` passes `parse_qsl`
pairs to `dict` (upstream `ts-ocapn-peer`), which keeps the last value, so a
URI with a repeated key that the suite reads is `DUPLICATE_HINT` here. Endo at
04974c8 (read from source, not run) reads hint values as Strings only,
rejects repeated keys and writes only Strings, so its hints are accepted here.

## Alternatives

- **Any Syrup value as a hint value**: LOC-VAL-4, LOC-SYR-4 step 7 and the
  `HintEntry` type change; F24 succeeds. It lost because the drafts make hint
  values Strings, and a URI query could not carry a non-String value without
  a second encoding.
- **A repeated URI key keeps the last (or the first) value**: LOC-URIP-13 and
  LOC-VAL-5 change; M54 to M56, M91, C19 and C35 succeed. It lost because two
  readers that keep different values take different hints from one URI, and
  the in-band struct cannot represent the repetition at all.
