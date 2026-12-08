import { createServer, connect as netConnect } from 'node:net';
import type { Server, Socket } from 'node:net';
import { createFrameDecoder } from '../messages/index.ts';
import type { FrameDecoderOptions } from '../messages/index.ts';
import { peerLocator, peerKey } from '../locators/index.ts';
import type { PeerLocator, Hints } from '../locators/index.ts';
import { TCP_TRANSPORT, TcpError } from './errors.ts';
import { Connection } from './connection.ts';
import type { ConnectionOwner } from './connection.ts';
import type { ConnectionHandlers, TcpConnection, TcpListenOptions, TcpNetlayer } from './types.ts';

type OnConnection = (conn: TcpConnection) => ConnectionHandlers;

/** The value of the hint whose key is exactly `key`, or undefined (TCP-DIAL-1). */
function hintValue(hints: Hints, key: string): string | undefined {
  if (hints === false) return undefined;
  for (const [k, v] of hints) {
    if (k === key) return v;
  }
  return undefined;
}

// req: TCP-DIAL-1 — ASCII digits, no leading zero, no sign or space
const PORT_HINT = /^[1-9][0-9]*$/;

interface PendingConnect {
  abandon(): void;
}

class Netlayer implements TcpNetlayer, ConnectionOwner {
  readonly #server: Server;
  readonly #frameOptions: FrameDecoderOptions | undefined;
  readonly #onConnection: OnConnection;
  #location: PeerLocator | null = null;
  #closing = false;
  #closePromise: Promise<void> | null = null;
  #resolveClose: (() => void) | null = null;
  #serverClosed = false;
  /** Every socket of the netlayer not yet closed: connections, discarded ones, pending dials. */
  readonly #sockets = new Set<Socket>();
  readonly #connections = new Set<Connection>();
  readonly #pending = new Set<PendingConnect>();

  constructor(server: Server, frameOptions: FrameDecoderOptions | undefined, onConnection: OnConnection) {
    this.#server = server;
    this.#frameOptions = frameOptions;
    this.#onConnection = onConnection;
  }

