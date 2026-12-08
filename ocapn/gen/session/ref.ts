// The Ref class and the engine's internal record behind each Ref.

import type { RefType, Value, ValueList, Handler, Settlement } from './types.ts';
import type { SessionImpl } from './session.ts';

/** A message being routed: a frozen ValueList, an optional answer promise and,
 *  for a message received from a peer, the session it was received on. */
export interface Msg {
  readonly args: ValueList;
  readonly answer: RefData | null;
  readonly recv: SessionImpl | null;
}

/** A listener on a promise-kind Ref: a peer resolver (import entry of a session) or a settlement callback. */
export type Listener =
  | { readonly kind: 'peer'; readonly session: SessionImpl; readonly entry: ImportEntry }
  | { readonly kind: 'cb'; readonly cb: (settlement: Settlement) => void };

/** One import entry of a session (SES-IMP-1). */
export interface ImportEntry {
  readonly pos: number;
  readonly kind: 'import-object' | 'import-promise';
  readonly ref: RefData;
  wire: number;
  held: boolean;
  obligations: number;
  removed: boolean;
}

export const PENDING = 0;
export const FULFILLED = 1;
export const BROKEN = 2;

/** The engine's state of one Ref. Fields not meaningful for a type keep their defaults. */
export class RefData {
  readonly ref: Ref;
  readonly vat: object;
  readonly type: RefType;
  readonly seq: number;
  /** Its session, for import Refs and questions. */
  readonly session: SessionImpl | null;
  /** Handler of an 'object' (null for a bootstrap object). */
  handler: Handler | null = null;
  /** The session whose bootstrap object this is. */
  bootstrapOf: SessionImpl | null = null;
  /** For a resolver: the promise-kind Ref it resolves. */
  resolves: RefData | null = null;
  /** Promise-kind state (SES-PRM-1). */
  pstate: 0 | 1 | 2 = PENDING;
  value: Value = false;
  /** Compressed End pointer: set when fulfilled with a Ref (SES-PRM-4, SES-NQ-1). */
  fwd: RefData | null = null;
  /** Messages queued on a pending 'promise'. */
  queue: Msg[] | null = null;
  /** Listeners and callbacks in registration order. */
  listeners: Listener[] | null = null;
  /** Marked released by the application (SES-REL-1, SES-REL-2). */
  appReleased = false;
  /** For an import Ref: its entry. */
  entry: ImportEntry | null = null;
  /** For a question: its answer position and whether it is live. */
  answerPos = -1;
  answerLive = false;
  /** For an import-promise: whether the vat has listened on it (SES-SET-1). */
  listened = false;

  constructor(vat: object, type: RefType, seq: number, session: SessionImpl | null) {
    this.vat = vat;
    this.type = type;
    this.seq = seq;
    this.session = session;
    this.ref = newRef(type, this);
  }
}

let newRef: (type: RefType, data: RefData) => Ref;
let dataOf: (ref: Ref) => RefData;

/** A reference. Created only by a Vat or its Sessions; belongs to that Vat (SES-API-4). */
export class Ref {
  readonly type: RefType;
  readonly #data: RefData;
  private constructor(type: RefType, data: RefData) {
    this.type = type;
    this.#data = data;
    Object.freeze(this);
  }
  static {
    newRef = (type, data) => new Ref(type, data);
    dataOf = (ref) => ref.#data;
  }
}

export function refData(ref: Ref): RefData {
  return dataOf(ref);
}
