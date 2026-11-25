// An independent reference model of the messages codec, written from spec/nodes/messages.md alone
// (MSG-REC-1, MSG-REC-2, MSG-TYPE-2, MSG-DEC-1..3, MSG-ENC-1..2, MSG-WALK-1..5, MSG-FRAME-2..6).
// It is used as an oracle by the property tests. It throws RefError (never MessageError).
import { symbol, struct, record, isList, isStruct, isRecord, isSymbol, decode, SyrupError } from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import { peerFromSyrup, peerToSyrup, LocatorError } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import type { MessageErrorCode, Op, Descriptor } from '../index.ts';

export const MAX_POS = 9007199254740991;

export class RefError extends Error {
  readonly code: MessageErrorCode;
  /** code of the LocatorError / SyrupError behind BAD_LOCATOR / SYRUP */
  readonly causeCode: string | undefined;
  readonly causeKind: 'locator' | 'syrup' | undefined;
  constructor(code: MessageErrorCode, causeKind?: 'locator' | 'syrup', causeCode?: string) {
    super(code);
    this.code = code;
    this.causeKind = causeKind;
    this.causeCode = causeCode;
  }
}

export type Kind =
  | { readonly k: 'version'; readonly set: readonly string[] }
  | { readonly k: 'text' }
  | { readonly k: 'bytes'; readonly lo: number; readonly hi: number }
  | { readonly k: 'peer' }
  | { readonly k: 'pos'; readonly min: 0 | 1 }
  | { readonly k: 'posOrFalse' }
  | { readonly k: 'mode'; readonly set: readonly number[] }
  | { readonly k: 'list'; readonly min: 0 | 1 }
  | { readonly k: 'args' }
  | { readonly k: 'desc'; readonly set: readonly string[]; readonly envA?: readonly string[] };

export type Field = readonly [name: string, kind: Kind];

const GIVE = 'desc:handoff-give';
const RECV = 'desc:handoff-receive';
const ENV = 'desc:sig-envelope';
const TARGET = ['desc:export', 'desc:answer'];
const IMPORT = ['desc:import-object', 'desc:import-promise'];
const pos: Kind = { k: 'pos', min: 0 };
const b32: Kind = { k: 'bytes', lo: 32, hi: 32 };
const b64: Kind = { k: 'bytes', lo: 64, hi: 64 };

export const OP_ROWS_REF: ReadonlyMap<string, readonly Field[]> = new Map<string, readonly Field[]>([
  ['op:start-session', [
    ['captpVersion', { k: 'version', set: ['1.0'] }],
    ['cryptoVersion', { k: 'version', set: ['Ed25519_SHA256', 'Ed25519'] }],
    ['sessionPubkey', b32], ['acceptableLocation', { k: 'peer' }], ['acceptableLocationSig', b64]]],
  ['op:deliver-only', [['to', { k: 'desc', set: TARGET }], ['args', { k: 'args' }]]],
  ['op:deliver', [['to', { k: 'desc', set: TARGET }], ['args', { k: 'args' }], ['answerPos', { k: 'posOrFalse' }],
    ['resolveMe', { k: 'desc', set: IMPORT }], ['listenMode', { k: 'mode', set: [1, 3] }]]],
  ['op:abort', [['reason', { k: 'text' }]]],
  ['op:listen', [['to', { k: 'desc', set: TARGET }], ['resolver', { k: 'desc', set: IMPORT }], ['listenMode', { k: 'mode', set: [1, 2, 3] }]]],
  ['op:gc-exports', [['exportPositions', { k: 'list', min: 0 }], ['wireDeltas', { k: 'list', min: 1 }]]],
  ['op:gc-answers', [['answerPositions', { k: 'list', min: 0 }]]],
]);
export const DESC_ROWS_REF: ReadonlyMap<string, readonly Field[]> = new Map<string, readonly Field[]>([
  ['desc:import-object', [['position', pos]]],
  ['desc:import-promise', [['position', pos]]],
  ['desc:export', [['position', pos]]],
  ['desc:answer', [['position', pos]]],
  [ENV, [['signed', { k: 'desc', set: [GIVE, RECV] }], ['signature', b64]]],
  [GIVE, [['receiverKey', b32], ['exporterLocation', { k: 'peer' }], ['session', b32], ['gifterSide', b32],
    ['giftId', { k: 'bytes', lo: 0, hi: 1024 }]]],
  [RECV, [['receivingSession', b32], ['receivingSide', b32], ['handoffCount', pos],
    ['signedGive', { k: 'desc', set: [ENV], envA: [GIVE] }]]],
]);
export const OP_LABELS: readonly string[] = [...OP_ROWS_REF.keys()];
export const DESC_LABELS: readonly string[] = [...DESC_ROWS_REF.keys()];

