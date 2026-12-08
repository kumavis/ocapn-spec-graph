// Public types of the session unit, and SessionError.

import type { PeerLocator } from '../locators/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import type { Ref } from './ref.ts';

/** The handoff descriptors (SES-VAL-2, SES-VAL-3, SES-HOOK-1, SES-HOOK-2). */
export type HandoffDesc = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

export type Value =
  | boolean
  | bigint
  | number
  | string
  | symbol
  | Uint8Array
  | ValueList
  | ValueStruct
  | ValueRecord
  | Ref
  | HandoffDesc;

export type ValueList = readonly Value[];

export interface ValueStruct {
  readonly kind: 'struct';
  readonly entries: readonly (readonly [key: Value, value: Value])[];
}

export interface ValueRecord {
  readonly kind: 'record';
  readonly label: Value;
  readonly fields: readonly Value[];
}

/** Maximum container depth of a Value (SES-VAL-1). */
// req: SES-VAL-1
export const MAX_VALUE_DEPTH = 1000 as const;

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };

export type SessionErrorCode =
  | 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';

// req: SES-API-5
export class SessionError extends Error {
  declare readonly name: 'SessionError';
  readonly code: SessionErrorCode;
  constructor(code: SessionErrorCode, message: string) {
    super(message);
    Object.defineProperty(this, 'name', { value: 'SessionError', writable: false, enumerable: false, configurable: true });
    this.code = code;
  }
}

export type Handler = (args: ValueList) => Value;

export type Turn = () => void;

export type ExportHook = (ref: Ref, from: Session, to: Session) => HandoffDesc | undefined;

export type ImportHook = (desc: HandoffDesc, session: Session) => Value | undefined;

export interface VatOptions {
  readonly enqueue: (turn: Turn) => void;
  readonly exportHook?: ExportHook;
  readonly importHook?: ImportHook;
}

export interface SessionOptions {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => Ref | undefined;
  readonly bootstrapMethods?: Handler;
  readonly onEstablished?: () => void;
  readonly onEnd?: (reason: string) => void;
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
