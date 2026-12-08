import type { Socket } from 'node:net';
import { createFrameDecoder, frame, MessageError } from '../messages/index.ts';
import type { Op, FrameDecoder, FrameDecoderOptions } from '../messages/index.ts';
import { TcpError } from './errors.ts';
import type { CloseInfo, ConnectionHandlers, TcpConnection } from './types.ts';

/** What a connection tells the netlayer that owns it. */
export interface ConnectionOwner {
  /** true once `netlayer.close()` has been called. */
  readonly closing: boolean;
  /** The connection's socket has closed; the connection is done with. */
  connectionClosed(conn: Connection, socket: Socket): void;
}

export type StartResult =
  | { readonly threw: false }
  | { readonly threw: true; readonly error: unknown };

/**
 * One TCP connection, inbound or outbound. Every handler call is made from a
 * listener of the socket's events (or, for `onConnection`, from the event in
 * which the netlayer accepted or established the socket).
 */
export class Connection implements TcpConnection {
  readonly outbound: boolean;
  readonly #socket: Socket;
  readonly #owner: ConnectionOwner;
  readonly #decoder: FrameDecoder;
  #handlers: ConnectionHandlers | null = null;
  #open = true;
  #info: CloseInfo | null = null;
  /** onConnection threw: no handler is ever called (TCP-CONN-2). */
  #discarded = false;
  /** Our side's queued bytes are written and our end of stream is sent. */
  #finished = false;
  /** The peer's end of stream has arrived. */
  #peerEnded = false;
  #closeNotified = false;

