// The record codec: typed operations/descriptors <-> Syrup records (MSG-REC-*, MSG-DEC-*, MSG-ENC-*).
import {
  record, symbol, isList, isRecord, encode, decode, SyrupError,
} from '../syrup/index.ts';
import type {
  SyrupValue, SyrupList, SyrupRecord, DecodeOptions, EncodeOptions,
} from '../syrup/index.ts';
import { peerFromSyrup, peerToSyrup, LocatorError } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import {
  publicKeyFromSyrup, publicKeyToSyrup, signatureFromSyrup, signatureToSyrup, CryptoError,
} from '../crypto/index.ts';
import { MessageError } from './errors.ts';
import type { MessageErrorCode } from './errors.ts';
import { MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION } from './types.ts';
import type {
  Op, Descriptor, TargetDesc, ImportDesc, Signable,
  DescHandoffGive, DescHandoffReceive, DescSigEnvelope,
} from './types.ts';

const MAX_POSITION_BIG = BigInt(MAX_POSITION);

function fail(code: MessageErrorCode, message: string): never {
  throw new MessageError(code, message);
}

/** The name of a registered-symbol label, else undefined (MSG-REC-1: compared by Symbol.keyFor). */
// req: MSG-REC-1
export function labelName(label: SyrupValue): string | undefined {
  return typeof label === 'symbol' ? Symbol.keyFor(label) : undefined;
}

// req: MSG-WALK-2
export const DESC_LABELS: ReadonlySet<string> = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
]);

// ===================================================================
// Decode side: field kinds (MSG-REC-2, decode column)
// ===================================================================

// req: MSG-DEC-1
function arity(rec: SyrupRecord, n: number, name: string): void {
  // req: MSG-DEC-3
  if (rec.fields.length !== n) fail('WRONG_ARITY', `${name} takes ${n} fields, got ${rec.fields.length}`);
}

// req: MSG-REC-2
function decVersion(v: SyrupValue): string {
  if (typeof v !== 'string') fail('BAD_FIELD_TYPE', 'captp-version must be a String');
  if (v !== CAPTP_VERSION) fail('UNSUPPORTED_VERSION', 'unsupported captp-version');
  return v;
}

// req: MSG-REC-2
function decText(v: SyrupValue): string {
  if (typeof v !== 'string') fail('BAD_FIELD_TYPE', 'expected a String');
  return v;
}

// req: MSG-REC-2
function decBool(v: SyrupValue): boolean {
  if (typeof v !== 'boolean') fail('BAD_FIELD_TYPE', 'expected a Boolean');
  return v;
}

// req: MSG-REC-2
function decBytes(v: SyrupValue, lo: number, hi: number): Uint8Array {
  if (!(v instanceof Uint8Array)) fail('BAD_FIELD_TYPE', 'expected a ByteArray');
  if (v.byteLength < lo || v.byteLength > hi) fail('BAD_LENGTH', 'ByteArray of the wrong length');
  // req: MSG-TYPE-1
  return new Uint8Array(v);
}

// req: MSG-REC-2
function decPubkey(v: SyrupValue): Uint8Array {
  try {
    return publicKeyFromSyrup(v);
  } catch (e) {
    if (e instanceof CryptoError) throw new MessageError('BAD_CRYPTO', 'malformed public key', e);
    throw e;
  }
}

// req: MSG-REC-2
function decSig(v: SyrupValue): Uint8Array {
  try {
    return signatureFromSyrup(v);
  } catch (e) {
    if (e instanceof CryptoError) throw new MessageError('BAD_CRYPTO', 'malformed signature', e);
    throw e;
  }
}

// req: MSG-REC-2
function decPeer(v: SyrupValue): PeerLocator {
  try {
    return peerFromSyrup(v);
  } catch (e) {
    if (e instanceof LocatorError) throw new MessageError('BAD_LOCATOR', 'bad peer locator', e);
    throw e;
  }
}

// req: MSG-TYPE-2
function decInt(v: SyrupValue, min: 0 | 1): number {
  if (typeof v !== 'bigint') fail('BAD_FIELD_TYPE', 'expected an Integer');
  if (v < BigInt(min) || v > MAX_POSITION_BIG) fail('OUT_OF_RANGE', 'integer out of range');
  return Number(v);
}

