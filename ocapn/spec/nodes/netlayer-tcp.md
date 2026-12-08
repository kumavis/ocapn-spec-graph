---
id: netlayer-tcp
kind: behaviour
prefix: TCP
target: ts
depends: [messages, locators]
upstream:
  - ocapn-test-suite:netlayers/testing_only_tcp.py
  - ocapn-test-suite:netlayers/base.py
  - ocapn-test-suite:utils/ocapn_uris.py
  - ocapn-test-suite:test_runner.py
  - ocapn:draft-specifications/Netlayers.md
---
# Testing-only TCP netlayer: CapTP operations over plain TCP

This unit is the `tcp-testing-only` netlayer: plain TCP carrying CapTP
operations, framed as the `messages` contract frames them, with no
encryption, no authentication and no handshake of its own. It listens on a
host and port, reports its own peer locator, dials the locators of other
peers of this transport, and gives its embedder, usually a session engine
joined to it by a few lines of glue, one object per connection: a way to send
an operation, each operation received, in order, through a handler, and one
notice of how the connection ended. It is the transport the pinned
conformance suite (ocapn-test-suite 31f0b80) uses, and it exists so that the
suite can be run against this implementation; anyone who can reach its port
can talk to it, so it is for tests on a local machine only. It knows nothing
about sessions: it never reads an operation's contents, never sends one of
its own and never decides whether a peer is who its locator says.

## Contract

```ts
import type { Op, FrameDecoderOptions, MessageError } from '../messages/index.ts';
import type { PeerLocator } from '../locators/index.ts';

export declare const TCP_TRANSPORT: 'tcp-testing-only';

// ---------- Errors ----------

export type TcpErrorCode =
  | 'BAD_LOCATION' | 'WRONG_TRANSPORT' | 'MISSING_HINT' | 'BAD_HINT'
  | 'LISTEN_FAILED' | 'CONNECT_FAILED' | 'NETLAYER_CLOSED' | 'CONNECTION_CLOSED';

export declare class TcpError extends Error {
  readonly name: 'TcpError';
  readonly code: TcpErrorCode;
  constructor(code: TcpErrorCode, message: string, cause?: unknown);
}

// ---------- Connections ----------

/** How a connection ended (TCP-CONN-3). */
export type CloseInfo =
  | { readonly reason: 'local' }
  | { readonly reason: 'end' }
  | { readonly reason: 'truncated'; readonly pending: number }
  | { readonly reason: 'socket-error'; readonly error: Error }
  | { readonly reason: 'frame-error'; readonly error: MessageError }
  | { readonly reason: 'handler-error'; readonly error: unknown };

export interface ConnectionHandlers {
  readonly onOp: (op: Op) => void;
  /** A frame the decoder rejected, told while the connection can still send (TCP-RECV-6). */
  readonly onFrameError?: (error: MessageError) => void;
  readonly onClose: (info: CloseInfo) => void;
}

export interface TcpConnection {
  /** true for a connection made by `connect`, false for an accepted one. */
  readonly outbound: boolean;
  /** true until the connection ends (TCP-CONN-3). */
  readonly open: boolean;
  send(op: Op): void;
  close(): void;
}

// ---------- Netlayer ----------

export interface TcpListenOptions {
  readonly host: string;
  /** 0 asks the OS for a free port. */
  readonly port: number;
  readonly designator: string;
  /** Passed to createFrameDecoder for every connection; omitted means its defaults. */
  readonly frameOptions?: FrameDecoderOptions;
}

export interface TcpNetlayer {
  readonly location: PeerLocator;
  connect(peer: PeerLocator): Promise<TcpConnection>;
  close(): Promise<void>;
}

export declare function listenTcp(
  options: TcpListenOptions,
  onConnection: (conn: TcpConnection) => ConnectionHandlers,
): Promise<TcpNetlayer>;
```

Observable behaviour that the types do not show:

- **Closed world.** What this Contract and the Requirements do not state is
  outside the contract: callers must not depend on it and checks must not
  assert it (decision `closed-world-contracts`). Arguments are assumed to be
  genuine values of their declared types, and handlers to be functions. The
  value-level faults a well-typed caller can still make are checked and
  reported as the requirements say: a port outside its range, an empty host,
  invalid frame options, a designator or host the locators contract rejects,
  a locator the locators contract rejects or that does not name a reachable
  peer of this transport, an `Op` the messages contract rejects, and a call
  on a closed netlayer or connection. The bytes a peer sends are all inside
  the contract.
- **Failures.** `listenTcp` and `connect` never throw: every failure rejects
  the promise they return, with a `RangeError` (`listenTcp` options), a
  `TcpError`, or, for `connect` only, the value `onConnection` threw
  (TCP-CONN-2). `send` throws a `TcpError` or whatever the messages `frame`
  function throws, unchanged. `TcpConnection.close` and `TcpNetlayer.close`
  never throw, and the promise of `TcpNetlayer.close` never rejects. Every
  other failure, on a connection that is already established, reaches the
  embedder only through `onFrameError` and the `CloseInfo` given to
  `onClose`. A `TcpError`'s `code` is fixed by the requirements; its
  `message` is not part of the contract, and neither is anything about the
  `Error` objects Node reports (their class, `code` or `message`) beyond
  `instanceof Error`.
- **When handlers run.** The unit calls `onConnection`, `onOp`,
  `onFrameError` and `onClose` only from Node's event callbacks, never
  synchronously inside a call the embedder made into the unit (TCP-CONN-1,
  TCP-RECV-6, TCP-END-6). A handler may call any function of this unit, on
  any connection or netlayer.
