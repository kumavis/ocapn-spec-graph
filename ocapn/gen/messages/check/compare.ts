// Cases for `specgraph compare messages` (method, "Comparing generations"). Not a test: the
// tool runs cases(seed, count) against two generations of the unit, each in its own process,
// and compares canonical outcomes. Written from spec/nodes/messages.md alone.
//
// It imports only the dependencies' contracts and the check helpers that do not import the
// unit (ref.ts, gen.ts, vectors.data.ts): the unit is used only through the `unit` argument of
// run(). Generation depends on (seed, count) only.
//
// ids: the requirement IDs whose text decides a case's outcome. Cases that exercise op:flush
// (an op:flush typed value, a decoded value labelled op:flush, a stream holding such a frame)
// cite MSG-REC-1, MSG-DEC-1 and MSG-DEC-3, the requirements op:flush changed; no other case
// cites them, so that a difference elsewhere is not explained away by that change.
import type * as Unit from '../index.ts';
import * as S from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';
import { TABLES } from './vectors.data.ts';
import type { VectorTable } from './vectors.data.ts';
import { OP_ROWS, DESC_ROWS, DESC_LABELS, MAXP, refOpToSyrup, refDescToSyrup } from './ref.ts';
import { Rng, genOp, genDesc, genValue, mutate, genSplit, genPeer, genBadFlush, genOpFlushBiased } from './gen.ts';
import type { Typed } from './gen.ts';

type U = typeof Unit;
export interface CompareCase { name: string; ids: readonly string[]; run(unit: U): unknown }

// ---------- ids ----------

const FLUSH_IDS = ['MSG-REC-1', 'MSG-DEC-1', 'MSG-DEC-3'] as const;
const DEC_OP = ['MSG-REC-2', 'MSG-TYPE-1', 'MSG-TYPE-2', 'MSG-ERR-1'] as const;
const DEC_DESC = ['MSG-DEC-2', 'MSG-REC-2', 'MSG-TYPE-1', 'MSG-TYPE-2', 'MSG-ERR-1'] as const;
const ENC = ['MSG-ENC-1', 'MSG-ENC-2', 'MSG-REC-2', 'MSG-TYPE-2', 'MSG-ERR-1'] as const;
const WALK = ['MSG-WALK-1', 'MSG-WALK-2', 'MSG-WALK-3', 'MSG-WALK-4', 'MSG-WALK-5', 'MSG-DEC-2', 'MSG-REC-2', 'MSG-TYPE-1', 'MSG-TYPE-2', 'MSG-ERR-1'] as const;
const STREAM = ['MSG-FRAME-2', 'MSG-FRAME-3', 'MSG-FRAME-4', 'MSG-FRAME-5', 'MSG-FRAME-6', 'MSG-FRAME-8', 'MSG-FRAME-10', 'MSG-BYTES-2', ...DEC_OP] as const;

function ids(flush: boolean, ...groups: readonly (readonly string[])[]): readonly string[] {
  const out = new Set<string>(flush ? FLUSH_IDS : []);
  for (const g of groups) for (const id of g) out.add(id);
  return [...out];
}

// ---------- notation (vectors section; the tests' notation.ts imports the unit, this does not) ----------

