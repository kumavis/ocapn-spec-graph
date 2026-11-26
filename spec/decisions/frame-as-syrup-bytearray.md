---
id: frame-as-syrup-bytearray
kind: decision
status: decided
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

## Endo

Endo's syrup-framed TCP netlayer writes `` `${bytes.length}:` `` followed by the
payload, with no comma (`packages/ocapn/src/netlayers/tcp-test-only.js:94-98`). It
reads with `@endo/syrup-frame`, a netstring parser without the comma check (its own
header grammar, not the Syrup decoder): "Syrup grammar: <length> ":" <payload> (no
trailing separator)" (`packages/syrup-frame/reader.js:5`). So the bytes are the
same as ours. The differences:
(a) leading zeros are accepted, because any digit run is pushed and `+prefix`
parsed (`packages/syrup-frame/reader.js:56-57,85-86`);
(b) a payload is not required to hold exactly one record: the session loops
`while (syrupReader.index < data.length)` and dispatches every record it finds, and
an empty payload dispatches nothing (`packages/ocapn/src/client/ocapn.js:1209`);
(c) a header error is only logged (`logger.error('Syrup deframer error:', err)`,
`packages/ocapn/src/netlayers/tcp-test-only.js:140`), with no abort.
Framing is opt-in per netlayer. The default is `framing = 'syrup'`
(`packages/ocapn/src/netlayers/tcp-test-only.js:195`), but Endo's test-suite runner
uses `framing: 'none'` (`packages/ocapn/test/python-test-suite/index.js:173`), and
WebSocket uses one WS message per write.

Endo-verdict: differs-small
Endo-change: MSG-FRAME-2/3 would accept leading zeros, and MSG-FRAME-4 would accept
a payload with zero or several records instead of `TRUNCATED`/`TRAILING_BYTES`.
The frame bytes Endo emits are already accepted by our decoder.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo frames the same way (`<len>:<payload>`); the bytes we emit are accepted by Endo. Endo's extra leniencies on receive (leading zeros in the length, several records per payload, a bad header only logged) are not copied.
