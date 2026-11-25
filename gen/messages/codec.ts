// The record codec: typed operations/descriptors <-> Syrup records (MSG-REC-*, MSG-DEC-*, MSG-ENC-*).
import { isList, isRecord, isSymbol, record, symbol } from '../syrup/index.ts';
import type { SyrupList, SyrupRecord, SyrupValue } from '../syrup/index.ts';
import { peerFromSyrup, peerToSyrup } from '../locators/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { fail, withLocator } from './errors.ts';
import type {
  DescAnswer, DescExport, DescHandoffGive, DescHandoffReceive, DescImportObject, DescImportPromise,
  DescSigEnvelope, Descriptor, ImportDesc, Op, OpAbort, OpDeliver, OpDeliverOnly, OpGcAnswers,
  OpGcExports, OpListen, OpStartSession, Signable, TargetDesc,
} from './types.ts';

// req: MSG-CONST-1
export const MAX_POSITION = 9007199254740991 as const;
// req: MSG-CONST-1
export const MAX_GIFT_ID_LENGTH = 1024 as const;
// req: MSG-CONST-1
export const CAPTP_VERSION = '1.0' as const;
// req: MSG-CONST-1
export const CRYPTO_VERSION = 'Ed25519_SHA256' as const;

const MAX_POSITION_BIG = 9007199254740991n;

// req: MSG-REC-1 — the seven operation labels and the seven descriptor labels.
export const OP_LABELS: ReadonlySet<string> = new Set([
  'op:start-session', 'op:deliver-only', 'op:deliver', 'op:abort', 'op:listen', 'op:gc-exports', 'op:gc-answers',
]);
// req: MSG-REC-1
export const DESC_LABELS: ReadonlySet<string> = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
]);
const TARGET_SET: ReadonlySet<string> = new Set(['desc:export', 'desc:answer']);
const IMPORT_SET: ReadonlySet<string> = new Set(['desc:import-object', 'desc:import-promise']);
// req: MSG-REC-1 — A is {give, receive}, except inside a receive's signedGive where it is {give}.
const SIGNABLE_SET: ReadonlySet<string> = new Set(['desc:handoff-give', 'desc:handoff-receive']);
const GIVE_SET: ReadonlySet<string> = new Set(['desc:handoff-give']);
const ENVELOPE_SET: ReadonlySet<string> = new Set(['desc:sig-envelope']);

type PosLabel = 'desc:import-object' | 'desc:import-promise' | 'desc:export' | 'desc:answer';
interface PosDesc<T extends PosLabel> { readonly type: T; readonly position: number; }

// =====================================================================
// Decoding (SyrupValue -> typed)
// =====================================================================

// req: MSG-DEC-1 — step 3: exact arity.
// req: MSG-DEC-3 — nothing is defaulted, omitted or added.
function arity(rec: SyrupRecord, n: number, label: string): void {
  if (rec.fields.length !== n) fail('WRONG_ARITY', `${label} has ${rec.fields.length} fields, expected ${n}`);
}

function field(rec: SyrupRecord, i: number): SyrupValue {
  // Arity was checked before any field is read.
  return rec.fields[i]!;
}

// req: MSG-TYPE-2 — wire Integer in m..MAX_POSITION becomes Number(i).
function decInt(v: SyrupValue, m: bigint, what: string): number {
  if (typeof v !== 'bigint') fail('BAD_FIELD_TYPE', `${what} must be an Integer`);
  if (v < m || v > MAX_POSITION_BIG) fail('OUT_OF_RANGE', `${what} out of range`);
  return Number(v);
}

// req: MSG-REC-2 — bytes(n) / bytes(lo..hi): type, then length, then a copy.
function decBytes(v: SyrupValue, lo: number, hi: number, what: string): Uint8Array {
  if (!(v instanceof Uint8Array)) fail('BAD_FIELD_TYPE', `${what} must be a ByteArray`);
  if (v.length < lo || v.length > hi) fail('BAD_LENGTH', `${what} has length ${v.length}`);
  // req: MSG-TYPE-1 — a fresh plain Uint8Array holding exactly the view's bytes.
  return new Uint8Array(v);
}

