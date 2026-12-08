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

// req-none: TCP-RECV-3 — withdrawn (replaced by TCP-RECV-6 and TCP-RECV-7); no code of its own
// req-none: TCP-END-3 — withdrawn (replaced by TCP-END-5); no code of its own
// req-none: TCP-END-4 — withdrawn (replaced by TCP-END-6); no code of its own
// req-none: TCP-RES-1 — a property of the whole receive path: each chunk is pushed once to the decoder and nothing else is buffered or copied
// req-none: TCP-RES-2 — an absence: no limit on connections or queued output and no timer anywhere in the unit
// req-none: TCP-DET-1 — follows from TCP-RECV-1, TCP-RECV-6 and TCP-END-1: nothing but the bytes, the end of stream and the embedder's calls decides the outcome
