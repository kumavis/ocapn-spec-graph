// An independent reference model of the messages node's rules (MSG-REC-*, MSG-DEC-*,
// MSG-ENC-*, MSG-WALK-*, MSG-FRAME-*), built only on the syrup, locators and crypto
// contracts. Used as the oracle of the property tests.
import * as S from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';

export const MAXP = 9007199254740991;

/** A reference failure: the MessageError code and, where one is due, the cause's code. */
export class RefError {
  readonly code: string;
  readonly cause: string | undefined;
  readonly causeClass: 'LocatorError' | 'CryptoError' | 'SyrupError' | undefined;
  /** A second acceptable cause code, only where the spec admits two readings (see analyzeStream). */
  readonly altCause: string | undefined;
  constructor(code: string, cause?: string, causeClass?: 'LocatorError' | 'CryptoError' | 'SyrupError', altCause?: string) {
    this.code = code;
    this.cause = cause;
    this.causeClass = causeClass;
    this.altCause = altCause;
  }
}

type DescSet = readonly string[];
type Kind =
  | { readonly k: 'version' } | { readonly k: 'text' } | { readonly k: 'bool' }
  | { readonly k: 'bytes'; readonly lo: number; readonly hi: number }
  | { readonly k: 'pubkey' } | { readonly k: 'sig' } | { readonly k: 'peer' }
  | { readonly k: 'pos'; readonly m: 0 | 1 } | { readonly k: 'posOrFalse' }
  | { readonly k: 'list'; readonly m: 0 | 1 } | { readonly k: 'args' }
  | { readonly k: 'desc'; readonly d: DescSet | 'A'; readonly a?: DescSet }
  | { readonly k: 'descOrFalse'; readonly d: DescSet };

const GIVE = 'desc:handoff-give';
const RECV = 'desc:handoff-receive';
const ENV = 'desc:sig-envelope';
const TARGET: DescSet = ['desc:export', 'desc:answer'];
const IMPORT: DescSet = ['desc:import-object', 'desc:import-promise'];
const A_TOP: DescSet = [GIVE, RECV];

type Row = readonly (readonly [string, Kind])[];
const pos: Kind = { k: 'pos', m: 0 };
const positive: Kind = { k: 'pos', m: 1 };

export const OP_ROWS: Readonly<Record<string, Row>> = {
  'op:start-session': [['captpVersion', { k: 'version' }], ['sessionPubkey', { k: 'pubkey' }], ['acceptableLocation', { k: 'peer' }], ['acceptableLocationSig', { k: 'sig' }]],
  'op:deliver': [['to', { k: 'desc', d: TARGET }], ['args', { k: 'args' }], ['answerPos', { k: 'posOrFalse' }], ['resolveMe', { k: 'descOrFalse', d: IMPORT }]],
  'op:abort': [['reason', { k: 'text' }]],
  'op:listen': [['to', { k: 'desc', d: TARGET }], ['resolver', { k: 'desc', d: IMPORT }], ['wantsPartial', { k: 'bool' }]],
  'op:get': [['receiver', { k: 'desc', d: TARGET }], ['fieldName', { k: 'text' }], ['newAnswerPos', positive]],
  'op:index': [['receiver', { k: 'desc', d: TARGET }], ['index', pos], ['newAnswerPos', positive]],
  'op:untag': [['receiver', { k: 'desc', d: TARGET }], ['tag', { k: 'text' }], ['newAnswerPos', positive]],
  'op:gc-exports': [['exportPositions', { k: 'list', m: 0 }], ['wireDeltas', { k: 'list', m: 1 }]],
  'op:gc-answers': [['answerPositions', { k: 'list', m: 0 }]],
};
export const DESC_ROWS: Readonly<Record<string, Row>> = {
  'desc:import-object': [['position', pos]],
  'desc:import-promise': [['position', pos]],
  'desc:export': [['position', pos]],
  'desc:answer': [['position', pos]],
  [ENV]: [['signed', { k: 'desc', d: 'A' }], ['signature', { k: 'sig' }]],
  [GIVE]: [['receiverKey', { k: 'pubkey' }], ['exporterLocation', { k: 'peer' }], ['session', { k: 'bytes', lo: 32, hi: 32 }], ['gifterSide', { k: 'bytes', lo: 32, hi: 32 }], ['giftId', { k: 'bytes', lo: 0, hi: 1024 }]],
  [RECV]: [['receivingSession', { k: 'bytes', lo: 32, hi: 32 }], ['receivingSide', { k: 'bytes', lo: 32, hi: 32 }], ['handoffCount', pos], ['signedGive', { k: 'desc', d: [ENV], a: [GIVE] }]],
};
export const OP_LABELS = Object.keys(OP_ROWS);
export const DESC_LABELS = Object.keys(DESC_ROWS);