// req: MSG-REC-2
function decPosOrFalse(v: SyrupValue): number | false {
  if (v === false) return false;
  return decInt(v, 0);
}

// req: MSG-REC-2
function decIntList(v: SyrupValue, min: 0 | 1): readonly number[] {
  if (!isList(v)) fail('BAD_FIELD_TYPE', 'expected a List');
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) out.push(decInt(v[i]!, min));
  // req: MSG-TYPE-1
  return Object.freeze(out);
}

// req: MSG-REC-2
function decArgs(v: SyrupValue): SyrupList {
  if (!isList(v)) fail('BAD_FIELD_TYPE', 'args must be a List');
  // req: MSG-TYPE-1
  return v; // the very list, not copied, not examined
}

/** desc(D) header check: a record whose label names a member of `allowed`. Returns the name. */
// req: MSG-REC-2
function descHead(v: SyrupValue, allowed: ReadonlySet<string>): { rec: SyrupRecord; name: string } {
  if (!isRecord(v)) fail('BAD_FIELD_TYPE', 'expected a descriptor record');
  const name = labelName(v.label);
  if (name === undefined || !allowed.has(name)) fail('BAD_FIELD_TYPE', 'descriptor of the wrong kind');
  return { rec: v, name };
}

const TARGETS: ReadonlySet<string> = new Set(['desc:export', 'desc:answer']);
const IMPORTS: ReadonlySet<string> = new Set(['desc:import-object', 'desc:import-promise']);
const SIGNABLE_ANY: ReadonlySet<string> = new Set(['desc:handoff-give', 'desc:handoff-receive']);
const SIGNABLE_GIVE: ReadonlySet<string> = new Set(['desc:handoff-give']);
const ENVELOPE: ReadonlySet<string> = new Set(['desc:sig-envelope']);

function decPositionRow<N extends string>(type: N, rec: SyrupRecord): { readonly type: N; readonly position: number } {
  arity(rec, 1, type);
  return Object.freeze({ type, position: decInt(rec.fields[0]!, 0) });
}

function decTarget(v: SyrupValue): TargetDesc {
  const { rec, name } = descHead(v, TARGETS);
  return name === 'desc:export' ? decPositionRow('desc:export', rec) : decPositionRow('desc:answer', rec);
}

function decImport(v: SyrupValue): ImportDesc {
  const { rec, name } = descHead(v, IMPORTS);
  return name === 'desc:import-object'
    ? decPositionRow('desc:import-object', rec)
    : decPositionRow('desc:import-promise', rec);
}

// req: MSG-REC-1
function decGiveRow(rec: SyrupRecord): DescHandoffGive {
  arity(rec, 5, 'desc:handoff-give');
  const f = rec.fields;
  const receiverKey = decPubkey(f[0]!);
  const exporterLocation = decPeer(f[1]!);
  const session = decBytes(f[2]!, 32, 32);
  const gifterSide = decBytes(f[3]!, 32, 32);
  const giftId = decBytes(f[4]!, 0, MAX_GIFT_ID_LENGTH);
  return Object.freeze({
    type: 'desc:handoff-give', receiverKey, exporterLocation, session, gifterSide, giftId,
  });
}

// req: MSG-REC-1
function decReceiveRow(rec: SyrupRecord): DescHandoffReceive {
  arity(rec, 4, 'desc:handoff-receive');
  const f = rec.fields;
  const receivingSession = decBytes(f[0]!, 32, 32);
  const receivingSide = decBytes(f[1]!, 32, 32);
  const handoffCount = decInt(f[2]!, 0);
  const env = descHead(f[3]!, ENVELOPE);
  // The envelope inside a receive may only sign a give (A = {handoff-give}).
  const signedGive = decEnvelopeRow(env.rec, (s) => decGiveRow(descHead(s, SIGNABLE_GIVE).rec));
  return Object.freeze({
    type: 'desc:handoff-receive', receivingSession, receivingSide, handoffCount, signedGive,
  });
}

