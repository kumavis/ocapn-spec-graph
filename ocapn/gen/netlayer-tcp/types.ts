import type { Op, FrameDecoderOptions, MessageError } from '../messages/index.ts';
import type { PeerLocator } from '../locators/index.ts';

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