- **Immutability.** Every `CloseInfo` is new and frozen. `location` is the
  frozen value `peerLocator` returns. The operations given to `onOp` are those
  the frame decoder delivers (frozen, by the messages contract). The unit
  does not mutate an `Op` passed to `send`.
- **I/O, determinism and resources.** The unit reads no clock, uses no
  randomness and starts no timer; everything it does follows from its
  arguments, the handlers' calls into it, and what the OS and the peers do.
  The latter are not deterministic and are outside the contract except as the
  requirements state: the port the OS assigns, how received bytes are split
  into chunks, the timing of events and their interleaving across
  connections, and when and which socket errors occur. The resource bounds
  that constraint NQ-1 is measured against are TCP-RES-1 and TCP-RES-2.

## Requirements

### Constants and errors

- **TCP-CONST-1** `TCP_TRANSPORT` is the string `'tcp-testing-only'`.
- **TCP-ERR-1** `new TcpError(code, message, cause)` is an `instanceof
  TcpError` and `instanceof Error` with `name === 'TcpError'`, the given
  `code` and `message`, and `cause === cause` (`undefined` when omitted). The
  unit throws or rejects with a `TcpError` exactly where a requirement names
  its code. A `BAD_LOCATION` error's `cause` is the `LocatorError` the
  locators contract threw; a `LISTEN_FAILED` or `CONNECT_FAILED` error's
  `cause` is the `Error` Node reported; every other code has no cause. When
  `cause` is `undefined`, whether the error has an own `cause` property is
  outside the contract.

### Listening and the location

- **TCP-LISTEN-1** `listenTcp(options, onConnection)` rejects with the first
  fault in this order, and nothing is bound when it rejects for any of the
  first four:
  1. `options.port` is not a `number` that is an integer from 0 to 65535
     inclusive → `RangeError`;
  2. `options.host === ''` → `RangeError`;
  3. `createFrameDecoder(f, options.frameOptions)` (messages contract), with
     any function `f`, throws for these options → that `RangeError`,
     unchanged;
  4. `peerLocator(TCP_TRANSPORT, options.designator, [['host', options.host],
     ['port', '1']])` (locators contract) throws → `TcpError` `BAD_LOCATION`
     whose `cause` is that `LocatorError` (an invalid designator, or a host
     that is not a valid hint value);
  5. Node cannot listen on `options.host` and `options.port` (the address is
     in use, not local, or the host does not resolve) → `TcpError`
     `LISTEN_FAILED`.
- **TCP-LISTEN-2** Otherwise `listenTcp` fulfils, once the listener is bound
  and accepting, with a new `TcpNetlayer`. Until that netlayer's `close` is
  called, every TCP connection made to the listener is accepted, whatever its
  source address, and handed to `onConnection` (TCP-CONN-1); the unit sends
  and expects nothing on it before the frames of TCP-SEND-1 and TCP-RECV-1.
- **TCP-LOC-1** `location` is the same object on every read and deep-equals
  `peerLocator(TCP_TRANSPORT, options.designator, [['host', options.host],
  ['port', P]])`, where `P` is the decimal form, without leading zeros, of the
  port the listener is bound to: `String(options.port)` when `options.port` is
  not 0, and the port the OS assigned, from 1 to 65535, when it is 0. It has no
  other hint.

### Dialling

- **TCP-DIAL-1** `netlayer.connect(peer)` rejects with the first fault in this
  order, without opening a connection. A hint is an entry of `peer.hints`
  whose key is exactly the name given (hints `false` have no entry):
  1. `netlayer.close()` has been called → `NETLAYER_CLOSED`;
  2. `peerKey(peer)` (locators contract) throws → `BAD_LOCATION` with that
     `LocatorError` as `cause`;
  3. `peer.transport !== TCP_TRANSPORT` → `WRONG_TRANSPORT`;
  4. no `host` hint → `MISSING_HINT`;
  5. no `port` hint → `MISSING_HINT`;
  6. the `host` hint's value is `''` → `BAD_HINT`;
  7. the `port` hint's value does not match `^[1-9][0-9]*$` (ASCII digits, no
     leading zero, no sign or space), or its value is above 65535 →
     `BAD_HINT`.
- **TCP-DIAL-2** Otherwise `connect` opens a TCP connection to the `port`
  hint's value at the `host` hint's value, which Node resolves (a name, or an
  IPv4 or IPv6 literal). If that fails, `connect` rejects with `TcpError`
  `CONNECT_FAILED` and `onConnection` is not called. When it succeeds, the
  unit creates the connection (TCP-CONN-1, `outbound` true) and then fulfils
  the promise with the same `TcpConnection` object it gave `onConnection`.
- **TCP-DIAL-3** If `netlayer.close()` is called while a `connect` is opening
  its TCP connection, the attempt is abandoned and its socket destroyed,
  `onConnection` is not called for it, and the promise rejects with
  `NETLAYER_CLOSED`.
- **TCP-DIAL-4** Every `connect` call that passes TCP-DIAL-1 opens a new TCP
  connection, also to a peer that already has an open connection with this
  netlayer, and also to this netlayer's own location. Hints other than `host`
  and `port`, and the designator, are not used.

### Connections

- **TCP-CONN-1** For each connection, inbound when the listener accepts it
  and outbound when `connect` has established it, the unit creates one
  `TcpConnection` and calls `onConnection` with it exactly once, before any
  byte of the connection is read and before any other handler call for it.
  The `ConnectionHandlers` it returns are the ones the unit calls for that
  connection. `outbound` is `true` for a connection made by `connect` and
  `false` for one the listener accepted. The connection is open while
  `onConnection` runs, so `send` may be called from inside it.