// req: MSG-REC-1
function decEnvelopeRow<T extends Signable>(rec: SyrupRecord, decSigned: (v: SyrupValue) => T): DescSigEnvelope<T> {
  arity(rec, 2, 'desc:sig-envelope');
  const signed = decSigned(rec.fields[0]!);
  const signature = decSig(rec.fields[1]!);
  return Object.freeze({ type: 'desc:sig-envelope', signed, signature });
}

function decSignedAny(v: SyrupValue): Signable {
  const { rec, name } = descHead(v, SIGNABLE_ANY);
  return name === 'desc:handoff-give' ? decGiveRow(rec) : decReceiveRow(rec);
}

// ===================================================================
// opFromSyrup / descFromSyrup (MSG-DEC-1, MSG-DEC-2)
// ===================================================================

// req: MSG-DEC-1
export function opFromSyrup(v: SyrupValue): Op {
  if (!isRecord(v)) fail('NOT_RECORD', 'an operation must be a record');
  const name = labelName(v.label);
  const f = v.fields;
  switch (name) {
    case 'op:start-session': {
      arity(v, 4, name);
      const captpVersion = decVersion(f[0]!);
      const sessionPubkey = decPubkey(f[1]!);
      const acceptableLocation = decPeer(f[2]!);
      const acceptableLocationSig = decSig(f[3]!);
      return Object.freeze({
        type: name, captpVersion, sessionPubkey, acceptableLocation, acceptableLocationSig,
      });
    }
    case 'op:deliver': {
      arity(v, 4, name);
      const to = decTarget(f[0]!);
      const args = decArgs(f[1]!);
      const answerPos = decPosOrFalse(f[2]!);
      const r = f[3]!;
      const resolveMe = r === false ? false : decImport(r);
      return Object.freeze({ type: name, to, args, answerPos, resolveMe });
    }
    case 'op:abort': {
      arity(v, 1, name);
      // req: MSG-REC-1
      return Object.freeze({ type: name, reason: decText(f[0]!) });
    }
    case 'op:listen': {
      // req: MSG-DEC-1 — the two-field draft form is accepted as if `f` followed.
      if (f.length !== 2 && f.length !== 3) fail('WRONG_ARITY', 'op:listen takes 3 fields (or 2)');
      const to = decTarget(f[0]!);
      const resolver = decImport(f[1]!);
      const wantsPartial = f.length === 2 ? false : decBool(f[2]!);
      return Object.freeze({ type: name, to, resolver, wantsPartial });
    }
    case 'op:get': {
      arity(v, 3, name);
      const receiver = decTarget(f[0]!);
      const fieldName = decText(f[1]!);
      const newAnswerPos = decInt(f[2]!, 1);
      return Object.freeze({ type: name, receiver, fieldName, newAnswerPos });
    }
    case 'op:index': {
      arity(v, 3, name);
      const receiver = decTarget(f[0]!);
      const index = decInt(f[1]!, 0);
      const newAnswerPos = decInt(f[2]!, 1);
      return Object.freeze({ type: name, receiver, index, newAnswerPos });
    }
    case 'op:untag': {
      arity(v, 3, name);
      const receiver = decTarget(f[0]!);
      const tag = decText(f[1]!);
      const newAnswerPos = decInt(f[2]!, 1);
      return Object.freeze({ type: name, receiver, tag, newAnswerPos });
    }
    case 'op:gc-exports': {
      arity(v, 2, name);
      const exportPositions = decIntList(f[0]!, 0);
      const wireDeltas = decIntList(f[1]!, 1);
      if (exportPositions.length !== wireDeltas.length) {
        fail('LIST_LENGTH_MISMATCH', 'export-positions and wire-deltas differ in length');
      }
      return Object.freeze({ type: name, exportPositions, wireDeltas });
    }
    case 'op:gc-answers': {
      arity(v, 1, name);
      return Object.freeze({ type: name, answerPositions: decIntList(f[0]!, 0) });
    }
    default:
      // req: MSG-DEC-1 — descriptor labels, String labels, unknown ops
      return fail('UNKNOWN_OP', 'unknown operation label');
  }
}

