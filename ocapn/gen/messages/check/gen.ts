// Deterministic random generators for the property tests (fixed seeds).
import * as S from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import { DESC_LABELS, OP_LABELS, BASE_OP_LABELS, MAXP } from './ref.ts';

export class Rng {
  private s: number;
  constructor(seed: number) { this.s = seed >>> 0 || 1; }
  /** mulberry32 */
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number): number { return Math.floor(this.next() * n); }
  range(lo: number, hi: number): number { return lo + this.int(hi - lo + 1); }
  bool(p = 0.5): boolean { return this.next() < p; }
  pick<T>(xs: readonly T[]): T {
    const x = xs[this.int(xs.length)];
    if (x === undefined) throw new Error('pick from empty');
    return x;
  }
  bytes(n: number): Uint8Array {
    const b = new Uint8Array(n);
    for (let i = 0; i < n; i++) b[i] = this.int(256);
    return b;
  }
}

export function genPosition(r: Rng, m: 0 | 1): number {
  switch (r.int(5)) {
    case 0: return m;
    case 1: return MAXP;
    case 2: return r.range(m, 10);
    case 3: return r.range(m, 1_000_000);
    default: return Math.max(m, Math.floor(r.next() * MAXP));
  }
}

const TEXTS = ['', 'x', 'session closed', 'café', '\u{1f600}', 'a b\tc', '\u0000', 'my-tag', '￿'];
export function genText(r: Rng): string {
  if (r.bool(0.5)) return r.pick(TEXTS);
  let s = '';
  const n = r.int(12);
  for (let i = 0; i < n; i++) s += String.fromCodePoint(r.bool(0.8) ? r.range(0x20, 0x7e) : r.range(0xa0, 0xd7ff));
  return s;
}

const TRANSPORTS = ['tcp', 'onion', 'tcp-testing-only', 'x', 'libp2p'];
export function genPeer(r: Rng): L.PeerLocator {
  for (;;) {
    const t = r.pick(TRANSPORTS);
    const d = r.bool(0.3) ? 'wy46gxdweyqn5m7ntzwlxinhdia2jjanlsh37gxklwhfec7yxqr4k3qd' : `peer-${r.int(100000)}`;
    let hints: L.Hints = false;
    if (r.bool(0.5)) {
      const entries: (readonly [string, string])[] = [];
      const n = r.int(4);
      for (let i = 0; i < n; i++) entries.push([`k${i}${r.int(9)}`, `v${r.int(1000)}`]);
      hints = entries;
    }
    try {
      return L.peerLocator(t, d, hints);
    } catch {
      // try another
    }
  }
}

/** A random SyrupValue tree (no descriptor-labelled records unless allowDesc). */
export function genValue(r: Rng, depth: number, allowDesc = false): SyrupValue {
  const leafOnly = depth <= 0;
  const c = r.int(leafOnly ? 7 : 10);
  switch (c) {
    case 0: return r.bool();
    case 1: return BigInt(r.range(-1000, 1000)) * (r.bool(0.2) ? 10n ** 20n : 1n);
    case 2: return r.pick([0, -0, 1.5, -2.25, Infinity, NaN, 1e300]);
    case 3: return genText(r);
    case 4: return S.symbol(r.pick(['m', 'fetch', 'desc:Export', 'desc:error', 'op:abort', '']));
    case 5: return r.bytes(r.int(5));
    case 6: return r.bytes(32);
    case 7: {
      const n = r.int(4);
      const out: SyrupValue[] = [];
      for (let i = 0; i < n; i++) out.push(genValue(r, depth - 1, allowDesc));
      return out;
    }
    case 8: {
      const n = r.int(3);
      const es: (readonly [SyrupValue, SyrupValue])[] = [];
      for (let i = 0; i < n; i++) es.push([genValue(r, depth - 1, allowDesc), genValue(r, depth - 1, allowDesc)]);
      return S.struct(es);
    }
    default: {
      const n = r.int(3);
      const fs: SyrupValue[] = [];
      for (let i = 0; i < n; i++) fs.push(genValue(r, depth - 1, allowDesc));
      const label = r.bool(0.8)
        ? S.symbol(r.pick(allowDesc ? ['x', 'desc:error', ...DESC_LABELS] : ['x', 'desc:error', 'desc:Export']))
        : genValue(r, depth - 1, allowDesc);
      return S.record(label, fs);
    }
  }
}

