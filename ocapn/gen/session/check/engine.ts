// Helper, not a check: the contract's shape with the Ref and Session types as
// parameters, so that the same scenario code drives the unit (through
// ../index.ts) and the reference model (model.ts).
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../../messages/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import * as Unit from '../index.ts';
import * as Model from './model.ts';

export type HandoffDesc = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;
export type GValue<R> =
  | boolean | bigint | number | string | symbol | Uint8Array
  | readonly GValue<R>[] | GStruct<R> | GRecord<R> | R | HandoffDesc;
export interface GStruct<R> { readonly kind: 'struct'; readonly entries: readonly (readonly [key: GValue<R>, value: GValue<R>])[] }
export interface GRecord<R> { readonly kind: 'record'; readonly label: GValue<R>; readonly fields: readonly GValue<R>[] }
export type GSettlement<R> =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: GValue<R> }
  | { readonly state: 'broken'; readonly reason: GValue<R> };

export interface GSession<R> {
  readonly state: 'handshaking' | 'established' | 'ended';
  readonly sessionId: Uint8Array | undefined;
  readonly peerPublicKey: Uint8Array | undefined;
  readonly peerLocation: PeerLocator | undefined;
  readonly endReason: string | undefined;
  receive(op: Op): void;
  receiveInvalid(error: unknown): void;
  abort(reason: string): void;
  disconnected(): void;
  bootstrap(): R;
}

export interface GSessionOptions<R> {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => R | undefined;
  readonly bootstrapMethods?: (args: readonly GValue<R>[]) => GValue<R>;
  readonly onEstablished?: () => void;
  readonly onEnd?: (reason: string) => void;
}

export interface GVatOptions<R, S> {
  readonly enqueue: (turn: () => void) => void;
  readonly exportHook?: (ref: R, from: S, to: S) => HandoffDesc | undefined;
  readonly importHook?: (desc: HandoffDesc, session: S) => GValue<R> | undefined;
}

export interface GVat<R, S> {
  readonly sessions: readonly S[];
  openSession(options: GSessionOptions<R>): S;
  makeObject(handler: (args: readonly GValue<R>[]) => GValue<R>): R;
  makePromise(): { readonly promise: R; readonly resolver: R };
  resolve(resolver: R, value: GValue<R>): void;
  breakPromise(resolver: R, reason: GValue<R>): void;
  send(target: R, args: readonly GValue<R>[], options?: { readonly answer?: boolean }): R | undefined;
  whenSettled(ref: R, callback: (settlement: GSettlement<R>) => void): void;
  settlement(ref: R): GSettlement<R>;
  release(ref: R): void;
}

export interface GEngine<R extends { readonly type: string }, S extends GSession<R>> {
  readonly name: string;
  createVat(options: GVatOptions<R, S>): GVat<R, S>;
  isRef(x: unknown): x is R;
  /** The SessionError code of e, or undefined if e is not a SessionError of this engine. */
  errorCode(e: unknown): string | undefined;
}

/** The unit module given (the one under test, or another generation of it) as an engine. */
export function engineOf(unit: typeof Unit, name = 'unit'): GEngine<Unit.Ref, Unit.Session> {
  return {
    name,
    createVat: (o) => unit.createVat(o),
    isRef: (x): x is Unit.Ref => x instanceof unit.Ref,
    errorCode: (e) => (e instanceof unit.SessionError && e instanceof Error ? e.code : undefined),
  };
}

export const unitEngine: GEngine<Unit.Ref, Unit.Session> = engineOf(Unit);

export const modelEngine: GEngine<Model.Ref, Model.Session> = {
  name: 'model',
  createVat: (o) => Model.createVat(o),
  isRef: (x): x is Model.Ref => x instanceof Model.Ref,
  errorCode: (e) => (e instanceof Model.SessionError ? e.code : undefined),
};