function hex(s: string): Uint8Array {
  if (s.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(s)) throw new Error(`bad hex: ${s.slice(0, 40)}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return out;
}
function toHex(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += x.toString(16).padStart(2, '0');
  return s;
}
function table(name: string): VectorTable {
  const t = TABLES.find((x) => x.name === name);
  if (t === undefined) throw new Error(`no table ${name}`);
  return t;
}
function code(cell: string): string {
  const m = /^`([\s\S]*)`$/.exec(cell);
  return m ? (m[1] ?? '') : cell;
}
function col(t: VectorTable, row: readonly string[], name: string): string {
  const i = t.header.indexOf(name);
  if (i < 0) throw new Error(`no column ${name} in ${t.name}`);
  return row[i] ?? '';
}

let rawHex: Map<string, string> | undefined;
const expanded = new Map<string, string>();
function raw(): Map<string, string> {
  if (rawHex !== undefined) return rawHex;
  const m = new Map<string, string>();
  for (const r of table('K').rows) m.set(code(r[0] ?? ''), code(r[1] ?? ''));
  for (const n of ['OP', 'DE', 'MF']) {
    const t = table(n);
    for (const r of t.rows) m.set(r[0] ?? '', code(col(t, r, n === 'MF' ? 'input (hex)' : 'hex')));
  }
  rawHex = m;
  return m;
}
function expand(h: string): string {
  return h.replace(/\{([A-Z_0-9]+)\}/g, (_m, name: string) => expandName(name));
}
function expandName(name: string): string {
  const done = expanded.get(name);
  if (done !== undefined) return done;
  const r = raw().get(name);
  if (r === undefined) throw new Error(`no hex for {${name}}`);
  const e = expand(r);
  expanded.set(name, e);
  return e;
}
const hexOf = (name: string): Uint8Array => hex(expandName(name));

const SEED_A = '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20';
const SEED_B = '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60';
const kpCache = new Map<string, C.KeyPair>();
function kp(seed: string): C.KeyPair {
  let k = kpCache.get(seed);
  if (k === undefined) { k = C.keyPairFromSeed(hex(seed)); kpCache.set(seed, k); }
  return k;
}
function nest(k: number): SyrupValue {
  let v: SyrupValue = [];
  for (let i = 0; i < k; i++) v = [v];
  return v;
}

const typedCache = new Map<string, unknown>();
function typedExpr(id: string): string | undefined {
  for (const n of ['OP', 'DE']) {
    const t = table(n);
    const r = t.rows.find((x) => x[0] === id);
    if (r !== undefined) return code(col(t, r, 'typed value'));
  }
  return undefined;
}
function typed(id: string): unknown {
  if (typedCache.has(id)) return typedCache.get(id);
  const e = typedExpr(id);
  if (e === undefined) throw new Error(`no typed value for ${id}`);
  const v = evaluate(e);
  typedCache.set(id, v);
  return v;
}
function evaluate(expr: string): unknown {
  const scope: Record<string, unknown> = {
    hex, toHex, hexOf, nest, kp, A: SEED_A, B: SEED_B,
    LOC_T: L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]),
    symbol: S.symbol, struct: S.struct, record: S.record, encode: S.encode, decode: S.decode,
    peerLocator: L.peerLocator, peerToSyrup: L.peerToSyrup,
    publicKeyToSyrup: C.publicKeyToSyrup, signatureToSyrup: C.signatureToSyrup,
  };
  for (const m of expr.replace(/'(?:[^'\\]|\\.)*'/g, "''").matchAll(/\b(OP|DE)\d+\b/g)) {
    if (!(m[0] in scope)) scope[m[0]] = typed(m[0]);
  }
  const names = Object.keys(scope);
  const f = new Function(...names, `"use strict"; return (${expr});`);
  const r: unknown = Reflect.apply(f, undefined, names.map((n) => scope[n]));
  return r;
}

// ---------- outcomes ----------

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

/** MSG-TYPE-1, as far as the canonical serialisation does not already show it. */
function shapeOk(x: unknown): boolean {
  if (!isObj(x) || !Object.isFrozen(x) || Object.getPrototypeOf(x) !== Object.prototype) return false;
  const type = x['type'];
  if (typeof type !== 'string') return false;
  const row = OP_ROWS[type] ?? DESC_ROWS[type];
  if (row === undefined) return false;
  const keys = Object.keys(x).sort();
  const want = ['type', ...row.map(([n]) => n)].sort();
  if (keys.length !== want.length || keys.some((k, i) => k !== want[i])) return false;
  for (const [name, kind] of row) {
    const v: unknown = x[name];
    switch (kind.k) {
      case 'bytes': case 'pubkey': case 'sig':
        if (!(v instanceof Uint8Array) || Object.getPrototypeOf(v) !== Uint8Array.prototype || v.byteOffset !== 0 || v.buffer.byteLength !== v.byteLength) return false;
        break;
      case 'list': if (!Array.isArray(v) || !Object.isFrozen(v)) return false; break;
      case 'desc': if (!shapeOk(v)) return false; break;
      case 'descOrFalse': if (v !== false && !shapeOk(v)) return false; break;
      default: break;
    }
  }
  return true;
}

/** A MessageError as its code and, for BAD_LOCATOR / BAD_CRYPTO / SYRUP, its cause's code. */
function msgErr(unit: U, e: unknown): unknown {
  if (!(e instanceof unit.MessageError)) throw e;
  const c: unknown = e.cause;
  const out: Record<string, unknown> = { error: e.code };
  if (e.code === 'BAD_LOCATOR' || e.code === 'BAD_CRYPTO' || e.code === 'SYRUP') {
    out['causeClass'] = c instanceof L.LocatorError ? 'LocatorError' : c instanceof C.CryptoError ? 'CryptoError' : c instanceof S.SyrupError ? 'SyrupError' : 'other';
    out['cause'] = isObj(c) ? c['code'] : null;
  } else out['causeUndefined'] = c === undefined;
  return out;
}
function attemptU(unit: U, f: () => unknown): unknown {
  try {
    return { ok: f() };
  } catch (e) {
    return msgErr(unit, e);
  }
}
const typedOut = (v: unknown): unknown => ({ value: v, shape: shapeOk(v) });
const recOut = (r: SyrupValue): unknown => ({ syrup: toHex(S.encode(r)) });

/**
 * compare.ts builds well-typed operations and descriptors (genOp, genDesc, vector rows) or values
 * of the same shape with a value-level fault a well-typed caller can make. These guards check the
 * `type` tag at run time; the rest of the shape is the generators' business.
 */
function isOpValue(x: unknown): x is Unit.Op {
  return isObj(x) && typeof x['type'] === 'string' && Object.hasOwn(OP_ROWS, x['type']);
}
function isDescValue(x: unknown): x is Unit.Descriptor {
  return isObj(x) && typeof x['type'] === 'string' && Object.hasOwn(DESC_ROWS, x['type']);
}
function asOp(x: unknown): Unit.Op {
  if (!isOpValue(x)) throw new Error('compare.ts: not an operation');
  return x;
}
function asDesc(x: unknown): Unit.Descriptor {
  if (!isDescValue(x)) throw new Error('compare.ts: not a descriptor');
  return x;
}

const FLUSH_SYM = S.symbol('op:flush');
const topFlush = (v: SyrupValue): boolean => S.isRecord(v) && v.label === FLUSH_SYM;
const typedFlush = (x: unknown): boolean => isObj(x) && x['type'] === 'op:flush';

// ---------- case builders ----------

function decodeCases(name: string, v: SyrupValue, withBytes: boolean): CompareCase[] {
  const flush = topFlush(v);
  const out: CompareCase[] = [{
    name: `${name}/opFromSyrup`,
    ids: ids(flush, DEC_OP),
    run: (unit) => attemptU(unit, () => typedOut(unit.opFromSyrup(v))),
  }];
  if (withBytes) {
    let bytes: Uint8Array | undefined;
    try { bytes = S.encode(v); } catch { bytes = undefined; }
    if (bytes !== undefined) {
      const b = bytes;
      out.push({ name: `${name}/decodeOp`, ids: ids(flush, DEC_OP, ['MSG-BYTES-2']), run: (unit) => attemptU(unit, () => typedOut(unit.decodeOp(b))) });
    }
  }
  return out;
}
function descDecodeCase(name: string, v: SyrupValue): CompareCase {
  return { name: `${name}/descFromSyrup`, ids: ids(false, topFlush(v) ? ['MSG-REC-1'] : [], DEC_DESC), run: (unit) => attemptU(unit, () => typedOut(unit.descFromSyrup(v))) };
}
function encodeCases(name: string, x: unknown, all: boolean): CompareCase[] {
  const flush = typedFlush(x);
  const o = asOp(x);
  const out: CompareCase[] = [
    { name: `${name}/opToSyrup`, ids: ids(false, flush ? ['MSG-REC-1'] : [], ENC), run: (unit) => attemptU(unit, () => recOut(unit.opToSyrup(o))) },
  ];
  if (all) {
    out.push(
      { name: `${name}/encodeOp`, ids: ids(false, flush ? ['MSG-REC-1'] : [], ENC, ['MSG-BYTES-1']), run: (unit) => attemptU(unit, () => toHex(unit.encodeOp(o))) },
      { name: `${name}/frame`, ids: ids(false, flush ? ['MSG-REC-1'] : [], ENC, ['MSG-BYTES-1', 'MSG-FRAME-1']), run: (unit) => attemptU(unit, () => toHex(unit.frame(o))) },
    );
  }
  return out;
}
/** A valid typed op: decode of its reference encoding, its encodings, normal form and round trip. */
function roundTripCase(name: string, x: Typed, v: SyrupValue): CompareCase {
  const flush = typedFlush(x);
  const o = asOp(x);
  return {
    name,
    ids: ids(flush, DEC_OP, ENC, ['MSG-ENC-3', 'MSG-RT-1', 'MSG-RT-2', 'MSG-BYTES-1', 'MSG-BYTES-2', 'MSG-FRAME-1']),
    run: (unit) => ({
      dec: attemptU(unit, () => typedOut(unit.opFromSyrup(v))),
      enc: attemptU(unit, () => toHex(unit.encodeOp(o))),
      frame: attemptU(unit, () => toHex(unit.frame(o))),
      nf: attemptU(unit, () => typedOut(unit.opFromSyrup(unit.opToSyrup(o)))),
      rt: attemptU(unit, () => toHex(unit.encodeOp(unit.decodeOp(S.encode(v))))),
    }),
  };
}

// ---------- typed faults (as codec.test.ts's invalidate) ----------

function invalidate(r: Rng, x: Typed): Typed {
  const keys = Object.keys(x).filter((k) => k !== 'type');
  const k = r.pick(keys);
  const v = x[k];
  const nums = [-1, 1.5, NaN, Infinity, -Infinity, 2 ** 53, 0, -0, MAXP];
  let nv: unknown;
  if (typeof v === 'number') nv = r.pick(nums);
  else if (v === false && k === 'answerPos') nv = r.pick(nums);
  else if (v instanceof Uint8Array) nv = new Uint8Array(r.pick([0, 1, 31, 32, 33, 63, 64, 65, 1024, 1025]));
  else if (typeof v === 'string') nv = k === 'captpVersion' ? r.pick(['1.1', '', '1.0', '1.0 ']) : v;
  else if (Array.isArray(v)) {
    const arr: unknown[] = [...v];
    if (r.bool() || arr.length === 0) arr.push(r.pick(nums)); else arr[r.int(arr.length)] = r.pick(nums);
    nv = arr;
  } else if (isObj(v) && 'kind' in v) {
    nv = r.pick([
      { kind: 'peer', transport: 'tcp', designator: 'x'.repeat(1025), hints: false },
      { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] },
      genPeer(r),
    ]);
  } else if (isObj(v) && 'type' in v) {
    nv = invalidate(r, v);
  } else nv = v;
  return { ...x, [k]: nv };
}

// ---------- byte mutation ----------

function mutateBytes(r: Rng, bytes: Uint8Array): Uint8Array {
  const b = new Uint8Array(bytes);
  const k = r.int(4);
  if (k === 0) { b[r.int(b.length)] = r.int(256); return b; }
  if (k === 1) { const j = r.int(b.length); return new Uint8Array([...b.subarray(0, j), r.pick([0x2b, 0x2d, 0x3a, 0x22, 0x27, 0x5b, 0x5d, 0x3c, 0x3e, 0x66, 0x74, 0x31]), ...b.subarray(j)]); }
  if (k === 2) { const j = r.int(b.length); return new Uint8Array([...b.subarray(0, j), ...b.subarray(j + 1)]); }
  return b.slice(0, r.int(b.length + 1));
}

// ---------- streams ----------

const enc = new TextEncoder();
const ascii = (s: string): Uint8Array => enc.encode(s);
function concat(parts: readonly Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const frameOf = (p: Uint8Array): Uint8Array => concat([ascii(`${p.length}:`), p]);

/** True when some complete frame of s (scanning headers as MSG-FRAME-2 does) holds an op:flush record. */
function streamHasFlush(s: Uint8Array): boolean {
  let p = 0;
  while (p < s.length) {
    let i = p;
    let n = 0;
    let digits = 0;
    for (; i < s.length; i++) {
      const b = s[i] ?? 0;
      if (b >= 0x30 && b <= 0x39 && digits < 12) { n = n * 10 + (b - 0x30); digits++; } else break;
    }
    if (digits === 0 || s[i] !== 0x3a) return false;
    const end = i + 1 + n;
    if (end > s.length) return false;
    try {
      if (topFlush(S.decode(s.subarray(i + 1, end), { maxValueBytes: 2 ** 52 }))) return true;
    } catch {
      // not a value: no op:flush here
    }
    p = end;
  }
  return false;
}

function genStream(r: Rng, flushy: boolean): Uint8Array {
  const g = (): Typed => (flushy ? genOpFlushBiased(r, 0.5) : genOp(r));
  const frameOp = (): Uint8Array => frameOf(S.encode(refEncodeSafe(g())));
  const parts: Uint8Array[] = [];
  const n = r.range(0, 4);
  for (let i = 0; i < n; i++) parts.push(frameOp());
  if (r.bool(0.6)) {
    switch (r.int(9)) {
      case 0: parts.push(ascii(r.pick(['01:', '00:', ':', 'x', ' ', '+', '5+', '0:', '1:t', '9999999999', '268435457']))); break;
      case 1: try { parts.push(frameOf(S.encode(genBadFlush(r)))); } catch { parts.push(ascii('x')); } break;
      case 2: try { parts.push(frameOf(S.encode(mutate(r, refEncodeSafe(g()))))); } catch { parts.push(ascii('x')); } break;
      case 3: parts.push(frameOf(concat([S.encode(refEncodeSafe(g())), ascii('t')]))); break;
      case 4: { const f = frameOp(); parts.push(f.subarray(0, r.int(f.length))); break; }
      case 5: { const f = new Uint8Array(frameOp()); f[r.int(f.length)] = r.int(256); parts.push(f); break; }
      case 6: parts.push(frameOf(S.encode(S.record(S.symbol(r.pick(DESC_LABELS)), [1n])))); break;
      case 7: parts.push(frameOf(r.bytes(r.range(1, 12)))); break;
      default: parts.push(frameOf(S.encode(S.encode(refEncodeSafe(g()))))); break;
    }
  }
  const m = r.range(0, 2);
  for (let i = 0; i < m; i++) parts.push(frameOp());
  return concat(parts);
}
/** The wire record of a typed value built by the generators (always valid), by the reference model. */
function refEncodeSafe(x: Typed): SyrupValue {
  return String(x['type']).startsWith('op:') ? refOpToSyrup(x) : refDescToSyrup(x);
}

interface FrameOptsGiven { maxFrameBytes?: number; maxDepth?: number; maxIntegerDigits?: number }
function genFrameOpts(r: Rng): FrameOptsGiven | undefined {
  if (r.bool(0.5)) return undefined;
  const o: FrameOptsGiven = {};
  if (r.bool()) o.maxFrameBytes = r.range(1, 300);
  if (r.bool(0.4)) o.maxDepth = r.range(0, 6);
  if (r.bool(0.4)) o.maxIntegerDigits = r.range(1, 20);
  return o;
}
function chunksOf(s: Uint8Array, lens: readonly number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  let o = 0;
  for (const l of lens) { out.push(s.slice(o, o + l)); o += l; }
  return out;
}
/** The integer properties of an options cell (a FrameDecoderOptions literal). */
function frameOptsOf(x: unknown): FrameOptsGiven {
  if (!isObj(x)) throw new Error('compare.ts: options cell is not an object');
  const o: FrameOptsGiven = {};
  const n = (k: string): number | undefined => (typeof x[k] === 'number' ? x[k] : undefined);
  const f = n('maxFrameBytes');
  const d = n('maxDepth');
  const i = n('maxIntegerDigits');
  if (f !== undefined) o.maxFrameBytes = f;
  if (d !== undefined) o.maxDepth = d;
  if (i !== undefined) o.maxIntegerDigits = i;
  return o;
}

/** Pushes the chunks; per push: delivered ops, how it ended, pending. */
function runStream(unit: U, chunks: readonly unknown[], options: FrameOptsGiven | undefined): unknown {
  const log: unknown[] = [];
  const d = options === undefined ? unit.createFrameDecoder((op) => { log.push(op); }) : unit.createFrameDecoder((op) => { log.push(op); }, options);
  const out: unknown[] = [];
  let last: unknown;
  for (const c of chunks) {
    const before = log.length;
    let end: unknown = 'returned';
    try {
      // a chunk is a Uint8Array except where a vector row pushes something else through `unknown`
      Reflect.apply(d.push, d, [c]);
    } catch (e) {
      if (last !== undefined && e === last) end = 'same error';
      else if (e instanceof unit.MessageError) { end = msgErr(unit, e); last = e; }
      else end = { threw: e instanceof TypeError ? 'TypeError' : e instanceof RangeError ? 'RangeError' : 'other' };
    }
    out.push({ delivered: log.slice(before).map(typedOut), end, pending: d.pending });
  }
  return out;
}

// ---------- fixed families ----------

function vectorCases(): CompareCase[] {
  const out: CompareCase[] = [];
  const OPt = table('OP');
  for (const r of OPt.rows) {
    const id = r[0] ?? '';
    const v = S.decode(hex(expand(code(col(OPt, r, 'hex')))));
    out.push(...decodeCases(`vec/${id}`, v, true), ...encodeCases(`vec/${id}`, typed(id), true));
  }
  const DEt = table('DE');
  for (const r of DEt.rows) {
    const id = r[0] ?? '';
    const v = S.decode(hex(expand(code(col(DEt, r, 'hex')))));
    const x = asDesc(typed(id));
    out.push(descDecodeCase(`vec/${id}`, v), {
      name: `vec/${id}/descToSyrup`, ids: ENC, run: (unit) => attemptU(unit, () => recOut(unit.descToSyrup(x))),
    });
  }
  const MFt = table('MF');
  for (const r of MFt.rows) {
    const id = r[0] ?? '';
    const v = S.decode(hex(expand(code(col(MFt, r, 'input (hex)')))));
    if (col(MFt, r, 'function') === 'opFromSyrup') out.push(...decodeCases(`vec/${id}`, v, true));
    else out.push(descDecodeCase(`vec/${id}`, v));
  }
  const TEt = table('TE');
  for (const r of TEt.rows) {
    const id = r[0] ?? '';
    const x = evaluate(code(col(TEt, r, 'argument')));
    if (col(TEt, r, 'call') === 'opToSyrup') out.push(...encodeCases(`vec/${id}`, x, true));
    else {
      const d = asDesc(x);
      out.push({ name: `vec/${id}/descToSyrup`, ids: ENC, run: (unit) => attemptU(unit, () => recOut(unit.descToSyrup(d))) });
    }
  }
  const FRt = table('FR');
  for (const r of FRt.rows) {
    const id = r[0] ?? '';
    const cell = col(FRt, r, 'chunks pushed, in order');
    let chunks: unknown[];
    if (cell.startsWith("FR2's")) {
      const fr2 = FRt.rows.find((x) => x[0] === 'FR2') ?? [];
      chunks = [...hex(code(col(FRt, fr2, 'chunks pushed, in order')))].map((b) => Uint8Array.of(b));
    } else {
      chunks = [];
      for (const m of cell.matchAll(/`([^`]*)`( \(through `unknown`\))?|empty/g)) {
        if (m[0] === 'empty') chunks.push(new Uint8Array(0));
        else if (m[2] !== undefined) chunks.push(evaluate(m[1] ?? ''));
        else chunks.push(hex(m[1] ?? ''));
      }
    }
    const optCell = code(col(FRt, r, 'options'));
    const options = optCell === '' ? undefined : frameOptsOf(evaluate(optCell));
    out.push({ name: `vec/${id}/stream`, ids: ids(false, STREAM, ['MSG-FRAME-9', 'MSG-OPT-1']), run: (unit) => runStream(unit, chunks, options) });
  }
  return out;
}

