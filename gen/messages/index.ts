// CapTP messages: the wire codec for operations, descriptors and stream frames.
// Exports exactly the names of the node's contract.

export { MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION, CRYPTO_VERSION } from './codec.ts';
export type {
  DescImportObject, DescImportPromise, DescExport, DescAnswer,
  DescHandoffGive, DescHandoffReceive, Signable, DescSigEnvelope,
  TargetDesc, ImportDesc, Descriptor,
  OpStartSession, OpDeliverOnly, OpDeliver, OpAbort, OpListen, OpGcExports, OpGcAnswers, Op,
} from './types.ts';
export type { MessageErrorCode } from './errors.ts';
export { MessageError } from './errors.ts';
export { opToSyrup, opFromSyrup, descToSyrup, descFromSyrup } from './codec.ts';
export { encodeOp, decodeOp } from './bytes.ts';
export type { TraversalOptions, FrameDecoderOptions } from './options.ts';
export { collectDescriptors, mapDescriptors } from './walk.ts';
export { myLocationRecord, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope } from './sign.ts';
export type { FrameDecoder } from './frame.ts';
export { frame, createFrameDecoder } from './frame.ts';

// req-none: MSG-RT-1 — a consequence of exact field checks (MSG-DEC-*) and re-emitting the same wire values (MSG-ENC-2); no code of its own.
// req-none: MSG-RT-2 — a consequence of MSG-ENC-1/MSG-DEC-1 mirroring each other; no code of its own.
// req-none: MSG-RES-1 — a statement about which scaling checks exist; met by the linear algorithms in codec.ts, walk.ts and frame.ts.
