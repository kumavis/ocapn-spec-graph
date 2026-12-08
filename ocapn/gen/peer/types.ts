// The transport and peer interfaces of the contract.
import type { PeerLocator, SturdyRef } from '../locators/index.ts';
import type { RandomSource } from '../crypto/index.ts';
import type { Op } from '../messages/index.ts';
import type { Vat, Ref, Session, Turn } from '../session/index.ts';

/** This peer's end of one connection, given by the transport. */
export interface Link {
  /** Sends one operation to the other end (PEER-CONN-2). */
  send(op: Op): void;
  /** Closes the connection (PEER-CONN-5). */
  close(): void;
}

/** One connection as this peer sees it; the transport reports the connection's events here. */
export interface Connection {
  /** The session opened on this connection, once there is one (PEER-CONN-3). */
  readonly session: Session | undefined;
  /** A dialled connection is up (PEER-DIAL-2). */
  opened(link: Link): void;
  /** A dialled connection could not be made; or, once this unit has closed its link, the transport gives up on the dial (PEER-DIAL-4). */
  failed(reason: string): void;
  /** One operation received, as the messages decoders return it (PEER-CONN-4). */
  receive(op: Op): void;
  /** The next operation could not be decoded (PEER-CONN-4). */
  receiveInvalid(error: unknown): void;
  /** The connection ended other than by this peer's `close` (PEER-CONN-4). */
  closed(): void;
}

export interface PeerOptions {
  /** This peer's location: the acceptable location of every session it opens. */
  readonly location: PeerLocator;
  /** The only source of randomness this unit uses (PEER-KEY-2). */
  readonly random: RandomSource;
  /** Receives every turn of the vat and of this unit, in the order they are created (PEER-TURN-1). */
  readonly enqueue: (turn: Turn) => void;
  /** Asks the transport to connect to `peer`; it reports the outcome on `connection` (PEER-DIAL-1). */
  readonly dial: (peer: PeerLocator, connection: Connection) => void;
  /** true: every session this peer opens is opened with the session contract's `flush: true` (PEER-CONN-6). */
  readonly flush?: boolean;
  /** Passed to `createVat` as its `maxValueDepth` (PEER-API-1). */
  readonly maxValueDepth?: number;
}

export interface Peer {
  /** The vat this peer created (PEER-API-1). */
  readonly vat: Vat;
  /** `options.location`. */
  readonly location: PeerLocator;
  /** An inbound connection is up (PEER-CONN-1). */
  accept(link: Link): Connection;
  /** Serves `ref` under `swissNum`; `undefined` removes the entry (PEER-REF-1). */
  register(swissNum: Uint8Array, ref: Ref | undefined): void;
  /** A promise for the object `sturdyRef` names (PEER-REF-2, PEER-REF-3). */
  enliven(sturdyRef: SturdyRef): Ref;
  /** Ends every session and every pending dial, and refuses connections from then on (PEER-CLOSE-1). */
  close(reason: string): void;
}
