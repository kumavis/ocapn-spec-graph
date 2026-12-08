export { TCP_TRANSPORT, TcpError } from './errors.ts';
export type { TcpErrorCode } from './errors.ts';
export type {
  CloseInfo,
  ConnectionHandlers,
  TcpConnection,
  TcpListenOptions,
  TcpNetlayer,
} from './types.ts';
export { listenTcp } from './netlayer.ts';

// req-none: TCP-RES-2 — the unit creates no timer and sets no connection or queue limit; no code exists for it