// ---------- typed values ----------

export type Typed = Record<string, unknown>;

export function genTarget(r: Rng): Typed {
  return { type: r.pick(['desc:export', 'desc:answer']), position: genPosition(r, 0) };
}
export function genImport(r: Rng): Typed {
  return { type: r.pick(['desc:import-object', 'desc:import-promise']), position: genPosition(r, 0) };
}
export function genGive(r: Rng): Typed {
  return {
    type: 'desc:handoff-give',
    receiverKey: r.bytes(32),
    exporterLocation: genPeer(r),
    session: r.bytes(32),
    gifterSide: r.bytes(32),
    giftId: r.bytes(r.bool(0.1) ? 1024 : r.int(40)),
  };
}
export function genEnvelope(r: Rng, onlyGive: boolean): Typed {
  return { type: 'desc:sig-envelope', signed: onlyGive || r.bool() ? genGive(r) : genReceive(r), signature: r.bytes(64) };
}
export function genReceive(r: Rng): Typed {
  return {
    type: 'desc:handoff-receive',
    receivingSession: r.bytes(32),
    receivingSide: r.bytes(32),
    handoffCount: genPosition(r, 0),
    signedGive: genEnvelope(r, true),
  };
}
export function genDesc(r: Rng): Typed {
  switch (r.int(7)) {
    case 0: case 1: return genTarget(r);
    case 2: case 3: return genImport(r);
    case 4: return genGive(r);
    case 5: return genReceive(r);
    default: return genEnvelope(r, false);
  }
}

export function genArgs(r: Rng): S.SyrupList {
  const n = r.int(4);
  const out: SyrupValue[] = [];
  for (let i = 0; i < n; i++) out.push(genValue(r, 3, false));
  return out;
}

export function genOp(r: Rng, type?: string): Typed {
  const t = type ?? r.pick(OP_LABELS);
  switch (t) {
    case 'op:start-session':
      return { type: t, captpVersion: '1.0', sessionPubkey: r.bytes(32), acceptableLocation: genPeer(r), acceptableLocationSig: r.bytes(64) };
    case 'op:deliver':
      return { type: t, to: genTarget(r), args: genArgs(r), answerPos: r.bool() ? false : genPosition(r, 0), resolveMe: r.bool() ? false : genImport(r) };
    case 'op:abort':
      return { type: t, reason: genText(r) };
    case 'op:listen':
      return { type: t, to: genTarget(r), resolver: genImport(r), wantsPartial: r.bool() };
    case 'op:get':
      return { type: t, receiver: genTarget(r), fieldName: genText(r), newAnswerPos: genPosition(r, 1) };
    case 'op:index':
      return { type: t, receiver: genTarget(r), index: genPosition(r, 0), newAnswerPos: genPosition(r, 1) };
    case 'op:untag':
      return { type: t, receiver: genTarget(r), tag: genText(r), newAnswerPos: genPosition(r, 1) };
    case 'op:gc-exports': {
      const n = r.int(5);
      const e: number[] = [];
      const w: number[] = [];
      for (let i = 0; i < n; i++) { e.push(genPosition(r, 0)); w.push(genPosition(r, 1)); }
      return { type: t, exportPositions: e, wireDeltas: w };
    }
    case 'op:gc-answers': {
      const n = r.int(5);
      const a: number[] = [];
      for (let i = 0; i < n; i++) a.push(genPosition(r, 0));
      return { type: t, answerPositions: a };
    }
    case 'op:flush':
      // MSG-REC-1: `to` desc(export); `confirm` desc(import-object, import-promise)
      return { type: t, to: { type: 'desc:export', position: genPosition(r, 0) }, confirm: genImport(r) };
    default:
      throw new Error(`genOp: no generator for ${t}`);
  }
}