- **TCP-CONN-2** If `onConnection` throws, the unit destroys that
  connection's socket and calls no handler for it; for an outbound
  connection `connect` rejects with the thrown value, unchanged, and for an
  inbound one the value is discarded.
- **TCP-CONN-3** A connection is *open* from its creation until it *ends*,
  and `open` is `true` exactly while it is open. It ends at the first of these
  events, which fixes the `CloseInfo` given to `onClose`; later events do not
  change it:
  - `close()` on it or `close()` on its netlayer → `{ reason: 'local' }`
    (TCP-CLOSE-1, TCP-CLOSE-2);
  - the peer's end of stream → `{ reason: 'end' }` or `{ reason: 'truncated',
    pending }` (TCP-END-1);
  - a socket error → `{ reason: 'socket-error', error }` (TCP-END-2);
  - a frame the decoder rejects → `{ reason: 'frame-error', error }`, once
    `onFrameError`, if the handlers have it, has returned (TCP-RECV-6);
  - an `onOp` or `onFrameError` call that throws → `{ reason:
    'handler-error', error }` (TCP-RECV-4, TCP-RECV-7).

### Sending

- **TCP-SEND-1** `send(op)` on an open connection writes exactly the bytes
  `frame(op)` returns (messages contract, with no `EncodeOptions`) to the
  connection, after the bytes of every earlier `send` on it and with no byte
  between them, and returns `undefined` without waiting for them to be
  transmitted. The unit writes no other byte on any connection.
- **TCP-SEND-2** `send` checks, in this order: the connection is not open →
  throws `TcpError` `CONNECTION_CLOSED`; `frame(op)` throws → the same value is
  thrown, unchanged. In both cases nothing is written and the connection's
  state is unchanged.
- **TCP-SEND-3** `send` never blocks and never discards a frame because the
  socket is not ready: bytes the socket cannot take yet are queued, without
  limit, and written in order. Queued bytes are written before the end of
  stream when the connection ends other than by a socket error (TCP-END-5),
  also when the peer is not reading: the unit has no timeout (TCP-RES-2), so
  such a peer holds back the connection's `onClose` (TCP-END-6) and
  `netlayer.close()` (TCP-CLOSE-2) until it has read enough for the rest to
  be written.

### Receiving

- **TCP-RECV-1** Each connection has one frame decoder, made with
  `createFrameDecoder` (messages contract) and the netlayer's `frameOptions`
  when the connection is created. Every chunk of bytes received while the
  connection is open is pushed to it, in arrival order, and every operation it
  delivers while the connection is open is passed to `onOp`, one call per
  operation, in the order delivered: the order in which the peer sent the
  frames. Which operations are delivered, the `MessageError` of TCP-RECV-6
  and the `CloseInfo` of TCP-END-1 and TCP-RECV-6 do not depend on how the
  bytes are split into chunks. Bytes received after the connection has ended
  are discarded.
- **TCP-RECV-2** An operation the decoder completes after the connection has
  ended is not passed to `onOp`: when a handler ends the connection (by
  `close()` or by throwing) while later frames of the same chunk are
  complete, those operations are dropped.
- **TCP-RECV-3** Withdrawn: replaced by TCP-RECV-6 and TCP-RECV-7, which
  let the embedder send after a frame error.
- **TCP-RECV-4** When an `onOp` call throws, the connection ends with
  `{ reason: 'handler-error', error }`, `error` being the thrown value, and
  then closes as TCP-END-5 says.
- **TCP-RECV-5** The unit reads every connection continuously and never
  pauses reading; each `onOp` call is made synchronously from the event in
  which its frame's last byte arrived.
- **TCP-RECV-6** When the decoder's `push` throws a `MessageError` while the
  connection is open, the operations that push delivered before throwing
  have been passed to `onOp`, and no later byte is pushed to the decoder.
  If the connection's handlers have `onFrameError`, the unit then calls it
  once with that object, synchronously in the same event, with the
  connection still open: `send` works as on any open connection, and what
  it sends is written before the end of stream (TCP-END-5). When that call
  returns with the connection still open, or at once when there is no
  `onFrameError`, the connection ends with `{ reason: 'frame-error', error
  }`, `error` being that object; when the call has ended it by `close()` on
  it or on its netlayer, the `CloseInfo` stays `{ reason: 'local' }`
  (TCP-CONN-3). A `MessageError`
  that `push` throws after an `onOp` call has ended the connection is not
  reported: `onFrameError` is not called. The unit writes no byte of its
  own in response.
- **TCP-RECV-7** When an `onFrameError` call throws while the connection is
  open, the connection ends with `{ reason: 'handler-error', error }`,
  `error` being the thrown value; what that call sent before throwing is
  written before the end of stream (TCP-END-5).

### Ending

- **TCP-END-1** When the peer's end of stream arrives on an open connection,
  it ends with `{ reason: 'end' }` if the decoder's `pending` is 0, and
  otherwise with `{ reason: 'truncated', pending }`, `pending` being the
  decoder's `pending` then. This holds also when the peer has ended only its
  sending side: the connection is not kept open for sending, and the unit
  ends its own side as TCP-END-5 says. A truncated stream is reported only
  through `onClose`: `onFrameError` is not called for it.
- **TCP-END-2** A socket error on an open connection (a reset by the peer, a
  failed write) ends it with `{ reason: 'socket-error', error }`, `error` being
  the `Error` Node reported, and the socket is destroyed. What becomes of
  bytes still queued then is outside the contract, and so is the `CloseInfo`
  of a connection whose socket closes while it is open with neither an end
  of stream nor an error reported (`onClose` is still called, TCP-END-6).
- **TCP-END-3** Withdrawn: replaced by TCP-END-5, under which the socket is
  kept until the peer ends its side.
- **TCP-END-4** Withdrawn: replaced by TCP-END-6, under which `onClose` does
  not wait for the socket to close.
- **TCP-END-5** When a connection ends other than by a socket error, the unit
  writes every byte queued by `send` calls made before the end, then ends its
  side of the stream. It keeps the socket, reading it and discarding what
  arrives (TCP-RECV-1), until the first of: the peer's end of stream has
  arrived and those bytes are written; a socket error; `netlayer.close()`
  releasing it (TCP-CLOSE-2). Then it releases the socket. So the peer reads
  every frame sent before the end, then end of stream, and a peer that keeps
  writing after that end of stream gets no error from this unit until the
  netlayer is closed: its bytes are discarded until it ends its side.
- **TCP-END-6** `onClose` is called exactly once for every connection whose
  `onConnection` returned, with a new frozen `CloseInfo` (TCP-CONN-3), once
  the connection has ended and the bytes queued on it are written, or once
  its socket has closed if that comes first; it does not wait for the peer's
  end of stream. It is called after every `onOp` and `onFrameError` call of
  that connection and never synchronously inside `send`, `close`,
  `TcpNetlayer.close`, `onConnection`, `onOp` or `onFrameError`. What happens
  when `onClose` throws is outside the contract.

### Closing

- **TCP-CLOSE-1** `conn.close()` on an open connection ends it with
  `{ reason: 'local' }` before returning (`open` is then `false`), and the
  connection then closes as TCP-END-5 says. On a connection that is not open
  it does nothing. It returns `undefined`.
- **TCP-CLOSE-2** `netlayer.close()` stops the listener from accepting before
  it returns, so `onConnection` is not called for an inbound connection after
  that and a connection attempt to its port made after it returns is
  refused; abandons every `connect` in progress (TCP-DIAL-3); calls
  `close()` on every open connection of the netlayer, inbound and outbound;
  and releases the socket of every connection of the netlayer once the bytes
  queued on it are written, without waiting for the peer's end of stream (a
  socket already waiting for it under TCP-END-5 at once). It returns a
  promise that fulfils once the listening socket and every socket of the
  netlayer's connections, those of TCP-CONN-2 included, are closed and
  `onClose` has been called for every connection whose `onConnection`
  returned. A later call starts nothing new and returns a promise that
  fulfils no earlier than the first one.
- **TCP-CLOSE-3** Once `netlayer.close()` has fulfilled, the unit holds no
  socket, server or other handle for that netlayer that keeps Node's event
  loop alive: a process whose other handles are all closed exits by itself,
  and the port the netlayer listened on is no longer accepting.

### Resources and determinism

- **TCP-RES-1** For each connection, the time the unit spends on received
  bytes, not counting time inside handlers, is O(bytes received + chunks
  received) plus the payload decoding the messages Contract counts for a
  frame decoder, whatever the chunking; the received bytes it holds between
  events are only those the frame decoder holds. `send` costs O(length of
  the frame). No recursion in the unit depends on its input.
- **TCP-RES-2** The unit sets no limit on the number of connections or on
  queued output, and starts no timer: no connect, idle or close timeout.
- **TCP-DET-1** For one connection, the sequence of operations passed to
  `onOp`, whether `onFrameError` is called (with the `MessageError`'s
  `code`) and the `reason` of its `CloseInfo` (with `pending`, and the
  `MessageError`'s `code`) are determined by the bytes the peer sends, its end
  of stream and the embedder's calls, except when a socket error ends the
  connection first.

## Vectors

### Notation and harness

- Every netlayer listens on `127.0.0.1`. `N(d)` is `await listenTcp({ host:
  '127.0.0.1', port: 0, designator: d }, rec)` and `N` is `N('d')`; `rec` is
  an `onConnection` that records each connection, returns handlers that
  record every `onOp` argument and resolve a promise with the `CloseInfo`,
  and does nothing else unless the row says so. `P` is the netlayer's port,
  read from its `location`'s `port` hint.
- A *plain peer* is a `node:net` socket connected to `127.0.0.1:P` (or a
  `node:net` server, where the row says so) that records every byte it
  receives. It is made with Node's default `allowHalfOpen: false`, so it
  ends its own side when the unit's end of stream arrives, unless the row
  says `allowHalfOpen: true`. `peer.write(x)` writes in one call;
  `peer.end()` sends end of stream; `peer.reset()` is Node's
  `socket.resetAndDestroy()`; `peer.pause()` and `peer.resume()` are
  Node's, and stop and restart its reading.
- `A` = `{ type: 'op:abort', reason: 'bye' }`, `B` = `{ type: 'op:gc-answers',
  answerPositions: [3] }`, `G` = `{ type: 'op:deliver', to: { type:
  'desc:export', position: 0 }, args: ['hi'], answerPos: false, resolveMe:
  false }`. `fA` and `fB` are the bytes of `frame(A)` and `frame(B)` (table
  F). A JS string literal such as `'1:t'` in a *peer* cell stands for its
  ASCII bytes, and `x ‖ y` is the bytes of `x` followed by those of `y`.
- *ops* is the list of `onOp` arguments in call order (deep equality).
  *close* is the `CloseInfo` (deep equality; an `error` is checked as the
  column says). *peer gets* is the bytes the plain peer received, in hex,
  before its socket closed.
- `peerLocator`, `formatUri`, `LocatorError` and `frame`, `MessageError` come
  from the locators and messages contracts. `L(h)` is `peerLocator(
  'tcp-testing-only', 'd', h)`.
- Each row waits on events (the promise `rec` resolves on `onClose`, the
  plain peer's `'close'` event, `connect`'s promise), never on a timer. Rows
  are independent; each closes its netlayers at the end.
- How the OS splits bytes into chunks is outside the contract, so no check
  may assume that one `write` arrives as one chunk, also when it checks
  TCP-RECV-5.

Every row was run against a prototype written from these requirements, with
the gen/messages and gen/locators units and plain `node:net` peers on
127.0.0.1, three times, and passed each time, and X25 to X27 and O6 fifty
times more; the frame hex was produced by the messages `frame` function and
checked on the wire. Rows X20 to X22, X25 and X26 fail against the same
prototype changed to have no `onFrameError` and to release the socket
without waiting for the peer.

### L — listening and the location (TCP-LISTEN-1, TCP-LISTEN-2, TCP-LOC-1)

| ID | call | outcome | IDs |
|---|---|---|---|
| L1 | `listenTcp({ host: '127.0.0.1', port: 0, designator: 'a2ef69ddd5f84840970612ff660f5058' }, rec)` | `location` deep-equals `peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', String(P)]])`, `P` from 1 to 65535; `formatUri(location)` is `` `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=127.0.0.1&port=${P}` `` | TCP-LOC-1 |
| L2 | as L1 with `host: 'localhost'` | `formatUri(location)` is `` `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=localhost&port=${P}` `` | TCP-LOC-1 |
| L3 | `listenTcp({ host: '127.0.0.1', port: Q, designator: 'peer-1' }, rec)`, `Q` a port found free (listen on 0, read the port, close) | `location` deep-equals `peerLocator('tcp-testing-only', 'peer-1', [['host', '127.0.0.1'], ['port', String(Q)]])` | TCP-LOC-1 |
| L4 | while L3's netlayer listens, `listenTcp({ host: '127.0.0.1', port: Q, designator: 'x' }, rec)` | rejects `TcpError` `LISTEN_FAILED`, `cause instanceof Error` | TCP-LISTEN-1 |
| L5 | `N`, then a plain peer connects | `rec` is called once with a connection whose `outbound` is `false` and `open` is `true` | TCP-LISTEN-2, TCP-CONN-1 |
| L6 | `listenTcp({ host: '127.0.0.1', port: -0, designator: 'd' }, rec)` | fulfils; `location` deep-equals `peerLocator('tcp-testing-only', 'd', [['host', '127.0.0.1'], ['port', String(P)]])`, `P` from 1 to 65535 (`-0` is 0) | TCP-LISTEN-1, TCP-LOC-1 |

