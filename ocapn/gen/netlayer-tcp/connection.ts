import type { Socket } from 'node:net';
import { createFrameDecoder, frame, MessageError } from '../messages/index.ts';
import type { Op, FrameDecoderOptions } from '../messages/index.ts';
import { TcpError } from './errors.ts';
import type { CloseInfo, ConnectionHandlers, TcpConnection } from './types.ts';

/** The outcome of handing a new socket to the embedder's `onConnection`. */
export type Established =
  | { readonly ok: true; readonly conn: TcpConnection }
  | { readonly ok: false; readonly error: unknown };

/**
 * Wraps a connected socket in a TcpConnection, calls `onConnection` with it
 * and, when that returns, starts reading. `created` is called with the
 * connection just before `onConnection`; `release` is called once, after the
 * socket has closed and `onClose` (if any) has been called.
 */
export function establish(
  socket: Socket,
  outbound: boolean,
  frameOptions: FrameDecoderOptions | undefined,
  onConnection: (conn: TcpConnection) => ConnectionHandlers,
  created: (conn: TcpConnection) => void,
  release: () => void,
): Established {
  let open = true;
  let info: CloseInfo | null = null;
  let handlers: ConnectionHandlers | null = null;
  let reported = false;

  // req: TCP-RECV-1 — one decoder per connection, made when it is created, with the netlayer's options
  const decoder = createFrameDecoder((op: Op): void => {
    // req: TCP-RECV-2 — operations completed after the connection ended are dropped
    if (!open || handlers === null) return;
    try {
      handlers.onOp(op);
    } catch (error) {
      // req: TCP-RECV-4
      endGracefully(Object.freeze({ reason: 'handler-error', error }));
    }
  }, frameOptions);

  // req: TCP-CONN-3 — the first end fixes the CloseInfo; open is false from then on
  // req: TCP-END-3 — flush queued bytes, end the stream, close the socket once written
  function endGracefully(closeInfo: CloseInfo): void {
    if (!open) return;
    open = false;
    info = closeInfo;
    socket.end(() => {
      socket.destroy();
    });
  }

  const conn: TcpConnection = Object.freeze({
    outbound,
    get open(): boolean {
      return open;
    },
    send(op: Op): void {
      // req: TCP-SEND-2 — closed check first, then frame; nothing written on failure
      if (!open) throw new TcpError('CONNECTION_CLOSED', 'the connection is closed');
      const bytes = frame(op);
      // req: TCP-SEND-1 — exactly frame(op), in call order, without waiting
      // req: TCP-SEND-3 — the socket queues what it cannot take yet, without limit
      socket.write(bytes);
    },
    close(): void {
      // req: TCP-CLOSE-1
      endGracefully(Object.freeze({ reason: 'local' }));
    },
  });

  socket.on('error', (error: Error): void => {
    // req: TCP-END-2 — a socket error ends an open connection; queued bytes are discarded
    if (open) {
      open = false;
      info = Object.freeze({ reason: 'socket-error', error });
    }
    socket.destroy();
  });

  socket.on('close', (): void => {
    if (open) {
      // The socket closed without an end of stream or an error event.
      open = false;
      info = Object.freeze({ reason: 'socket-error', error: new Error('socket closed') });
    }
    try {
      // req: TCP-END-4 — once, after the socket has closed, with a new frozen CloseInfo
      if (handlers !== null && info !== null && !reported) {
        reported = true;
        handlers.onClose(info);
      }
    } finally {
      release();
    }
  });

  // req: TCP-CONN-1 — onConnection exactly once, before any byte is read; open while it runs
  created(conn);
  let returned: ConnectionHandlers;
  try {
    returned = onConnection(conn);
  } catch (error) {
    // req: TCP-CONN-2 — destroy the socket, call no handler
    open = false;
    socket.destroy();
    return { ok: false, error };
  }
  handlers = returned;

  // req: TCP-RECV-5 — read continuously; onOp runs synchronously from the data event
  // req: TCP-RES-1 — each chunk goes to the decoder once; nothing else is buffered here
  // req: TCP-DET-1 — what reaches onOp and the close reason depend only on the bytes and calls
  socket.on('data', (chunk: Buffer): void => {
    // req: TCP-RECV-1 — bytes received after the end are discarded
    if (!open) return;
    try {
      decoder.push(chunk);
    } catch (error) {
      if (!open) return;
      // req: TCP-RECV-3
      if (error instanceof MessageError) {
        endGracefully(Object.freeze({ reason: 'frame-error', error }));
        return;
      }
      throw error;
    }
  });

  socket.on('end', (): void => {
    // req: TCP-END-1 — end or truncated by the decoder's pending; then close as TCP-END-3
    if (!open) return;
    const pending = decoder.pending;
    endGracefully(
      pending === 0 ? Object.freeze({ reason: 'end' }) : Object.freeze({ reason: 'truncated', pending }),
    );
  });

  return { ok: true, conn };
}
