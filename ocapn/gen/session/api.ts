// The public interfaces of the vat and its sessions.

import type { PeerLocator } from '../locators/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import type { Op } from '../messages/index.ts';
import type { HandoffDesc, Handler, Ref, Settlement, Value, ValueList } from './model.ts';

export type Turn = () => void;

export type ExportHook = (ref: Ref, from: Session, to: Session) => HandoffDesc | undefined;

export type ImportHook = (desc: HandoffDesc, session: Session) => Value | undefined;

export interface VatOptions {
  readonly enqueue: (turn: Turn) => void;
  readonly exportHook?: ExportHook;
  readonly importHook?: ImportHook;
  readonly maxValueDepth?: number;
}

export interface SessionOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly expectedPeer?: PeerLocator;
  readonly accepted?: boolean;
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  readonly bootstrapMethods?: Handler;
  readonly onEstablished?: () => void;
  readonly onEnd?: (reason: string) => void;
  readonly flush?: boolean;
}

export interface SendOptions {
  readonly answer?: boolean;
}

export type SessionState = 'handshaking' | 'established' | 'ended';

export interface Session {
  readonly state: SessionState;
  readonly sessionId: Uint8Array | undefined;
  readonly peerPublicKey: Uint8Array | undefined;
  readonly peerLocation: PeerLocator | undefined;
  readonly endReason: string | undefined;
  receive(op: Op): void;
  receiveInvalid(error: unknown): void;
  abort(reason: string): void;
  disconnected(): void;
  bootstrap(): Ref;
}

export interface Vat {
  readonly sessions: readonly Session[];
  openSession(options: SessionOptions): Session;
  makeObject(handler: Handler): Ref;
  makePromise(): { readonly promise: Ref; readonly resolver: Ref };
  resolve(resolver: Ref, value: Value): void;
  breakPromise(resolver: Ref, reason: Value): void;
  send(target: Ref, args: ValueList, options?: SendOptions): Ref | undefined;
  whenSettled(ref: Ref, callback: (settlement: Settlement) => void): void;
  settlement(ref: Ref): Settlement;
  release(ref: Ref): void;
}