// req: MSG-DEC-2
export function descFromSyrup(v: SyrupValue): Descriptor {
  if (!isRecord(v)) fail('NOT_RECORD', 'a descriptor must be a record');
  const name = labelName(v.label);
  switch (name) {
    case 'desc:import-object':
    case 'desc:import-promise':
    case 'desc:export':
    case 'desc:answer':
      return decPositionRow(name, v);
    case 'desc:handoff-give':
      return decGiveRow(v);
    case 'desc:handoff-receive':
      return decReceiveRow(v);
    case 'desc:sig-envelope':
      return decEnvelopeRow(v, decSignedAny);
    default:
      return fail('UNKNOWN_DESC', 'unknown descriptor label');
  }
}

// ===================================================================
// Encode side: field kinds (MSG-REC-2, typed column; MSG-ENC-1, MSG-ENC-2)
// ===================================================================

// req: MSG-REC-2
function encBytes(x: Uint8Array, lo: number, hi: number): Uint8Array {
  if (x.byteLength < lo || x.byteLength > hi) fail('BAD_LENGTH', 'byte array of the wrong length');
  // req: MSG-ENC-2 — a fresh copy of exactly the bytes in the view
  return new Uint8Array(x);
}

// req: MSG-REC-2
function encPubkey(x: Uint8Array): SyrupValue {
  if (x.byteLength !== 32) fail('BAD_LENGTH', 'a public key is 32 bytes');
  return publicKeyToSyrup(x);
}

// req: MSG-REC-2
function encSig(x: Uint8Array): SyrupValue {
  if (x.byteLength !== 64) fail('BAD_LENGTH', 'a signature is 64 bytes');
  return signatureToSyrup(x);
}

// req: MSG-REC-2
function encPeer(x: PeerLocator): SyrupRecord {
  try {
    return peerToSyrup(x);
  } catch (e) {
    if (e instanceof LocatorError) throw new MessageError('BAD_LOCATOR', 'bad peer locator', e);
    throw e;
  }
}

// req: MSG-TYPE-2
function encInt(x: number, min: 0 | 1): bigint {
  if (!Number.isSafeInteger(x) || x < min) fail('OUT_OF_RANGE', 'integer out of range');
  return BigInt(x);
}

// req: MSG-REC-2
function encIntList(xs: readonly number[], min: 0 | 1): readonly bigint[] {
  const out: bigint[] = [];
  for (let i = 0; i < xs.length; i++) out.push(encInt(xs[i]!, min));
  return Object.freeze(out);
}

// req: MSG-REC-2
function encVersion(x: string): string {
  if (x !== CAPTP_VERSION) fail('UNSUPPORTED_VERSION', 'unsupported captp-version');
  return x;
}

/** desc(D), typed: the descriptor's own row. A type outside D is BAD_FIELD_TYPE. */
function encDesc(x: Descriptor, allowed: ReadonlySet<string>): SyrupRecord {
  if (!allowed.has(x.type)) fail('BAD_FIELD_TYPE', 'descriptor of the wrong kind');
  return descRow(x, SIGNABLE_ANY);
}

function rec(type: string, fields: readonly SyrupValue[]): SyrupRecord {
  // req: MSG-ENC-2
  return record(symbol(type), fields);
}

function descRow(x: Descriptor, envelopeAllowed: ReadonlySet<string>): SyrupRecord {
  switch (x.type) {
    case 'desc:import-object':
    case 'desc:import-promise':
    case 'desc:export':
    case 'desc:answer':
      return rec(x.type, [encInt(x.position, 0)]);
    case 'desc:handoff-give':
      return rec(x.type, [
        encPubkey(x.receiverKey),
        encPeer(x.exporterLocation),
        encBytes(x.session, 32, 32),
        encBytes(x.gifterSide, 32, 32),
        encBytes(x.giftId, 0, MAX_GIFT_ID_LENGTH),
      ]);
    case 'desc:handoff-receive': {
      const receivingSession = encBytes(x.receivingSession, 32, 32);
      const receivingSide = encBytes(x.receivingSide, 32, 32);
      const handoffCount = encInt(x.handoffCount, 0);
      const sg = x.signedGive;
      if (sg.type !== 'desc:sig-envelope') fail('BAD_FIELD_TYPE', 'signed-give must be an envelope');
      const signedGive = descRow(sg, SIGNABLE_GIVE);
      return rec(x.type, [receivingSession, receivingSide, handoffCount, signedGive]);
    }
    case 'desc:sig-envelope': {
      if (!envelopeAllowed.has(x.signed.type)) fail('BAD_FIELD_TYPE', 'only gives and receives are signed');
      const signed = descRow(x.signed, SIGNABLE_ANY);
      return rec(x.type, [signed, encSig(x.signature)]);
    }
    default:
      return fail('UNKNOWN_DESC', 'unknown descriptor type');
  }
}

