---
id: syrup-incremental-decoders
kind: decision
status: convention
affects: [SYRUP-PREFIX-1, SYRUP-PREFIX-2, SYRUP-PREFIX-3, SYRUP-PREFIX-4, SYRUP-DEC-15, SYRUP-STREAM-1, SYRUP-STREAM-2, SYRUP-STREAM-3, SYRUP-STREAM-4, SYRUP-STREAM-5, SYRUP-STREAM-6, SYRUP-STREAM-7, SYRUP-STREAM-8, SYRUP-STREAM-9]
sources: []
---
# Three decoders share one algorithm: decode, decodePrefix, which returns incomplete instead of throwing, and a resumable stream decoder costing O(bytes + calls)

## Decision

`decode`, `decodePrefix` and the stream decoder from `createStreamDecoder`
run the same byte-level algorithm (SYRUP-DEC-1 to SYRUP-DEC-14).

- `decodePrefix(bytes)` decodes one value from index 0 and ignores what
  follows (SYRUP-PREFIX-1). Input that is valid so far but unfinished gives
  the frozen result `{ status: 'incomplete' }`, never an exception
  (SYRUP-PREFIX-2, SYRUP-PREFIX-3; vectors P1, P7, P10). Its result depends
  only on the bytes up to `consumed`, or up to the error's trigger index
  (SYRUP-PREFIX-4), and is the same for every longer input with the same
  prefix (SYRUP-DEC-15).
- The stream decoder buffers what it has been given and resumes where it
  stopped. Each `push` delivers every value its bytes complete, through
  `onValue`, then throws a fault if one is reached (SYRUP-STREAM-1 to
  SYRUP-STREAM-5, SYRUP-STREAM-7, SYRUP-STREAM-8; table S). Its total time
  over its lifetime is O(|S| + number of `push` calls) whatever the chunking,
  not counting time inside `onValue` (SYRUP-STREAM-6; R4), and what it
  delivers and throws does not depend on how the stream is split
  (SYRUP-STREAM-9).

Reason: a netlayer reading a stream has partial input most of the time, and
an `incomplete` result lets it wait for more without catching exceptions.
Re-running `decodePrefix` on a growing buffer after every chunk costs
O(n²) for n one-byte chunks, which NQ-1 forbids for input a peer controls; the
resumable decoder costs O(n). Monotonicity makes a `decodePrefix` verdict
final once its bytes have been read, which is what lets the stream decoder
report a fault at the same index however the bytes arrive. The choice is
the shape of the decoder API; the bytes accepted are the same.

## Alternatives

- **Only `decode` and `decodePrefix`**: SYRUP-STREAM-1 to SYRUP-STREAM-9,
  `createStreamDecoder`, `SyrupStreamDecoder`, table S and R1 to R4
  disappear; each stream netlayer must build its own resumable parser or
  re-run `decodePrefix`, which is quadratic under one-byte chunks.
- **`decodePrefix` throws `TRUNCATED` for unfinished input**: SYRUP-PREFIX-2
  and SYRUP-PREFIX-3 change and every `incomplete` row of table P throws;
  every partial read becomes an exception the caller must tell apart from a
  fault.