/** MSG-REC-1 / MSG-DEC-1 / MSG-DEC-3: the op:flush row, field by field, both sides of each check. */
function flushBoundaryCases(): CompareCase[] {
  const out: CompareCase[] = [];
  const rec = (label: string, fields: readonly SyrupValue[]): SyrupValue => S.record(S.symbol(label), fields);
  const exp = (p: bigint): SyrupValue => rec('desc:export', [p]);
  const imo = (p: bigint): SyrupValue => rec('desc:import-object', [p]);
  const imp = (p: bigint): SyrupValue => rec('desc:import-promise', [p]);
  const F = (fields: readonly SyrupValue[]): SyrupValue => S.record(FLUSH_SYM, fields);
  const add = (name: string, v: SyrupValue): void => { out.push(...decodeCases(`flush/${name}`, v, true)); };
  const descRows: Record<string, string> = {
    'desc:import-object': 'DE1', 'desc:import-promise': 'DE4', 'desc:export': 'DE7', 'desc:answer': 'DE10',
    'desc:handoff-give': 'DE13', 'desc:sig-envelope': 'DE19', 'desc:handoff-receive': 'DE16',
  };
  for (const [l, row] of Object.entries(descRows)) {
    add(`to-${l}`, F([S.decode(hexOf(row)), imp(7n)]));
    add(`confirm-${l}`, F([exp(3n), S.decode(hexOf(row))]));
  }
  const junk: readonly (readonly [string, SyrupValue])[] = [
    ['false', false], ['true', true], ['int0', 0n], ['int4', 4n], ['float', 1.0], ['string', 'desc:export'], ['bytes', new Uint8Array(1)],
    ['list', [exp(1n)]], ['struct', S.struct([])], ['symbol', S.symbol('desc:export')], ['string-label', S.record('desc:export', [1n])],
    ['Export-label', rec('desc:Export', [1n])], ['error-label', rec('desc:error', [1n])], ['nested-flush', F([exp(1n), imo(2n)])],
  ];
  for (const [n, j] of junk) {
    add(`to-${n}`, F([j, imo(2n)]));
    add(`confirm-${n}`, F([exp(1n), j]));
  }
  for (let k = 0; k <= 4; k++) if (k !== 2) add(`arity-${k}`, F([exp(1n), imo(2n), false, false].slice(0, k)));
  add('arity-1-confirm', F([imo(2n)]));
  add('arity-3-bad', F([false, false, false]));
  for (const p of [0n, 1n, BigInt(MAXP) - 1n, BigInt(MAXP), BigInt(MAXP) + 1n, -1n, -(10n ** 30n)]) {
    add(`to-pos-${p}`, F([exp(p), imo(1n)]));
    add(`confirm-pos-${p}`, F([exp(1n), imp(p)]));
  }
  add('to-pos-float', F([rec('desc:export', [1.0]), imo(1n)]));
  add('confirm-pos-string', F([exp(1n), rec('desc:import-object', ['1'])]));
  add('to-arity-0', F([rec('desc:export', []), imo(1n)]));
  add('to-arity-2', F([rec('desc:export', [1n, 2n]), imo(1n)]));
  add('confirm-arity-0', F([exp(1n), rec('desc:import-promise', [])]));
  add('order-range-before-type', F([exp(-1n), false]));
  add('order-type-before-range', F([false, imo(-1n)]));
  add('order-arity-before-range', F([rec('desc:export', []), imo(-1n)]));
  add('endo-shape', F([4n, imo(12n)]));
  add('endo-shape-promise', F([0n, imp(1n)]));
  add('unregistered-label', S.record(Symbol('op:flush'), [exp(1n), imo(2n)]));
  add('string-label', S.record('op:flush', [exp(1n), imo(2n)]));
  add('Flush-label', rec('op:Flush', [exp(1n), imo(2n)]));
  add('in-listen-target', rec('op:listen', [F([exp(1n), imo(2n)]), imo(2n), false]));
  out.push(descDecodeCase('flush/as-descriptor', F([exp(1n), imo(2n)])));
  const T = (to: number, ck: string, c: number): Typed => ({ type: 'op:flush', to: { type: 'desc:export', position: to }, confirm: { type: ck, position: c } });
  for (const [n, x] of [
    ['typed-zero', T(0, 'desc:import-object', 0)], ['typed-neg-zero', T(-0, 'desc:import-promise', -0)], ['typed-max', T(MAXP, 'desc:import-promise', MAXP)],
    ['typed-to-neg', T(-1, 'desc:import-object', 1)], ['typed-confirm-neg', T(1, 'desc:import-object', -1)], ['typed-to-frac', T(1.5, 'desc:import-object', 1)],
    ['typed-confirm-nan', T(1, 'desc:import-promise', NaN)], ['typed-to-inf', T(Infinity, 'desc:import-object', 1)], ['typed-confirm-2^53', T(1, 'desc:import-promise', 2 ** 53)],
    ['typed-extras', { ...T(1, 'desc:import-object', 2), extra: 1, to: { type: 'desc:export', position: 1, more: 'x' } }],
  ] as const) {
    out.push(...encodeCases(`flush/${n}`, x, true));
    const o = asOp(x);
    out.push({ name: `flush/${n}/nf`, ids: ids(true, ENC, DEC_OP, ['MSG-ENC-3', 'MSG-RT-2']), run: (unit) => attemptU(unit, () => typedOut(unit.opFromSyrup(unit.opToSyrup(o)))) });
  }
  const good: Unit.Op = { type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: 2 } };
  const bad: Unit.Op = { type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: -1 } };
  for (const md of [1, 2, -1]) {
    out.push({ name: `flush/encodeOp-maxDepth-${md}`, ids: ids(false, ['MSG-REC-1', 'MSG-BYTES-1', 'MSG-BYTES-3'], ENC), run: (unit) => attemptU(unit, () => toHex(unit.encodeOp(good, { maxDepth: md }))) });
  }
  out.push({ name: 'flush/encodeOp-error-before-options', ids: ids(false, ['MSG-REC-1', 'MSG-BYTES-1'], ENC), run: (unit) => attemptU(unit, () => toHex(unit.encodeOp(bad, { maxDepth: -1 }))) });
  out.push({ name: 'flush/decodeOp-digits-16', ids: ids(true, DEC_OP, ['MSG-BYTES-2', 'MSG-BYTES-3']), run: (unit) => attemptU(unit, () => typedOut(unit.decodeOp(hexOf('OP31'), { maxIntegerDigits: 16 }))) });
  out.push({ name: 'flush/decodeOp-digits-15', ids: ids(true, DEC_OP, ['MSG-BYTES-2', 'MSG-BYTES-3']), run: (unit) => attemptU(unit, () => typedOut(unit.decodeOp(hexOf('OP31'), { maxIntegerDigits: 15 }))) });
  // walking an op:flush record inside args: an ordinary container (decided by the walk, not by the op row)
  const fr = F([exp(1n), imo(2n)]);
  out.push({ name: 'flush/walk-ordinary-container', ids: WALK, run: (unit) => attemptU(unit, () => ({ c: unit.collectDescriptors([S.symbol('m'), fr, fr]).map(typedOut), m: unit.mapDescriptors(fr, (_d, i) => BigInt(i)) })) });
  return out;
}