  constructor(socket: Socket, outbound: boolean, frameOptions: FrameDecoderOptions | undefined, owner: ConnectionOwner) {
    this.outbound = outbound;
    this.#socket = socket;
    this.#owner = owner;
    // req: TCP-RECV-1 — one decoder per connection, made with the netlayer's frameOptions
    this.#decoder = createFrameDecoder((op) => this.#deliver(op), frameOptions);
    // req: TCP-RECV-5 — flowing mode from the start, never paused
    socket.on('data', (chunk: Uint8Array) => this.#onData(chunk));
    socket.on('end', () => this.#onEnd());
    socket.on('error', (err: Error) => this.#onError(err));
    socket.on('finish', () => this.#onFinish());
    socket.on('close', () => this.#onSocketClose());
  }

  get open(): boolean {
    // req: TCP-CONN-3
    return this.#open;
  }

  /** Calls onConnection once (TCP-CONN-1); on a throw, destroys the socket (TCP-CONN-2). */
  start(onConnection: (conn: TcpConnection) => ConnectionHandlers): StartResult {
    let handlers: ConnectionHandlers;
    try {
      // req: TCP-CONN-1 — called before any byte is read; the connection is open meanwhile
      handlers = onConnection(this);
    } catch (error) {
      // req: TCP-CONN-2
      this.#discarded = true;
      this.#open = false;
      this.#socket.destroy();
      return { threw: true, error };
    }
    this.#handlers = handlers;
    return { threw: false };
  }

  send(op: Op): void {
    // req: TCP-SEND-2 — closed first, then frame's own fault, unchanged; nothing written
    if (!this.#open) throw new TcpError('CONNECTION_CLOSED', 'the connection is closed');
    const bytes = frame(op);
    // req: TCP-SEND-1, TCP-SEND-3 — written in order; Node queues what the socket cannot take, without limit
    this.#socket.write(bytes);
  }

  close(): void {
    // req: TCP-CLOSE-1
    this.#end({ reason: 'local' });
  }

  /** netlayer.close(): release the socket once its queued bytes are written (TCP-CLOSE-2). */
  release(): void {
    this.#maybeRelease();
  }

  /** Ends the connection other than by a socket error: flush, then end of stream (TCP-END-5). */
  #end(info: CloseInfo): void {
    // req: TCP-CONN-3 — the first end fixes the CloseInfo
    if (!this.#open) return;
    this.#open = false;
    this.#info = Object.freeze(info);
    // req: TCP-END-5 — queued bytes are written, then our end of stream
    this.#socket.end();
  }

  #deliver(op: Op): void {
    // req: TCP-RECV-2 — an operation completed after the end is dropped
    if (!this.#open || this.#handlers === null) return;
    try {
      // req: TCP-RECV-1, TCP-RECV-5
      this.#handlers.onOp(op);
    } catch (error) {
      // req: TCP-RECV-4
      this.#end({ reason: 'handler-error', error });
    }
  }

  #onData(chunk: Uint8Array): void {
    // req: TCP-RECV-1, TCP-END-5 — bytes after the end are discarded
    if (!this.#open) return;
    try {
      this.#decoder.push(chunk);
    } catch (error) {
      // req: TCP-RECV-6 — a frame error after an onOp call ended the connection is not reported
      if (!this.#open) return;
      this.#onFrameError(error);
    }
  }

  #onFrameError(error: unknown): void {
    const handlers = this.#handlers;
    if (!(error instanceof MessageError) || handlers === null) {
      // The decoder throws only MessageErrors here (messages contract); anything else
      // is treated as a fault of the code that threw it.
      this.#end({ reason: 'handler-error', error });
      return;
    }
    // req: TCP-RECV-6 — told while the connection is still open, so send works
    const onFrameError = handlers.onFrameError;
    if (onFrameError !== undefined) {
      try {
        onFrameError(error);
      } catch (thrown) {
        // req: TCP-RECV-7
        this.#end({ reason: 'handler-error', error: thrown });
        return;
      }
    }
    // req: TCP-RECV-6 — no-op when the handler closed it (the CloseInfo stays 'local')
    this.#end({ reason: 'frame-error', error });
  }

  #onEnd(): void {
    this.#peerEnded = true;
    if (this.#open) {
      // req: TCP-END-1 — also on a half-close; the decoder's pending decides
      const pending = this.#decoder.pending;
      this.#end(pending === 0 ? { reason: 'end' } : { reason: 'truncated', pending });
    }
    this.#maybeRelease();
  }

  #onError(err: Error): void {
    if (this.#open) {
      // req: TCP-END-2
      this.#open = false;
      this.#info = Object.freeze({ reason: 'socket-error', error: err });
    }
    // req: TCP-END-2, TCP-END-5 — a socket error releases the socket
    this.#socket.destroy();
  }

  #onFinish(): void {
    this.#finished = true;
    // req: TCP-END-6 — once ended and the queued bytes are written, not waiting for the peer
    this.#notifyClose();
    this.#maybeRelease();
  }

  #onSocketClose(): void {
    if (this.#open) {
      // The socket closed with neither an end of stream nor an error reported
      // (TCP-END-2 leaves the CloseInfo open): reported as the peer's end.
      this.#open = false;
      const pending = this.#decoder.pending;
      this.#info = Object.freeze(pending === 0 ? { reason: 'end' } : { reason: 'truncated', pending });
    }
    // req: TCP-END-6 — or once the socket has closed, if that comes first
    this.#notifyClose();
    this.#owner.connectionClosed(this, this.#socket);
  }

  #maybeRelease(): void {
    // req: TCP-END-5, TCP-CLOSE-2 — keep the socket until the peer's end of stream, or netlayer.close()
    if (!this.#open && this.#finished && (this.#peerEnded || this.#owner.closing)) {
      this.#socket.destroy();
    }
  }

  #notifyClose(): void {
    const handlers = this.#handlers;
    const info = this.#info;
    if (this.#closeNotified || this.#discarded || handlers === null || info === null) return;
    // req: TCP-END-6 — exactly once
    this.#closeNotified = true;
    try {
      handlers.onClose(info);
    } catch {
      // What happens when onClose throws is outside the contract; it is not let
      // out of the socket's event callback.
    }
  }
}
