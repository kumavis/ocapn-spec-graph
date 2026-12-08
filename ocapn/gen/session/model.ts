// Values, references and the engine's per-reference state.

import type { DescSigEnvelope, DescHandoffGive, DescHandoffReceive } from '../messages/index.ts';
import type { VatImpl } from './vat.ts';
import type { SessionImpl } from './session.ts';
import { LinkedQ } from './lists.ts';

// ---------- Values ----------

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

export const MAX_VALUE_DEPTH = 1000 as const;

export type RefType = 'object' | 'promise' | 'resolver' | 'import-object' | 'import-promise' | 'question';

export type Settlement =
  | { readonly state: 'pending' }
  | { readonly state: 'fulfilled'; readonly value: Value }
  | { readonly state: 'broken'; readonly reason: Value };

export type Handler = (args: ValueList) => Value;

// ---------- References ----------

let makeRef: (type: RefType, st: RefSt) => Ref = () => {
  throw new Error('uninitialised');
};
let stateOfRef: (ref: Ref) => RefSt = () => {
  throw new Error('uninitialised');
};

// req: SES-API-4
export class Ref {
  readonly type: RefType;
  readonly #st: RefSt;
  private constructor(type: RefType, st: RefSt) {
    this.type = type;
    this.#st = st;
    Object.freeze(this);
  }
  static {
    makeRef = (type, st) => new Ref(type, st);
    stateOfRef = (ref) => ref.#st;
  }
}

/** The engine state behind a Ref. */
export function st(ref: Ref): RefSt {
  return stateOfRef(ref);
}

export const PENDING = 0;
export const FULFILLED = 1;
export const BROKEN = 2;

/** A message on its way to a reference (SES-RTE-1). */
export interface Msg {
  readonly args: ValueList;
  readonly answer: RefSt | undefined;
  /** The session it was received on; undefined when the application sent it (SES-TURN-2). */
  readonly from: SessionImpl | undefined;
  /** For a flush response (SES-FL-5): the Holder's new resolver entry. */
  readonly flushResp: ImportEntry | undefined;
}

/** A peer listener or a settlement callback registered on a pending promise. */
export type Waiter =
  | { readonly kind: 'peer'; readonly session: SessionImpl; readonly entry: ImportEntry }
  | { readonly kind: 'cb'; readonly cb: (s: Settlement) => void };

/** An outstanding or answered flush this vat sent (SES-FL-1). */
export interface FlushRec {
  readonly session: SessionImpl;
  readonly target: RefSt;
  outstanding: boolean;
}

export type ImportKind = 'import-object' | 'import-promise';

/** An import entry of a session (SES-IMP-1). */
export class ImportEntry {
  readonly pos: number;
  readonly kind: ImportKind;
  readonly ref: RefSt;
  wire = 0;
  held = false;
  obligations = 0;
  removed = false;
  constructor(pos: number, kind: ImportKind, ref: RefSt) {
    this.pos = pos;
    this.kind = kind;
    this.ref = ref;
  }
}

export class RefSt {
  readonly vat: VatImpl;
  readonly type: RefType;
  readonly ref: Ref;
  // object
  handler: Handler | undefined = undefined;
  /** The session whose bootstrap object this is. */
  bootOf: SessionImpl | undefined = undefined;
  // promise kinds
  state = PENDING;
  value: Value = false;
  /** When fulfilled with a Ref: a Ref on the way to End (path-compressed, SES-NQ-1). */
  link: RefSt | undefined = undefined;
  queue: LinkedQ<Msg> | undefined = undefined;
  waiters: LinkedQ<Waiter> | undefined = undefined;
  // resolver
  resolves: RefSt | undefined = undefined;
  conf: FlushRec | undefined = undefined;
  // imports and questions
  session: SessionImpl | undefined = undefined;
  entry: ImportEntry | undefined = undefined;
  released = false;
  listened = false;
  pos = -1;
  answerLive = false;

  constructor(vat: VatImpl, type: RefType) {
    this.vat = vat;
    this.type = type;
    if (type === 'promise' || type === 'question' || type === 'import-promise') {
      this.waiters = new LinkedQ<Waiter>();
      if (type === 'promise') this.queue = new LinkedQ<Msg>();
    }
    this.ref = makeRef(type, this);
  }
}

export function isPromiseKind(s: RefSt): boolean {
  return s.type === 'promise' || s.type === 'question' || s.type === 'import-promise';
}

/** End(r) (SES-PRM-4), with path compression so a chain is not walked again on every use (SES-NQ-1). */
// req: SES-PRM-4, SES-NQ-1, SES-NQ-2
export function end(s: RefSt): RefSt {
  let root = s;
  while (root.link !== undefined) root = root.link;
  let x = s;
  while (x.link !== undefined && x.link !== root) {
    const next: RefSt = x.link;
    x.link = root;
    x = next;
  }
  return root;
}

/** A remote target (SES-RTE-1): an import-object Ref, or a pending question or import-promise. */
export function isRemoteTarget(e: RefSt): boolean {
  if (e.type === 'import-object') return true;
  return (e.type === 'question' || e.type === 'import-promise') && e.state === PENDING;
}

/** Live (SES-EXP-3). */
// req: SES-EXP-3
export function isLive(e: RefSt): boolean {
  if (e.type === 'import-object' || e.type === 'import-promise') return e.entry !== undefined;
  if (e.type === 'question') return e.answerLive;
  return true;
}

export function isLocal(e: RefSt): boolean {
  return e.type === 'object' || e.type === 'promise' || e.type === 'resolver';
}
