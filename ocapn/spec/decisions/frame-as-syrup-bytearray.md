---
id: frame-as-syrup-bytearray
kind: decision
status: decided
affects: [MSG-FRAME-1, MSG-FRAME-2, MSG-FRAME-3, MSG-FRAME-4, MSG-FRAME-7, TCP-SEND-1, TCP-RECV-1]
sources: [upstream:minutes-2026-04-message-framing, upstream:ts-captp-socket, upstream:ts-netstring]
---
# On a stream netlayer each message is one Syrup ByteArray, `<length>:<one record>`, read by a strict header parser

## Decision

On a netlayer without its own message framing, each message is sent as the
Syrup ByteArray encoding of its canonical Syrup bytes: the ASCII decimal
digits of the payload length n, with no leading zeros, then `:` (byte `3a`),
then the n payload bytes, with nothing after them (MSG-FRAME-1, FR1, O58). A
frame decoder reads a header of one or more ASCII digits that is `0` or
starts with `1` to `9`, then `:` (MSG-FRAME-2), with its own parser rather
than the Syrup stream decoder: a byte that is neither a digit nor `:`, a `:`
with no digit before it, and a digit after a first `0` are `FRAME_SYNTAX`
(FR7 to FR11, FR26), and a length above `maxFrameBytes` is `FRAME_TOO_LARGE`
at the digit that reveals it, so a header is at most 11 bytes
(MSG-FRAME-3). The payload must be exactly one operation record: it is decoded
with syrup `decode`, so an empty payload is `SYRUP` with cause `TRUNCATED`
(FR5), a byte after the record is `SYRUP` with cause `TRAILING_BYTES` (FR13),
and a value that is not a record is `NOT_RECORD` (FR12) (MSG-FRAME-4). No
payload buffer is allocated from the declared length before the bytes arrive
(MSG-FRAME-7, R1).

Reason: the pinned draft says nothing about framing. An OCapN meeting agreed
on this form: "It sounds like we have consensus on
sequential Syrup byte strings as message frames", for "netlayers for which
there isn't an intrinsic message framing", noting that netstrings are
"nearly identical with the exception that sequential Syrup bytestrings does
not have a comma between each message" (upstream record
`minutes-2026-04-message-framing`). The ocapn-test-suite (31f0b80) writes
`length.encode() + b":" + self` and reads ASCII digits up to `:`, then that
many bytes (upstream record `ts-netstring`), and asserts that each payload
decodes to a Record (upstream record `ts-captp-socket`); Endo at 04974c8
writes `` `${bytes.length}:` `` and the payload, with no comma. So every frame
either of them writes is accepted here, and every frame this unit writes is
accepted by both.

The strict header parser decides the error code at the first bad byte and
bounds what a peer can make the decoder buffer before it finds an oversized
length. Both readers named above are more lenient: the test suite parses the
digits with `int`, which accepts leading zeros, and Endo accepts leading
zeros, a payload holding zero or several records, and only logs a header
error. Neither writes such frames, so rejecting them loses no exchange with
either; a peer that sends them is rejected here, where Endo would accept.

## Alternatives

- **Netstrings, with a `,` after each payload**: MSG-FRAME-1 to MSG-FRAME-3
  change and every FR vector changes. The test suite's reader would take the
  `,` as the next header and fail with "Expected ASCII digit when reading
  netstring length prefix", and the meeting agreed to drop the comma.
- **No framing: Syrup values one after another**: every MSG-FRAME
  requirement changes. The meeting agreed on framing, and the test suite's
  reader expects a length header before each message.
- **Parse frames with syrup's stream decoder**: MSG-FRAME-3 and MSG-FRAME-4
  map errors differently, and any Syrup value would be read as a frame
  (FR11's `5+` would be an Integer, not `FRAME_SYNTAX`).
- **Accept what Endo accepts** (leading zeros, an empty payload, several
  records in one payload): MSG-FRAME-2 and MSG-FRAME-3 accept FR7, and
  MSG-FRAME-4 accepts FR5 and payloads with several records. Neither Endo nor
  the test suite writes these frames, so accepting them gains no exchange
  with either.
