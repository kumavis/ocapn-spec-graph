// The in-band Syrup form (LOC-SYR-*).

import { isRecord, isStruct, isSymbol, record, struct, symbol } from '../syrup/index.ts';
import type { SyrupRecord, SyrupStructEntry, SyrupValue } from '../syrup/index.ts';
import { fail } from './errors.ts';
import {
  HintCollector,
  checkDesignator,
  checkHintCount,
  checkHintKey,
  checkHintValue,
  checkSwiss,
  checkTransport,
  copyBytes,
  makePeer,
  makeSturdy,
  normalizePeer,
  normalizeSturdy,
} from './validate.ts';
import type { Hints, Locator, PeerLocator, SturdyRef } from './types.ts';

const PEER_LABEL = 'ocapn-peer';
const STURDY_LABEL = 'ocapn-sturdyref';

// req: LOC-SYR-1, LOC-SYR-3 — <ocapn-peer transport designator hints>, hints f or struct
function peerRecordOf(n: PeerLocator): SyrupRecord {
  let h: SyrupValue = false;
  if (n.hints !== false) {
    const entries: SyrupStructEntry[] = n.hints.map((e) => [e[0], e[1]] as const);
    h = struct(entries);
  }
  return record(symbol(PEER_LABEL), [symbol(n.transport), n.designator, h]);
}

export function peerToSyrup(peer: PeerLocator): SyrupRecord {
  return peerRecordOf(normalizePeer(peer));
}

// req: LOC-SYR-2, LOC-SYR-3 — <ocapn-sturdyref peer-record swiss-bytes>, swiss a fresh copy
function sturdyRecordOf(n: SturdyRef): SyrupRecord {
  return record(symbol(STURDY_LABEL), [peerRecordOf(n.peer), copyBytes(n.swissNum)]);
}

export function sturdyRefToSyrup(ref: SturdyRef): SyrupRecord {
  return sturdyRecordOf(normalizeSturdy(ref));
}

// req: LOC-SYR-2 — dispatch on kind
export function locatorToSyrup(loc: Locator): SyrupRecord {
  return loc.kind === 'peer' ? peerToSyrup(loc) : sturdyRefToSyrup(loc);
}

// req: LOC-SYR-4, LOC-SYR-5 — checks in the order written; arity exact
export function peerFromSyrup(value: SyrupValue): PeerLocator {
  if (!isRecord(value)) return fail('NOT_RECORD', 'peer locator is not a record');
  if (!isSymbol(value.label, PEER_LABEL)) fail('WRONG_LABEL', 'label is not the symbol ocapn-peer');
  const fields = value.fields;
  if (fields.length !== 3) fail('WRONG_ARITY', 'ocapn-peer takes exactly 3 fields');
  const f0 = fields[0]!;
  if (!isSymbol(f0)) return fail('BAD_FIELD_TYPE', 'transport is not a symbol');
  const transport = f0.name;
  checkTransport(transport);
  const designator = fields[1]!;
  if (typeof designator !== 'string') return fail('BAD_FIELD_TYPE', 'designator is not a string');
  checkDesignator(designator);
  const f2 = fields[2]!;
  let hints: Hints = false;
  if (f2 !== false) {
    if (!isStruct(f2)) return fail('BAD_FIELD_TYPE', 'hints are neither false nor a struct');
    const entries = f2.entries;
    // req: LOC-LIM-2 — TOO_MANY_HINTS decided before any entry is read
    checkHintCount(entries.length);
    const col = new HintCollector();
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      const k = e[0];
      if (typeof k !== 'string') return fail('BAD_HINT', 'hint key is not a string');
      checkHintKey(k);
      const v = e[1];
      if (typeof v !== 'string') return fail('BAD_HINT', 'hint value is not a string');
      checkHintValue(v);
      col.add(k, v);
    }
    hints = col.finish();
  }
  return makePeer(transport, designator, hints);
}

// req: LOC-SYR-6, LOC-SYR-5 — peer errors propagate unchanged (D17); swiss copied
export function sturdyRefFromSyrup(value: SyrupValue): SturdyRef {
  if (!isRecord(value)) return fail('NOT_RECORD', 'sturdyref is not a record');
  if (!isSymbol(value.label, STURDY_LABEL)) fail('WRONG_LABEL', 'label is not the symbol ocapn-sturdyref');
  const fields = value.fields;
  if (fields.length !== 2) fail('WRONG_ARITY', 'ocapn-sturdyref takes exactly 2 fields');
  const peer = peerFromSyrup(fields[0]!);
  const swiss = fields[1]!;
  if (!(swiss instanceof Uint8Array)) return fail('BAD_FIELD_TYPE', 'swiss number is not a byte array');
  checkSwiss(swiss);
  return makeSturdy(peer, copyBytes(swiss));
}

// req: LOC-SYR-7
export function locatorFromSyrup(value: SyrupValue): Locator {
  if (!isRecord(value)) return fail('NOT_RECORD', 'locator is not a record');
  if (isSymbol(value.label, PEER_LABEL)) return peerFromSyrup(value);
  if (isSymbol(value.label, STURDY_LABEL)) return sturdyRefFromSyrup(value);
  return fail('WRONG_LABEL', 'label is neither ocapn-peer nor ocapn-sturdyref');
}