function rowsFieldsOf(label: string, envA: readonly string[] | undefined): readonly Field[] {
  const f = OP_ROWS_REF.get(label) ?? DESC_ROWS_REF.get(label);
  if (!f) throw new Error(`no row ${label}`);
  if (label === ENV && envA) return [['signed', { k: 'desc', set: envA }], ['signature', b64]];
  return f;
}

function copyBytes(b: Uint8Array): Uint8Array {
  const o = new Uint8Array(b.byteLength);
  o.set(b);
  return o;
}

// ---------------- decode side ----------------

function wireInt(v: SyrupValue, min: number): number {
  if (typeof v !== 'bigint') throw new RefError('BAD_FIELD_TYPE');
  if (v < BigInt(min) || v > BigInt(MAX_POS)) throw new RefError('OUT_OF_RANGE');
  return Number(v);
}

function decodeField(v: SyrupValue, kind: Kind): unknown {
  switch (kind.k) {
    case 'version':
      if (typeof v !== 'string') throw new RefError('BAD_FIELD_TYPE');
      if (!kind.set.includes(v)) throw new RefError('UNSUPPORTED_VERSION');
      return v;
    case 'text':
      if (typeof v !== 'string') throw new RefError('BAD_FIELD_TYPE');
      return v;
    case 'bytes':
      if (!(v instanceof Uint8Array)) throw new RefError('BAD_FIELD_TYPE');
      if (v.length < kind.lo || v.length > kind.hi) throw new RefError('BAD_LENGTH');
      return copyBytes(v);
    case 'peer':
      try {
        return peerFromSyrup(v);
      } catch (e) {
        if (e instanceof LocatorError) throw new RefError('BAD_LOCATOR', 'locator', e.code);
        throw e;
      }
    case 'pos':
      return wireInt(v, kind.min);
    case 'posOrFalse':
      if (v === false) return false;
      return wireInt(v, 0);
    case 'mode':
      if (typeof v !== 'bigint') throw new RefError('BAD_FIELD_TYPE');
      for (const m of kind.set) if (v === BigInt(m)) return m;
      throw new RefError('OUT_OF_RANGE');
    case 'list': {
      if (!isList(v)) throw new RefError('BAD_FIELD_TYPE');
      const out: number[] = [];
      for (const e of v) out.push(wireInt(e, kind.min));
      return Object.freeze(out);
    }
    case 'args':
      if (!isList(v)) throw new RefError('BAD_FIELD_TYPE');
      return v;
    case 'desc': {
      if (!isRecord(v) || !isSymbol(v.label) || !kind.set.includes(v.label.name)) throw new RefError('BAD_FIELD_TYPE');
      return decodeRow(v, v.label.name, kind.envA);
    }
  }
}

function decodeRow(v: SyrupRecord, label: string, envA: readonly string[] | undefined): object {
  const fields = rowsFieldsOf(label, envA);
  if (v.fields.length !== fields.length) throw new RefError('WRONG_ARITY');
  const out: Record<string, unknown> = { type: label };
  fields.forEach(([name, kind], i) => { out[name] = decodeField(v.fields[i]!, kind); });
  if (label === 'op:gc-exports') {
    const a = out['exportPositions'];
    const b = out['wireDeltas'];
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) throw new RefError('LIST_LENGTH_MISMATCH');
  }
  return Object.freeze(out);
}

