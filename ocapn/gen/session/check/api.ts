// The unit's contract as generic structural types, so that the same drivers
// run the unit under test (`../index.ts`) and the reference model
// (`./model.ts`). `R` is the Ref class of an engine, `S` its Session type.
import type { PeerLocator } from '../../locators/index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import type { Op, DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../../messages/index.ts';

export type HandoffDescG = DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

export type ValueG<R> =
  | boolean | bigint | number | string | symbol | Uint8Array
  | readonly ValueG<R>[]
  | { readonly kind: 'struct'; readonly entries: readonly (readonly [key: ValueG<R>, value: ValueG<R>])[] }
  | { readonly kind: 'record'; readonly label: ValueG<R>; readonly fields: readonly ValueG<R>[] }
  | R
  | HandoffDescG;

export type SettlementG<R> =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: ValueG<R> }
  | { readonly state: 'broken'; readonly reason: ValueG<R> };

export interface RefShape { readonly type: string }

export interface SessionOptionsG<R> {
  readonly keyPair: KeyPair;
  readonly location: PeerLocator;
  readonly output: (op: Op) => void;
  readonly expectedPeer?: PeerLocator;
  readonly fetch?: (swissNum: Uint8Array) => R | undefined;
  readonly bootstrapMethods?: (args: readonly ValueG<R>[]) => ValueG<R>;
  readonly onEstablished?: () => void;
  readonly onEnd?: (reason: string) => void;
  readonly flush?: boolean;
}

export interface SessionG<R> {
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

export interface VatOptionsG<R, S> {
  readonly enqueue: (turn: () => void) => void;
  readonly exportHook?: (ref: R, from: S, to: S) => HandoffDescG | undefined;
  readonly importHook?: (desc: HandoffDescG, session: S) => ValueG<R> | undefined;
}

export interface VatG<R, S> {
  readonly sessions: readonly S[];
  openSession(options: SessionOptionsG<R>): S;
  makeObject(handler: (args: readonly ValueG<R>[]) => ValueG<R>): R;
  makePromise(): { readonly promise: R; readonly resolver: R };
  resolve(resolver: R, value: ValueG<R>): void;
  breakPromise(resolver: R, reason: ValueG<R>): void;
  send(target: R, args: readonly ValueG<R>[], options?: { readonly answer?: boolean }): R | undefined;
  whenSettled(ref: R, callback: (settlement: SettlementG<R>) => void): void;
  settlement(ref: R): SettlementG<R>;
  release(ref: R): void;
}

/** What a driver needs of an engine module. Both `../index.ts` and `./model.ts` satisfy it. */
export interface EngineG<R extends RefShape, S extends SessionG<R>> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  readonly Ref: Function & { readonly prototype: R };
  // eslint-disable-next-line @typescript-eslint/no-unsafe-function-type
  readonly SessionError: Function & { readonly prototype: Error & { readonly code: string } };
  readonly MAX_VALUE_DEPTH: number;
  createVat(options: VatOptionsG<R, S>): VatG<R, S>;
}
