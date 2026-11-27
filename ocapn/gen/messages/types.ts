// Typed operations and descriptors (MSG-REC-1, MSG-TYPE-1, MSG-TYPE-2).
import type { SyrupList } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';

// req: MSG-CONST-1
export const MAX_POSITION = 9007199254740991;
// req: MSG-CONST-1
export const MAX_GIFT_ID_LENGTH = 1024;
// req: MSG-CONST-1
export const CAPTP_VERSION = '1.0';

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

export interface OpStartSession {
  readonly type: 'op:start-session';
  readonly captpVersion: string;
  readonly sessionPubkey: Uint8Array;
  readonly acceptableLocation: PeerLocator;
  readonly acceptableLocationSig: Uint8Array;
}
export interface OpDeliver {
  readonly type: 'op:deliver';
  readonly to: TargetDesc;
  readonly args: SyrupList;
  readonly answerPos: number | false;
  readonly resolveMe: ImportDesc | false;
}
export interface OpAbort { readonly type: 'op:abort'; readonly reason: string; }
export interface OpListen {
  readonly type: 'op:listen';
  readonly to: TargetDesc;
  readonly resolver: ImportDesc;
  readonly wantsPartial: boolean;
}
export interface OpGet {
  readonly type: 'op:get';
  readonly receiver: TargetDesc;
  readonly fieldName: string;
  readonly newAnswerPos: number;
}
export interface OpIndex {
  readonly type: 'op:index';
  readonly receiver: TargetDesc;
  readonly index: number;
  readonly newAnswerPos: number;
}
export interface OpUntag {
  readonly type: 'op:untag';
  readonly receiver: TargetDesc;
  readonly tag: string;
  readonly newAnswerPos: number;
}
export interface OpGcExports {
  readonly type: 'op:gc-exports';
  readonly exportPositions: readonly number[];
  readonly wireDeltas: readonly number[];
}
export interface OpGcAnswers { readonly type: 'op:gc-answers'; readonly answerPositions: readonly number[]; }

export type Op =
  | OpStartSession | OpDeliver | OpAbort | OpListen
  | OpGet | OpIndex | OpUntag | OpGcExports | OpGcAnswers;

export interface TraversalOptions {
  readonly maxDepth?: number;
}

export interface FrameDecoderOptions {
  readonly maxFrameBytes?: number;
  readonly maxDepth?: number;
  readonly maxIntegerDigits?: number;
}

export interface FrameDecoder {
  push(chunk: Uint8Array): void;
  readonly pending: number;
}