function fromSyrup(v: SyrupValue, rows: ReadonlyMap<string, readonly Field[]>, unknown: MessageErrorCode): object {
  if (!isRecord(v)) throw new RefError('NOT_RECORD');
  if (!isSymbol(v.label) || !rows.has(v.label.name)) throw new RefError(unknown);
  return decodeRow(v, v.label.name, undefined);
}

function isOp(o: object): o is Op { return 'type' in o && typeof o.type === 'string' && OP_ROWS_REF.has(o.type); }
function isDesc(o: object): o is Descriptor { return 'type' in o && typeof o.type === 'string' && DESC_ROWS_REF.has(o.type); }

export function refOpFromSyrup(v: SyrupValue): Op {
  const o = fromSyrup(v, OP_ROWS_REF, 'UNKNOWN_OP');
  if (!isOp(o)) throw new Error('unreachable');
  return o;
}
export function refDescFromSyrup(v: SyrupValue): Descriptor {
  const o = fromSyrup(v, DESC_ROWS_REF, 'UNKNOWN_DESC');
  if (!isDesc(o)) throw new Error('unreachable');
  return o;
}

/** Reference for decodeOp: decode (SyrupError -> SYRUP), then opFromSyrup. */
export function refDecodeOp(bytes: Uint8Array): Op {
  let v: SyrupValue;
  try {
    v = decode(bytes);
  } catch (e) {
    if (e instanceof SyrupError) throw new RefError('SYRUP', 'syrup', e.code);
    throw e;
  }
  return refOpFromSyrup(v);
}

// ---------------- typed side ----------------

function get(x: object, name: string): unknown { const v: unknown = Reflect.get(x, name); return v; }

function typedInt(x: unknown, min: number): bigint {
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < min) throw new RefError('OUT_OF_RANGE');
  return BigInt(x);
}

function isObj(x: unknown): x is object { return typeof x === 'object' && x !== null; }

function encodeField(x: unknown, kind: Kind): SyrupValue {
  switch (kind.k) {
    case 'version':
      if (typeof x !== 'string' || !kind.set.includes(x)) throw new RefError('UNSUPPORTED_VERSION');
      return x;
    case 'text':
      if (typeof x !== 'string') throw new Error('outside the contract');
      return x;
    case 'bytes':
      if (!(x instanceof Uint8Array)) throw new Error('outside the contract');
      if (x.byteLength < kind.lo || x.byteLength > kind.hi) throw new RefError('BAD_LENGTH');
      return copyBytes(x);
    case 'peer':
      if (!isObj(x)) throw new Error('outside the contract');
      try {
        // narrow: an object; the contract only admits objects of TS type PeerLocator here
        return peerToSyrup(x as PeerLocator);
      } catch (e) {
        if (e instanceof LocatorError) throw new RefError('BAD_LOCATOR', 'locator', e.code);
        throw e;
      }
    case 'pos':
      return typedInt(x, kind.min);
    case 'posOrFalse':
      if (x === false) return false;
      return typedInt(x, 0);
    case 'mode':
      for (const m of kind.set) if (x === m) return BigInt(m);
      throw new RefError('OUT_OF_RANGE');
    case 'list': {
      if (!Array.isArray(x)) throw new Error('outside the contract');
      const out: bigint[] = [];
      for (const e of x) out.push(typedInt(e, kind.min));
      return Object.freeze(out);
    }
    case 'args':
      if (!Array.isArray(x)) throw new Error('outside the contract');
      // narrow: an array; the contract only admits SyrupList here
      return x as readonly SyrupValue[];
    case 'desc': {
      if (!isObj(x)) throw new Error('outside the contract');
      const t = get(x, 'type');
      if (typeof t !== 'string' || !kind.set.includes(t)) throw new RefError('BAD_FIELD_TYPE');
      return encodeRow(x, t, kind.envA);
    }
  }
}