  get location(): PeerLocator {
    // req: TCP-LOC-1 — the same object on every read
    if (this.#location === null) throw new Error('netlayer used before it was bound');
    return this.#location;
  }

  setLocation(location: PeerLocator): void {
    this.#location = location;
  }

  get closing(): boolean {
    return this.#closing;
  }

  /** The server's 'connection' event (TCP-LISTEN-2). */
  accept(socket: Socket): void {
    this.#sockets.add(socket);
    if (this.#closing) {
      // req: TCP-CLOSE-2 — not handed to onConnection once close() has been called
      socket.on('error', () => {});
      socket.once('close', () => this.#untrack(socket));
      socket.destroy();
      return;
    }
    // req: TCP-LISTEN-2, TCP-CONN-1 — every connection accepted, outbound false
    const conn = new Connection(socket, false, this.#frameOptions, this);
    this.#connections.add(conn);
    // req: TCP-CONN-2 — an inbound onConnection's exception is discarded
    conn.start(this.#onConnection);
  }

  connectionClosed(conn: Connection, socket: Socket): void {
    this.#connections.delete(conn);
    this.#untrack(socket);
  }

  #untrack(socket: Socket): void {
    this.#sockets.delete(socket);
    this.#checkClosed();
  }

  #checkClosed(): void {
    // req: TCP-CLOSE-2 — fulfils once the listener and every socket are closed and every onClose made
    if (this.#closing && this.#serverClosed && this.#sockets.size === 0 && this.#resolveClose !== null) {
      const resolve = this.#resolveClose;
      this.#resolveClose = null;
      resolve();
    }
  }

  connect(peer: PeerLocator): Promise<TcpConnection> {
    return new Promise<TcpConnection>((resolve, reject) => {
      // req: TCP-DIAL-1 — the first fault in this order, no connection opened
      if (this.#closing) {
        reject(new TcpError('NETLAYER_CLOSED', 'the netlayer is closed'));
        return;
      }
      try {
        peerKey(peer);
      } catch (cause) {
        reject(new TcpError('BAD_LOCATION', 'the locator is not valid', cause));
        return;
      }
      if (peer.transport !== TCP_TRANSPORT) {
        reject(new TcpError('WRONG_TRANSPORT', `transport is not ${TCP_TRANSPORT}`));
        return;
      }
      const host = hintValue(peer.hints, 'host');
      if (host === undefined) {
        reject(new TcpError('MISSING_HINT', 'no host hint'));
        return;
      }
      const portText = hintValue(peer.hints, 'port');
      if (portText === undefined) {
        reject(new TcpError('MISSING_HINT', 'no port hint'));
        return;
      }
      if (host === '') {
        reject(new TcpError('BAD_HINT', 'the host hint is empty'));
        return;
      }
      if (!PORT_HINT.test(portText) || Number(portText) > 65535) {
        reject(new TcpError('BAD_HINT', 'the port hint is not a port from 1 to 65535'));
        return;
      }
      // req: TCP-DIAL-2, TCP-DIAL-4 — a new connection on every call; only host and port are used
      this.#dial(host, Number(portText), resolve, reject);
    });
  }

  #dial(
    host: string,
    port: number,
    resolve: (conn: TcpConnection) => void,
    reject: (reason: unknown) => void,
  ): void {
    let socket: Socket;
    try {
      socket = netConnect({ host, port, allowHalfOpen: true });
    } catch (cause) {
      // req: TCP-DIAL-2
      reject(new TcpError('CONNECT_FAILED', 'cannot connect', cause));
      return;
    }
    this.#sockets.add(socket);
    const onError = (err: Error): void => {
      this.#pending.delete(pending);
      // req: TCP-DIAL-2 — onConnection is not called
      reject(new TcpError('CONNECT_FAILED', 'cannot connect', err));
    };
    const onPendingClose = (): void => {
      this.#pending.delete(pending);
      this.#untrack(socket);
    };
    const detach = (): void => {
      socket.off('error', onError);
      socket.off('connect', onConnect);
      socket.off('close', onPendingClose);
    };
    const onConnect = (): void => {
      this.#pending.delete(pending);
      detach();
      // req: TCP-DIAL-2, TCP-CONN-1 — outbound true; fulfils with the object onConnection got
      const conn = new Connection(socket, true, this.#frameOptions, this);
      this.#connections.add(conn);
      const result = conn.start(this.#onConnection);
      // req: TCP-CONN-2 — connect rejects with the thrown value, unchanged
      if (result.threw) reject(result.error);
      else resolve(conn);
    };
    const pending: PendingConnect = {
      abandon: (): void => {
        // req: TCP-DIAL-3
        this.#pending.delete(pending);
        socket.off('error', onError);
        socket.off('connect', onConnect);
        socket.on('error', () => {});
        socket.destroy();
        reject(new TcpError('NETLAYER_CLOSED', 'the netlayer was closed while connecting'));
      },
    };
    this.#pending.add(pending);
    socket.on('error', onError);
    socket.on('connect', onConnect);
    socket.on('close', onPendingClose);
  }

  close(): Promise<void> {
    // req: TCP-CLOSE-2 — a later call starts nothing new
    if (this.#closePromise !== null) return this.#closePromise;
    this.#closing = true;
    this.#closePromise = new Promise<void>((resolve) => {
      this.#resolveClose = resolve;
    });
    // req: TCP-CLOSE-2, TCP-CLOSE-3 — stops accepting before returning (the handle closes now)
    this.#server.close(() => {
      this.#serverClosed = true;
      this.#checkClosed();
    });
    // req: TCP-CLOSE-2, TCP-DIAL-3
    for (const pending of [...this.#pending]) pending.abandon();
    // req: TCP-CLOSE-2 — close() on every open connection, then release each socket once flushed
    for (const conn of [...this.#connections]) {
      conn.close();
      conn.release();
    }
    this.#checkClosed();
    return this.#closePromise;
  }
}

export async function listenTcp(
  options: TcpListenOptions,
  onConnection: (conn: TcpConnection) => ConnectionHandlers,
): Promise<TcpNetlayer> {
  const { host, port, designator, frameOptions } = options;
  // req: TCP-LISTEN-1 — the first fault in this order; nothing is bound for 1 to 4
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new RangeError('port must be an integer from 0 to 65535');
  }
  if (host === '') throw new RangeError('host must not be empty');
  createFrameDecoder(() => {}, frameOptions);
  try {
    peerLocator(TCP_TRANSPORT, designator, [['host', host], ['port', '1']]);
  } catch (cause) {
    throw new TcpError('BAD_LOCATION', 'the designator or host is not valid in a locator', cause);
  }

  // req: TCP-END-1, TCP-END-5 — allowHalfOpen: the unit ends its own side itself
  const server = createServer({ allowHalfOpen: true });
  const netlayer = new Netlayer(server, frameOptions, onConnection);
  server.on('connection', (socket: Socket) => netlayer.accept(socket));

  const bound = await new Promise<number>((resolve, reject) => {
    const onError = (err: Error): void => {
      server.off('listening', onListening);
      // req: TCP-LISTEN-1 — step 5
      reject(new TcpError('LISTEN_FAILED', 'cannot listen', err));
    };
    const onListening = (): void => {
      server.off('error', onError);
      server.on('error', () => {});
      const address = server.address();
      resolve(address !== null && typeof address === 'object' ? address.port : port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    try {
      // req: TCP-LISTEN-2 — -0 is 0
      server.listen({ host, port: port === 0 ? 0 : port });
    } catch (cause) {
      server.off('error', onError);
      server.off('listening', onListening);
      reject(new TcpError('LISTEN_FAILED', 'cannot listen', cause));
    }
  });

  // req: TCP-LOC-1 — host as given, the bound port in canonical decimal, no other hint
  netlayer.setLocation(
    peerLocator(TCP_TRANSPORT, designator, [['host', host], ['port', String(port === 0 ? bound : port)]]),
  );
  // req: TCP-LISTEN-2
  return netlayer;
}
