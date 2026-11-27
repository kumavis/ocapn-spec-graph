// CapTP messages: the wire codec for operations, descriptors and stream frames.
// Exactly the node's contract (spec/nodes/messages.md).

// req: MSG-CONST-1
export { MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION } from './fields.ts';

export type {
  DescImportObject, DescImportPromise, DescExport, DescAnswer, DescHandoffGive, DescHandoffReceive,
  Signable, DescSigEnvelope, TargetDesc, ImportDesc, Descriptor,
} from './desc.ts';
export { descToSyrup, descFromSyrup } from './desc.ts';

export type {
  OpStartSession, OpDeliver, OpAbort, OpListen, OpGet, OpIndex, OpUntag, OpGcExports, OpGcAnswers,
  OpFlush, Op,
} from './ops.ts';
export { opToSyrup, opFromSyrup } from './ops.ts';

export type { MessageErrorCode } from './errors.ts';
export { MessageError } from './errors.ts';

export { encodeOp, decodeOp, frame, createFrameDecoder } from './frame.ts';
export type { FrameDecoderOptions, FrameDecoder } from './frame.ts';

export type { TraversalOptions } from './walk.ts';
export { collectDescriptors, mapDescriptors } from './walk.ts';

export { myLocationRecord, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope } from './sign.ts';

// req-none: MSG-DEC-3 — no lenient path exists: every row checks exact arity and kinds (ops.ts, desc.ts); gc lists keep duplicates as decoded
// req-none: MSG-ENC-3 — a consequence of the encoder and decoder applying the same kinds (fields.ts); builders return opFromSyrup/descFromSyrup of what they built (sign.ts)
// req-none: MSG-BYTES-3 — follows from syrup's own depth and digit counting; this unit adds no limit of its own
// req-none: MSG-RT-1 — follows from opToSyrup emitting the decoded fields unchanged and syrup's canonical encoding
// req-none: MSG-RT-2 — follows from the normal form built by decoding (MSG-ENC-3)
// req-none: MSG-FRAME-10 — split independence follows from the byte-at-a-time header and payload state machine (frame.ts)
// req-none: MSG-RES-1 — a statement about the scaling tests; the bounds are met by walk.ts and frame.ts