// req: MSG-REC-2 — text.
function decText(v: SyrupValue, what: string): string {
  if (typeof v !== 'string') fail('BAD_FIELD_TYPE', `${what} must be a String`);
  return v;
}

// req: MSG-REC-2 — peer: peerFromSyrup, LocatorError -> BAD_LOCATOR.
function decPeer(v: SyrupValue): PeerLocator {
  return withLocator(() => peerFromSyrup(v));
}

// req: MSG-REC-2 — list(k): a List, then each element in index order; a new frozen array.
function decList(v: SyrupValue, m: bigint, what: string): readonly number[] {
  if (!isList(v)) fail('BAD_FIELD_TYPE', `${what} must be a List`);
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) out.push(decInt(v[i]!, m, what));
  return Object.freeze(out);
}

// req: MSG-REC-2 — desc(D): a record whose label is a Symbol named in D, else BAD_FIELD_TYPE.
function expectDesc(v: SyrupValue, allowed: ReadonlySet<string>, what: string): { rec: SyrupRecord; name: string } {
  if (!isRecord(v) || !isSymbol(v.label) || !allowed.has(v.label.name)) {
    fail('BAD_FIELD_TYPE', `${what} is not an allowed descriptor`);
  }
  return { rec: v, name: v.label.name };
}

function decPosDesc<T extends PosLabel>(type: T, rec: SyrupRecord): PosDesc<T> {
  arity(rec, 1, type);
  const position = decInt(field(rec, 0), 0n, 'position');
  return Object.freeze({ type, position });
}

function decTarget(v: SyrupValue): TargetDesc {
  const { rec, name } = expectDesc(v, TARGET_SET, 'to');
  return name === 'desc:export' ? decPosDesc('desc:export', rec) : decPosDesc('desc:answer', rec);
}

function decImport(v: SyrupValue, what: string): ImportDesc {
  const { rec, name } = expectDesc(v, IMPORT_SET, what);
  return name === 'desc:import-object' ? decPosDesc('desc:import-object', rec) : decPosDesc('desc:import-promise', rec);
}

function decGive(rec: SyrupRecord): DescHandoffGive {
  arity(rec, 5, 'desc:handoff-give');
  const receiverKey = decBytes(field(rec, 0), 32, 32, 'receiver-key');
  const exporterLocation = decPeer(field(rec, 1));
  const session = decBytes(field(rec, 2), 32, 32, 'session');
  const gifterSide = decBytes(field(rec, 3), 32, 32, 'gifter-side');
  const giftId = decBytes(field(rec, 4), 0, MAX_GIFT_ID_LENGTH, 'gift-id');
  return Object.freeze({ type: 'desc:handoff-give', receiverKey, exporterLocation, session, gifterSide, giftId });
}

function decReceive(rec: SyrupRecord): DescHandoffReceive {
  arity(rec, 4, 'desc:handoff-receive');
  const receivingSession = decBytes(field(rec, 0), 32, 32, 'receiving-session');
  const receivingSide = decBytes(field(rec, 1), 32, 32, 'receiving-side');
  const handoffCount = decInt(field(rec, 2), 0n, 'handoff-count');
  const env = expectDesc(field(rec, 3), ENVELOPE_SET, 'signed-give');
  const signedGive = decEnvelopeGive(env.rec);
  return Object.freeze({ type: 'desc:handoff-receive', receivingSession, receivingSide, handoffCount, signedGive });
}

function decEnvelopeGive(rec: SyrupRecord): DescSigEnvelope<DescHandoffGive> {
  arity(rec, 2, 'desc:sig-envelope');
  const s = expectDesc(field(rec, 0), GIVE_SET, 'signed');
  const signed = decGive(s.rec);
  const signature = decBytes(field(rec, 1), 64, 64, 'signature');
  return Object.freeze({ type: 'desc:sig-envelope', signed, signature });
}