function optionAndSigCases(): CompareCase[] {
  const out: CompareCase[] = [];
  const bads: readonly (readonly [string, unknown])[] = [
    ['undef', undefined], ['neg', -1], ['negzero', -0], ['zero', 0], ['one', 1], ['frac', 1.5], ['nan', NaN], ['str', '1'], ['big', 1001], ['max', 1000], ['inf', Infinity],
  ];
  for (const [n, md] of bads) {
    // deliberately any value for the option (MSG-OPT-1 validates it): called through Reflect.apply
    const o: Record<string, unknown> = { maxDepth: md };
    out.push({ name: `opt/traversal-${n}`, ids: ['MSG-OPT-1', 'MSG-WALK-3'], run: (unit) => attemptU(unit, () => {
      const a: unknown = Reflect.apply(unit.collectDescriptors, undefined, [1n, o]);
      const b: unknown = Reflect.apply(unit.collectDescriptors, undefined, [[], o]);
      return [a, b].length;
    }) });
  }
  for (const [k, vals] of [
    ['maxFrameBytes', [undefined, 0, 1, 1073741824, 1073741825, 1.5, -0]],
    ['maxDepth', [undefined, -1, 0, 1000, 1001]],
    ['maxIntegerDigits', [undefined, 0, 1, 100000, 100001]],
  ] as const) {
    for (const [vi, v] of vals.entries()) {
      // deliberately any value for the option (MSG-OPT-1 validates it): called through Reflect.apply
      const o: Record<string, unknown> = { [k]: v };
      out.push({ name: `opt/frame-${k}-${vi}-${Object.is(v, -0) ? '-0' : String(v)}`, ids: ['MSG-OPT-1'], run: (unit) => attemptU(unit, () => {
        const d: unknown = Reflect.apply(unit.createFrameDecoder, undefined, [() => undefined, o]);
        return isObj(d) ? d['pending'] : d;
      }) });
    }
  }
  const d13 = asDesc(typed('DE13'));
  const d19 = asDesc(typed('DE19'));
  const o1 = asOp(typed('OP1'));
  const o3 = asOp(typed('OP3'));
  if (d13.type !== 'desc:handoff-give' || d19.type !== 'desc:sig-envelope' || o1.type !== 'op:start-session' || o3.type !== 'op:start-session') throw new Error('vector rows changed');
  const give = d13;
  const loc = L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]);
  out.push(
    { name: 'sig/buildStartSession-A', ids: ['MSG-SIG-1', 'MSG-SIG-2', 'MSG-ENC-3', 'MSG-TYPE-1'], run: (unit) => attemptU(unit, () => typedOut(unit.buildStartSession(kp(SEED_A).privateKey, loc))) },
    { name: 'sig/verifyStartSession-OP3', ids: ['MSG-SIG-1', 'MSG-SIG-3'], run: (unit) => attemptU(unit, () => unit.verifyStartSession(o3)) },
    { name: 'sig/verifyStartSession-OP1', ids: ['MSG-SIG-1', 'MSG-SIG-3'], run: (unit) => attemptU(unit, () => unit.verifyStartSession(o1)) },
    { name: 'sig/signEnvelope-give-B', ids: ['MSG-SIG-4', 'MSG-ENC-3', 'MSG-TYPE-1'], run: (unit) => attemptU(unit, () => typedOut(unit.signEnvelope(kp(SEED_B).privateKey, give))) },
    { name: 'sig/verifyEnvelope-DE19', ids: ['MSG-SIG-5'], run: (unit) => attemptU(unit, () => [kp(SEED_A).publicKey, kp(SEED_B).publicKey].map((k) => unit.verifyEnvelope(k, d19))) },
    { name: 'sig/myLocationRecord', ids: ['MSG-SIG-1'], run: (unit) => attemptU(unit, () => recOut(unit.myLocationRecord(loc))) },
    { name: 'const', ids: ['MSG-CONST-1'], run: (unit) => [unit.MAX_POSITION, unit.MAX_GIFT_ID_LENGTH, unit.CAPTP_VERSION] },
  );
  return out;
}

