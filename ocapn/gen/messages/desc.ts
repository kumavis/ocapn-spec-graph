// The seven descriptor rows of MSG-REC-1: decode (MSG-DEC-2) and typed encode (MSG-ENC-1).
import { isRecord, record, symbol } from '../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { fail } from './errors.ts';
import {
  MAX_GIFT_ID_LENGTH, checkArity, decBytes, decInt, decPeer, decPubkey, decSig, descRecord,
  encBytes, encInt, encPeer, encPubkey, encSig, labelName,
} from './fields.ts';

export interface DescImportObject { readonly type: 'desc:import-object'; readonly position: number; }
export interface DescImportPromise { readonly type: 'desc:import-promise'; readonly position: number; }
export interface DescExport { readonly type: 'desc:export'; readonly position: number; }
export interface DescAnswer { readonly type: 'desc:answer'; readonly position: number; }

export interface DescHandoffGive {
  readonly type: 'desc:handoff-give';
  readonly receiverKey: Uint8Array;
  readonly exporterLocation: PeerLocator;
  readonly session: Uint8Array;
  readonly gifterSide: Uint8Array;
  readonly giftId: Uint8Array;
}

export interface DescHandoffReceive {
  readonly type: 'desc:handoff-receive';
  readonly receivingSession: Uint8Array;
  readonly receivingSide: Uint8Array;
  readonly handoffCount: number;
  readonly signedGive: DescSigEnvelope<DescHandoffGive>;
}

export type Signable = DescHandoffGive | DescHandoffReceive;

export interface DescSigEnvelope<T extends Signable = Signable> {
  readonly type: 'desc:sig-envelope';
  readonly signed: T;
  readonly signature: Uint8Array;
}

export type TargetDesc = DescExport | DescAnswer;
export type ImportDesc = DescImportObject | DescImportPromise;
export type Descriptor =
  | DescImportObject | DescImportPromise | DescExport | DescAnswer
  | DescSigEnvelope | DescHandoffGive | DescHandoffReceive;

// req: MSG-REC-1, MSG-WALK-2 — the seven descriptor labels
export const DESC_LABELS: ReadonlySet<string> = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
]);

// ---------- decoding rows (MSG-DEC-1 steps 3-4 on a descriptor row) ----------

function decImportObject(rec: SyrupRecord): DescImportObject {
  const f = checkArity(rec, 1, 'desc:import-object');
  // req: MSG-TYPE-1 — new frozen plain object with exactly type and the row's fields
  return Object.freeze({ type: 'desc:import-object' as const, position: decInt(f[0]!, 0, 'position') });
}
function decImportPromise(rec: SyrupRecord): DescImportPromise {
  const f = checkArity(rec, 1, 'desc:import-promise');
  return Object.freeze({ type: 'desc:import-promise' as const, position: decInt(f[0]!, 0, 'position') });
}
function decExport(rec: SyrupRecord): DescExport {
  const f = checkArity(rec, 1, 'desc:export');
  return Object.freeze({ type: 'desc:export' as const, position: decInt(f[0]!, 0, 'position') });
}
function decAnswer(rec: SyrupRecord): DescAnswer {
  const f = checkArity(rec, 1, 'desc:answer');
  return Object.freeze({ type: 'desc:answer' as const, position: decInt(f[0]!, 0, 'position') });
}

function decGive(rec: SyrupRecord): DescHandoffGive {
  const f = checkArity(rec, 5, 'desc:handoff-give');
  const receiverKey = decPubkey(f[0]!);
  const exporterLocation = decPeer(f[1]!);
  const session = decBytes(f[2]!, 32, 32, 'session');
  const gifterSide = decBytes(f[3]!, 32, 32, 'gifterSide');
  // req: MSG-REC-1 — gift-id is bytes(0..1024)
  const giftId = decBytes(f[4]!, 0, MAX_GIFT_ID_LENGTH, 'giftId');
  return Object.freeze({
    type: 'desc:handoff-give' as const, receiverKey, exporterLocation, session, gifterSide, giftId,
  });
}