function decEnvelopeAny(rec: SyrupRecord): DescSigEnvelope {
  arity(rec, 2, 'desc:sig-envelope');
  const s = expectDesc(field(rec, 0), SIGNABLE_SET, 'signed');
  const signed: Signable = s.name === 'desc:handoff-give' ? decGive(s.rec) : decReceive(s.rec);
  const signature = decBytes(field(rec, 1), 64, 64, 'signature');
  return Object.freeze({ type: 'desc:sig-envelope', signed, signature });
}

function decStartSession(rec: SyrupRecord): OpStartSession {
  arity(rec, 5, 'op:start-session');
  const cv = field(rec, 0);
  if (typeof cv !== 'string') fail('BAD_FIELD_TYPE', 'captp-version must be a String');
  if (cv !== '1.0') fail('UNSUPPORTED_VERSION', 'unsupported captp-version');
  const kv = field(rec, 1);
  if (typeof kv !== 'string') fail('BAD_FIELD_TYPE', 'crypto-version must be a String');
  let cryptoVersion: 'Ed25519_SHA256' | 'Ed25519';
  if (kv === 'Ed25519_SHA256') cryptoVersion = 'Ed25519_SHA256';
  else if (kv === 'Ed25519') cryptoVersion = 'Ed25519';
  else fail('UNSUPPORTED_VERSION', 'unsupported crypto-version');
  const sessionPubkey = decBytes(field(rec, 2), 32, 32, 'session-pubkey');
  const acceptableLocation = decPeer(field(rec, 3));
  const acceptableLocationSig = decBytes(field(rec, 4), 64, 64, 'acceptable-location-sig');
  return Object.freeze({
    type: 'op:start-session', captpVersion: '1.0', cryptoVersion, sessionPubkey, acceptableLocation, acceptableLocationSig,
  });
}

// req: MSG-REC-2 — args: a List, returned itself, contents not examined.
function decArgs(v: SyrupValue): SyrupList {
  if (!isList(v)) fail('BAD_FIELD_TYPE', 'args must be a List');
  return v;
}

function decDeliverOnly(rec: SyrupRecord): OpDeliverOnly {
  arity(rec, 2, 'op:deliver-only');
  const to = decTarget(field(rec, 0));
  const args = decArgs(field(rec, 1));
  return Object.freeze({ type: 'op:deliver-only', to, args });
}

function decDeliver(rec: SyrupRecord): OpDeliver {
  arity(rec, 5, 'op:deliver');
  const to = decTarget(field(rec, 0));
  const args = decArgs(field(rec, 1));
  const ap = field(rec, 2);
  // req: MSG-REC-2 — position-or-false.
  const answerPos: number | false = ap === false ? false : decInt(ap, 0n, 'answer-pos');
  const resolveMe = decImport(field(rec, 3), 'resolve-me');
  const lm = field(rec, 4);
  // req: MSG-REC-2 — mode(1, 3).
  if (typeof lm !== 'bigint') fail('BAD_FIELD_TYPE', 'listen-mode must be an Integer');
  let listenMode: 1 | 3;
  if (lm === 1n) listenMode = 1;
  else if (lm === 3n) listenMode = 3;
  else fail('OUT_OF_RANGE', 'listen-mode must be 1 or 3');
  return Object.freeze({ type: 'op:deliver', to, args, answerPos, resolveMe, listenMode });
}

function decAbort(rec: SyrupRecord): OpAbort {
  arity(rec, 1, 'op:abort');
  const reason = decText(field(rec, 0), 'reason');
  return Object.freeze({ type: 'op:abort', reason });
}