// ---------- random families ----------

type Family = (r: Rng, i: number) => CompareCase;

const randomFamilies: readonly (readonly [string, number, Family])[] = [
  // valid typed ops of all ten rows (op:flush about one in ten), full round trip
  ['valid-op', 18, (r, i) => {
    const x = genOp(r);
    return roundTripCase(`rand/valid-op/${i}/${String(x['type'])}`, x, refEncodeSafe(x));
  }],
  ['valid-flush', 4, (r, i) => {
    const x = genOp(r, 'op:flush');
    return roundTripCase(`rand/valid-flush/${i}`, x, refEncodeSafe(x));
  }],
  ['valid-desc', 6, (r, i) => {
    const x = genDesc(r);
    const v = refEncodeSafe(x);
    const d = asDesc(x);
    return {
      name: `rand/valid-desc/${i}/${String(x['type'])}`,
      ids: ids(false, DEC_DESC, ENC, ['MSG-ENC-3', 'MSG-RT-1', 'MSG-RT-2']),
      run: (unit) => ({
        dec: attemptU(unit, () => typedOut(unit.descFromSyrup(v))),
        enc: attemptU(unit, () => recOut(unit.descToSyrup(d))),
        nf: attemptU(unit, () => typedOut(unit.descFromSyrup(unit.descToSyrup(d)))),
      }),
    };
  }],
  // Syrup-level mutations of all ten rows and of descriptors
  ['mut-op', 20, (r, i) => {
    let v = mutate(r, refEncodeSafe(genOp(r)));
    if (r.bool(0.3)) v = mutate(r, v);
    const [c] = decodeCases(`rand/mut-op/${i}`, v, false);
    if (c === undefined) throw new Error('no case');
    return c;
  }],
  ['mut-desc', 8, (r, i) => {
    let v = mutate(r, refEncodeSafe(genDesc(r)));
    if (r.bool(0.3)) v = mutate(r, v);
    return descDecodeCase(`rand/mut-desc/${i}`, v);
  }],
  ['bad-flush', 8, (r, i) => {
    const [c] = decodeCases(`rand/bad-flush/${i}`, genBadFlush(r), false);
    if (c === undefined) throw new Error('no case');
    return c;
  }],
  // byte-level mutations through decodeOp
  ['mut-bytes', 12, (r, i) => {
    const x = genOp(r);
    const m = mutateBytes(r, S.encode(refEncodeSafe(x)));
    let flush = false;
    try { flush = topFlush(S.decode(m)); } catch { flush = false; }
    return { name: `rand/mut-bytes/${i}`, ids: ids(flush, DEC_OP, ['MSG-BYTES-2']), run: (unit) => attemptU(unit, () => typedOut(unit.decodeOp(m))) };
  }],
  // typed faults through opToSyrup / encodeOp / frame and descToSyrup
  ['typed-fault', 12, (r, i) => {
    const useOp = r.bool(0.7);
    let x = useOp ? genOp(r) : genDesc(r);
    x = invalidate(r, x);
    if (r.bool(0.3)) x = invalidate(r, x);
    if (useOp) {
      const flush = typedFlush(x);
      const o = asOp(x);
      return {
        name: `rand/typed-fault/${i}/${String(x['type'])}`,
        ids: ids(false, flush ? ['MSG-REC-1'] : [], ENC, ['MSG-BYTES-1', 'MSG-FRAME-1']),
        run: (unit) => ({
          rec: attemptU(unit, () => recOut(unit.opToSyrup(o))),
          enc: attemptU(unit, () => toHex(unit.encodeOp(o))),
          frame: attemptU(unit, () => toHex(unit.frame(o))),
        }),
      };
    }
    const d = asDesc(x);
    return { name: `rand/typed-fault/${i}/${String(x['type'])}`, ids: ENC, run: (unit) => attemptU(unit, () => recOut(unit.descToSyrup(d))) };
  }],
  // descriptor traversal over random values with valid and malformed occurrences
  ['walk', 6, (r, i) => {
    const gen = (depth: number): SyrupValue => {
      if (depth <= 0 || r.bool(0.3)) {
        if (r.bool(0.35)) { const d = refEncodeSafe(genDesc(r)); return r.bool(0.1) ? mutate(r, d) : d; }
        if (r.bool(0.05)) return refEncodeSafe(genOp(r, 'op:flush'));
        return genValue(r, 0);
      }
      const n = r.int(4);
      const kids: SyrupValue[] = [];
      for (let k = 0; k < n; k++) kids.push(gen(depth - 1));
      const c = r.int(3);
      if (c === 0) return kids;
      if (c === 1) return S.struct(kids.map((k) => [k, gen(0)] as const));
      return S.record(r.bool(0.8) ? S.symbol(r.pick(['x', 'desc:error', 'ocapn-peer', 'op:flush'])) : gen(0), kids);
    };
    const v = gen(r.range(1, 5));
    const md = r.bool(0.7) ? undefined : r.range(0, 6);
    const o = md === undefined ? undefined : { maxDepth: md };
    return {
      name: `rand/walk/${i}`,
      ids: md === undefined ? WALK : ids(false, WALK, ['MSG-OPT-1']),
      run: (unit) => ({
        collect: attemptU(unit, () => unit.collectDescriptors(v, o).map(typedOut)),
        map: attemptU(unit, () => {
          let calls = 0;
          const m = unit.mapDescriptors(v, (_d, k) => { calls++; return BigInt(k); }, o);
          return { m, calls };
        }),
      }),
    };
  }],
  // frame streams of all ten rows (op:flush favoured in half), in a random chunking
  ['stream', 6, (r, i) => {
    const s = genStream(r, r.bool());
    const opts = genFrameOpts(r);
    const lens = r.bool(0.2) ? Array.from({ length: s.length }, () => 1) : genSplit(r, s.length);
    const chunks = chunksOf(s, [...lens, 0]);
    return { name: `rand/stream/${i}`, ids: ids(streamHasFlush(s), STREAM, opts === undefined ? [] : ['MSG-OPT-1']), run: (unit) => runStream(unit, chunks, opts) };
  }],
];

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let n = 0;
  const fixed = [...flushBoundaryCases(), ...vectorCases(), ...optionAndSigCases()];
  for (const c of fixed) {
    if (n >= count) return;
    yield c;
    n++;
  }
  const left = count - n;
  if (left <= 0) return;
  const total = randomFamilies.reduce((a, [, w]) => a + w, 0);
  const r = new Rng(seed);
  // a fixed quota per family, then the rounding remainder to the first families
  const quotas = randomFamilies.map(([, w]) => Math.floor((left * w) / total));
  let rest = left - quotas.reduce((a, b) => a + b, 0);
  for (let k = 0; rest > 0; k = (k + 1) % quotas.length, rest--) quotas[k] = (quotas[k] ?? 0) + 1;
  // interleave the families so that a short run still samples each
  const done = randomFamilies.map(() => 0);
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (let k = 0; k < randomFamilies.length; k++) {
      const fam = randomFamilies[k];
      const d = done[k] ?? 0;
      if (fam === undefined || d >= (quotas[k] ?? 0)) continue;
      done[k] = d + 1;
      progressed = true;
      yield fam[2](r, d);
    }
  }
}

