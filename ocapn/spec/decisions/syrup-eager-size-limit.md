---
id: syrup-eager-size-limit
kind: decision
status: convention
affects: [SYRUP-DEC-1, SYRUP-DEC-2, SYRUP-DEC-16, SYRUP-LIM-2, SYRUP-LIM-3, SYRUP-STREAM-6, SYRUP-PREFIX-4]
sources: []
---
# LIMIT_SIZE is raised as soon as the decoder needs byte s + M or learns that a payload ends past it, before those bytes arrive; no buffer is allocated from a declared length

## Decision

With `M` = `maxValueBytes` and `s` the start of the top-level value:

- before reading byte `i`, the decoder throws `LIMIT_SIZE` with offset
  `s + M` if `i − s ≥ M`, and only then checks whether byte `i` is available
  (SYRUP-DEC-1). An unfinished value whose first `M` bytes are present
  therefore throws `LIMIT_SIZE` rather than `TRUNCATED` or `incomplete`
  (vectors M56, M59, M60, P22, P23, S12, S13, S19, S20);
- right after a `D` or a length terminator, once the end `e` of the value's
  encoding is known, it throws `LIMIT_SIZE` with offset `s + M` if
  `e − s > M`, before any payload byte is available (SYRUP-DEC-2; M55, M57,
  M58, P17, S7, S18);
- the test for trailing bytes in `decode` is not a read and never raises
  `LIMIT_SIZE` (SYRUP-DEC-16; M61);
- a value of exactly `M` bytes decodes (SYRUP-LIM-2), and the trigger index
  of each `LIMIT_SIZE` is the byte whose reading raised it (SYRUP-PREFIX-4);
- payload memory grows only as bytes arrive, whatever length a prefix
  declares (SYRUP-LIM-3; M62, P24, S14, R2), and after a `push` that returns,
  a stream decoder's `pending` is at most `M − 1` (SYRUP-STREAM-6).

Reason: a stream peer can neither keep an unfinished value of `M` bytes
buffered while it waits for one more byte, nor make the decoder allocate a
buffer by declaring a length it never sends; R2 shows the difference, about
3 GiB that 12 decoders would otherwise allocate for declared payloads. A
check on arrival would accept exactly the complete values this one accepts;
what a peer observes is that an oversized value fails as soon as its size is
known, with the same code and offset however the stream is split
(SYRUP-STREAM-9).

## Alternatives

- **Check the size when the bytes arrive**: SYRUP-DEC-1, SYRUP-DEC-2,
  SYRUP-LIM-2 and SYRUP-STREAM-6 change; M55 to M60, P17, P22 and P23 become
  `TRUNCATED` or `incomplete` until more bytes come, and a stream decoder
  buffers up to `M` bytes of a value that may never complete.
- **Allocate the payload buffer from the declared length**: SYRUP-LIM-3
  changes, R2 allocates about 3 GiB, and an allocation failure would surface
  as a `RangeError`, which the contract does not list.
