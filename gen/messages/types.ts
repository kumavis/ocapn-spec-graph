// Typed CapTP operations and descriptors (the contract's type declarations).
import type { SyrupList } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';

// ---------- Descriptors ----------
// Every integer below is a safe integer `number` (MSG-TYPE-2).

export interface DescImportObject { readonly type: 'desc:import-object'; readonly position: number; }
export interface DescImportPromise { readonly type: 'desc:import-promise'; readonly position: number; }
export interface DescExport { readonly type: 'desc:export'; readonly position: number; }
export interface DescAnswer { readonly type: 'desc:answer'; readonly position: number; }

export interface DescHandoffGive {
  readonly type: 'desc:handoff-give';
  readonly receiverKey: Uint8Array;
  readonly exporterLocation: PeerLocator;
  readonly session: Uint8Array;
  readonly gifterSide: Uint8Array;
  readonly giftId: Uint8Array;
}

export interface DescHandoffReceive {
  readonly type: 'desc:handoff-receive';
  readonly receivingSession: Uint8Array;
  readonly receivingSide: Uint8Array;
  readonly handoffCount: number;
  readonly signedGive: DescSigEnvelope<DescHandoffGive>;
}

export type Signable = DescHandoffGive | DescHandoffReceive;

export interface DescSigEnvelope<T extends Signable = Signable> {
  readonly type: 'desc:sig-envelope';
  readonly signed: T;
  readonly signature: Uint8Array;
}

export type TargetDesc = DescExport | DescAnswer;
export type ImportDesc = DescImportObject | DescImportPromise;
export type Descriptor =
  | DescImportObject | DescImportPromise | DescExport | DescAnswer
  | DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

// ---------- Operations ----------

export interface OpStartSession {
  readonly type: 'op:start-session';
  readonly captpVersion: '1.0';
  readonly cryptoVersion: 'Ed25519_SHA256' | 'Ed25519';
  readonly sessionPubkey: Uint8Array;
  readonly acceptableLocation: PeerLocator;
  readonly acceptableLocationSig: Uint8Array;
}
export interface OpDeliverOnly {
  readonly type: 'op:deliver-only';
  readonly to: TargetDesc;
  readonly args: SyrupList;
}
export interface OpDeliver {
  readonly type: 'op:deliver';
  readonly to: TargetDesc;
  readonly args: SyrupList;
  readonly answerPos: number | false;
  readonly resolveMe: ImportDesc;
  readonly listenMode: 1 | 3;
}
export interface OpAbort { readonly type: 'op:abort'; readonly reason: string; }
export interface OpListen {
  readonly type: 'op:listen';
  readonly to: TargetDesc;
  readonly resolver: ImportDesc;
  readonly listenMode: 1 | 2 | 3;
}
export interface OpGcExports {
  readonly type: 'op:gc-exports';
  readonly exportPositions: readonly number[];
  readonly wireDeltas: readonly number[];
}
export interface OpGcAnswers { readonly type: 'op:gc-answers'; readonly answerPositions: readonly number[]; }

export type Op =
  | OpStartSession | OpDeliverOnly | OpDeliver | OpAbort
  | OpListen | OpGcExports | OpGcAnswers;