// ---------- bench (MSG-RES-1 targets) ----------

export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: U, n: number): unknown }> {
  const gcCache = new Map<number, SyrupValue>();
  const gc = (n: number): SyrupValue => {
    let v = gcCache.get(n);
    if (v === undefined) {
      v = S.record(S.symbol('op:gc-exports'), [Array.from({ length: n }, (_x, i) => BigInt(i)), Array.from({ length: n }, (_x, i) => BigInt(i + 1))]);
      gcCache.set(n, v);
    }
    return v;
  };
  const occ = (n: number): SyrupValue => Array.from({ length: n }, (_x, i) => S.record(S.symbol(i % 2 === 0 ? 'desc:export' : 'desc:import-promise'), [BigInt(i)]));
  const flushStream = (n: number): Uint8Array => {
    const f = frameOf(hexOf('OP30'));
    const out = new Uint8Array(f.length * Math.max(1, Math.floor(n / f.length)));
    for (let o = 0; o + f.length <= out.length; o += f.length) out.set(f, o);
    return out;
  };
  return [
    { name: 'opFromSyrup gc-exports n entries', sizes: [1000, 8000], run: (unit, n) => unit.opFromSyrup(gc(n)) },
    { name: 'collectDescriptors n occurrences', sizes: [1000, 8000], run: (unit, n) => unit.collectDescriptors(occ(n)).length },
    { name: 'frame decoder: n bytes of op:flush frames, one byte per push', sizes: [2000, 16000], run: (unit, n) => {
      const s = flushStream(n);
      let k = 0;
      const d = unit.createFrameDecoder(() => { k++; });
      for (let i = 0; i < s.length; i++) d.push(s.subarray(i, i + 1));
      return k;
    } },
  ];
}
