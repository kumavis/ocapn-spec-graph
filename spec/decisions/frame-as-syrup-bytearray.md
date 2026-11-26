---
id: frame-as-syrup-bytearray
kind: decision
status: needs-owner
affects: [MSG-FRAME-1, MSG-FRAME-2, MSG-FRAME-3, MSG-FRAME-4, MSG-FRAME-7]
sources: [upstream:minutes-2026-04-message-framing, upstream:ts-captp-socket, upstream:ts-netstring, messages#D16, divergences#49]
---
# Stream framing: one Syrup ByteArray per message, with its own header parser

## Decision

On stream netlayers each message is `<decimal length>:<canonical Syrup of
exactly one record>` (no trailing comma), as agreed in the 2026-04 minutes and
implemented by the test suite; the drafts are silent. The frame decoder has its
own header grammar (no leading zeros, FRAME_SYNTAX / FRAME_TOO_LARGE within 11
bytes) and decodes payloads with `decode`, rather than reusing the Syrup stream
decoder. Chosen by the PM (item 49) and the messages author (D16).

Triage: needs-owner — defines stream framing bytes that the drafts leave open, from minutes and the test suite.

## Alternatives

- **Netstrings with trailing comma**: MSG-FRAME-1..3 change. Not chosen: the
  minutes dropped the comma.
- **Bare concatenated Syrup values (no framing)**: all MSG-FRAME-* change. Not
  chosen: framing was agreed.
- **Reuse `createStreamDecoder`**: MSG-FRAME-3/4 error mapping changes; any
  Syrup value would be accepted as a frame. Not chosen.