function decEnvelopeBody<T extends Signable>(
  rec: SyrupRecord, decSigned: (v: SyrupValue) => T,
): DescSigEnvelope<T> {
  const f = checkArity(rec, 2, 'desc:sig-envelope');
  const signed = decSigned(f[0]!);
  const signature = decSig(f[1]!);
  return Object.freeze({ type: 'desc:sig-envelope' as const, signed, signature });
}

/** desc(A) with A = {handoff-give}: the envelope inside a receive (MSG-REC-1). */
function decSignedGiveOnly(v: SyrupValue): DescHandoffGive {
  const { rec, name } = descRecord(v, 'signed');
  // req: MSG-REC-1 — inside a receive, A = {handoff-give}
  if (name !== 'desc:handoff-give') fail('BAD_FIELD_TYPE', 'signed: must be desc:handoff-give');
  return decGive(rec);
}

/** desc(A) with A = {handoff-give, handoff-receive}. */
function decSignedAny(v: SyrupValue): Signable {
  const { rec, name } = descRecord(v, 'signed');
  // req: MSG-REC-1 — A = {handoff-give, handoff-receive}
  if (name === 'desc:handoff-give') return decGive(rec);
  if (name === 'desc:handoff-receive') return decReceive(rec);
  return fail('BAD_FIELD_TYPE', 'signed: must be desc:handoff-give or desc:handoff-receive');
}

function decReceive(rec: SyrupRecord): DescHandoffReceive {
  const f = checkArity(rec, 4, 'desc:handoff-receive');
  const receivingSession = decBytes(f[0]!, 32, 32, 'receivingSession');
  const receivingSide = decBytes(f[1]!, 32, 32, 'receivingSide');
  const handoffCount = decInt(f[2]!, 0, 'handoffCount');
  const env = descRecord(f[3]!, 'signedGive');
  // req: MSG-REC-1 — signedGive is desc(sig-envelope) with A = {handoff-give}
  if (env.name !== 'desc:sig-envelope') fail('BAD_FIELD_TYPE', 'signedGive: must be desc:sig-envelope');
  const signedGive = decEnvelopeBody(env.rec, decSignedGiveOnly);
  return Object.freeze({
    type: 'desc:handoff-receive' as const, receivingSession, receivingSide, handoffCount, signedGive,
  });
}

/** Decodes a descriptor row by label name; undefined when the name is not a descriptor label. */
function decDescRow(rec: SyrupRecord, name: string): Descriptor | undefined {
  switch (name) {
    case 'desc:import-object': return decImportObject(rec);
    case 'desc:import-promise': return decImportPromise(rec);
    case 'desc:export': return decExport(rec);
    case 'desc:answer': return decAnswer(rec);
    case 'desc:handoff-give': return decGive(rec);
    case 'desc:handoff-receive': return decReceive(rec);
    // req: MSG-DEC-2 — a top-level envelope uses A = {handoff-give, handoff-receive}
    case 'desc:sig-envelope': return decEnvelopeBody(rec, decSignedAny);
    default: return undefined;
  }
}

// req: MSG-DEC-2
export function descFromSyrup(value: SyrupValue): Descriptor {
  if (!isRecord(value)) fail('NOT_RECORD', 'descriptor is not a record');
  const name = labelName(value);
  const d = name === undefined ? undefined : decDescRow(value, name);
  if (d === undefined) fail('UNKNOWN_DESC', 'unknown descriptor label');
  return d;
}

// ---------- descriptor fields of operations ----------

// req: MSG-REC-2 — desc(export, answer)
export function decTarget(v: SyrupValue, field: string): TargetDesc {
  const { rec, name } = descRecord(v, field);
  if (name === 'desc:export') return decExport(rec);
  if (name === 'desc:answer') return decAnswer(rec);
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:export or desc:answer`);
}

// req: MSG-REC-2 — desc(export)
export function decExportField(v: SyrupValue, field: string): DescExport {
  const { rec, name } = descRecord(v, field);
  if (name === 'desc:export') return decExport(rec);
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:export`);
}