### LE — listen option faults (TCP-LISTEN-1)

Each row calls `listenTcp({ host, port, designator, frameOptions }, rec)`
with `host: '127.0.0.1'`, `port: 0`, `designator: 'd'` and no `frameOptions`
unless the row says otherwise. `x1025` is `'x'.repeat(1025)`.

| ID | changed options | outcome | IDs |
|---|---|---|---|
| LE1 | `port: -1` | rejects `RangeError` | TCP-LISTEN-1 |
| LE2 | `port: 65536` | rejects `RangeError` | TCP-LISTEN-1 |
| LE3 | `port: 1.5` | rejects `RangeError` | TCP-LISTEN-1 |
| LE4 | `host: ''` | rejects `RangeError` | TCP-LISTEN-1 |
| LE5 | `frameOptions: { maxFrameBytes: 0 }` | rejects `RangeError` | TCP-LISTEN-1 |
| LE6 | `designator: x1025` | rejects `TcpError` `BAD_LOCATION`, `cause` a `LocatorError` with code `BAD_DESIGNATOR` | TCP-LISTEN-1, TCP-ERR-1 |
| LE7 | `host: '\uD800'` | rejects `TcpError` `BAD_LOCATION`, `cause` a `LocatorError` with code `BAD_HINT` | TCP-LISTEN-1, TCP-ERR-1 |
| LE8 | `host: '192.0.2.1'` (an address no local interface has) | rejects `TcpError` `LISTEN_FAILED` | TCP-LISTEN-1 |
| LE9 | `port: -1`, `designator: x1025`, `frameOptions: { maxFrameBytes: 0 }` | rejects `RangeError` (the port is checked first) | TCP-LISTEN-1 |
| LE10 | `host: ''`, `designator: x1025` | rejects `RangeError` (the host is checked before the location) | TCP-LISTEN-1 |

