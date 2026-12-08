// The CapTP session engine: one vat and its sessions (node `session`).

export type {
  HandoffDesc, Value, ValueList, ValueStruct, ValueRecord, RefType, Settlement, Handler,
} from './model.ts';
export { MAX_VALUE_DEPTH, Ref } from './model.ts';
export type { SessionErrorCode } from './errors.ts';
export { SessionError } from './errors.ts';
export type {
  Turn, ExportHook, ImportHook, VatOptions, SessionOptions, SendOptions, SessionState, Session, Vat,
} from './api.ts';
export { createVat } from './vat.ts';

// req-none: SES-NQ-3 — it states what the unit's scaling checks cover; the code it measures cites SES-NQ-1 and SES-NQ-2
