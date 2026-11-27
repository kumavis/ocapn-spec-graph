---
id: shared-0008
kind: hole
about: [SYRUP-STREAM-2, SYRUP-STREAM-3, MSG-FRAME-5]
found-by: implementer
class: contradiction
status: resolved
blocks: true
evidence: []
---
# "Results do not depend on how S is split" vs discarding values on failure

Messages' pending list records that MSG-FRAME-5 says both:
- "Results … do not depend on how S is split into chunks";
- the failing call "returns nothing, discarding operations completed earlier
  in the same chunk".

Syrup has the same pair: SYRUP-STREAM-2 says "The values … do not depend on
how S is split", and SYRUP-STREAM-3 says the failing call "returns no values,
even values completed earlier in the same chunk". (The syrup instance was
noticed while migrating. It is not in syrup's pending list.)

The distinguishing input, in syrup, is S = `tx`:
- one chunk, `tx`: `push` throws `UNEXPECTED_BYTE` @1, and no value is ever
  returned;
- two chunks, `t` then `x`: the first push returns `[true]`, then the second
  throws.

The values returned differ, so the two sentences cannot both hold. Messages
behaves the same with a valid frame followed by a bad header byte.

## Resolution

In both nodes, restate split-independence as: "the sequence of values
returned before the failure, followed by every value completed in the failing
call, is the same for every split. The failing byte and the error code are
the same for every split. Which values the failing call discards depends on
the split." Lift the shared wording into a stream-decoder convention that
both nodes cite. Add the `tx` splits above as an S vector, and a
frame-decoder twin as an FR vector.

## Endo (framing)

How messages are delimited depends on the netlayer. (1) On syrup-framed TCP (the
default, `framing = 'syrup'`, `packages/ocapn/src/netlayers/tcp-test-only.js:195`),
`@endo/syrup-frame` turns the chunk stream into `<len>:<payload>` frames. The
generator yields one frame at a time (`packages/syrup-frame/reader.js:115`,
`yield data;`), and the drain loop hands each one on, `onFrame(frame.slice())`, before
asking for the next (`packages/ocapn/src/netlayers/tcp-test-only.js:128-136`). (2) In
`framing: 'none'` (used for the ocapn-test-suite), each socket `data` chunk is
treated as one message buffer (`packages/ocapn/src/netlayers/tcp-test-only.js:275-276`).
(3) On WebSocket, each WS message is one buffer (`packages/ocapn/src/netlayers/websocket.js:479-480`).
In every case the session loops over the buffer,
`while (syrupReader.index < data.length)`, and dispatches each record as soon as it
decodes (`packages/ocapn/src/client/ocapn.js:1209-1244`, `dispatch(message);`).

A valid message followed by a malformed one in the same buffer: the valid message
**is dispatched first**. Then the malformed one throws, `connection.end(); throw err;`
(`packages/ocapn/src/client/ocapn.js:1241-1242`), and the caller sends
`op:abort 'internal error'` (`packages/ocapn/src/client/index.js:58-66`). That abort
is written after `socket.end()`, so it is probably lost. A bad frame *header* behaves
differently: the frames before it are dispatched, and the error is only logged
(`logger.error('Syrup deframer error:', err)`,
`packages/ocapn/src/netlayers/tcp-test-only.js:138-141`). The connection is neither
aborted nor closed.