function labelName(v: SyrupValue): string | undefined {
  return typeof v === 'symbol' ? Symbol.keyFor(v) : undefined;
}
function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

// ---------- decode (MSG-DEC-1, MSG-DEC-2, MSG-REC-2 decode column) ----------

function decPos(v: SyrupValue, m: 0 | 1): number {
  if (typeof v !== 'bigint') throw new RefError('BAD_FIELD_TYPE');
  if (v < BigInt(m) || v > BigInt(MAXP)) throw new RefError('OUT_OF_RANGE');
  return Number(v);
}

function decField(v: SyrupValue, kind: Kind, a: DescSet): unknown {
  switch (kind.k) {
    case 'version':
      if (typeof v !== 'string') throw new RefError('BAD_FIELD_TYPE');
      if (v !== '1.0') throw new RefError('UNSUPPORTED_VERSION');
      return v;
    case 'text':
      if (typeof v !== 'string') throw new RefError('BAD_FIELD_TYPE');
      return v;
    case 'bool':
      if (typeof v !== 'boolean') throw new RefError('BAD_FIELD_TYPE');
      return v;
    case 'bytes':
      if (!(v instanceof Uint8Array)) throw new RefError('BAD_FIELD_TYPE');
      if (v.length < kind.lo || v.length > kind.hi) throw new RefError('BAD_LENGTH');
      return new Uint8Array(v);
    case 'pubkey':
    case 'sig':
      try {
        return kind.k === 'pubkey' ? C.publicKeyFromSyrup(v) : C.signatureFromSyrup(v);
      } catch (e) {
        if (e instanceof C.CryptoError) throw new RefError('BAD_CRYPTO', e.code, 'CryptoError');
        throw e;
      }
    case 'peer':
      try {
        return L.peerFromSyrup(v);
      } catch (e) {
        if (e instanceof L.LocatorError) throw new RefError('BAD_LOCATOR', e.code, 'LocatorError');
        throw e;
      }
    case 'pos':
      return decPos(v, kind.m);
    case 'posOrFalse':
      return v === false ? false : decPos(v, 0);
    case 'list': {
      if (!S.isList(v)) throw new RefError('BAD_FIELD_TYPE');
      const out: number[] = [];
      for (const e of v) out.push(decPos(e, kind.m));
      return out;
    }
    case 'args':
      if (!S.isList(v)) throw new RefError('BAD_FIELD_TYPE');
      return v;
    case 'desc':
    case 'descOrFalse': {
      if (kind.k === 'descOrFalse' && v === false) return false;
      const d = kind.d === 'A' ? a : kind.d;
      if (!S.isRecord(v)) throw new RefError('BAD_FIELD_TYPE');
      const n = labelName(v.label);
      if (n === undefined || !d.includes(n)) throw new RefError('BAD_FIELD_TYPE');
      const inner = kind.k === 'desc' && kind.a !== undefined ? kind.a : A_TOP;
      return decRow(n, DESC_ROWS[n] ?? [], v.fields, inner);
    }
  }
}

function decRow(type: string, row: Row, fields: readonly SyrupValue[], a: DescSet): Record<string, unknown> {
  let fs = fields;
  if (fs.length !== row.length) {
    if (type === 'op:listen' && fs.length === 2) fs = [...fs, false];
    else throw new RefError('WRONG_ARITY');
  }
  const out: Record<string, unknown> = { type };
  row.forEach(([name, kind], i) => {
    out[name] = decField(fs[i] ?? false, kind, a);
  });
  if (type === 'op:gc-exports') {
    const e = out['exportPositions'];
    const w = out['wireDeltas'];
    if (Array.isArray(e) && Array.isArray(w) && e.length !== w.length) throw new RefError('LIST_LENGTH_MISMATCH');
  }
  return out;
}