function encodeRow(x: object, label: string, envA: readonly string[] | undefined): SyrupRecord {
  const fields = rowsFieldsOf(label, envA);
  const out: SyrupValue[] = [];
  for (const [name, kind] of fields) out.push(encodeField(get(x, name), kind));
  if (label === 'op:gc-exports') {
    const a = out[0];
    const b = out[1];
    if (Array.isArray(a) && Array.isArray(b) && a.length !== b.length) throw new RefError('LIST_LENGTH_MISMATCH');
  }
  return record(symbol(label), out);
}

function toSyrup(x: object, rows: ReadonlyMap<string, readonly Field[]>, unknown: MessageErrorCode): SyrupRecord {
  const t = get(x, 'type');
  if (typeof t !== 'string' || !rows.has(t)) throw new RefError(unknown);
  return encodeRow(x, t, undefined);
}
export function refOpToSyrup(x: object): SyrupRecord { return toSyrup(x, OP_ROWS_REF, 'UNKNOWN_OP'); }
export function refDescToSyrup(x: object): SyrupRecord { return toSyrup(x, DESC_ROWS_REF, 'UNKNOWN_DESC'); }
export function refNF(x: Op): Op { return refOpFromSyrup(refOpToSyrup(x)); }
export function refDescNF(x: Descriptor): Descriptor { return refDescFromSyrup(refDescToSyrup(x)); }

// ---------------- traversal ----------------

export type Visit = { readonly depth: number; readonly value: SyrupValue; readonly occurrence: boolean };

function isContainer(v: SyrupValue): boolean { return isList(v) || isStruct(v) || isRecord(v); }
function isOccurrence(v: SyrupValue): v is SyrupRecord {
  return isRecord(v) && isSymbol(v.label) && DESC_ROWS_REF.has(v.label.name);
}
function children(v: SyrupValue): readonly SyrupValue[] {
  if (isList(v)) return v;
  if (isStruct(v)) { const c: SyrupValue[] = []; for (const [k, x] of v.entries) c.push(k, x); return c; }
  if (isRecord(v)) return [v.label, ...v.fields];
  return [];
}

/** The walk order of MSG-WALK-1 (every visited value with its depth), recursion-free. */
export function refVisits(value: SyrupValue): Visit[] {
  const out: Visit[] = [];
  const stack: { v: SyrupValue; d: number }[] = [{ v: value, d: 1 }];
  while (stack.length > 0) {
    const { v, d } = stack.pop()!;
    const occ = isOccurrence(v);
    out.push({ depth: d, value: v, occurrence: occ });
    if (occ) continue;
    const ch = children(v);
    for (let i = ch.length - 1; i >= 0; i--) stack.push({ v: ch[i]!, d: d + 1 });
  }
  return out;
}

export function refCollect(value: SyrupValue, maxDepth = 128): Descriptor[] {
  const out: Descriptor[] = [];
  for (const vis of refVisits(value)) {
    if (!isContainer(vis.value)) continue;
    if (vis.depth > maxDepth) throw new RefError('TOO_DEEP');
    if (vis.occurrence) out.push(refDescFromSyrup(vis.value));
  }
  return out;
}

/** Reference mapDescriptors (recursive; used only on modest depths). */
export function refMap(value: SyrupValue, fn: (d: Descriptor, i: number) => SyrupValue, maxDepth = 128): SyrupValue {
  const ds = refCollect(value, maxDepth);
  const results = ds.map((d, i) => fn(d, i));
  let i = 0;
  const rebuild = (v: SyrupValue): SyrupValue => {
    if (isOccurrence(v)) return results[i++]!;
    if (isList(v)) return Object.freeze(v.map(rebuild));
    if (isStruct(v)) return struct(v.entries.map(([k, x]) => [rebuild(k), rebuild(x)] as const));
    if (isRecord(v)) { const l = rebuild(v.label); return record(l, v.fields.map(rebuild)); }
    return v;
  };
  return rebuild(value);
}

// ---------------- framing ----------------

export interface FrameOpts { readonly maxFrameBytes: number; readonly maxDepth: number; readonly maxIntegerDigits: number; }
export const FRAME_DEFAULTS: FrameOpts = { maxFrameBytes: 16777216, maxDepth: 128, maxIntegerDigits: 1024 };

