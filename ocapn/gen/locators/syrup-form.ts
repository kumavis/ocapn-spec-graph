// In-band form: Syrup records `<ocapn-peer ...>` and `<ocapn-sturdyref ...>`.

import { isRecord, isStruct, record, struct, symbol } from '../syrup/index.ts';
import type { SyrupRecord, SyrupValue } from '../syrup/index.ts';
import { fail, LOCATOR_LIMITS } from './errors.ts';
import {
  checkDesignator,
  checkHintKey,
  checkHintValue,
  checkSwiss,
  checkTransport,
  copyBytes,
  normalPeer,
  normalSturdyRef,
  validPeer,
  validSturdyRef,
} from './values.ts';
import type { HintEntry, Hints, Locator, PeerLocator, SturdyRef } from './values.ts';

const PEER_LABEL = Symbol.for('ocapn-peer');
const STURDY_LABEL = Symbol.for('ocapn-sturdyref');

/** Builds the record for an already-normalised peer. */
// req: LOC-SYR-1, LOC-SYR-3
function normalPeerToSyrup(n: PeerLocator): SyrupRecord {
  // n.hints is already in key order (normal form); struct copies the pairs.
  const h: SyrupValue = n.hints === false ? false : struct(n.hints);
  return record(symbol('ocapn-peer'), [symbol(n.transport), n.designator, h]);
}

// req: LOC-SYR-1, LOC-VAL-8
export function peerToSyrup(peer: PeerLocator): SyrupRecord {
  return normalPeerToSyrup(validPeer(peer));
}

// req: LOC-SYR-2, LOC-SYR-3, LOC-VAL-8
export function sturdyRefToSyrup(ref: SturdyRef): SyrupRecord {
  const n = validSturdyRef(ref);
  // n.swissNum is already a fresh copy owned by nobody else.
  return record(symbol('ocapn-sturdyref'), [normalPeerToSyrup(n.peer), n.swissNum]);
}

// req: LOC-SYR-2
export function locatorToSyrup(loc: Locator): SyrupRecord {
  return loc.kind === 'peer' ? peerToSyrup(loc) : sturdyRefToSyrup(loc);
}

// req: LOC-SYR-4, LOC-SYR-5, LOC-LIM-2, LOC-LIM-3
export function peerFromSyrup(value: SyrupValue): PeerLocator {
  if (!isRecord(value)) fail('NOT_RECORD', 'peer locator is not a record');
  // Registered symbols are identical per name; an unregistered symbol or a
  // String label is never === to it. No recursion into the label.
  if (value.label !== PEER_LABEL) fail('WRONG_LABEL', 'expected ocapn-peer label');
  const fields = value.fields;
  if (fields.length !== 3) fail('WRONG_ARITY', 'ocapn-peer takes 3 fields');

  const f0 = fields[0]!;
  if (typeof f0 !== 'symbol') fail('BAD_FIELD_TYPE', 'transport is not a symbol');
  const transport = Symbol.keyFor(f0);
  if (transport === undefined) fail('BAD_FIELD_TYPE', 'transport symbol is not registered');
  checkTransport(transport);

  const f1 = fields[1]!;
  if (typeof f1 !== 'string') fail('BAD_FIELD_TYPE', 'designator is not a string');
  checkDesignator(f1);

  const f2 = fields[2]!;
  let hints: Hints;
  if (f2 === false) {
    hints = false;
  } else {
    if (!isStruct(f2)) fail('BAD_FIELD_TYPE', 'hints are neither false nor a struct');
    const entries = f2.entries;
    // req: LOC-LIM-2 — decided before any entry is read
    if (entries.length > LOCATOR_LIMITS.maxHints) fail('TOO_MANY_HINTS', 'too many hints');
    const seen = new Set<string>();
    const out: HintEntry[] = [];
    for (const entry of entries) {
      const k = entry[0];
      if (typeof k !== 'string') fail('BAD_HINT', 'hint key is not a string');
      checkHintKey(k);
      const v = entry[1];
      if (typeof v !== 'string') fail('BAD_HINT', 'hint value is not a string');
      checkHintValue(v);
      if (seen.has(k)) fail('DUPLICATE_HINT', 'duplicate hint key');
      seen.add(k);
      out.push([k, v]);
    }
    hints = out;
  }
  return normalPeer(transport, f1, hints);
}

// req: LOC-SYR-6, LOC-SYR-5
export function sturdyRefFromSyrup(value: SyrupValue): SturdyRef {
  if (!isRecord(value)) fail('NOT_RECORD', 'sturdyref is not a record');
  if (value.label !== STURDY_LABEL) fail('WRONG_LABEL', 'expected ocapn-sturdyref label');
  const fields = value.fields;
  if (fields.length !== 2) fail('WRONG_ARITY', 'ocapn-sturdyref takes 2 fields');
  const peer = peerFromSyrup(fields[0]!);
  const s = fields[1]!;
  if (!(s instanceof Uint8Array)) fail('BAD_FIELD_TYPE', 'swiss number is not a byte array');
  checkSwiss(s);
  return normalSturdyRef(peer, copyBytes(s));
}
