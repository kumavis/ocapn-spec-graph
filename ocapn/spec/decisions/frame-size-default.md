---
id: frame-size-default
kind: decision
status: decided
affects: [MSG-OPT-1, MSG-FRAME-3, MSG-FRAME-7]
sources: []
---
# A frame payload may be at most 268435456 bytes (256 MiB) by default, and `maxFrameBytes` at most 1073741824 (2^30)

## Decision

`FrameDecoderOptions.maxFrameBytes` is an integer from 1 to 1073741824 (2^30)
inclusive, and 268435456 (256 MiB) when omitted (MSG-OPT-1, Contract
comment); any other value is a `RangeError` at creation (O49 to O51). A header
whose length exceeds `maxFrameBytes` is `FRAME_TOO_LARGE` at the digit that
reveals it (MSG-FRAME-3): with the defaults `268435457:` fails at its ninth
digit (FR20), `268435456:` is accepted (FR21), and `1073741824` fails (FR28);
a header is at most 10 bytes with the default and 11 bytes at the cap (FR29).
After a `push` that returns, a decoder holds at most 11 + `maxFrameBytes`
pending bytes (MSG-FRAME-7). The default equals syrup's default
`maxOutputBytes` and `maxValueBytes`, so every frame `frame(op)` writes with
default options passes the size check of a decoder with default options
(MSG-FRAME-1).

Reason: no pinned text sets a message size limit, and a remote peer reaches
this one: each decoder buffers up to `maxFrameBytes` of a frame before
decoding it. A limit of 16 MiB rejects messages that carry a large String,
such as a JavaScript bundle sent as an argument; 256 MiB admits them, and is
the size limit the syrup unit uses by default, so one large message passes
encoding, framing and decoding with default options. The cap of 2^30 keeps
every frame buffer allocatable by Node and bounds the header at 11 bytes.
Endo at 04974c8 reads frames of up to 999,999,999 bytes by default (headers
of at most 9 digits), so the frames this unit writes with default options are
accepted by Endo, while a frame Endo writes between 268435457 and 999,999,999
bytes is `FRAME_TOO_LARGE` here unless the caller raises `maxFrameBytes`.

## Alternatives

- **A default of 16777216 bytes (16 MiB)**: the Contract comment behind
  MSG-OPT-1 changes, FR20 and FR21 move to `16777217:` and `16777216:`.
  Messages carrying a String over 16 MiB cannot be received with default
  options, and the default would sit below syrup's 256 MiB, so a message
  `frame` writes with default options could fail a default decoder.
- **A default of 999,999,999 bytes, Endo's reader default**: the Contract
  comment behind MSG-OPT-1 changes and FR20 and FR21 move. A peer could make
  each decoder buffer close to 1 GB, almost four times the syrup unit's
  default value size, with no message this unit writes by default needing it.
- **A cap above 2^30**: MSG-FRAME-3's 11-byte header bound, MSG-FRAME-7's
  pending bound, FR28, FR29 and O50 change, and a caller could configure
  frame buffers Node may fail to allocate.
