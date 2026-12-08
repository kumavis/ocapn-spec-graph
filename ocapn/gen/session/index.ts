// The CapTP session engine: one vat and its sessions (spec/nodes/session.md).

import type { Vat, VatOptions } from './types.ts';
import { VatImpl } from './vat.ts';

export type {
  HandoffDesc, Value, ValueList, ValueStruct, ValueRecord, RefType, Settlement, SessionErrorCode,
  Handler, Turn, ExportHook, ImportHook, VatOptions, SessionOptions, SendOptions, SessionState, Session, Vat,
} from './types.ts';
export { MAX_VALUE_DEPTH, SessionError } from './types.ts';
export { Ref } from './ref.ts';

// req-none: SES-HOOK-3 — a limit on what the embedder may call inside a hook; the engine's walks and emissions are re-entrant, so a hook's send takes effect at once with no code of its own
// req-none: SES-NQ-3 — names the scaling tests the checks run; the bounds they measure are cited at SES-NQ-1 and SES-NQ-2

// req: SES-API-1
export function createVat(options: VatOptions): Vat {
  return new VatImpl(options);
}