/**
 * A random operation of the nine d05fd19 rows only (never op:flush), drawing from the PRNG
 * exactly as genOp(r) did before op:flush was added. Used by the tests that cite none of the
 * requirements op:flush changed, so that their inputs stay what they were.
 */
export function genBaseOp(r: Rng): Typed {
  return genOp(r, r.pick(BASE_OP_LABELS));
}

/** An op:flush, or with probability 1 - p another random operation of any row. */
export function genOpFlushBiased(r: Rng, p = 0.5): Typed {
  return r.bool(p) ? genOp(r, 'op:flush') : genOp(r);
}

// ---------- Syrup-level mutation ----------

/** Values a peer might put in a wrong place. */
export function genJunk(r: Rng): SyrupValue {
  switch (r.int(16)) {
    case 0: return r.bool();
    case 1: return BigInt(r.pick([-1, 0, 1, 2, MAXP])) + BigInt(r.pick([0, 0, 1]));
    case 2: return 3.0;
    case 3: return r.pick(['1.0', '1.1', '', 'x']);
    case 4: return S.symbol(r.pick(['1.0', 'x', 'desc:export', 'op:abort']));
    case 5: return r.bytes(r.pick([0, 1, 31, 32, 33, 64, 1024, 1025]));
    case 6: return [];
    case 7: return [BigInt(r.int(3))];
    case 8: return S.struct([]);
    case 9: return S.record(S.symbol(r.pick(DESC_LABELS)), [BigInt(r.int(3))]);
    case 10: return S.record(S.symbol(r.pick(['desc:export', 'desc:answer', 'desc:import-object', 'desc:import-promise'])), [BigInt(r.range(-1, 3))]);
    case 11: return S.record('desc:export', [1n]);
    case 12: return S.record(S.symbol('ocapn-peer'), [S.symbol('tcp'), 'a', false]);
    case 13: return [S.symbol('public-key'), [S.symbol('ecc')]];
    case 14: return BigInt(MAXP) + 1n;
    default: return genValue(r, 2, true);
  }
}

/**
 * Replaces one random node of v (or edits one record's fields/label). A relabelling picks from
 * `opLabels` (default: all ten operation labels), the descriptor labels and two unknown ones.
 */
export function mutate(r: Rng, v: SyrupValue, depth = 0, opLabels: readonly string[] = OP_LABELS): SyrupValue {
  const stop = depth > 0 && r.bool(0.3);
  if (S.isRecord(v) && !stop) {
    const c = r.int(10);
    if (c === 0) return S.record(S.symbol(r.pick([...opLabels, ...DESC_LABELS, 'op:deliver-only', 'op:pick'])), v.fields);
    if (c === 1 && v.fields.length > 0) return S.record(v.label, v.fields.slice(0, -1));
    if (c === 2) return S.record(v.label, [...v.fields, genJunk(r)]);
    if (v.fields.length === 0) return S.record(v.label, [genJunk(r)]);
    const i = r.int(v.fields.length);
    const fs = [...v.fields];
    fs[i] = mutate(r, fs[i] ?? false, depth + 1, opLabels);
    return S.record(v.label, fs);
  }
  if (S.isList(v) && !stop && v.length > 0) {
    const i = r.int(v.length);
    const xs = [...v];
    if (r.bool(0.2)) xs.splice(i, 1);
    else xs[i] = mutate(r, xs[i] ?? false, depth + 1, opLabels);
    return xs;
  }
  if (S.isStruct(v) && !stop && v.entries.length > 0) {
    const i = r.int(v.entries.length);
    const es = [...v.entries];
    const e = es[i];
    if (e !== undefined) es[i] = [e[0], mutate(r, e[1], depth + 1, opLabels)];
    return S.struct(es);
  }
  return genJunk(r);
}

