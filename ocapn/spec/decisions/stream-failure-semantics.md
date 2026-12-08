---
id: stream-failure-semantics
kind: decision
status: convention
affects: [SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-5, SYRUP-STREAM-9, SYRUP-OPT-3, MSG-FRAME-5, MSG-FRAME-6, MSG-FRAME-8, MSG-FRAME-10, TCP-RECV-3]
sources: []
---
# A failing stream `push` delivers the values completed before the fault, then throws; afterwards the decoder rethrows that identical error, and a non-`Uint8Array` chunk throws `TypeError` without failing it

## Decision

For syrup's stream decoder: when the bytes pushed so far contain a fault, the
`push` that accepts the faulting byte first delivers, through `onValue`,
every value that ends before the fault, and then throws the fault as a new
`SyrupError` in the same call (SYRUP-STREAM-2, SYRUP-STREAM-3). So `tx` pushed
as one chunk delivers `true` and then throws `UNEXPECTED_BYTE` at offset 1
(vector S5), and pushed as `t` then `x` the first push delivers `true` and the
second throws (S4): the values delivered do not depend on the split
(SYRUP-STREAM-9). The decoder is then *failed*: every later `push` throws the
identical error object (`===`) first, whatever its argument, without
examining it and without calling `onValue`; this includes an argument that is
not a `Uint8Array` (SYRUP-STREAM-3). On a decoder that has not failed, a
`push` whose argument is not a `Uint8Array` throws `TypeError`, does not fail
the decoder, accepts nothing and changes no state (SYRUP-OPT-3). `pending` is
unchanged by a `push` that throws `TypeError` or rethrows the stored error,
and after the failing `push` it counts the faulty value and everything after
it and never changes again (SYRUP-STREAM-5).

The frame decoder of messages behaves the same with frames and `onOp`:
operations completed before a fault are delivered and the fault's
`MessageError` is thrown in the same call, the failed state rethrows the
identical error, and a non-`Uint8Array` chunk throws `TypeError` without
failing the decoder (MSG-FRAME-5, MSG-FRAME-8, MSG-FRAME-6, MSG-FRAME-10;
FR26, FR27).

Reason: a value completed before the fault is delivered whether it arrived in
an earlier chunk or in the failing one, so what a caller receives does not
depend on how the network split the bytes. Endo at 04974c8 (read from source,
not run) dispatches every message completed before a malformed one and then
fails, so before a fault both sides act on the same messages. A failed
decoder stays failed with one error object, so no further input is decoded
after a protocol fault, and a caller that keeps pushing sees the original
fault, not a new one. A chunk of the wrong type is a programming error in the
caller, not a fault in the peer's bytes, so it is reported to the caller and
leaves the stream usable.

## Alternatives

- **The failing `push` delivers nothing, discarding values completed earlier
  in the same chunk**: SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-9,
  MSG-FRAME-5, MSG-FRAME-8 and MSG-FRAME-10 change; S5 and FR26 deliver
  nothing while S4 and FR27 still deliver the first value. It lost because
  the values a caller receives would then depend on how the bytes were split.
- **A non-`Uint8Array` chunk fails the stream**: SYRUP-STREAM-3, SYRUP-OPT-3,
  MSG-FRAME-5 and MSG-FRAME-8 change. It lost because a local programming
  error would then end a connection whose peer did nothing wrong.
