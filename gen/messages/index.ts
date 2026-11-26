// CapTP messages: the wire codec for operations, descriptors and stream frames.
// Exports exactly the contract of spec/nodes/messages.md.

export { MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION } from './types.ts';
export type {
  DescImportObject, DescImportPromise, DescExport, DescAnswer,
  DescHandoffGive, DescHandoffReceive, Signable, DescSigEnvelope,
  TargetDesc, ImportDesc, Descriptor,
  OpStartSession, OpDeliver, OpAbort, OpListen, OpGet, OpIndex, OpUntag, OpGcExports, OpGcAnswers, Op,
  TraversalOptions, FrameDecoderOptions, FrameDecoder,
} from './types.ts';
export { MessageError } from './errors.ts';
export type { MessageErrorCode } from './errors.ts';
export { opToSyrup, opFromSyrup, descToSyrup, descFromSyrup, encodeOp, decodeOp } from './codec.ts';
export { collectDescriptors, mapDescriptors } from './walk.ts';
export { myLocationRecord, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope } from './sign.ts';
export { frame, createFrameDecoder } from './frame.ts';

// req-none: MSG-BYTES-3 — a consequence of encode/decode counting depth alike; the codec adds no limits of its own.
// req-none: MSG-RT-1 — follows from the exact decode checks and the canonical rebuild in opToSyrup/descToSyrup.
// req-none: MSG-RT-2 — follows from the typed checks and the normal-form decode; no separate code.
// req-none: MSG-FRAME-10 — follows from the decoder scanning every accepted byte in order, whatever the chunking.
// req-none: MSG-RES-1 — names the scaling tests; the linear algorithms are marked MSG-FRAME-7 and MSG-WALK-6.
