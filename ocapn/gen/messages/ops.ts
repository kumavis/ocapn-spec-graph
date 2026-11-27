// The ten operation rows of MSG-REC-1: decode (MSG-DEC-1) and typed encode (MSG-ENC-1).
import { isList, isRecord, record, symbol } from '../syrup/index.ts';
import type { SyrupValue, SyrupList, SyrupRecord } from '../syrup/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import { fail } from './errors.ts';
import {
  checkArity, decBool, decInt, decIntList, decPeer, decPosOrFalse, decPubkey, decSig, decText,
  decVersion, encInt, encIntList, encPeer, encPosOrFalse, encPubkey, encSig, encVersion, labelName,
} from './fields.ts';
import {
  decExportField, decImport, decImportOrFalse, decTarget, encExportField, encImport,
  encImportOrFalse, encTarget,
} from './desc.ts';
import type { DescExport, ImportDesc, TargetDesc } from './desc.ts';

export interface OpStartSession {
  readonly type: 'op:start-session';
  readonly captpVersion: string;
  readonly sessionPubkey: Uint8Array;
  readonly acceptableLocation: PeerLocator;
  readonly acceptableLocationSig: Uint8Array;
}
export interface OpDeliver {
  readonly type: 'op:deliver';
  readonly to: TargetDesc;
  readonly args: SyrupList;
  readonly answerPos: number | false;
  readonly resolveMe: ImportDesc | false;
}
export interface OpAbort { readonly type: 'op:abort'; readonly reason: string; }
export interface OpListen {
  readonly type: 'op:listen';
  readonly to: TargetDesc;
  readonly resolver: ImportDesc;
  readonly wantsPartial: boolean;
}
export interface OpGet {
  readonly type: 'op:get';
  readonly receiver: TargetDesc;
  readonly fieldName: string;
  readonly newAnswerPos: number;
}
export interface OpIndex {
  readonly type: 'op:index';
  readonly receiver: TargetDesc;
  readonly index: number;
  readonly newAnswerPos: number;
}
export interface OpUntag {
  readonly type: 'op:untag';
  readonly receiver: TargetDesc;
  readonly tag: string;
  readonly newAnswerPos: number;
}
export interface OpGcExports {
  readonly type: 'op:gc-exports';
  readonly exportPositions: readonly number[];
  readonly wireDeltas: readonly number[];
}
export interface OpGcAnswers { readonly type: 'op:gc-answers'; readonly answerPositions: readonly number[]; }
export interface OpFlush {
  readonly type: 'op:flush';
  readonly to: DescExport;
  readonly confirm: ImportDesc;
}

export type Op =
  | OpStartSession | OpDeliver | OpAbort | OpListen
  | OpGet | OpIndex | OpUntag | OpGcExports | OpGcAnswers | OpFlush;

// ---------- decoding ----------

function decArgs(v: SyrupValue): SyrupList {
  // req: MSG-REC-2 — args: not a List -> BAD_FIELD_TYPE; v itself, elements not examined
  if (!isList(v)) fail('BAD_FIELD_TYPE', 'args: not a List');
  // req: MSG-TYPE-1 — args is the very list object found in the input
  return v;
}

// req: MSG-DEC-1, MSG-DEC-3, MSG-TYPE-1
function decOpRow(rec: SyrupRecord, name: string): Op | undefined {
  switch (name) {
    case 'op:start-session': {
      const f = checkArity(rec, 4, name);
      const captpVersion = decVersion(f[0]!);
      const sessionPubkey = decPubkey(f[1]!);
      const acceptableLocation = decPeer(f[2]!);
      const acceptableLocationSig = decSig(f[3]!);
      return Object.freeze({
        type: 'op:start-session' as const, captpVersion, sessionPubkey, acceptableLocation, acceptableLocationSig,
      });
    }
    case 'op:deliver': {
      const f = checkArity(rec, 4, name);
      const to = decTarget(f[0]!, 'to');
      const args = decArgs(f[1]!);
      const answerPos = decPosOrFalse(f[2]!, 'answerPos');
      const resolveMe = decImportOrFalse(f[3]!, 'resolveMe');
      return Object.freeze({ type: 'op:deliver' as const, to, args, answerPos, resolveMe });
    }
    case 'op:abort': {
      const f = checkArity(rec, 1, name);
      // req: MSG-REC-1 — the abort reason is text
      return Object.freeze({ type: 'op:abort' as const, reason: decText(f[0]!, 'reason') });
    }
    case 'op:listen': {
      // req: MSG-DEC-1 — step 3 exception: a two-field op:listen reads as wantsPartial false
      const n = rec.fields.length === 2 ? 2 : 3;
      const f = checkArity(rec, n, name);
      const to = decTarget(f[0]!, 'to');
      const resolver = decImport(f[1]!, 'resolver');
      const wantsPartial = n === 2 ? false : decBool(f[2]!, 'wantsPartial');
      return Object.freeze({ type: 'op:listen' as const, to, resolver, wantsPartial });
    }
    case 'op:get': {
      const f = checkArity(rec, 3, name);
      const receiver = decTarget(f[0]!, 'receiver');
      const fieldName = decText(f[1]!, 'fieldName');
      const newAnswerPos = decInt(f[2]!, 1, 'newAnswerPos');
      return Object.freeze({ type: 'op:get' as const, receiver, fieldName, newAnswerPos });
    }
    case 'op:index': {
      const f = checkArity(rec, 3, name);
      const receiver = decTarget(f[0]!, 'receiver');
      const index = decInt(f[1]!, 0, 'index');
      const newAnswerPos = decInt(f[2]!, 1, 'newAnswerPos');
      return Object.freeze({ type: 'op:index' as const, receiver, index, newAnswerPos });
    }
    case 'op:untag': {
      const f = checkArity(rec, 3, name);
      const receiver = decTarget(f[0]!, 'receiver');
      const tag = decText(f[1]!, 'tag');
      const newAnswerPos = decInt(f[2]!, 1, 'newAnswerPos');
      return Object.freeze({ type: 'op:untag' as const, receiver, tag, newAnswerPos });
    }
    case 'op:gc-exports': {
      const f = checkArity(rec, 2, name);
      const exportPositions = decIntList(f[0]!, 0, 'exportPositions');
      const wireDeltas = decIntList(f[1]!, 1, 'wireDeltas');
      // req: MSG-DEC-1 — step 5, after the element checks
      if (exportPositions.length !== wireDeltas.length) fail('LIST_LENGTH_MISMATCH', 'gc-exports list lengths differ');
      return Object.freeze({ type: 'op:gc-exports' as const, exportPositions, wireDeltas });
    }
    case 'op:gc-answers': {
      const f = checkArity(rec, 1, name);
      return Object.freeze({ type: 'op:gc-answers' as const, answerPositions: decIntList(f[0]!, 0, 'answerPositions') });
    }
    case 'op:flush': {
      const f = checkArity(rec, 2, name);
      const to = decExportField(f[0]!, 'to');
      const confirm = decImport(f[1]!, 'confirm');
      return Object.freeze({ type: 'op:flush' as const, to, confirm });
    }
    default:
      return undefined;
  }
}

