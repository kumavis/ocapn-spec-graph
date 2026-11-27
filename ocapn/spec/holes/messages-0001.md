---
id: messages-0001
kind: hole
about: [messages, MSG-ENC-1, MSG-FRAME-1, MSG-FRAME-2]
found-by: implementer
class: contradiction
status: resolved
blocks: true
evidence: []
---
# "Nothing this unit emits is rejected by its own decoders" cannot hold

The contract's **Typed inputs** prose promises that "nothing this unit emits
is rejected by its own decoders". Two cases break it.

- **Frame size.** `frame()` applies no size limit (MSG-FRAME-1), but the frame
  decoder's `maxFrameBytes` defaults to 16 MiB. So `frame(op)` for an
  `op:deliver` whose `args` hold a 17 MiB byte array succeeds, and pushing
  its output into `createFrameDecoder()` throws `FRAME_TOO_LARGE`.
- **Depth of `args`.** `args` is never validated (MSG-ENC-2). `encodeOp`
  fails when `args` nests about 126 levels deep (the op record and the `args`
  list use up two of `encode`'s 128 levels), while decoding accepts 128.
  The two depth limits are not stated in terms of each other.

The promise holds for typed fields only, so the contract states something
that cannot be met for every input. Found by the generation-1 implementer.

## Resolution

Restate the prose: "the typed fields this unit emits are accepted by its own
decoders. The size of a frame and the contents of `args` are not checked on
encode." State the encode depth: `args` may nest at most `maxDepth − 2`
levels below the op record. Add two O vectors:
- `createFrameDecoder().push(frame(op with a 16777217-byte args element))`
  → `FRAME_TOO_LARGE`;
- `encodeOp` of an `op:deliver` whose `args` nest 127 lists → `SYRUP` with
  cause `LIMIT_DEPTH`.

Resolved (2026-11-26, messages revision 2): the Contract's **Typed inputs** prose now promises only that the typed fields emitted are accepted by this unit's decoders (MSG-ENC-3); `args` contents are not checked on encode. `encodeOp` and `frame` take `EncodeOptions`, so `frame()` inherits syrup's `maxOutputBytes` (default 256 MiB, equal to the new `maxFrameBytes` default): MSG-FRAME-1 states the exact relation (payload n ≤ `maxOutputBytes`, frame ≤ n + 10 bytes by default, header accepted iff n ≤ `maxFrameBytes`). MSG-BYTES-3 states the depth relation (record depth 1, `args` depth 2, the same count on encode and decode) and the digits caveat. Vectors O61–O66, O75, O76. (The proposal's 16777217-byte vector is moot now that both defaults are 256 MiB.)

## Endo

Endo has no size limit on send. The TCP framing writes `` `${bytes.length}:` `` for
any length (`packages/ocapn/src/netlayers/tcp-test-only.js:93-98`), and
`serializeAndSendMessage` writes whatever the codec produced
(`packages/ocapn/src/client/ocapn.js:1194-1197`). On receive, syrup-framed TCP has
`maxMessageLength = 999_999_999` and at most 9 header digits
(`packages/syrup-frame/reader.js:22,25,58-63`). The `'none'` TCP mode has no limit.
WebSocket sets no `maxPayload` (`packages/ocapn/src/netlayers/websocket.js:290-293`),
so the `ws` library default applies. So Endo has the same asymmetry as ours: a frame
it emits over 999,999,999 bytes is rejected by its own reader. Endo has no nesting
depth limit anywhere in its Syrup reader, writer or OCapN codecs. A grep for
`depth`/`max` in `packages/ocapn/src/syrup/*.js` and `src/codecs/*.js` finds none. The
passable codecs recurse (`packages/ocapn/src/codecs/passable.js:89-99`), so deep
`args` are limited only by the JS stack overflowing. On receive, that error is
caught and the session is aborted (`packages/ocapn/src/client/index.js:58-66`).

Endo-verdict: silent
Endo-change: none. Endo gives no guidance on either limit. The Resolution's restated
prose and the two O vectors are compatible with Endo.
