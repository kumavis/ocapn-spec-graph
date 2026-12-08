/** CapTP session engine: the unit's contract. */

export type { HandoffDesc, Value, ValueList, ValueStruct, ValueRecord, Handler } from './values.ts';
export { MAX_VALUE_DEPTH } from './values.ts';
export type { RefType, Settlement } from './ref.ts';
export { Ref } from './ref.ts';
export type { SessionErrorCode } from './errors.ts';
export { SessionError } from './errors.ts';
export type { Turn, SessionOptions, SendOptions, SessionState, Session } from './engine.ts';
export { createSession } from './engine.ts';

// req-none: SES-NQ-3 — it states what the unit's scaling tests cover; the code it measures is cited under SES-NQ-1 and SES-NQ-2