Does the result depend on chunking? With syrup framing, no: frames are reassembled
across chunks, so the same messages are dispatched however the bytes are split.
Endo never discards a completed message because a later byte in the same chunk is
bad, which is the split-independent reading. With `'none'` framing, yes: a message
split across two TCP chunks is a decode error and aborts the session, as the source
admits ("That suite is known to be inadequate against the possibility of a TCP chunk
getting split", `packages/ocapn/src/netlayers/tcp-test-only.js:31-32`). During the
handshake, a chunk holding `op:start-session` followed by any other op also fails,
because the loop keeps using the pre-session codec
(`packages/ocapn/src/client/handshake.js:274-278`).

Endo-verdict: differs-small
Endo-change: Endo supports the Resolution's restatement only partly. Endo dispatches
every completed message before failing. Our MSG-FRAME-5, and the Resolution's "which
values the failing call discards depends on the split", let the failing chunk discard
earlier messages. Matching Endo would make MSG-FRAME-5 return, or deliver, the
operations completed before the failing byte, and add the FR vector with that
expectation.

## Endo (syrup reader)

Endo has no incremental or stream Syrup decoder. `makeSyrupReader(bytes)` wraps one complete
`Uint8Array` (`packages/ocapn/src/syrup/decode.js:503-507`). Reading past its end throws
`End of data reached` with `code = 'EOD'` (`packages/ocapn/src/syrup/buffer-reader.js:106-117`), and
there is no resume. Callers loop over values in one buffer and act on each value as soon as it
decodes: `packages/ocapn/src/client/ocapn.js:1208-1245` `while (syrupReader.index < data.length) {`
… `message = readOcapnMessage(syrupReader);` … `dispatch(message);`. The handshake loop is the same
(`packages/ocapn/src/client/handshake.js:273-300`). So for a buffer that holds a valid value followed
by garbage, the valid value is dispatched first. The garbage then throws, and the connection is ended
(`ocapn.js:1240-1241` `connection.end(); throw err;`). Earlier values in the buffer are never
discarded. `decodeSyrup` (`js-representation.js:284-287`) returns the first value and ignores the
rest. For `tx`, Endo yields `true` and then fails, however the input is split. Chunking is the
netlayer's job (other agent).

Endo-verdict: differs-small
Endo-change: to match Endo, the failing `push` must still deliver the values completed before the faulting byte, for example on the error or through a callback. That makes delivered values split-independent, but it changes SYRUP-STREAM-2/3's discard rule and the stream API shape, so the owner chooses.

## Ruling (2026-11-26)

From the triage against endojs/endo (04974c8): Endo dispatches every valid
value or message completed before a failure and then throws, on both its Syrup
reader and its framed transport, so the outcome does not depend on chunking.
The owner separately said a failure must throw, not be deferred. So: a failing
`push` first delivers the values it completed, then throws in the same call
(values handed to a callback as they complete, or carried on the thrown error;
the node revision picks the form). This changes the contracts of both stream
decoders (SYRUP-STREAM-2/3, MSG-FRAME-5) and is pending application.

Ruling (2026-11-26, owner): Owner accepted: deliver completed values, then throw in the same call. Pending application.

## Applied in syrup

Per the owner's ruling, the stream decoder is now `createStreamDecoder(onValue, options)` with `push(chunk): void`: values are delivered to `onValue` as they complete, and a failing `push` delivers every value before the fault and then throws in the same call (SYRUP-STREAM-1 to -3). New SYRUP-STREAM-7 (`onValue` throws: propagated unchanged, value counts as delivered, decoder stays usable, undelivered bytes kept for the next push), SYRUP-STREAM-8 (re-entrant `push` → `TypeError`, no state change) and SYRUP-STREAM-9 (split independence as one true property). `pending` is |S| − E throughout (SYRUP-STREAM-5). Vectors S4/S5 (`tx` split vs one chunk), S16/S17, S22–S24, S26, S29. Left open for MSG-FRAME-5.

## Applied in messages

Per the Ruling, `createFrameDecoder(onOp, options?)` with `push(chunk): void`, mirroring SYRUP-STREAM-1 to -9: MSG-FRAME-5 (delivery through `onOp`, chunks copied), MSG-FRAME-8 (failure: deliver then throw in the same call; failed state rethrows the identical error; a non-`Uint8Array` chunk throws `TypeError` without failing the decoder), MSG-FRAME-6 (`pending` = |S| − E throughout), MSG-FRAME-7 (memory after failure O(1); table R), MSG-FRAME-9 (`onOp` throws: propagated, decoder usable; re-entrant `push` → `TypeError`) and MSG-FRAME-10 (split independence as one true property). Vectors FR14/FR15 and FR26/FR27 (same bytes, different splits), FR25, O69, O70, O74. Messages is the last node this hole lists: resolved.