function decListen(rec: SyrupRecord): OpListen {
  arity(rec, 3, 'op:listen');
  const to = decTarget(field(rec, 0));
  const resolver = decImport(field(rec, 1), 'resolver');
  const lm = field(rec, 2);
  // req: MSG-REC-2 — mode(1, 2, 3).
  if (typeof lm !== 'bigint') fail('BAD_FIELD_TYPE', 'listen-mode must be an Integer');
  let listenMode: 1 | 2 | 3;
  if (lm === 1n) listenMode = 1;
  else if (lm === 2n) listenMode = 2;
  else if (lm === 3n) listenMode = 3;
  else fail('OUT_OF_RANGE', 'listen-mode must be 1, 2 or 3');
  return Object.freeze({ type: 'op:listen', to, resolver, listenMode });
}

function decGcExports(rec: SyrupRecord): OpGcExports {
  arity(rec, 2, 'op:gc-exports');
  const exportPositions = decList(field(rec, 0), 0n, 'export-positions');
  // req: MSG-TYPE-2 — wire-deltas have minimum 1.
  const wireDeltas = decList(field(rec, 1), 1n, 'wire-deltas');
  // req: MSG-DEC-1 — step 5, after both lists' element checks.
  if (exportPositions.length !== wireDeltas.length) fail('LIST_LENGTH_MISMATCH', 'gc-exports list lengths differ');
  return Object.freeze({ type: 'op:gc-exports', exportPositions, wireDeltas });
}

function decGcAnswers(rec: SyrupRecord): OpGcAnswers {
  arity(rec, 1, 'op:gc-answers');
  const answerPositions = decList(field(rec, 0), 0n, 'answer-positions');
  return Object.freeze({ type: 'op:gc-answers', answerPositions });
}

// req: MSG-DEC-1
export function opFromSyrup(value: SyrupValue): Op {
  if (!isRecord(value)) fail('NOT_RECORD', 'an operation must be a record');
  const label = value.label;
  // req: MSG-DEC-1 — step 2; descriptor and removed labels are unknown.
  if (!isSymbol(label) || !OP_LABELS.has(label.name)) fail('UNKNOWN_OP', 'unknown operation label');
  switch (label.name) {
    case 'op:start-session': return decStartSession(value);
    case 'op:deliver-only': return decDeliverOnly(value);
    case 'op:deliver': return decDeliver(value);
    case 'op:abort': return decAbort(value);
    case 'op:listen': return decListen(value);
    case 'op:gc-exports': return decGcExports(value);
    case 'op:gc-answers': return decGcAnswers(value);
    default: return fail('UNKNOWN_OP', 'unknown operation label');
  }
}

/** Decodes a record already known to carry a descriptor label (MSG-DEC-1 steps 3-5). */
export function descRowFromSyrup(name: string, value: SyrupRecord): Descriptor {
  switch (name) {
    case 'desc:import-object': return decPosDesc('desc:import-object', value);
    case 'desc:import-promise': return decPosDesc('desc:import-promise', value);
    case 'desc:export': return decPosDesc('desc:export', value);
    case 'desc:answer': return decPosDesc('desc:answer', value);
    // req: MSG-DEC-2 — a top-level envelope uses A = {handoff-give, handoff-receive}.
    case 'desc:sig-envelope': return decEnvelopeAny(value);
    case 'desc:handoff-give': return decGive(value);
    case 'desc:handoff-receive': return decReceive(value);
    default: return fail('UNKNOWN_DESC', 'unknown descriptor label');
  }
}

// req: MSG-DEC-2
export function descFromSyrup(value: SyrupValue): Descriptor {
  if (!isRecord(value)) fail('NOT_RECORD', 'a descriptor must be a record');
  const label = value.label;
  if (!isSymbol(label) || !DESC_LABELS.has(label.name)) fail('UNKNOWN_DESC', 'unknown descriptor label');
  return descRowFromSyrup(label.name, value);
}

// =====================================================================
// Encoding (typed -> SyrupValue), MSG-ENC-1 / MSG-ENC-2
// =====================================================================

// req: MSG-TYPE-2 — a typed number is valid iff a safe integer >= m; emitted as BigInt(x).
function encInt(x: number, m: number, what: string): bigint {
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < m) fail('OUT_OF_RANGE', `${what} out of range`);
  return BigInt(x);
}