function fromSyrup(v: SyrupValue, rows: Readonly<Record<string, Row>>, unknown: string): Record<string, unknown> {
  if (!S.isRecord(v)) throw new RefError('NOT_RECORD');
  const n = labelName(v.label);
  if (n === undefined || !Object.hasOwn(rows, n)) throw new RefError(unknown);
  return decRow(n, rows[n] ?? [], v.fields, A_TOP);
}

export function refOpFromSyrup(v: SyrupValue): Record<string, unknown> {
  return fromSyrup(v, OP_ROWS, 'UNKNOWN_OP');
}
export function refDescFromSyrup(v: SyrupValue): Record<string, unknown> {
  return fromSyrup(v, DESC_ROWS, 'UNKNOWN_DESC');
}

// ---------- typed → Syrup (MSG-ENC-1, MSG-ENC-2, MSG-REC-2 typed column) ----------

function encPos(x: unknown, m: 0 | 1): bigint {
  if (typeof x !== 'number' || !Number.isSafeInteger(x) || x < m) throw new RefError('OUT_OF_RANGE');
  return BigInt(x);
}
function bytesOf(x: unknown): Uint8Array {
  if (!(x instanceof Uint8Array)) throw new Error('ref: typed bytes expected');
  return x;
}

function encField(x: unknown, kind: Kind): SyrupValue {
  switch (kind.k) {
    case 'version':
      if (x !== '1.0') throw new RefError('UNSUPPORTED_VERSION');
      return x;
    case 'text':
      if (typeof x !== 'string') throw new Error('ref: typed string expected');
      return x;
    case 'bool':
      if (typeof x !== 'boolean') throw new Error('ref: typed boolean expected');
      return x;
    case 'bytes': {
      const b = bytesOf(x);
      if (b.byteLength < kind.lo || b.byteLength > kind.hi) throw new RefError('BAD_LENGTH');
      return new Uint8Array(b);
    }
    case 'pubkey': {
      const b = bytesOf(x);
      if (b.byteLength !== 32) throw new RefError('BAD_LENGTH');
      return C.publicKeyToSyrup(b);
    }
    case 'sig': {
      const b = bytesOf(x);
      if (b.byteLength !== 64) throw new RefError('BAD_LENGTH');
      return C.signatureToSyrup(b);
    }
    case 'peer':
      try {
        // narrow: the typed field is a PeerLocator by the contract's types
        return L.peerToSyrup(x as L.PeerLocator);
      } catch (e) {
        if (e instanceof L.LocatorError) throw new RefError('BAD_LOCATOR', e.code, 'LocatorError');
        throw e;
      }
    case 'pos':
      return encPos(x, kind.m);
    case 'posOrFalse':
      return x === false ? false : encPos(x, 0);
    case 'list': {
      if (!Array.isArray(x)) throw new Error('ref: typed array expected');
      const out: bigint[] = [];
      for (const e of x) out.push(encPos(e, kind.m));
      return Object.freeze(out);
    }
    case 'args':
      // narrow: the typed field is a SyrupList by the contract's types
      return x as S.SyrupList;
    case 'desc':
    case 'descOrFalse':
      if (kind.k === 'descOrFalse' && x === false) return false;
      return refDescToSyrup(x);
  }
}

function toSyrup(x: unknown, rows: Readonly<Record<string, Row>>): SyrupRecord {
  if (!isObj(x) || typeof x['type'] !== 'string') throw new Error('ref: typed value expected');
  const type = x['type'];
  const row = rows[type];
  if (row === undefined) throw new Error(`ref: unknown type ${type}`);
  const fields: SyrupValue[] = [];
  for (const [name, kind] of row) fields.push(encField(x[name], kind));
  if (type === 'op:gc-exports') {
    const e = x['exportPositions'];
    const w = x['wireDeltas'];
    if (Array.isArray(e) && Array.isArray(w) && e.length !== w.length) throw new RefError('LIST_LENGTH_MISMATCH');
  }
  return S.record(S.symbol(type), fields);
}

export function refOpToSyrup(x: unknown): SyrupRecord {
  return toSyrup(x, OP_ROWS);
}
export function refDescToSyrup(x: unknown): SyrupRecord {
  return toSyrup(x, DESC_ROWS);
}