/** mutate() relabelling only to the nine d05fd19 operation labels: the PRNG use of mutate before op:flush. */
export function mutateBase(r: Rng, v: SyrupValue): SyrupValue {
  return mutate(r, v, 0, BASE_OP_LABELS);
}

/**
 * MSG-DEC-1, MSG-DEC-3, MSG-REC-1: a malformed op:flush record. Each shape keeps the label and
 * breaks the row: an arity other than 2, a `to` that is not a desc:export (the Endo draft's
 * bare position among them), a `confirm` that is not an import descriptor, an out-of-range or
 * non-Integer position, or a nested descriptor of the wrong arity.
 */
export function genBadFlush(r: Rng): SyrupValue {
  const flush = S.symbol('op:flush');
  const pos = (): bigint => BigInt(genPosition(r, 0));
  const to = (): SyrupValue => S.record(S.symbol('desc:export'), [pos()]);
  const confirm = (): SyrupValue => S.record(S.symbol(r.pick(['desc:import-object', 'desc:import-promise'])), [pos()]);
  const badPos = (): SyrupValue => r.pick<SyrupValue>([-1n, BigInt(MAXP) + 1n, -(10n ** 20n), 10n ** 20n, 1.0, '1', false, true, new Uint8Array(1), S.symbol('1'), [1n]]);
  const notExport = (): SyrupValue => r.pick<SyrupValue>([
    S.record(S.symbol(r.pick(DESC_LABELS.filter((l) => l !== 'desc:export'))), [pos()]),
    S.record('desc:export', [pos()]),
    S.record(Symbol('desc:export'), [pos()]),
    S.record(S.symbol('desc:Export'), [pos()]),
    pos(), false, true, 'desc:export', [], S.struct([]), S.symbol('desc:export'),
  ]);
  const notImport = (): SyrupValue => r.pick<SyrupValue>([
    S.record(S.symbol(r.pick(DESC_LABELS.filter((l) => l !== 'desc:import-object' && l !== 'desc:import-promise'))), [pos()]),
    S.record('desc:import-object', [pos()]),
    S.record(S.symbol('op:flush'), [to(), confirm()]),
    pos(), false, true, '', [], S.symbol('desc:import-promise'),
  ]);
  switch (r.int(9)) {
    case 0: return S.record(flush, []);
    case 1: return S.record(flush, [r.bool() ? to() : confirm()]);
    case 2: return S.record(flush, [to(), confirm(), genJunk(r)]);
    case 3: return S.record(flush, [pos(), confirm()]); // the Endo draft's <op:flush position resolve-me-desc>
    case 4: return S.record(flush, [notExport(), r.bool() ? confirm() : notImport()]);
    case 5: return S.record(flush, [to(), notImport()]);
    case 6: return S.record(flush, [S.record(S.symbol('desc:export'), [badPos()]), r.bool() ? confirm() : notImport()]);
    case 7: return S.record(flush, [to(), S.record(S.symbol(r.pick(['desc:import-object', 'desc:import-promise'])), [badPos()])]);
    default: return S.record(flush, [
      r.bool() ? S.record(S.symbol('desc:export'), r.bool() ? [] : [pos(), pos()]) : to(),
      r.bool() ? S.record(S.symbol('desc:import-object'), r.bool() ? [] : [pos(), false]) : confirm(),
    ]);
  }
}

/** Random chunking of n bytes (empty chunks allowed). */
export function genSplit(r: Rng, n: number): number[] {
  const out: number[] = [];
  let left = n;
  while (left > 0) {
    const k = r.bool(0.1) ? 0 : Math.min(left, r.bool(0.5) ? r.range(1, 3) : r.range(1, Math.max(1, Math.floor(n / 2))));
    out.push(k);
    left -= k;
  }
  if (r.bool(0.3)) out.push(0);
  return out;
}