// req: MSG-DEC-1
export function opFromSyrup(value: SyrupValue): Op {
  // req: MSG-DEC-1 — step 1
  if (!isRecord(value)) fail('NOT_RECORD', 'operation is not a record');
  const name = labelName(value);
  const op = name === undefined ? undefined : decOpRow(value, name);
  // req: MSG-DEC-1 — step 2 (descriptor labels and unknown ops alike)
  if (op === undefined) fail('UNKNOWN_OP', 'unknown operation label');
  return op;
}

// ---------- typed encoding ----------

// req: MSG-ENC-1, MSG-ENC-2
export function opToSyrup(op: Op): SyrupRecord {
  switch (op.type) {
    case 'op:start-session': {
      const v = encVersion(op.captpVersion);
      const pk = encPubkey(op.sessionPubkey, 'sessionPubkey');
      const loc = encPeer(op.acceptableLocation);
      const sig = encSig(op.acceptableLocationSig, 'acceptableLocationSig');
      return record(symbol(op.type), [v, pk, loc, sig]);
    }
    case 'op:deliver': {
      const to = encTarget(op.to, 'to');
      // req: MSG-ENC-2 — args is passed through as the very array given, unexamined
      const args = op.args;
      const answerPos = encPosOrFalse(op.answerPos, 'answerPos');
      const resolveMe = encImportOrFalse(op.resolveMe, 'resolveMe');
      return record(symbol(op.type), [to, args, answerPos, resolveMe]);
    }
    case 'op:abort':
      return record(symbol(op.type), [op.reason]);
    case 'op:listen': {
      const to = encTarget(op.to, 'to');
      const resolver = encImport(op.resolver, 'resolver');
      // req: MSG-REC-1 — every typed op:listen is emitted with all three fields
      return record(symbol(op.type), [to, resolver, op.wantsPartial]);
    }
    case 'op:get': {
      const receiver = encTarget(op.receiver, 'receiver');
      const nap = encInt(op.newAnswerPos, 1, 'newAnswerPos');
      return record(symbol(op.type), [receiver, op.fieldName, nap]);
    }
    case 'op:index': {
      const receiver = encTarget(op.receiver, 'receiver');
      const index = encInt(op.index, 0, 'index');
      const nap = encInt(op.newAnswerPos, 1, 'newAnswerPos');
      return record(symbol(op.type), [receiver, index, nap]);
    }
    case 'op:untag': {
      const receiver = encTarget(op.receiver, 'receiver');
      const nap = encInt(op.newAnswerPos, 1, 'newAnswerPos');
      return record(symbol(op.type), [receiver, op.tag, nap]);
    }
    case 'op:gc-exports': {
      const ep = encIntList(op.exportPositions, 0, 'exportPositions');
      const wd = encIntList(op.wireDeltas, 1, 'wireDeltas');
      // req: MSG-ENC-1 — then the list lengths
      if (ep.length !== wd.length) fail('LIST_LENGTH_MISMATCH', 'gc-exports list lengths differ');
      return record(symbol(op.type), [ep, wd]);
    }
    case 'op:gc-answers':
      return record(symbol(op.type), [encIntList(op.answerPositions, 0, 'answerPositions')]);
    case 'op:flush': {
      const to = encExportField(op.to, 'to');
      const confirm = encImport(op.confirm, 'confirm');
      return record(symbol(op.type), [to, confirm]);
    }
    default:
      return fail('UNKNOWN_OP', 'unknown operation type');
  }
}