// req: MSG-REC-2 — desc(import-object, import-promise)
export function decImport(v: SyrupValue, field: string): ImportDesc {
  const { rec, name } = descRecord(v, field);
  if (name === 'desc:import-object') return decImportObject(rec);
  if (name === 'desc:import-promise') return decImportPromise(rec);
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:import-object or desc:import-promise`);
}

// req: MSG-REC-2 — desc-or-false
export function decImportOrFalse(v: SyrupValue, field: string): ImportDesc | false {
  if (v === false) return false;
  return decImport(v, field);
}

// ---------- typed encoding (MSG-ENC-1, MSG-ENC-2) ----------

function posRecord(type: string, position: number): SyrupRecord {
  // req: MSG-ENC-2 — record(symbol(x.type), fields), Integers as bigint
  return record(symbol(type), [encInt(position, 0, 'position')]);
}

function encGive(x: DescHandoffGive): SyrupRecord {
  const receiverKey = encPubkey(x.receiverKey, 'receiverKey');
  const exporterLocation = encPeer(x.exporterLocation);
  const session = encBytes(x.session, 32, 32, 'session');
  const gifterSide = encBytes(x.gifterSide, 32, 32, 'gifterSide');
  const giftId = encBytes(x.giftId, 0, MAX_GIFT_ID_LENGTH, 'giftId');
  return record(symbol('desc:handoff-give'), [receiverKey, exporterLocation, session, gifterSide, giftId]);
}

function encReceive(x: DescHandoffReceive): SyrupRecord {
  const receivingSession = encBytes(x.receivingSession, 32, 32, 'receivingSession');
  const receivingSide = encBytes(x.receivingSide, 32, 32, 'receivingSide');
  const handoffCount = encInt(x.handoffCount, 0, 'handoffCount');
  const sg = x.signedGive;
  if (sg === null || typeof sg !== 'object' || sg.type !== 'desc:sig-envelope') {
    fail('BAD_FIELD_TYPE', 'signedGive: must be desc:sig-envelope');
  }
  const signedGive = encEnvelope(sg, false);
  return record(symbol('desc:handoff-receive'), [receivingSession, receivingSide, handoffCount, signedGive]);
}

function encEnvelope(x: DescSigEnvelope, allowReceive: boolean): SyrupRecord {
  const s: Signable = x.signed;
  let signed: SyrupRecord;
  if (s !== null && typeof s === 'object' && s.type === 'desc:handoff-give') signed = encGive(s);
  else if (allowReceive && s !== null && typeof s === 'object' && s.type === 'desc:handoff-receive') signed = encReceive(s);
  else return fail('BAD_FIELD_TYPE', 'signed: not a permitted descriptor');
  const signature = encSig(x.signature, 'signature');
  return record(symbol('desc:sig-envelope'), [signed, signature]);
}

// req: MSG-ENC-1, MSG-ENC-2
export function descToSyrup(desc: Descriptor): SyrupRecord {
  switch (desc.type) {
    case 'desc:import-object':
    case 'desc:import-promise':
    case 'desc:export':
    case 'desc:answer':
      return posRecord(desc.type, desc.position);
    case 'desc:handoff-give': return encGive(desc);
    case 'desc:handoff-receive': return encReceive(desc);
    case 'desc:sig-envelope': return encEnvelope(desc, true);
    default: return fail('UNKNOWN_DESC', 'unknown descriptor type');
  }
}

// req: MSG-REC-2 — typed desc(export, answer)
export function encTarget(x: TargetDesc, field: string): SyrupRecord {
  if (x !== null && typeof x === 'object' && (x.type === 'desc:export' || x.type === 'desc:answer')) {
    return posRecord(x.type, x.position);
  }
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:export or desc:answer`);
}

// req: MSG-REC-2 — typed desc(export)
export function encExportField(x: DescExport, field: string): SyrupRecord {
  if (x !== null && typeof x === 'object' && x.type === 'desc:export') return posRecord(x.type, x.position);
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:export`);
}

// req: MSG-REC-2 — typed desc(import-object, import-promise)
export function encImport(x: ImportDesc, field: string): SyrupRecord {
  if (x !== null && typeof x === 'object' && (x.type === 'desc:import-object' || x.type === 'desc:import-promise')) {
    return posRecord(x.type, x.position);
  }
  return fail('BAD_FIELD_TYPE', `${field}: must be desc:import-object or desc:import-promise`);
}

// req: MSG-REC-2 — typed desc-or-false
export function encImportOrFalse(x: ImportDesc | false, field: string): SyrupRecord | false {
  if (x === false) return false;
  return encImport(x, field);
}
