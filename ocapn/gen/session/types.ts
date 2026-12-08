// Public types of the session unit, as the node's Contract declares them.
import type { PeerLocator } from '../locators/index.ts';
import type { KeyPair } from '../crypto/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import type { Ref } from './ref.ts';

// ---------- Values ----------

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

// ---------- References ----------

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };

// ---------- Errors ----------

export type SessionErrorCode =
  | 'NOT_ESTABLISHED' | 'ENDED' | 'FOREIGN_REF' | 'RELEASED' | 'NOT_RESOLVER' | 'TOO_DEEP';

// ---------- Vat and sessions ----------

/** An object's behaviour: called in a turn with the message's arguments; returns the result. */
export type Handler = (args: ValueList) => Value;

/** A unit of work the vat hands to `enqueue`; the embedder calls it later (SES-TURN-1). */
export type Turn = () => void;

/** Asked what to write on session `to` in place of `ref`, a Ref of session `from` (SES-HOOK-1). */
export type ExportHook = (ref: Ref, from: Session, to: Session) => HandoffDesc | undefined;

/** Asked what to put in place of `desc`, received on `session` (SES-HOOK-2). */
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