// req: MSG-REC-2 — typed bytes: byteLength, then a fresh copy of the view's bytes.
function encBytes(x: Uint8Array, lo: number, hi: number, what: string): Uint8Array {
  if (x.byteLength < lo || x.byteLength > hi) fail('BAD_LENGTH', `${what} has length ${x.byteLength}`);
  return new Uint8Array(x);
}

// req: MSG-REC-2 — typed peer: peerToSyrup, LocatorError -> BAD_LOCATOR.
function encPeer(x: PeerLocator): SyrupRecord {
  return withLocator(() => peerToSyrup(x));
}

// req: MSG-REC-2 — typed list(k): each element in index order; a new frozen array of bigint.
function encList(xs: readonly number[], m: number, what: string): readonly bigint[] {
  const out: bigint[] = [];
  for (let i = 0; i < xs.length; i++) out.push(encInt(xs[i]!, m, what));
  return Object.freeze(out);
}

// req: MSG-REC-2 — typed desc(D): x.type not in D -> BAD_FIELD_TYPE.
function expectTyped(x: { readonly type: string }, allowed: ReadonlySet<string>, what: string): void {
  const t: string = x.type;
  if (!allowed.has(t)) fail('BAD_FIELD_TYPE', `${what} is not an allowed descriptor`);
}

// req: MSG-ENC-2 — record(symbol(type), fields) built with the syrup helpers.
function rec(type: string, fields: readonly SyrupValue[]): SyrupRecord {
  return record(symbol(type), fields);
}

function encPosDesc(x: { readonly type: string; readonly position: number }): SyrupRecord {
  return rec(x.type, [encInt(x.position, 0, 'position')]);
}

function encGive(x: DescHandoffGive): SyrupRecord {
  const receiverKey = encBytes(x.receiverKey, 32, 32, 'receiverKey');
  const exporterLocation = encPeer(x.exporterLocation);
  const session = encBytes(x.session, 32, 32, 'session');
  const gifterSide = encBytes(x.gifterSide, 32, 32, 'gifterSide');
  const giftId = encBytes(x.giftId, 0, MAX_GIFT_ID_LENGTH, 'giftId');
  return rec('desc:handoff-give', [receiverKey, exporterLocation, session, gifterSide, giftId]);
}

function encReceive(x: DescHandoffReceive): SyrupRecord {
  const receivingSession = encBytes(x.receivingSession, 32, 32, 'receivingSession');
  const receivingSide = encBytes(x.receivingSide, 32, 32, 'receivingSide');
  const handoffCount = encInt(x.handoffCount, 0, 'handoffCount');
  expectTyped(x.signedGive, ENVELOPE_SET, 'signedGive');
  const signedGive = encEnvelope(x.signedGive, GIVE_SET);
  return rec('desc:handoff-receive', [receivingSession, receivingSide, handoffCount, signedGive]);
}

function encEnvelope(x: DescSigEnvelope, allowed: ReadonlySet<string>): SyrupRecord {
  expectTyped(x.signed, allowed, 'signed');
  const s = x.signed;
  const signed = s.type === 'desc:handoff-give' ? encGive(s) : encReceive(s);
  const signature = encBytes(x.signature, 64, 64, 'signature');
  return rec('desc:sig-envelope', [signed, signature]);
}

/** MSG-ENC-1 step 2 onwards for a descriptor whose `type` is already known to be a descriptor label. */
function encDescRow(x: Descriptor): SyrupRecord {
  switch (x.type) {
    case 'desc:import-object':
    case 'desc:import-promise':
    case 'desc:export':
    case 'desc:answer':
      return encPosDesc(x);
    case 'desc:sig-envelope': return encEnvelope(x, SIGNABLE_SET);
    case 'desc:handoff-give': return encGive(x);
    case 'desc:handoff-receive': return encReceive(x);
    default: return fail('UNKNOWN_DESC', 'unknown descriptor type');
  }
}

