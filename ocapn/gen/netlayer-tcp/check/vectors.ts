// Generated from spec/nodes/netlayer-tcp.md (## Vectors) by a script; do not edit by hand.
// Every row of every vector table, verbatim. Checks look rows up by ID and fail
// when a row has no check (see vectors.test.ts).

export interface VectorRow {
  readonly table: string;
  readonly id: string;
  readonly cells: Readonly<Record<string, string>>;
  readonly ids: readonly string[];
}

export const VECTORS: readonly VectorRow[] = [
  {
    "table": "L",
    "id": "L1",
    "cells": {
      "ID": "L1",
      "call": "`listenTcp({ host: '127.0.0.1', port: 0, designator: 'a2ef69ddd5f84840970612ff660f5058' }, rec)`",
      "outcome": "`location` deep-equals `peerLocator('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', String(P)]])`, `P` from 1 to 65535; `formatUri(location)` is `` `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=127.0.0.1&port=${P}` ``",
      "IDs": "TCP-LOC-1"
    },
    "ids": [
      "TCP-LOC-1"
    ]
  },
  {
    "table": "L",
    "id": "L2",
    "cells": {
      "ID": "L2",
      "call": "as L1 with `host: 'localhost'`",
      "outcome": "`formatUri(location)` is `` `ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=localhost&port=${P}` ``",
      "IDs": "TCP-LOC-1"
    },
    "ids": [
      "TCP-LOC-1"
    ]
  },
  {
    "table": "L",
    "id": "L3",
    "cells": {
      "ID": "L3",
      "call": "`listenTcp({ host: '127.0.0.1', port: Q, designator: 'peer-1' }, rec)`, `Q` a port found free (listen on 0, read the port, close)",
      "outcome": "`location` deep-equals `peerLocator('tcp-testing-only', 'peer-1', [['host', '127.0.0.1'], ['port', String(Q)]])`",
      "IDs": "TCP-LOC-1"
    },
    "ids": [
      "TCP-LOC-1"
    ]
  },
  {
    "table": "L",
    "id": "L4",
    "cells": {
      "ID": "L4",
      "call": "while L3's netlayer listens, `listenTcp({ host: '127.0.0.1', port: Q, designator: 'x' }, rec)`",
      "outcome": "rejects `TcpError` `LISTEN_FAILED`, `cause instanceof Error`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "L",
    "id": "L5",
    "cells": {
      "ID": "L5",
      "call": "`N`, then a plain peer connects",
      "outcome": "`rec` is called once with a connection whose `outbound` is `false` and `open` is `true`",
      "IDs": "TCP-LISTEN-2, TCP-CONN-1"
    },
    "ids": [
      "TCP-LISTEN-2",
      "TCP-CONN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE1",
    "cells": {
      "ID": "LE1",
      "changed options": "`port: -1`",
      "outcome": "rejects `RangeError`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE2",
    "cells": {
      "ID": "LE2",
      "changed options": "`port: 65536`",
      "outcome": "rejects `RangeError`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE3",
    "cells": {
      "ID": "LE3",
      "changed options": "`port: 1.5`",
      "outcome": "rejects `RangeError`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE4",
    "cells": {
      "ID": "LE4",
      "changed options": "`host: ''`",
      "outcome": "rejects `RangeError`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE5",
    "cells": {
      "ID": "LE5",
      "changed options": "`frameOptions: { maxFrameBytes: 0 }`",
      "outcome": "rejects `RangeError`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE6",
    "cells": {
      "ID": "LE6",
      "changed options": "`designator: x1025`",
      "outcome": "rejects `TcpError` `BAD_LOCATION`, `cause` a `LocatorError` with code `BAD_DESIGNATOR`",
      "IDs": "TCP-LISTEN-1, TCP-ERR-1"
    },
    "ids": [
      "TCP-LISTEN-1",
      "TCP-ERR-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE7",
    "cells": {
      "ID": "LE7",
      "changed options": "`host: '\\uD800'`",
      "outcome": "rejects `TcpError` `BAD_LOCATION`, `cause` a `LocatorError` with code `BAD_HINT`",
      "IDs": "TCP-LISTEN-1, TCP-ERR-1"
    },
    "ids": [
      "TCP-LISTEN-1",
      "TCP-ERR-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE8",
    "cells": {
      "ID": "LE8",
      "changed options": "`host: '192.0.2.1'` (an address no local interface has)",
      "outcome": "rejects `TcpError` `LISTEN_FAILED`",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE9",
    "cells": {
      "ID": "LE9",
      "changed options": "`port: -1`, `designator: x1025`, `frameOptions: { maxFrameBytes: 0 }`",
      "outcome": "rejects `RangeError` (the port is checked first)",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "LE",
    "id": "LE10",
    "cells": {
      "ID": "LE10",
      "changed options": "`host: ''`, `designator: x1025`",
      "outcome": "rejects `RangeError` (the host is checked before the location)",
      "IDs": "TCP-LISTEN-1"
    },
    "ids": [
      "TCP-LISTEN-1"
    ]
  },
  {
    "table": "D",
    "id": "D1",
    "cells": {
      "ID": "D1",
      "peer": "`peerLocator('onion', 'd', false)`",
      "outcome": "rejects `WRONG_TRANSPORT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D2",
    "cells": {
      "ID": "D2",
      "peer": "`peerLocator('TCP-testing-only', 'd', [['host', '127.0.0.1'], ['port', '1']])`",
      "outcome": "rejects `WRONG_TRANSPORT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D3",
    "cells": {
      "ID": "D3",
      "peer": "`L(false)`",
      "outcome": "rejects `MISSING_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D4",
    "cells": {
      "ID": "D4",
      "peer": "`L([])`",
      "outcome": "rejects `MISSING_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D5",
    "cells": {
      "ID": "D5",
      "peer": "`L([['port', '80']])`",
      "outcome": "rejects `MISSING_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D6",
    "cells": {
      "ID": "D6",
      "peer": "`L([['host', '127.0.0.1']])`",
      "outcome": "rejects `MISSING_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D7",
    "cells": {
      "ID": "D7",
      "peer": "`L([['host', ''], ['port', '80']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D8",
    "cells": {
      "ID": "D8",
      "peer": "`L([['host', '127.0.0.1'], ['port', '0']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D9",
    "cells": {
      "ID": "D9",
      "peer": "`L([['host', '127.0.0.1'], ['port', '65536']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D10",
    "cells": {
      "ID": "D10",
      "peer": "`L([['host', '127.0.0.1'], ['port', '080']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D11",
    "cells": {
      "ID": "D11",
      "peer": "`L([['host', '127.0.0.1'], ['port', '+80']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D12",
    "cells": {
      "ID": "D12",
      "peer": "`L([['host', '127.0.0.1'], ['port', ' 80']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D13",
    "cells": {
      "ID": "D13",
      "peer": "`L([['host', '127.0.0.1'], ['port', '']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D14",
    "cells": {
      "ID": "D14",
      "peer": "`L([['host', '127.0.0.1'], ['port', '8e1']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D15",
    "cells": {
      "ID": "D15",
      "peer": "`L([['host', '127.0.0.1'], ['port', '١']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D16",
    "cells": {
      "ID": "D16",
      "peer": "`peerLocator('onion', 'd', [['port', 'x']])`",
      "outcome": "rejects `WRONG_TRANSPORT` (transport before hints)",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D17",
    "cells": {
      "ID": "D17",
      "peer": "`L([['host', ''], ['port', 'x']])`",
      "outcome": "rejects `BAD_HINT`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D18",
    "cells": {
      "ID": "D18",
      "peer": "`{ kind: 'peer', transport: 'tcp.x', designator: 'd', hints: false }`",
      "outcome": "rejects `BAD_LOCATION`, `cause` a `LocatorError` (`BAD_TRANSPORT`)",
      "IDs": "TCP-DIAL-1, TCP-ERR-1"
    },
    "ids": [
      "TCP-DIAL-1",
      "TCP-ERR-1"
    ]
  },
  {
    "table": "D",
    "id": "D19",
    "cells": {
      "ID": "D19",
      "peer": "`L([['port', 'x']])`",
      "outcome": "rejects `MISSING_HINT` (presence before values)",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D20",
    "cells": {
      "ID": "D20",
      "peer": "`L([['host', '127.0.0.1'], ['port', String(Q)]])`, `Q` a port found free as in L3",
      "outcome": "rejects `CONNECT_FAILED`, `cause instanceof Error`",
      "IDs": "TCP-DIAL-2, TCP-ERR-1"
    },
    "ids": [
      "TCP-DIAL-2",
      "TCP-ERR-1"
    ]
  },
  {
    "table": "D",
    "id": "D21",
    "cells": {
      "ID": "D21",
      "peer": "any locator, after `await N.close()`",
      "outcome": "rejects `NETLAYER_CLOSED`",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "D",
    "id": "D22",
    "cells": {
      "ID": "D22",
      "peer": "on a second netlayer `M`: `p = M.connect(N.location)`, then at once, in the same synchronous code, `M.close()`",
      "outcome": "`p` rejects `NETLAYER_CLOSED`; `M`'s `rec` was never called",
      "IDs": "TCP-DIAL-3"
    },
    "ids": [
      "TCP-DIAL-3"
    ]
  },
  {
    "table": "D",
    "id": "D23",
    "cells": {
      "ID": "D23",
      "peer": "`L([['Host', '127.0.0.1'], ['port', '80']])`",
      "outcome": "rejects `MISSING_HINT` (keys are exact)",
      "IDs": "TCP-DIAL-1"
    },
    "ids": [
      "TCP-DIAL-1"
    ]
  },
  {
    "table": "F",
    "id": "F1",
    "cells": {
      "ID": "F1",
      "op": "`A`",
      "peer gets (hex)": "`31373a3c38276f703a61626f727433226279653e`",
      "ASCII": "`17:<8'op:abort3\"bye>`",
      "IDs": "TCP-SEND-1, TCP-END-3, TCP-CLOSE-1"
    },
    "ids": [
      "TCP-SEND-1",
      "TCP-END-3",
      "TCP-CLOSE-1"
    ]
  },
  {
    "table": "F",
    "id": "F2",
    "cells": {
      "ID": "F2",
      "op": "`B`",
      "peer gets (hex)": "`32323a3c3133276f703a67632d616e73776572735b332b5d3e`",
      "ASCII": "`22:<13'op:gc-answers[3+]>`",
      "IDs": "TCP-SEND-1, TCP-END-3"
    },
    "ids": [
      "TCP-SEND-1",
      "TCP-END-3"
    ]
  },
  {
    "table": "F",
    "id": "F3",
    "cells": {
      "ID": "F3",
      "op": "`G`",
      "peer gets (hex)": "`34313a3c3130276f703a64656c697665723c313127646573633a6578706f7274302b3e5b322268695d66663e`",
      "ASCII": "`41:<10'op:deliver<11'desc:export0+>[2\"hi]ff>`",
      "IDs": "TCP-SEND-1, TCP-END-3"
    },
    "ids": [
      "TCP-SEND-1",
      "TCP-END-3"
    ]
  },
  {
    "table": "X",
    "id": "X1",
    "cells": {
      "ID": "X1",
      "peer": "`write(fA ‖ fB)`, then `end()`",
      "handlers": "—",
      "ops": "`[A, B]`",
      "close": "`{ reason: 'end' }`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-1, TCP-END-1"
    },
    "ids": [
      "TCP-RECV-1",
      "TCP-END-1"
    ]
  },
  {
    "table": "X",
    "id": "X2",
    "cells": {
      "ID": "X2",
      "peer": "writes `fA ‖ fB` one byte per `write`, waiting for `setImmediate` between writes, then `end()`",
      "handlers": "—",
      "ops": "`[A, B]`",
      "close": "`{ reason: 'end' }`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-1, TCP-DET-1"
    },
    "ids": [
      "TCP-RECV-1",
      "TCP-DET-1"
    ]
  },
  {
    "table": "X",
    "id": "X3",
    "cells": {
      "ID": "X3",
      "peer": "`write(fA ‖ '17:<8\\'op')`, then `end()`",
      "handlers": "—",
      "ops": "`[A]`",
      "close": "`{ reason: 'truncated', pending: 8 }`",
      "peer gets": "nothing",
      "IDs": "TCP-END-1"
    },
    "ids": [
      "TCP-END-1"
    ]
  },
  {
    "table": "X",
    "id": "X4",
    "cells": {
      "ID": "X4",
      "peer": "`write(fA ‖ 'x')`, then waits",
      "handlers": "—",
      "ops": "`[A]`",
      "close": "`frame-error`, `error instanceof MessageError`, `code` `FRAME_SYNTAX`",
      "peer gets": "nothing, then end of stream",
      "IDs": "TCP-RECV-3, TCP-END-3"
    },
    "ids": [
      "TCP-RECV-3",
      "TCP-END-3"
    ]
  },
  {
    "table": "X",
    "id": "X5",
    "cells": {
      "ID": "X5",
      "peer": "`write('268435457:')`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `FRAME_TOO_LARGE`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-1, TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-1",
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X6",
    "cells": {
      "ID": "X6",
      "peer": "`write('11:')`; `frameOptions: { maxFrameBytes: 10 }`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `FRAME_TOO_LARGE`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-1, TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-1",
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X7",
    "cells": {
      "ID": "X7",
      "peer": "`write('1:t')`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `NOT_RECORD`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X8",
    "cells": {
      "ID": "X8",
      "peer": "`write('0:')`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `SYRUP` whose `cause.code` is `TRUNCATED`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X9",
    "cells": {
      "ID": "X9",
      "peer": "`write('012:')`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `FRAME_SYNTAX`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X10",
    "cells": {
      "ID": "X10",
      "peer": "`write('12:<5\\'op:zz1\"x>')`",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`frame-error`, `UNKNOWN_OP`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-3"
    },
    "ids": [
      "TCP-RECV-3"
    ]
  },
  {
    "table": "X",
    "id": "X11",
    "cells": {
      "ID": "X11",
      "peer": "`write(fA)`; once `A` has been passed to `onOp`, `reset()`",
      "handlers": "—",
      "ops": "`[A]`",
      "close": "`socket-error`, `error instanceof Error`",
      "peer gets": "—",
      "IDs": "TCP-END-2"
    },
    "ids": [
      "TCP-END-2"
    ]
  },
  {
    "table": "X",
    "id": "X12",
    "cells": {
      "ID": "X12",
      "peer": "`write(fA ‖ fB)`",
      "handlers": "throws `E` (one `Error` object) on every call",
      "ops": "`[A]`",
      "close": "`{ reason: 'handler-error', error: E }` (`error === E`)",
      "peer gets": "nothing, then end of stream",
      "IDs": "TCP-RECV-2, TCP-RECV-4, TCP-END-3"
    },
    "ids": [
      "TCP-RECV-2",
      "TCP-RECV-4",
      "TCP-END-3"
    ]
  },
  {
    "table": "X",
    "id": "X13",
    "cells": {
      "ID": "X13",
      "peer": "`write(fA ‖ fB)`",
      "handlers": "calls `conn.close()`",
      "ops": "`[A]`",
      "close": "`{ reason: 'local' }`",
      "peer gets": "nothing",
      "IDs": "TCP-RECV-2, TCP-CLOSE-1"
    },
    "ids": [
      "TCP-RECV-2",
      "TCP-CLOSE-1"
    ]
  },
  {
    "table": "X",
    "id": "X14",
    "cells": {
      "ID": "X14",
      "peer": "`write(fA)`; on its first received byte, `end()`",
      "handlers": "calls `conn.send(B)`",
      "ops": "`[A]`",
      "close": "`{ reason: 'end' }`",
      "peer gets": "`fB`",
      "IDs": "TCP-SEND-1, TCP-END-1, TCP-END-3"
    },
    "ids": [
      "TCP-SEND-1",
      "TCP-END-1",
      "TCP-END-3"
    ]
  },
  {
    "table": "X",
    "id": "X15",
    "cells": {
      "ID": "X15",
      "peer": "(the connection first does `send(A)`) `end()`, then waits for end of stream from the unit",
      "handlers": "—",
      "ops": "`[]`",
      "close": "`{ reason: 'end' }`",
      "peer gets": "`fA`, then end of stream",
      "IDs": "TCP-END-1, TCP-END-3, TCP-SEND-3"
    },
    "ids": [
      "TCP-END-1",
      "TCP-END-3",
      "TCP-SEND-3"
    ]
  },
  {
    "table": "X",
    "id": "X16",
    "cells": {
      "ID": "X16",
      "steps": "`c.send({ type: 'op:get', receiver: { type: 'desc:export', position: 0 }, fieldName: 'x', newAnswerPos: 0 })`; then `c.send(A)`; `c.close()`; `c.close()` again",
      "outcome": "the first `send` throws `MessageError` `OUT_OF_RANGE` and `c.open` stays `true`; the peer gets `fA` only; `onClose` is called once, with `{ reason: 'local' }`",
      "IDs": "TCP-SEND-2, TCP-CLOSE-1, TCP-END-4"
    },
    "ids": [
      "TCP-SEND-2",
      "TCP-CLOSE-1",
      "TCP-END-4"
    ]
  },
  {
    "table": "X",
    "id": "X17",
    "cells": {
      "ID": "X17",
      "steps": "`c.close()`",
      "outcome": "when `close` returns, `c.open === false` and `onClose` has not been called; it is called later with `{ reason: 'local' }`",
      "IDs": "TCP-CLOSE-1, TCP-END-4"
    },
    "ids": [
      "TCP-CLOSE-1",
      "TCP-END-4"
    ]
  },
  {
    "table": "X",
    "id": "X18",
    "cells": {
      "ID": "X18",
      "steps": "`c.close()`; then the `send` of X16's invalid `op:get`",
      "outcome": "throws `TcpError` `CONNECTION_CLOSED` (not the `MessageError`)",
      "IDs": "TCP-SEND-2"
    },
    "ids": [
      "TCP-SEND-2"
    ]
  },
  {
    "table": "X",
    "id": "X19",
    "cells": {
      "ID": "X19",
      "steps": "X15's peer: after the unit's end of stream arrives at the peer, `c.open` and `c.send(B)`",
      "outcome": "`c.open === false`; `send` throws `TcpError` `CONNECTION_CLOSED`",
      "IDs": "TCP-CONN-3, TCP-SEND-2"
    },
    "ids": [
      "TCP-CONN-3",
      "TCP-SEND-2"
    ]
  },
  {
    "table": "O",
    "id": "O1",
    "cells": {
      "ID": "O1",
      "steps": "`S = N('server')` whose `onOp` answers an `op:abort` with `send(B)`; `C = N('client')`; `conn = await C.connect(S.location)`; `conn.send(A)`",
      "outcome": "`C`'s `rec` was called with `conn` before `connect` fulfilled, and `conn.outbound === true`; `S`'s connection has `outbound === false`; `S` ops `[A]`; `C` ops `[B]`",
      "IDs": "TCP-DIAL-2, TCP-CONN-1, TCP-SEND-1, TCP-RECV-1"
    },
    "ids": [
      "TCP-DIAL-2",
      "TCP-CONN-1",
      "TCP-SEND-1",
      "TCP-RECV-1"
    ]
  },
  {
    "table": "O",
    "id": "O2",
    "cells": {
      "ID": "O2",
      "steps": "after O1, a plain peer also connects to `S`; `await S.close()`",
      "outcome": "when it fulfils, `S`'s `onClose` has been called for both of its connections, each with `{ reason: 'local' }`; the plain peer's socket closes; `C`'s connection gets `{ reason: 'end' }`; `C.connect(S.location)` rejects `CONNECT_FAILED`; a second `await S.close()` fulfils",
      "IDs": "TCP-CLOSE-2, TCP-CLOSE-3, TCP-END-1"
    },
    "ids": [
      "TCP-CLOSE-2",
      "TCP-CLOSE-3",
      "TCP-END-1"
    ]
  },
  {
    "table": "O",
    "id": "O3",
    "cells": {
      "ID": "O3",
      "steps": "`S = N('server')`; `C = N('client')` whose `onConnection` throws `E`; `C.connect(S.location)`",
      "outcome": "rejects with `E` itself; `S`'s connection then ends (`end`, or `socket-error`)",
      "IDs": "TCP-CONN-2"
    },
    "ids": [
      "TCP-CONN-2"
    ]
  },
  {
    "table": "O",
    "id": "O4",
    "cells": {
      "ID": "O4",
      "steps": "`S = N('server')` whose `onConnection` throws; a plain peer connects",
      "outcome": "the plain peer's socket closes",
      "IDs": "TCP-CONN-2"
    },
    "ids": [
      "TCP-CONN-2"
    ]
  },
  {
    "table": "O",
    "id": "O5",
    "cells": {
      "ID": "O5",
      "steps": "`S = N('server')`; `C = N('client')` whose `onConnection` calls `conn.send(A)` before returning handlers; `C.connect(S.location)`; then `await C.close()`",
      "outcome": "`S` ops `[A]`, then `S`'s `CloseInfo` is `{ reason: 'end' }`",
      "IDs": "TCP-CONN-1, TCP-SEND-1, TCP-CLOSE-2"
    },
    "ids": [
      "TCP-CONN-1",
      "TCP-SEND-1",
      "TCP-CLOSE-2"
    ]
  },
  {
    "table": "O",
    "id": "P1",
    "cells": {
      "ID": "P1",
      "steps": "in a child Node process: `a = N('a')`, `b = N('b')`; `a.connect(b.location)` and `b.connect(a.location)`, one `send(A)` on each; a plain peer of the child's own connects to `a`; `await a.close()`, `await b.close()`; the child destroys its plain peer and returns from its module without calling `process.exit`",
      "outcome": "the child exits by itself with code 0",
      "IDs": "TCP-CLOSE-2, TCP-CLOSE-3"
    },
    "ids": [
      "TCP-CLOSE-2",
      "TCP-CLOSE-3"
    ]
  },
  {
    "table": "O",
    "id": "P2",
    "cells": {
      "ID": "P2",
      "steps": "`await listenTcp({ host: '127.0.0.1', port: Q, designator: 'd' }, rec)` where `Q` was the port of a netlayer whose `close()` has fulfilled",
      "outcome": "fulfils (the port is free again)",
      "IDs": "TCP-CLOSE-3"
    },
    "ids": [
      "TCP-CLOSE-3"
    ]
  }
];
