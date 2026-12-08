import { createServer, connect as netConnect } from 'node:net';
import type { Server, Socket } from 'node:net';
import { createFrameDecoder } from '../messages/index.ts';
import type { FrameDecoderOptions } from '../messages/index.ts';
import { peerLocator, peerKey } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { TCP_TRANSPORT, TcpError } from './errors.ts';
import { establish } from './connection.ts';
import type { ConnectionHandlers, TcpConnection, TcpListenOptions, TcpNetlayer } from './types.ts';

const PORT_PATTERN = /^[1-9][0-9]*$/;
const MAX_PORT = 65535;

/** The value of the hint whose key is exactly `key`, or undefined. */
function hintValue(peer: PeerLocator, key: string): string | undefined {
  if (peer.hints === false) return undefined;
  for (const [k, v] of peer.hints) {
    if (k === key) return v;
  }
  return undefined;
}

/** Binds `server`; resolves with the bound port, rejects with Node's error. */
function bind(server: Server, host: string, port: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.removeListener('listening', onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.removeListener('error', onError);
      const address = server.address();
      if (address !== null && typeof address === 'object') resolve(address.port);
      else reject(new Error('the listener has no TCP address'));
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ host, port });
  });
}

export async function listenTcp(
  options: TcpListenOptions,
  onConnection: (conn: TcpConnection) => ConnectionHandlers,
): Promise<TcpNetlayer> {
  const { host, port, designator } = options;
  const frameOptions: FrameDecoderOptions | undefined = options.frameOptions;

  // req: TCP-LISTEN-1 — the faults, in this order, before anything is bound
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 0 || port > MAX_PORT) {
    throw new RangeError('port must be an integer from 0 to 65535');
  }
  if (host === '') throw new RangeError('host must not be empty');
  createFrameDecoder(() => {}, frameOptions);
  try {
    peerLocator(TCP_TRANSPORT, designator, [['host', host], ['port', '1']]);
  } catch (error) {
    throw new TcpError('BAD_LOCATION', 'invalid designator or host for a locator', error);
  }

  const server = createServer({ allowHalfOpen: true });
  let boundPort: number;
  try {
    boundPort = await bind(server, host, port);
  } catch (error) {
    server.close();
    throw new TcpError('LISTEN_FAILED', 'cannot listen on the given host and port', error);
  }
  server.on('error', () => {});

  // req: TCP-LOC-1 — the given host and the bound port, nothing else
  const location = peerLocator(TCP_TRANSPORT, designator, [['host', host], ['port', String(boundPort)]]);

  let closing = false;
  let closePromise: Promise<void> | null = null;
  let serverClosed = false;
  let resolveClosed: (() => void) | null = null;
  /** Every socket of this netlayer that has not yet closed. */
  const sockets = new Set<Socket>();
  /** Every connection handed to onConnection, until its socket closes. */
  const connections = new Set<TcpConnection>();
  /** Connect attempts still opening their TCP connection. */
  const attempts = new Set<() => void>();

  const checkClosed = (): void => {
    if (resolveClosed !== null && serverClosed && sockets.size === 0) {
      const resolve = resolveClosed;
      resolveClosed = null;
      resolve();
    }
  };

  const track = (socket: Socket): (() => void) => {
    sockets.add(socket);
    return (): void => {
      sockets.delete(socket);
      checkClosed();
    };
  };

  // req: TCP-LISTEN-2 — every connection to the listener is accepted and handed over
  server.on('connection', (socket: Socket): void => {
    const release = track(socket);
    if (closing) {
      socket.once('close', release);
      socket.on('error', () => {});
      socket.destroy();
      return;
    }
    let conn: TcpConnection | null = null;
    // req: TCP-CONN-2 — for an inbound connection a thrown value is discarded
    establish(socket, false, frameOptions, onConnection, (c) => {
      conn = c;
      connections.add(c);
    }, () => {
      if (conn !== null) connections.delete(conn);
      release();
    });
  });

  const connect = (peer: PeerLocator): Promise<TcpConnection> =>
    new Promise<TcpConnection>((resolve, reject) => {
      // req: TCP-DIAL-1 — the faults, in this order, without opening a connection
      if (closing) throw new TcpError('NETLAYER_CLOSED', 'the netlayer is closed');
      try {
        peerKey(peer);
      } catch (error) {
        throw new TcpError('BAD_LOCATION', 'invalid peer locator', error);
      }
      if (peer.transport !== TCP_TRANSPORT) {
        throw new TcpError('WRONG_TRANSPORT', 'not a tcp-testing-only locator');
      }
      const peerHost = hintValue(peer, 'host');
      const peerPort = hintValue(peer, 'port');
      if (peerHost === undefined) throw new TcpError('MISSING_HINT', 'no host hint');
      if (peerPort === undefined) throw new TcpError('MISSING_HINT', 'no port hint');
      if (peerHost === '') throw new TcpError('BAD_HINT', 'empty host hint');
      if (peerPort.length > 5 || !PORT_PATTERN.test(peerPort) || Number(peerPort) > MAX_PORT) {
        throw new TcpError('BAD_HINT', 'port hint is not a decimal port from 1 to 65535');
      }

      // req: TCP-DIAL-4 — always a new TCP connection; only host and port are used
      // req: TCP-DIAL-2
      const socket = netConnect({ host: peerHost, port: Number(peerPort), allowHalfOpen: true });
      const release = track(socket);
      let handedOver = false;
      socket.once('close', () => {
        if (!handedOver) release();
      });

      const abandon = (): void => {
        // req: TCP-DIAL-3 — destroy the attempt; onConnection is not called
        attempts.delete(abandon);
        socket.removeListener('connect', onConnect);
        socket.destroy();
        reject(new TcpError('NETLAYER_CLOSED', 'the netlayer was closed while connecting'));
      };
      const onPendingError = (error: Error): void => {
        attempts.delete(abandon);
        socket.removeListener('connect', onConnect);
        socket.destroy();
        reject(new TcpError('CONNECT_FAILED', 'cannot connect to the peer', error));
      };
      const onConnect = (): void => {
        attempts.delete(abandon);
        socket.removeListener('error', onPendingError);
        handedOver = true;
        let conn: TcpConnection | null = null;
        const result = establish(socket, true, frameOptions, onConnection, (c) => {
          conn = c;
          connections.add(c);
        }, () => {
          if (conn !== null) connections.delete(conn);
          release();
        });
        if (!result.ok) {
          // req: TCP-CONN-2 — connect rejects with the thrown value, unchanged
          reject(result.error);
          return;
        }
        resolve(result.conn);
      };
      attempts.add(abandon);
      socket.once('error', onPendingError);
      socket.once('connect', onConnect);
    });

  const close = (): Promise<void> => {
    // req: TCP-CLOSE-2 — a later call starts nothing new and returns the same promise
    if (closePromise !== null) return closePromise;
    closing = true;
    closePromise = new Promise<void>((resolve) => {
      resolveClosed = resolve;
    });
    // req: TCP-CLOSE-2 — stop accepting before returning
    // req: TCP-CLOSE-3 — the listening handle is released
    server.close(() => {
      serverClosed = true;
      checkClosed();
    });
    for (const abandon of [...attempts]) abandon();
    for (const conn of [...connections]) conn.close();
    checkClosed();
    return closePromise;
  };

  const netlayer: TcpNetlayer = Object.freeze({ location, connect, close });
  return netlayer;
}