/** The reference normal form: fromSyrup(toSyrup(x)). */
export function refNF(x: unknown, isOp: boolean): Record<string, unknown> {
  return isOp ? refOpFromSyrup(refOpToSyrup(x)) : refDescFromSyrup(refDescToSyrup(x));
}

/** Runs f and returns either its value or the RefError it threw. */
export function attempt<T>(f: () => T): { readonly ok: true; readonly value: T } | { readonly ok: false; readonly err: RefError } {
  try {
    return { ok: true, value: f() };
  } catch (e) {
    if (e instanceof RefError) return { ok: false, err: e };
    throw e;
  }
}

/** Reference decodeOp: syrup decode (SyrupError → SYRUP), then refOpFromSyrup. */
export function refDecodeOp(bytes: Uint8Array, options?: S.DecodeOptions): Record<string, unknown> {
  let v: SyrupValue;
  try {
    v = S.decode(bytes, options);
  } catch (e) {
    if (e instanceof S.SyrupError) throw new RefError('SYRUP', e.code, 'SyrupError');
    throw e;
  }
  return refOpFromSyrup(v);
}

/** Reference encodeOp. */
export function refEncodeOp(x: unknown, options?: S.EncodeOptions): Uint8Array {
  const r = refOpToSyrup(x);
  try {
    return S.encode(r, options);
  } catch (e) {
    if (e instanceof S.SyrupError) throw new RefError('SYRUP', e.code, 'SyrupError');
    throw e;
  }
}

// ---------- traversal (MSG-WALK-1 to MSG-WALK-5) ----------

export interface WalkResult {
  readonly descs: readonly Record<string, unknown>[];
}

function children(v: SyrupValue): SyrupValue[] | null {
  if (S.isList(v)) return [...v];
  if (S.isStruct(v)) {
    const out: SyrupValue[] = [];
    for (const [k, x] of v.entries) out.push(k, x);
    return out;
  }
  if (S.isRecord(v)) return [v.label, ...v.fields];
  return null;
}
function isOccurrence(v: SyrupValue): v is SyrupRecord {
  if (!S.isRecord(v)) return false;
  const n = labelName(v.label);
  return n !== undefined && DESC_LABELS.includes(n);
}

/** Pre-order walk; throws RefError TOO_DEEP or the descriptor's RefError. */
export function refCollect(value: SyrupValue, maxDepth = 128): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const stack: (readonly [SyrupValue, number])[] = [[value, 1]];
  while (stack.length > 0) {
    const [v, depth] = stack.pop() ?? [false, 0];
    const ch = children(v);
    if (ch === null) continue;
    if (depth > maxDepth) throw new RefError('TOO_DEEP');
    if (isOccurrence(v)) {
      out.push(refDescFromSyrup(v));
      continue;
    }
    for (let i = ch.length - 1; i >= 0; i--) stack.push([ch[i] ?? false, depth + 1]);
  }
  return out;
}

/** Rebuild of MSG-WALK-5 given the replacement for each occurrence, in walk order. */
export function refRebuild(value: SyrupValue, replacements: readonly SyrupValue[]): SyrupValue {
  let i = 0;
  const go = (v: SyrupValue): SyrupValue => {
    if (isOccurrence(v)) return replacements[i++] ?? false;
    if (S.isList(v)) return Object.freeze(v.map(go));
    if (S.isStruct(v)) return S.struct(v.entries.map(([k, x]) => {
      const nk = go(k);
      return [nk, go(x)] as const;
    }));
    if (S.isRecord(v)) {
      const l = go(v.label);
      return S.record(l, v.fields.map(go));
    }
    return v;
  };
  return go(value);
}

// ---------- frame stream analysis (MSG-FRAME-2 to MSG-FRAME-4) ----------

export interface FrameOpts { readonly maxFrameBytes: number; readonly maxDepth: number; readonly maxIntegerDigits: number }
export const DEFAULT_FRAME_OPTS: FrameOpts = { maxFrameBytes: 268435456, maxDepth: 128, maxIntegerDigits: 1024 };

export interface StreamAnalysis {
  /** Every operation before the fault: its typed value (reference) and frame end index. */
  readonly ops: readonly { readonly end: number; readonly op: Record<string, unknown> }[];
  readonly fault: { readonly T: number; readonly err: RefError } | null;
}