function encTarget(x: TargetDesc): SyrupRecord {
  expectTyped(x, TARGET_SET, 'to');
  return encPosDesc(x);
}

function encImport(x: ImportDesc, what: string): SyrupRecord {
  expectTyped(x, IMPORT_SET, what);
  return encPosDesc(x);
}

function encStartSession(x: OpStartSession): SyrupRecord {
  const cv: string = x.captpVersion;
  if (cv !== '1.0') fail('UNSUPPORTED_VERSION', 'unsupported captpVersion');
  const kv: string = x.cryptoVersion;
  if (kv !== 'Ed25519_SHA256' && kv !== 'Ed25519') fail('UNSUPPORTED_VERSION', 'unsupported cryptoVersion');
  const sessionPubkey = encBytes(x.sessionPubkey, 32, 32, 'sessionPubkey');
  const acceptableLocation = encPeer(x.acceptableLocation);
  const acceptableLocationSig = encBytes(x.acceptableLocationSig, 64, 64, 'acceptableLocationSig');
  return rec('op:start-session', [cv, kv, sessionPubkey, acceptableLocation, acceptableLocationSig]);
}

function encDeliverOnly(x: OpDeliverOnly): SyrupRecord {
  const to = encTarget(x.to);
  // req: MSG-ENC-2 — args is passed through as the very object given.
  return rec('op:deliver-only', [to, x.args]);
}

function encDeliver(x: OpDeliver): SyrupRecord {
  const to = encTarget(x.to);
  const args = x.args;
  const answerPos: bigint | false = x.answerPos === false ? false : encInt(x.answerPos, 0, 'answerPos');
  const resolveMe = encImport(x.resolveMe, 'resolveMe');
  const lm: number = x.listenMode;
  if (lm !== 1 && lm !== 3) fail('OUT_OF_RANGE', 'listenMode must be 1 or 3');
  return rec('op:deliver', [to, args, answerPos, resolveMe, BigInt(lm)]);
}

function encListen(x: OpListen): SyrupRecord {
  const to = encTarget(x.to);
  const resolver = encImport(x.resolver, 'resolver');
  const lm: number = x.listenMode;
  if (lm !== 1 && lm !== 2 && lm !== 3) fail('OUT_OF_RANGE', 'listenMode must be 1, 2 or 3');
  return rec('op:listen', [to, resolver, BigInt(lm)]);
}

function encGcExports(x: OpGcExports): SyrupRecord {
  const exportPositions = encList(x.exportPositions, 0, 'exportPositions');
  const wireDeltas = encList(x.wireDeltas, 1, 'wireDeltas');
  // req: MSG-ENC-1 — step 3.
  if (exportPositions.length !== wireDeltas.length) fail('LIST_LENGTH_MISMATCH', 'gc-exports list lengths differ');
  return rec('op:gc-exports', [exportPositions, wireDeltas]);
}

// req: MSG-ENC-1
// req: MSG-ENC-2
export function opToSyrup(op: Op): SyrupRecord {
  const t: string = op.type;
  if (!OP_LABELS.has(t)) fail('UNKNOWN_OP', 'unknown operation type');
  switch (op.type) {
    case 'op:start-session': return encStartSession(op);
    case 'op:deliver-only': return encDeliverOnly(op);
    case 'op:deliver': return encDeliver(op);
    // req: MSG-REC-2 — text is not validated before encode (O9).
    case 'op:abort': return rec('op:abort', [op.reason]);
    case 'op:listen': return encListen(op);
    case 'op:gc-exports': return encGcExports(op);
    case 'op:gc-answers': return rec('op:gc-answers', [encList(op.answerPositions, 0, 'answerPositions')]);
    default: return fail('UNKNOWN_OP', 'unknown operation type');
  }
}

// req: MSG-ENC-1
export function descToSyrup(desc: Descriptor): SyrupRecord {
  const t: string = desc.type;
  if (!DESC_LABELS.has(t)) fail('UNKNOWN_DESC', 'unknown descriptor type');
  return encDescRow(desc);
}