export type FrameEvent =
  | { readonly kind: 'op'; readonly at: number; readonly op: Op }          // at = index of the completing byte
  | { readonly kind: 'error'; readonly at: number; readonly error: RefError };

/** Parses the whole stream S (MSG-FRAME-2..4). Stops at the first error. */
export function refFrames(s: Uint8Array, o: FrameOpts = FRAME_DEFAULTS): FrameEvent[] {
  const ev: FrameEvent[] = [];
  let i = 0;
  while (i < s.length) {
    // header
    let n = 0;
    let digits = 0;
    let first = -1;
    for (;;) {
      if (i >= s.length) return ev;
      const b = s[i]!;
      const isDigit = b >= 0x30 && b <= 0x39;
      if (!isDigit && b !== 0x3a) { ev.push({ kind: 'error', at: i, error: new RefError('FRAME_SYNTAX') }); return ev; }
      if (b === 0x3a) {
        if (digits === 0) { ev.push({ kind: 'error', at: i, error: new RefError('FRAME_SYNTAX') }); return ev; }
        break;
      }
      if (digits === 1 && first === 0) { ev.push({ kind: 'error', at: i, error: new RefError('FRAME_SYNTAX') }); return ev; }
      if (digits === 0) first = b - 0x30;
      n = n * 10 + (b - 0x30);
      digits++;
      if (n > o.maxFrameBytes) { ev.push({ kind: 'error', at: i, error: new RefError('FRAME_TOO_LARGE') }); return ev; }
      i++;
    }
    const colon = i;
    i++;
    if (s.length - i < n) return ev;
    const payload = s.subarray(i, i + n);
    const at = n === 0 ? colon : i + n - 1;
    i += n;
    let v: SyrupValue;
    try {
      v = decode(payload, { maxDepth: o.maxDepth, maxIntegerDigits: o.maxIntegerDigits, maxValueBytes: o.maxFrameBytes });
    } catch (e) {
      if (e instanceof SyrupError) { ev.push({ kind: 'error', at, error: new RefError('SYRUP', 'syrup', e.code) }); return ev; }
      throw e;
    }
    try {
      ev.push({ kind: 'op', at, op: refOpFromSyrup(v) });
    } catch (e) {
      if (e instanceof RefError) { ev.push({ kind: 'error', at, error: e }); return ev; }
      throw e;
    }
  }
  return ev;
}

export type PushExpect =
  | { readonly kind: 'ops'; readonly ops: readonly Op[]; readonly pending: number }
  | { readonly kind: 'error'; readonly error: RefError; readonly first: boolean; readonly pending: number };

/** Expected per-push outcome (MSG-FRAME-5, MSG-FRAME-6) for chunk lengths `lens` over S. */
export function refPushes(s: Uint8Array, lens: readonly number[], o: FrameOpts = FRAME_DEFAULTS): PushExpect[] {
  const ev = refFrames(s, o);
  const errIdx = ev.findIndex((e) => e.kind === 'error');
  const err = errIdx >= 0 ? ev[errIdx] : undefined;
  const out: PushExpect[] = [];
  let start = 0;
  let pending = 0;
  let lastEnd = 0; // index after the last completed frame
  let failed: RefError | undefined;
  let k = 0;
  for (const len of lens) {
    const end = start + len;
    if (failed) { out.push({ kind: 'error', error: failed, first: false, pending }); start = end; continue; }
    if (err && err.kind === 'error' && err.at < end) {
      failed = err.error;
      out.push({ kind: 'error', error: err.error, first: true, pending });
      start = end;
      continue;
    }
    const ops: Op[] = [];
    while (k < ev.length) {
      const e = ev[k]!;
      if (e.kind !== 'op' || e.at >= end) break;
      ops.push(e.op);
      lastEnd = e.at + 1;
      k++;
    }
    pending = end - lastEnd;
    out.push({ kind: 'ops', ops, pending });
    start = end;
  }
  return out;
}