export function analyzeStream(s: Uint8Array, o: FrameOpts = DEFAULT_FRAME_OPTS): StreamAnalysis {
  const ops: { end: number; op: Record<string, unknown> }[] = [];
  let p = 0;
  while (p < s.length) {
    let i = p;
    let digits = 0;
    let firstZero = false;
    let n = 0;
    let colon = -1;
    for (; i < s.length; i++) {
      const b = s[i] ?? 0;
      if (b >= 0x30 && b <= 0x39) {
        if (digits > 0 && firstZero) return { ops, fault: { T: i, err: new RefError('FRAME_SYNTAX') } };
        if (digits === 0 && b === 0x30) firstZero = true;
        n = n * 10 + (b - 0x30);
        digits++;
        if (n > o.maxFrameBytes) return { ops, fault: { T: i, err: new RefError('FRAME_TOO_LARGE') } };
      } else if (b === 0x3a) {
        if (digits === 0) return { ops, fault: { T: i, err: new RefError('FRAME_SYNTAX') } };
        colon = i;
        break;
      } else {
        return { ops, fault: { T: i, err: new RefError('FRAME_SYNTAX') } };
      }
    }
    if (colon < 0) break;
    const end = colon + 1 + n;
    if (end > s.length) break;
    const T = n === 0 ? colon : end - 1;
    const payload = s.subarray(colon + 1, end);
    // MSG-FRAME-4: no size limit below N, never LIMIT_SIZE: the largest syrup limit
    let v: SyrupValue;
    try {
      v = S.decode(payload, { maxDepth: o.maxDepth, maxIntegerDigits: o.maxIntegerDigits, maxValueBytes: 2 ** 52 });
    } catch (e) {
      if (e instanceof S.SyrupError) {
        // Spec ambiguity (reported): "no size limit below N" read as maxValueBytes = N makes
        // syrup report LIMIT_SIZE for a payload whose inner length prefix exceeds N, which the
        // parenthetical "never fails with LIMIT_SIZE" excludes. The property tests accept
        // either reading; the dedicated MSG-FRAME-4 test pins the parenthetical.
        let alt: string | undefined;
        if (e.code === 'TRUNCATED') {
          try {
            S.decode(payload, { maxDepth: o.maxDepth, maxIntegerDigits: o.maxIntegerDigits, maxValueBytes: Math.max(1, n) });
          } catch (e2) {
            if (e2 instanceof S.SyrupError && e2.code === 'LIMIT_SIZE') alt = 'LIMIT_SIZE';
          }
        }
        return { ops, fault: { T, err: new RefError('SYRUP', e.code, 'SyrupError', alt) } };
      }
      throw e;
    }
    try {
      ops.push({ end, op: refOpFromSyrup(v) });
    } catch (e) {
      if (e instanceof RefError) return { ops, fault: { T, err: e } };
      throw e;
    }
    p = end;
  }
  return { ops, fault: null };
}

export interface PushOutcome {
  /** Indexes (into analysis.ops) delivered during this push. */
  readonly delivered: readonly number[];
  /** 'ok' returned; 'fault' threw the fault (first time); 'same' rethrew it; 'onop' propagated an onOp throw. */
  readonly end: 'ok' | 'fault' | 'same' | 'onop';
  readonly pending: number;
}

/**
 * Reference push sequence (MSG-FRAME-5, -6, -8, -9) for chunk lengths over the analysed
 * stream; `throwsAt` is the set of op indexes whose onOp call throws.
 */
export function simulatePushes(a: StreamAnalysis, chunkLens: readonly number[], throwsAt: ReadonlySet<number> = new Set()): PushOutcome[] {
  const out: PushOutcome[] = [];
  let avail = 0;
  let E = 0;
  let next = 0;
  let failed = false;
  for (const len of chunkLens) {
    if (failed) { out.push({ delivered: [], end: 'same', pending: avail - E }); continue; }
    avail += len;
    const delivered: number[] = [];
    let end: PushOutcome['end'] = 'ok';
    for (;;) {
      const op = a.ops[next];
      if (op !== undefined && op.end <= avail) {
        E = op.end;
        delivered.push(next);
        next++;
        if (throwsAt.has(next - 1)) { end = 'onop'; break; }
        continue;
      }
      if (op === undefined && a.fault !== null && a.fault.T < avail) { failed = true; end = 'fault'; }
      break;
    }
    out.push({ delivered, end, pending: avail - E });
  }
  return out;
}