### D — dialling (TCP-DIAL-1 to TCP-DIAL-4)

Each row calls `connect(peer)` on `N`. Every error is a `TcpError` with the
code shown.

| ID | peer | outcome | IDs |
|---|---|---|---|
| D1 | `peerLocator('onion', 'd', false)` | rejects `WRONG_TRANSPORT` | TCP-DIAL-1 |
| D2 | `peerLocator('TCP-testing-only', 'd', [['host', '127.0.0.1'], ['port', '1']])` | rejects `WRONG_TRANSPORT` | TCP-DIAL-1 |
| D3 | `L(false)` | rejects `MISSING_HINT` | TCP-DIAL-1 |
| D4 | `L([])` | rejects `MISSING_HINT` | TCP-DIAL-1 |
| D5 | `L([['port', '80']])` | rejects `MISSING_HINT` | TCP-DIAL-1 |
| D6 | `L([['host', '127.0.0.1']])` | rejects `MISSING_HINT` | TCP-DIAL-1 |
| D7 | `L([['host', ''], ['port', '80']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D8 | `L([['host', '127.0.0.1'], ['port', '0']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D9 | `L([['host', '127.0.0.1'], ['port', '65536']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D10 | `L([['host', '127.0.0.1'], ['port', '080']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D11 | `L([['host', '127.0.0.1'], ['port', '+80']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D12 | `L([['host', '127.0.0.1'], ['port', ' 80']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D13 | `L([['host', '127.0.0.1'], ['port', '']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D14 | `L([['host', '127.0.0.1'], ['port', '8e1']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D15 | `L([['host', '127.0.0.1'], ['port', '١']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D16 | `peerLocator('onion', 'd', [['port', 'x']])` | rejects `WRONG_TRANSPORT` (transport before hints) | TCP-DIAL-1 |
| D17 | `L([['host', ''], ['port', 'x']])` | rejects `BAD_HINT` | TCP-DIAL-1 |
| D18 | `{ kind: 'peer', transport: 'tcp.x', designator: 'd', hints: false }` | rejects `BAD_LOCATION`, `cause` a `LocatorError` (`BAD_TRANSPORT`) | TCP-DIAL-1, TCP-ERR-1 |
| D19 | `L([['port', 'x']])` | rejects `MISSING_HINT` (presence before values) | TCP-DIAL-1 |
| D20 | `L([['host', '127.0.0.1'], ['port', String(Q)]])`, `Q` a port found free as in L3 | rejects `CONNECT_FAILED`, `cause instanceof Error` | TCP-DIAL-2, TCP-ERR-1 |
| D21 | any locator, after `await N.close()` | rejects `NETLAYER_CLOSED` | TCP-DIAL-1 |
| D22 | on a second netlayer `M`: `p = M.connect(N.location)`, then at once, in the same synchronous code, `M.close()` | `p` rejects `NETLAYER_CLOSED`; `M`'s `rec` was never called | TCP-DIAL-3 |
| D23 | `L([['Host', '127.0.0.1'], ['port', '80']])` | rejects `MISSING_HINT` (keys are exact) | TCP-DIAL-1 |

### F — frames written by `send` (TCP-SEND-1, TCP-END-5)

`N`; a plain peer connects; on the inbound connection the row's `send(op)`
then `close()`. The peer gets exactly the hex shown, then end of stream; the
connection's `CloseInfo` is `{ reason: 'local' }`.

| ID | op | peer gets (hex) | ASCII | IDs |
|---|---|---|---|---|
| F1 | `A` | `31373a3c38276f703a61626f727433226279653e` | `17:<8'op:abort3"bye>` | TCP-SEND-1, TCP-END-5, TCP-CLOSE-1 |
| F2 | `B` | `32323a3c3133276f703a67632d616e73776572735b332b5d3e` | `22:<13'op:gc-answers[3+]>` | TCP-SEND-1, TCP-END-5 |
| F3 | `G` | `34313a3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b322268695d66663e` | `41:<10'op:deliver<11'desc:export0+>[2"hi]ff>` | TCP-SEND-1, TCP-END-5 |

### X — scripted exchanges with a plain peer on an inbound connection

`N` (with `frameOptions` where shown); a plain peer connects and does what
the *peer* column says; the row waits for `onClose` and for the peer's
`'close'`. A *handlers* entry says what `rec`'s `onOp` does besides
recording.

| ID | peer | handlers | ops | close | peer gets | IDs |
|---|---|---|---|---|---|---|
| X1 | `write(fA ‖ fB)`, then `end()` | — | `[A, B]` | `{ reason: 'end' }` | nothing | TCP-RECV-1, TCP-END-1 |
| X2 | writes `fA ‖ fB` one byte per `write`, waiting for `setImmediate` between writes, then `end()` | — | `[A, B]` | `{ reason: 'end' }` | nothing | TCP-RECV-1, TCP-DET-1 |
| X3 | `write(fA ‖ '17:<8\'op')`, then `end()` | — | `[A]` | `{ reason: 'truncated', pending: 8 }` | nothing | TCP-END-1 |
| X4 | `write(fA ‖ 'x')`, then waits | — | `[A]` | `frame-error`, `error instanceof MessageError`, `code` `FRAME_SYNTAX` | nothing, then end of stream | TCP-RECV-6, TCP-END-5 |
| X5 | `write('268435457:')` | — | `[]` | `frame-error`, `FRAME_TOO_LARGE` | nothing | TCP-RECV-1, TCP-RECV-6 |
| X6 | `write('11:')`; `frameOptions: { maxFrameBytes: 10 }` | — | `[]` | `frame-error`, `FRAME_TOO_LARGE` | nothing | TCP-RECV-1, TCP-RECV-6 |
| X7 | `write('1:t')` | — | `[]` | `frame-error`, `NOT_RECORD` | nothing | TCP-RECV-6 |
| X8 | `write('0:')` | — | `[]` | `frame-error`, `SYRUP` whose `cause.code` is `TRUNCATED` | nothing | TCP-RECV-6 |
| X9 | `write('012:')` | — | `[]` | `frame-error`, `FRAME_SYNTAX` | nothing | TCP-RECV-6 |
| X10 | `write('12:<5\'op:zz1"x>')` | — | `[]` | `frame-error`, `UNKNOWN_OP` | nothing | TCP-RECV-6 |
| X11 | `write(fA)`; once `A` has been passed to `onOp`, `reset()` | — | `[A]` | `socket-error`, `error instanceof Error` | — | TCP-END-2 |
| X12 | `write(fA ‖ fB)` | throws `E` (one `Error` object) on every call | `[A]` | `{ reason: 'handler-error', error: E }` (`error === E`) | nothing, then end of stream | TCP-RECV-2, TCP-RECV-4, TCP-END-5 |
| X13 | `write(fA ‖ fB)` | calls `conn.close()` | `[A]` | `{ reason: 'local' }` | nothing | TCP-RECV-2, TCP-CLOSE-1 |
| X14 | `write(fA)`; on its first received byte, `end()` | calls `conn.send(B)` | `[A]` | `{ reason: 'end' }` | `fB` | TCP-SEND-1, TCP-END-1, TCP-END-5 |
| X15 | (the connection first does `send(A)`) `end()`, then waits for end of stream from the unit | — | `[]` | `{ reason: 'end' }` | `fA`, then end of stream | TCP-END-1, TCP-END-5, TCP-SEND-3 |

Further rows on one inbound connection `c` from `N` with a plain peer:

| ID | steps | outcome | IDs |
|---|---|---|---|
| X16 | `c.send({ type: 'op:get', receiver: { type: 'desc:export', position: 0 }, fieldName: 'x', newAnswerPos: 0 })`; then `c.send(A)`; `c.close()`; `c.close()` again | the first `send` throws `MessageError` `OUT_OF_RANGE` and `c.open` stays `true`; the peer gets `fA` only; `onClose` is called once, with `{ reason: 'local' }` | TCP-SEND-2, TCP-CLOSE-1, TCP-END-6 |
| X17 | `c.close()` | when `close` returns, `c.open === false` and `onClose` has not been called; it is called later with `{ reason: 'local' }` | TCP-CLOSE-1, TCP-END-6 |
| X18 | `c.close()`; then the `send` of X16's invalid `op:get` | throws `TcpError` `CONNECTION_CLOSED` (not the `MessageError`) | TCP-SEND-2 |
| X19 | X15's peer: after the unit's end of stream arrives at the peer, `c.open` and `c.send(B)` | `c.open === false`; `send` throws `TcpError` `CONNECTION_CLOSED` | TCP-CONN-3, TCP-SEND-2 |

Frame errors told to `onFrameError`, and peers that write after the unit's
end of stream. As in the first X table, except that the *handlers* column
may give `rec`'s handlers an `onFrameError`, which records its argument and
then does what the column says (without such an entry they have none). *fe*
is the list of `onFrameError` arguments. In X25 to X27 the plain peer has
`allowHalfOpen: true`, and "writes after the end" means: once the unit's end
of stream has reached it and `onClose` has been called, `write(fB ‖ 'zz')`
three times, waiting for each write's callback and a `setImmediate`, then
`write(fB)`, then `end()`.

| ID | peer | handlers | outcome | IDs |
|---|---|---|---|---|
| X20 | `write(fA ‖ 'x')`, then waits | `onFrameError` calls `conn.send(B)` | ops `[A]`; fe is one `MessageError` with `code` `FRAME_SYNTAX`; `onOp`, `onFrameError` and `onClose` are called in that order; close is `{ reason: 'frame-error', error }` with `error` the fe object (`===`); the peer gets `fB`, then end of stream | TCP-RECV-6, TCP-END-5, TCP-END-6 |
| X21 | `write('12:<5\'op:zz1"x>')` | `onFrameError` calls `conn.send(A)`, then `conn.close()` | fe is one `MessageError` with `code` `UNKNOWN_OP`; close is `{ reason: 'local' }`; the peer gets `fA`, then end of stream | TCP-RECV-6, TCP-CONN-3 |
| X22 | `write('1:t')` | `onFrameError` calls `conn.send(B)`, then throws `E` (an `Error`) | fe has one element; close is `{ reason: 'handler-error', error: E }` (`error === E`); the peer gets `fB`, then end of stream | TCP-RECV-7 |
| X23 | `write(fA ‖ 'x')` | `onOp` calls `conn.close()`; `onFrameError` does nothing | ops `[A]`; fe is `[]`; close is `{ reason: 'local' }`; the peer gets nothing | TCP-RECV-2, TCP-RECV-6 |
| X24 | `write(fA ‖ '17:<8\'op')`, then `end()` | `onFrameError` does nothing | ops `[A]`; fe is `[]`; close is `{ reason: 'truncated', pending: 8 }` | TCP-END-1 |
| X25 | `write(fA)`, then writes after the end | `onOp` calls `conn.close()` | ops `[A]`; close is `{ reason: 'local' }`; the peer gets nothing; none of its writes fails, it reports no `'error'`, and its socket closes with `hadError` false | TCP-END-5 |
| X26 | `write('1:t')`, then writes after the end | `onFrameError` calls `conn.send(A)` | close is `frame-error`, `NOT_RECORD`; the peer gets `fA`; none of its writes fails, it reports no `'error'`, and its socket closes with `hadError` false | TCP-RECV-6, TCP-END-5 |
| X27 | (the connection first does `send(A)`, then `close()`) does not end its side until `onClose` has been called; then, once the unit's end of stream has reached it, `end()` | — | `onClose` is called, with `{ reason: 'local' }`, while the peer has not ended its side; the peer gets `fA`, then end of stream, and its socket closes with no `'error'` | TCP-END-6 |

### O — outbound connections and closing the netlayer

| ID | steps | outcome | IDs |
|---|---|---|---|
| O1 | `S = N('server')` whose `onOp` answers an `op:abort` with `send(B)`; `C = N('client')`; `conn = await C.connect(S.location)`; `conn.send(A)` | `C`'s `rec` was called with `conn` before `connect` fulfilled, and `conn.outbound === true`; `S`'s connection has `outbound === false`; `S` ops `[A]`; `C` ops `[B]` | TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1, TCP-RECV-1 |
| O2 | after O1, a plain peer also connects to `S`; `await S.close()` | when it fulfils, `S`'s `onClose` has been called for both of its connections, each with `{ reason: 'local' }`; the plain peer's socket closes; `C`'s connection gets `{ reason: 'end' }`; `C.connect(S.location)` rejects `CONNECT_FAILED`; a second `await S.close()` fulfils | TCP-CLOSE-2, TCP-CLOSE-3, TCP-END-1 |
| O3 | `S = N('server')`; `C = N('client')` whose `onConnection` throws `E`; `C.connect(S.location)` | rejects with `E` itself; `S`'s connection then ends (`end`, or `socket-error`) | TCP-CONN-2 |
| O4 | `S = N('server')` whose `onConnection` throws; a plain peer connects | the plain peer's socket closes | TCP-CONN-2 |
| O5 | `S = N('server')`; `C = N('client')` whose `onConnection` calls `conn.send(A)` before returning handlers; `C.connect(S.location)`; then `await C.close()` | `S` ops `[A]`, then `S`'s `CloseInfo` is `{ reason: 'end' }` | TCP-CONN-1, TCP-SEND-1, TCP-CLOSE-2 |
| O6 | `N`; a plain peer with `allowHalfOpen: true` connects and never ends its side; on its connection `c`, `c.close()`; once `onClose` has been called and the peer has received end of stream, `await N.close()` | fulfils while the peer has not ended its side | TCP-END-5, TCP-CLOSE-2 |
| O7 | `N`; `N.close()`, not awaited; then a plain peer connects to `127.0.0.1:P` | the peer's socket emits `'error'` (the attempt is refused) and `rec` is never called; the promise of `close()` fulfils | TCP-CLOSE-2 |
| Q1 | `N`; a plain peer connects and calls `pause()` at once; on its connection `c`: `c.send(H)`, where `H` is `G` with `args: [h]` and `h` is a `Uint8Array` of 67108864 bytes 0x61; `c.close()`; `q = N.close()`; after two `setImmediate` turns, the peer calls `resume()` | before the peer resumes, `onClose` has not been called and `q` has not fulfilled; the peer then gets exactly the bytes of `frame(H)` (67108919 bytes), then end of stream; `onClose` is called with `{ reason: 'local' }` and `q` fulfils | TCP-SEND-3, TCP-END-6, TCP-CLOSE-2 |
| P1 | in a child Node process: `a = N('a')`, `b = N('b')`; `a.connect(b.location)` and `b.connect(a.location)`, one `send(A)` on each; a plain peer of the child's own connects to `a`; `await a.close()`, `await b.close()`; the child destroys its plain peer and returns from its module without calling `process.exit` | the child exits by itself with code 0 | TCP-CLOSE-2, TCP-CLOSE-3 |
| P2 | `await listenTcp({ host: '127.0.0.1', port: Q, designator: 'd' }, rec)` where `Q` was the port of a netlayer whose `close()` has fulfilled | fulfils (the port is free again) | TCP-CLOSE-3 |

## Decisions

- Framing is the messages framing, one Syrup ByteArray per operation, through
  `frame` and `createFrameDecoder`, with their defaults unless
  `frameOptions` says otherwise (TCP-SEND-1, TCP-RECV-1;
  `frame-as-syrup-bytearray`, `frame-size-default`).
- The embedder sends and receives decoded operations, through handlers that
  one `onConnection` callback returns for both directions, and asynchronous
  failures reject (TCP-LISTEN-1, TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1,
  TCP-RECV-1; `netlayer-session-interface`).
- The location carries the designator the embedder gives and exactly the
  hints `host`, as given, and `port`, the bound port (TCP-LISTEN-1,
  TCP-LOC-1; `tcp-location-hints`).
- Dialling needs a non-empty `host` and a canonical decimal `port` from 1 to
  65535, ignores other hints and the designator, and always opens a new
  connection (TCP-DIAL-1, TCP-DIAL-4; `tcp-dial-hints`).
- A frame error is told to `onFrameError` while the connection can still
  send; every end but a socket error flushes queued frames, ends the stream
  and keeps the socket, discarding what arrives, until the peer ends its side
  or the netlayer is closed; `onClose` does not wait for the peer; there is
  no half-open connection and the unit writes no `op:abort` of its own
  (TCP-RECV-6, TCP-RECV-7, TCP-END-1, TCP-END-2, TCP-END-5, TCP-END-6,
  TCP-CLOSE-1, TCP-CLOSE-2; `tcp-connection-ending`).
- There is no flow control, connection limit or timeout (TCP-SEND-3,
  TCP-RECV-5, TCP-RES-2; `tcp-no-flow-control`).
- An `onOp` or `onFrameError` exception ends its connection; an
  `onConnection` exception destroys the connection and rejects `connect`
  for an outbound one (TCP-CONN-2, TCP-RECV-4, TCP-RECV-7, TCP-END-6;
  `tcp-handler-exceptions`).
- A frame decoder that fails delivers the operations completed before the
  fault and then throws, which is why those operations reach `onOp` before
  the frame error (TCP-RECV-6; `stream-failure-semantics`).
- What the contract and requirements do not state is outside the contract
  (`closed-world-contracts`).

## Open questions

- The location's hints and the dialling rule: `tcp-location-hints`,
  `tcp-dial-hints` (TCP-LOC-1, TCP-LISTEN-1, TCP-DIAL-1, TCP-DIAL-4).
- How a connection ends, and how long a socket waits for the peer's end of
  stream: `tcp-connection-ending` (TCP-RECV-6, TCP-END-5, TCP-END-6,
  TCP-CLOSE-2).
- Flow control, connection limits and timeouts: `tcp-no-flow-control`
  (TCP-SEND-3, TCP-RECV-5, TCP-RES-2).