// req: MSG-ENC-1
export function descToSyrup(x: Descriptor): SyrupRecord {
  return descRow(x, SIGNABLE_ANY);
}

// req: MSG-ENC-1
export function opToSyrup(x: Op): SyrupRecord {
  switch (x.type) {
    case 'op:start-session': {
      const v = encVersion(x.captpVersion);
      const pk = encPubkey(x.sessionPubkey);
      const loc = encPeer(x.acceptableLocation);
      const sig = encSig(x.acceptableLocationSig);
      return rec(x.type, [v, pk, loc, sig]);
    }
    case 'op:deliver': {
      const to = encDesc(x.to, TARGETS);
      const answerPos = x.answerPos === false ? false : encInt(x.answerPos, 0);
      const resolveMe = x.resolveMe === false ? false : encDesc(x.resolveMe, IMPORTS);
      // req: MSG-ENC-2 — args passed through by reference, not examined
      return rec(x.type, [to, x.args, answerPos, resolveMe]);
    }
    case 'op:abort':
      return rec(x.type, [x.reason]);
    case 'op:listen': {
      const to = encDesc(x.to, TARGETS);
      const resolver = encDesc(x.resolver, IMPORTS);
      return rec(x.type, [to, resolver, x.wantsPartial]);
    }
    case 'op:get': {
      const receiver = encDesc(x.receiver, TARGETS);
      return rec(x.type, [receiver, x.fieldName, encInt(x.newAnswerPos, 1)]);
    }
    case 'op:index': {
      const receiver = encDesc(x.receiver, TARGETS);
      const index = encInt(x.index, 0);
      return rec(x.type, [receiver, index, encInt(x.newAnswerPos, 1)]);
    }
    case 'op:untag': {
      const receiver = encDesc(x.receiver, TARGETS);
      return rec(x.type, [receiver, x.tag, encInt(x.newAnswerPos, 1)]);
    }
    case 'op:gc-exports': {
      const ep = encIntList(x.exportPositions, 0);
      const wd = encIntList(x.wireDeltas, 1);
      if (ep.length !== wd.length) fail('LIST_LENGTH_MISMATCH', 'gc list lengths differ');
      return rec(x.type, [ep, wd]);
    }
    case 'op:gc-answers':
      return rec(x.type, [encIntList(x.answerPositions, 0)]);
    default:
      return fail('UNKNOWN_OP', 'unknown operation type');
  }
}

// ===================================================================
// Bytes (MSG-BYTES-1, MSG-BYTES-2)
// ===================================================================

/** Wraps a SyrupError as SYRUP; anything else propagates unchanged. */
export function wrapSyrup(e: unknown): unknown {
  return e instanceof SyrupError ? new MessageError('SYRUP', e.message, e) : e;
}

// req: MSG-BYTES-1
export function encodeOp(op: Op, options?: EncodeOptions): Uint8Array {
  const r = opToSyrup(op);
  try {
    return encode(r, options);
  } catch (e) {
    throw wrapSyrup(e);
  }
}

// req: MSG-BYTES-2
export function decodeOp(bytes: Uint8Array, options?: DecodeOptions): Op {
  let v: SyrupValue;
  try {
    v = decode(bytes, options);
  } catch (e) {
    throw wrapSyrup(e);
  }
  return opFromSyrup(v);
}
