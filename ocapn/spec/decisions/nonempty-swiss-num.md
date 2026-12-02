---
id: nonempty-swiss-num
kind: decision
status: decided
affects: [LOC-VAL-6, LOC-URIP-11, LOC-URIF-4, LOC-RT-3]
sources: [upstream:captp-bootstrap-fetch]
---
# A swiss number may be empty (0 bytes); its URI ends in `/s/`

## Decision

A swiss number is valid iff its `byteLength` is at most 1024; the empty swiss
number is valid (LOC-VAL-6; vector C29). In-band, `sturdyRefFromSyrup`
accepts `0:` in the swiss position (LOC-SYR-6 step 5). `formatUri` writes the
base64url encoding of no bytes, which is empty, so the path is `/s/` with
nothing after it, and that happens iff the swiss number is empty (LOC-URIF-3,
LOC-URIF-4). `parseUri` reads an empty segment after `/s/` as the empty swiss
number (LOC-URIP-11), so `ocapn://d.tcp/s/` is a sturdyref, distinct from the
peer URI `ocapn://d.tcp` (U35, U40, N26). The empty swiss number survives both
round trips (LOC-RT-1, LOC-RT-3).

Reason: the pinned CapTP draft makes the swiss number "a Binary Data type"
(upstream `captp-bootstrap-fetch`) and sets no minimum length, and an empty
byte string is Binary Data. Accepting it means a sturdyref record with a
0-byte swiss number, which Endo at 04974c8 (read from source, not run) reads,
writes and looks up like any other, is read here, and every swiss number
round-trips through both forms. A URI cut short right after `/s/` parses as a
sturdyref for the empty swiss number instead of failing; what `fetch` returns
for it is the exporting peer's business.

## Alternatives

- **Reject a 0-byte swiss number with `BAD_SWISS`**: LOC-VAL-6,
  LOC-URIP-11, LOC-URIF-4 and LOC-RT-3 change; C29, U35, U40 and N26 give
  `BAD_SWISS`. A truncated URI would then fail instead of naming an object. It
  lost because the drafts allow the value, a sturdyref Endo can send would be
  rejected, and LOC-RT-3 would need an exception.
