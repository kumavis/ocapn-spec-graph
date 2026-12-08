// The session unit: a CapTP engine for one vat and its sessions.
import { VatCore } from './vat.ts';
import type { Vat, VatOptions } from './types.ts';

export type {
  HandoffDesc, Value, ValueList, ValueStruct, ValueRecord, RefType, Settlement, SessionErrorCode,
  Handler, Turn, ExportHook, ImportHook, VatOptions, SessionOptions, SendOptions, SessionState,
  Session, Vat,
} from './types.ts';
export { Ref } from './ref.ts';
export { SessionError } from './errors.ts';
export { MAX_VALUE_DEPTH } from './value.ts';

// req: SES-API-1
export function createVat(options: VatOptions): Vat {
  return new VatCore(options).facade;
}

// req-none: SES-LSN-2 — `wantsPartial` is read nowhere, so it has no effect
// req-none: SES-NQ-3 — names the scaling tests the checks must contain; no code of its own
