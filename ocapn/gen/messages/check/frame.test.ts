// Stream framing (MSG-FRAME-*): requirement tests and reference property tests
// (split independence, onOp throwing, re-entrant push, chunk mutation).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import { frame, encodeOp, createFrameDecoder, MessageError } from '../index.ts';
import type { Op, FrameDecoder, FrameDecoderOptions } from '../index.ts';
import { Rng, genOp, genBaseOp, genDesc, mutate, genSplit, genOpFlushBiased, genBadFlush } from './gen.ts';
import type { Typed } from './gen.ts';
import {
  analyzeStream, simulatePushes, refEncodeOp, refDescToSyrup, refOpToSyrup, DEFAULT_FRAME_OPTS, BASE_OP_LABELS, OP_LABELS,
} from './ref.ts';
import type { FrameOpts, StreamAnalysis, PushOutcome } from './ref.ts';
import { assertMatchesRef, throwsMsg, checkTypeShape, concat, errCode } from './helpers.ts';
import { hex, toHex, hexOf, typed } from './notation.ts';

const enc = new TextEncoder();
const ascii = (s: string): Uint8Array => enc.encode(s);

function isOp(x: unknown): x is Op {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('op:');
}
function op(x: unknown): Op { assert.ok(isOp(x)); return x; }

// ---------- stream generator ----------

function frameOf(payload: Uint8Array): Uint8Array {
  return concat([ascii(`${payload.length}:`), payload]);
}

/**
 * The operations a generated stream carries: the nine d05fd19 rows (the tests citing none of the
 * requirements op:flush changed; the PRNG use is what it was before op:flush) or all ten rows
 * with op:flush favoured (the MSG-REC-1 / MSG-DEC-1 stream test).
 */
interface OpSource { readonly op: (r: Rng) => Typed; readonly labels: readonly string[]; readonly badFlush: boolean }
const BASE_SOURCE: OpSource = { op: genBaseOp, labels: BASE_OP_LABELS, badFlush: false };
const FLUSH_SOURCE: OpSource = { op: (r) => genOpFlushBiased(r, 0.5), labels: OP_LABELS, badFlush: true };

function genFaultPart(r: Rng, src: OpSource = BASE_SOURCE): Uint8Array {
  const genOp = src.op;
  if (src.badFlush && r.bool(0.3)) {
    try { return frameOf(S.encode(genBadFlush(r))); } catch { return ascii('x'); }
  }
  switch (r.int(16)) {
    case 0: return ascii(r.pick(['01:', '00:', ':', 'x', ' ', '+', '-', '"', '5+', '1 :']));
    case 1: return ascii('1:t');
    case 2: return frameOf(concat([refEncodeOp(genOp(r)), ascii('t')]));
    case 3: return ascii('0:');
    case 4: return frameOf(S.encode(refDescToSyrup(genDesc(r))));
    case 5: case 6: case 7: {
      try { return frameOf(S.encode(mutate(r, refOpToSyrup(genOp(r)), 0, src.labels))); } catch { return ascii('x'); }
    }
    case 8: return frameOf(r.bytes(r.range(1, 20)));
    case 9: return ascii(r.pick(['9999999999', '268435457', '1073741825:', '99999999999999']));
    case 10: {
      let v: S.SyrupValue = [];
      for (let i = 0; i < r.range(1, 10); i++) v = [v];
      return frameOf(S.encode(S.record(S.symbol('op:deliver'), [S.record(S.symbol('desc:export'), [0n]), [v], false, false])));
    }
    case 11: return frameOf(S.encode(S.record(S.symbol('op:abort'), [10n ** BigInt(r.range(1, 30))])));
    case 12: { const f = frameOf(refEncodeOp(genOp(r))); return f.subarray(0, r.int(f.length)); }
    case 13: { const f = new Uint8Array(frameOf(refEncodeOp(genOp(r)))); f[r.int(f.length)] = r.int(256); return f; }
    case 14: return frameOf(S.encode(S.record(S.symbol('op:abort'), ['x'.repeat(r.range(100, 400))])));
    default: return frameOf(S.encode(S.encode(refOpToSyrup(genOp(r)))));
  }
}

function genStream(r: Rng, src: OpSource = BASE_SOURCE): Uint8Array {
  const genOp = src.op;
  const parts: Uint8Array[] = [];
  const n = r.range(0, 5);
  for (let i = 0; i < n; i++) parts.push(frameOf(refEncodeOp(genOp(r))));
  if (r.bool(0.6)) parts.push(genFaultPart(r, src));
  const m = r.range(0, 2);
  for (let i = 0; i < m; i++) parts.push(frameOf(refEncodeOp(genOp(r))));
  if (r.bool(0.3)) { const f = frameOf(refEncodeOp(genOp(r))); parts.push(f.subarray(0, r.int(f.length))); }
  return concat(parts);
}

function genOpts(r: Rng): { readonly ref: FrameOpts; readonly given: FrameDecoderOptions | undefined } {
  if (r.bool(0.4)) return { ref: DEFAULT_FRAME_OPTS, given: undefined };
  const given: { maxFrameBytes?: number; maxDepth?: number; maxIntegerDigits?: number } = {};
  if (r.bool()) given.maxFrameBytes = r.range(1, 600);
  if (r.bool(0.4)) given.maxDepth = r.range(0, 8);
  if (r.bool(0.4)) given.maxIntegerDigits = r.range(1, 20);
  return {
    ref: {
      maxFrameBytes: given.maxFrameBytes ?? DEFAULT_FRAME_OPTS.maxFrameBytes,
      maxDepth: given.maxDepth ?? DEFAULT_FRAME_OPTS.maxDepth,
      maxIntegerDigits: given.maxIntegerDigits ?? DEFAULT_FRAME_OPTS.maxIntegerDigits,
    },
    given,
  };
}

function chunksOf(s: Uint8Array, lens: readonly number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  let o = 0;
  for (const l of lens) { out.push(s.slice(o, o + l)); o += l; }
  return out;
}

// ---------- harness ----------

interface Behaviour {
  readonly throwsAt?: ReadonlySet<number>;
  readonly throwMessageError?: boolean;
  readonly reentrant?: boolean;
  readonly scribble?: boolean;
  readonly junkPushes?: boolean;
  readonly views?: boolean;
}
interface Observed {
  readonly delivered: unknown[];
  readonly threw: boolean;
  readonly err: unknown;
  readonly pending: number;
}

function run(r: Rng, a: StreamAnalysis | null, chunks: readonly Uint8Array[], given: FrameDecoderOptions | undefined, b: Behaviour, label: string): { obs: Observed[]; thrown: Map<number, unknown> } {
  const log: unknown[] = [];
  const thrown = new Map<number, unknown>();
  let d: FrameDecoder | undefined;
  let avail = 0;
  const ends: number[] = a === null ? [] : a.ops.map((x) => x.end);
  let current: Uint8Array | undefined;
  const onOp = (o: Op): void => {
    const k = log.length;
    log.push(o);
    assert.ok(d !== undefined);
    if (ends.length > 0) {
      // during onOp, pending counts the bytes after the frame being delivered
      const e = ends[k];
      if (e !== undefined) assert.equal(d.pending, avail - e, `${label}: pending inside onOp ${k}`);
    }
    if (b.reentrant) {
      const before = d.pending;
      const args: unknown[] = [new Uint8Array(0), hexOf('OP10'), frame(op(typed('OP10'))), null, 'x'];
      const a = args[r.int(args.length)];
      // narrow: deliberately any argument; the re-entrancy check comes first
      assert.throws(() => d?.push(a as Uint8Array), (e: unknown) => e instanceof TypeError && !(e instanceof MessageError), `${label}: re-entrant push`);
      assert.equal(d.pending, before, `${label}: re-entrant push changes nothing`);
      assert.equal(log.length, k + 1, `${label}: re-entrant push delivers nothing`);
    }
    if (b.scribble && current !== undefined) current.fill(0x78);
    if (b.throwsAt?.has(k)) {
      const x = b.throwMessageError ? new MessageError('FRAME_SYNTAX', `cb ${k}`) : new Error(`cb ${k}`);
      thrown.set(k, x);
      throw x;
    }
  };
  d = given === undefined ? createFrameDecoder(onOp) : createFrameDecoder(onOp, given);
  const obs: Observed[] = [];
  const isFailed = (): boolean => obs.some((o) => o.threw && o.err instanceof MessageError && ![...thrown.values()].includes(o.err));
  for (const c0 of chunks) {
    if (b.junkPushes && r.bool(0.2)) {
      const p: number = d.pending;
      const before: number = log.length;
      const junk: unknown[] = [null, undefined, 'ab', [1, 2], new ArrayBuffer(2), new DataView(new ArrayBuffer(1))];
      let jerr: unknown;
      // narrow: deliberately not a Uint8Array
      try { d.push(junk[r.int(junk.length)] as Uint8Array); } catch (e) { jerr = e; }
      if (!isFailed()) {
        assert.ok(jerr instanceof TypeError && !(jerr instanceof MessageError), `${label}: junk push TypeError`);
        assert.equal(d.pending, p, `${label}: junk push changes nothing`);
      }
      assert.equal(log.length, before, `${label}: junk push delivers nothing`);
    }
    let c = c0;
    if (b.views) {
      const big = Buffer.alloc(c0.length + 6, 0x78);
      big.set(c0, 3);
      c = big.subarray(3, 3 + c0.length);
    }
    current = c;
    const before = log.length;
    let threw = false;
    let err: unknown;
    if (!isFailed()) avail += c.length;
    try { d.push(c); } catch (e) { threw = true; err = e; }
    if (b.scribble) c.fill(0x2b);
    obs.push({ delivered: log.slice(before), threw, err, pending: d.pending });
  }
  return { obs, thrown };
}

function compare(a: StreamAnalysis, sim: readonly PushOutcome[], got: { obs: Observed[]; thrown: Map<number, unknown> }, label: string): void {
  let firstErr: unknown;
  sim.forEach((s, i) => {
    const o = got.obs[i];
    assert.ok(o !== undefined);
    const l = `${label} push ${i}`;
    assert.deepStrictEqual(o.delivered, s.delivered.map((k) => a.ops[k]?.op), `${l}: delivered`);
    for (const x of o.delivered) checkTypeShape(x, l);
    switch (s.end) {
      case 'ok': assert.ok(!o.threw, `${l}: returned (got ${errCode(o.err)})`); break;
      case 'onop': {
        const k = s.delivered[s.delivered.length - 1] ?? -1;
        assert.ok(o.threw && o.err === got.thrown.get(k), `${l}: onOp's exception propagated unchanged`);
        break;
      }
      case 'fault':
        assert.ok(o.threw, `${l}: expected ${a.fault?.err.code ?? ''}`);
        assert.ok(a.fault !== null);
        assertMatchesRef(o.err, a.fault.err, l);
        firstErr = o.err;
        break;
      case 'same':
        assert.ok(o.threw && o.err === firstErr, `${l}: identical error object`);
        break;
    }
    assert.equal(o.pending, s.pending, `${l}: pending`);
  });
}

// ---------- property tests ----------

test('MSG-FRAME-2, MSG-FRAME-3, MSG-FRAME-4, MSG-FRAME-5, MSG-FRAME-6, MSG-FRAME-8, MSG-FRAME-10: random streams in random chunkings agree with the reference', () => {
  const r = new Rng(4242);
  let faults = 0;
  for (let i = 0; i < 300; i++) {
    const s = genStream(r);
    const o = genOpts(r);
    const a = analyzeStream(s, o.ref);
    if (a.fault !== null) faults++;
    const splits: number[][] = [[s.length], Array.from({ length: s.length }, () => 1)];
    for (let k = 0; k < 4; k++) splits.push(genSplit(r, s.length));
    const outcomes: string[] = [];
    for (const lens of splits) {
      const extra = [...lens, 0, 0];
      const got = run(r, a, chunksOf(s, extra), o.given, {}, `stream ${i}`);
      compare(a, simulatePushes(a, extra), got, `stream ${i} split ${lens.length}`);
      // split independence, directly: same operations, same error code
      const delivered = got.obs.flatMap((x) => x.delivered);
      const err = got.obs.find((x) => x.threw);
      outcomes.push(JSON.stringify([delivered.length, err === undefined ? null : errCode(err.err)]));
    }
    assert.equal(new Set(outcomes).size, 1, `stream ${i}: split independence`);
  }
  assert.ok(faults > 100, `faults ${faults}`);
});

test('MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-FRAME-4, MSG-FRAME-5, MSG-FRAME-6, MSG-FRAME-8, MSG-FRAME-10: streams carrying op:flush frames, valid and malformed, agree with the reference in every chunking', () => {
  const r = new Rng(4277);
  let flushDelivered = 0;
  let flushFaults = 0;
  for (let i = 0; i < 300; i++) {
    const s = genStream(r, FLUSH_SOURCE);
    const o = genOpts(r);
    const a = analyzeStream(s, o.ref);
    flushDelivered += a.ops.filter((x) => x.op['type'] === 'op:flush').length;
    if (a.fault !== null && a.fault.err.code !== 'SYRUP' && !a.fault.err.code.startsWith('FRAME')) flushFaults++;
    const splits: number[][] = [[s.length], Array.from({ length: s.length }, () => 1)];
    for (let k = 0; k < 3; k++) splits.push(genSplit(r, s.length));
    const outcomes: string[] = [];
    for (const lens of splits) {
      const extra = [...lens, 0];
      const got = run(r, a, chunksOf(s, extra), o.given, {}, `flush stream ${i}`);
      compare(a, simulatePushes(a, extra), got, `flush stream ${i} split ${lens.length}`);
      const delivered = got.obs.flatMap((x) => x.delivered);
      const err = got.obs.find((x) => x.threw);
      outcomes.push(JSON.stringify([delivered.length, err === undefined ? null : errCode(err.err)]));
    }
    assert.equal(new Set(outcomes).size, 1, `flush stream ${i}: split independence`);
  }
  assert.ok(flushDelivered > 200, `op:flush frames delivered (${flushDelivered})`);
  assert.ok(flushFaults > 50, `opFromSyrup faults (${flushFaults})`);
});

test('MSG-REC-1, MSG-FRAME-1: frame(op:flush) is encode(encodeOp(op)); its header passes iff n <= maxFrameBytes', () => {
  const r = new Rng(5577);
  for (let i = 0; i < 100; i++) {
    const x = op(genOp(r, 'op:flush'));
    let p: Uint8Array = new Uint8Array(0);
    let f: Uint8Array = new Uint8Array(0);
    try { p = encodeOp(x); f = frame(x); } catch (e) { assert.fail(`flush ${i}: unexpected throw ${errCode(e)}`); }
    assert.equal(toHex(p), toHex(refEncodeOp(x)));
    assert.equal(toHex(f), toHex(concat([ascii(String(p.length)), Uint8Array.of(0x3a), p])));
    const log: unknown[] = [];
    const push = (d: FrameDecoder): void => {
      try { d.push(f); } catch (e) { assert.fail(`flush ${i}: push threw ${errCode(e)}`); }
    };
    push(createFrameDecoder((o) => { log.push(o); }, { maxFrameBytes: p.length }));
    assert.deepStrictEqual(log, [x]);
    checkTypeShape(log[0], `flush ${i}`);
    throwsMsg(() => createFrameDecoder(() => undefined, { maxFrameBytes: p.length - 1 }).push(f), 'FRAME_TOO_LARGE');
  }
});

test('MSG-FRAME-9, MSG-FRAME-10: onOp throwing (any value, MessageError included) propagates; decoder continues', () => {
  const r = new Rng(777);
  for (let i = 0; i < 200; i++) {
    const s = genStream(r);
    const o = genOpts(r);
    const a = analyzeStream(s, o.ref);
    const throwsAt = new Set<number>();
    for (let k = 0; k < a.ops.length; k++) if (r.bool(0.5)) throwsAt.add(k);
    const lens = [...genSplit(r, s.length), ...Array.from({ length: throwsAt.size + 2 }, () => 0)];
    const got = run(r, a, chunksOf(s, lens), o.given, { throwsAt, throwMessageError: r.bool(0.3) }, `stream ${i}`);
    compare(a, simulatePushes(a, lens, throwsAt), got, `stream ${i}`);
  }
});

test('MSG-FRAME-9: re-entrant push throws TypeError, accepts nothing, changes no state', () => {
  const r = new Rng(888);
  for (let i = 0; i < 150; i++) {
    const s = genStream(r);
    const o = genOpts(r);
    const a = analyzeStream(s, o.ref);
    const lens = [...genSplit(r, s.length), 0];
    const got = run(r, a, chunksOf(s, lens), o.given, { reentrant: true }, `stream ${i}`);
    compare(a, simulatePushes(a, lens), got, `stream ${i}`);
  }
});

test('MSG-FRAME-5, MSG-FRAME-8: chunk mutation, views, Buffers and junk pushes have no effect', () => {
  const r = new Rng(999);
  for (let i = 0; i < 150; i++) {
    const s = genStream(r);
    const o = genOpts(r);
    const a = analyzeStream(s, o.ref);
    const lens = [...genSplit(r, s.length), 0];
    const got = run(r, a, chunksOf(s, lens), o.given, { scribble: true, views: r.bool(), junkPushes: true }, `stream ${i}`);
    compare(a, simulatePushes(a, lens), got, `stream ${i}`);
  }
});

test('MSG-FRAME-3: random header bytes agree with the reference', () => {
  const r = new Rng(31337);
  const alphabet = ascii('0123456789::x +');
  for (let i = 0; i < 2000; i++) {
    const n = r.range(1, 14);
    const s = new Uint8Array(n);
    for (let k = 0; k < n; k++) s[k] = alphabet[r.int(alphabet.length)] ?? 0x30;
    const max = r.pick([1, 5, 9, 10, 99, 100, 1000, 268435456, 1073741824]);
    const a = analyzeStream(s, { ...DEFAULT_FRAME_OPTS, maxFrameBytes: max });
    const lens = genSplit(r, n);
    const got = run(r, a, chunksOf(s, lens), { maxFrameBytes: max }, {}, `hdr ${i}`);
    compare(a, simulatePushes(a, lens), got, `hdr ${toHex(s)} max ${max}`);
  }
});

// ---------- requirement tests ----------

test('MSG-FRAME-1: frame(op) is encode(encodeOp(op)); its header passes iff n <= maxFrameBytes', () => {
  const r = new Rng(55);
  for (let i = 0; i < 100; i++) {
    const x = op(genBaseOp(r));
    const p = encodeOp(x);
    const f = frame(x);
    assert.equal(toHex(f), toHex(S.encode(p)));
    assert.equal(toHex(f), toHex(concat([ascii(String(p.length)), Uint8Array.of(0x3a), p])));
    const log: unknown[] = [];
    createFrameDecoder((o) => { log.push(o); }, { maxFrameBytes: p.length }).push(f);
    assert.equal(log.length, 1);
    if (p.length > 1) throwsMsg(() => createFrameDecoder(() => undefined, { maxFrameBytes: p.length - 1 }).push(f), 'FRAME_TOO_LARGE');
    createFrameDecoder((o) => { log.push(o); }).push(f);
    assert.deepStrictEqual(log[1], log[0]);
  }
  throwsMsg(() => frame(op(typed('OP10')), { maxOutputBytes: 28 }), 'SYRUP', 'LIMIT_SIZE');
  throwsMsg(() => frame({ type: 'op:gc-answers', answerPositions: [-1] }, { maxDepth: -1 }), 'OUT_OF_RANGE');
  assert.throws(() => frame(op(typed('OP10')), { maxDepth: 1001 }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError));
});

test('MSG-FRAME-4: payload decoded with the decoder maxDepth and maxIntegerDigits', () => {
  const deep = (k: number): Uint8Array => {
    let v: S.SyrupValue = [];
    for (let i = 1; i < k; i++) v = [v];
    return frame({ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [v], answerPos: false, resolveMe: false }, { maxDepth: 1000 });
  };
  // record depth 1, args depth 2, k nested lists inside: innermost at depth k + 2
  for (const md of [0, 1, 2, 5, 127, 128, 129]) {
    const k = Math.max(1, md - 2);
    const f = deep(k);
    const need = k + 2;
    const opts = { maxDepth: md };
    if (need <= md) createFrameDecoder(() => undefined, opts).push(f);
    else throwsMsg(() => createFrameDecoder(() => undefined, opts).push(f), 'SYRUP', 'LIMIT_DEPTH');
  }
  throwsMsg(() => createFrameDecoder(() => undefined).push(deep(127)), 'SYRUP', 'LIMIT_DEPTH');
  createFrameDecoder(() => undefined).push(deep(126));
  const digits = (n: number): Uint8Array => frame({ type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [10n ** BigInt(n - 1)], answerPos: false, resolveMe: false });
  createFrameDecoder(() => undefined).push(digits(1024));
  throwsMsg(() => createFrameDecoder(() => undefined).push(digits(1025)), 'SYRUP', 'LIMIT_DIGITS');
  createFrameDecoder(() => undefined, { maxIntegerDigits: 1025 }).push(digits(1025));
  throwsMsg(() => createFrameDecoder(() => undefined, { maxIntegerDigits: 3 }).push(digits(4)), 'SYRUP', 'LIMIT_DIGITS');
  // the decoded operation goes through opFromSyrup unchanged
  throwsMsg(() => createFrameDecoder(() => undefined).push(ascii('0:')), 'SYRUP', 'TRUNCATED');
  throwsMsg(() => createFrameDecoder(() => undefined).push(hex('313a74')), 'NOT_RECORD');
  throwsMsg(() => createFrameDecoder(() => undefined).push(frameOf(hexOf('MF95'))), 'LIST_LENGTH_MISMATCH');
  throwsMsg(() => createFrameDecoder(() => undefined).push(frameOf(hexOf('MF61'))), 'BAD_LOCATOR', 'BAD_HINT');
});

test('MSG-FRAME-4: an inner length prefix beyond N is TRUNCATED, except LIMIT_SIZE past 2^52 (SYRUP-DEC-2) or for a string/symbol over 536870888 (SYRUP-DEC-7)', () => {
  // [stream, cause]; every stream is one complete frame whose payload is short, so the
  // expected outcome is reached without allocating anything large.
  const cases: readonly (readonly [string, string])[] = [
    // "2:9:" -- a 2-byte payload "9:" announcing a 9-byte ByteArray: incomplete, not oversized.
    ['2:9:', 'TRUNCATED'],
    ['4:100:', 'TRUNCATED'],
    ['3:20"', 'TRUNCATED'],
    // the examples of the text
    ['18:99999999999999999:', 'LIMIT_SIZE'],
    ['10:999999999"', 'LIMIT_SIZE'],
    ['10:999999999:', 'TRUNCATED'],
    ['10:536870888"', 'TRUNCATED'],
    // the SYRUP-DEC-7 boundary, string and symbol; byte arrays have no such limit
    ['10:536870889"', 'LIMIT_SIZE'],
    ["10:536870888'", 'TRUNCATED'],
    ["10:536870889'", 'LIMIT_SIZE'],
    ["10:999999999'", 'LIMIT_SIZE'],
    ['10:536870889:', 'TRUNCATED'],
    // nested inside a list: the same rule, not only for a top-level value
    ['12:[t536870889"', 'LIMIT_SIZE'],
    ['12:[t536870888"', 'TRUNCATED'],
    ['12:[t536870889:', 'TRUNCATED'],
    // the SYRUP-DEC-2 boundary: "<L>:" is 17 bytes, so its encoding ends at 17 + L; 2^52 - 17 = 4503599627370479
    ['17:4503599627370479:', 'TRUNCATED'],
    ['17:4503599627370480:', 'LIMIT_SIZE'],
    ['17:4503599627370480"', 'LIMIT_SIZE'],
  ];
  for (const [s, cause] of cases) {
    const n = Number(s.slice(0, s.indexOf(':')));
    // maxFrameBytes plays no part: the tightest frame limit, the default and the largest
    const optss: (FrameDecoderOptions | undefined)[] = [undefined, { maxFrameBytes: n }, { maxFrameBytes: 1073741824 }];
    for (const opts of optss) {
      throwsMsg(() => createFrameDecoder(() => undefined, opts).push(ascii(s)), 'SYRUP', cause, `${s} ${JSON.stringify(opts)}`);
    }
    // the reference agrees
    const a = analyzeStream(ascii(s));
    assert.equal(a.fault?.err.cause, cause, `${s}: reference`);
    // raised when the payload's last byte arrives, not before
    const d = createFrameDecoder(() => undefined);
    const b = ascii(s);
    for (let i = 0; i < b.length - 1; i++) d.push(b.subarray(i, i + 1));
    assert.equal(d.pending, b.length - 1, `${s}: nothing raised before the last byte`);
    throwsMsg(() => d.push(b.subarray(b.length - 1)), 'SYRUP', cause, `${s} byte by byte`);
  }
});

test('MSG-FRAME-8: a failed decoder rethrows the identical error without examining its argument', () => {
  const log: unknown[] = [];
  const d = createFrameDecoder((o) => { log.push(o); });
  const e1 = throwsMsg(() => d.push(concat([frame(op(typed('OP10'))), ascii('x'), frame(op(typed('OP10')))])), 'FRAME_SYNTAX');
  assert.equal(log.length, 1);
  const p = d.pending;
  assert.equal(p, 1 + frame(op(typed('OP10'))).length);
  let touched = false;
  const spy = new Proxy(new Uint8Array(4), {
    get(t, k) { touched = true; return Reflect.get(t, k); },
    getPrototypeOf(t) { touched = true; return Reflect.getPrototypeOf(t); },
    has(t, k) { touched = true; return Reflect.has(t, k); },
  });
  const args: unknown[] = [frame(op(typed('OP10'))), new Uint8Array(0), null, undefined, 'x', spy];
  for (const a of args) {
    let err: unknown;
    // narrow: deliberately any argument; a failed decoder does not look at it
    try { d.push(a as Uint8Array); } catch (e) { err = e; }
    assert.equal(err, e1);
    assert.equal(d.pending, p);
  }
  assert.equal(touched, false, 'argument not examined');
  assert.equal(log.length, 1, 'onOp never called again');
});

test('MSG-FRAME-8: a TypeError push on a live decoder changes nothing', () => {
  const log: unknown[] = [];
  const d = createFrameDecoder((o) => { log.push(o); });
  const f = frame(op(typed('OP16')));
  d.push(f.subarray(0, 5));
  const bads: unknown[] = [null, undefined, 'x', [1], new ArrayBuffer(3), new Uint16Array(2), 7];
  for (const b of bads) {
    // narrow: deliberately not a Uint8Array
    assert.throws(() => d.push(b as Uint8Array), (e: unknown) => e instanceof TypeError && !(e instanceof MessageError));
    assert.equal(d.pending, 5);
  }
  d.push(f.subarray(5));
  assert.deepStrictEqual(log, [typed('OP16')]);
  assert.equal(d.pending, 0);
});

test('MSG-FRAME-9: re-entrancy through another decoder; other decoders usable inside onOp', () => {
  const f = frame(op(typed('OP10')));
  const seen: unknown[] = [];
  let d1: FrameDecoder | undefined;
  const d2 = createFrameDecoder(() => {
    assert.throws(() => d1?.push(new Uint8Array(0)), TypeError);
    seen.push('d2');
  });
  d1 = createFrameDecoder((o) => {
    seen.push(o);
    d2.push(f);
    assert.equal(d2.pending, 0);
  });
  d1.push(concat([f, f]));
  assert.deepStrictEqual(seen, [typed('OP10'), 'd2', typed('OP10'), 'd2']);
  assert.equal(d1.pending, 0);
});

test('MSG-FRAME-9: after onOp throws, the rest of the chunk is examined only by the next push', () => {
  const X = new Error('stop');
  const log: unknown[] = [];
  const d = createFrameDecoder((o) => { log.push(o); if (log.length === 1) throw X; });
  const f = frame(op(typed('OP10')));
  assert.throws(() => d.push(concat([f, ascii('x')])), (e: unknown) => e === X);
  assert.equal(d.pending, 1);
  assert.equal(log.length, 1);
  throwsMsg(() => d.push(new Uint8Array(0)), 'FRAME_SYNTAX');
  assert.equal(d.pending, 1);
});

test('MSG-FRAME-6: pending before any push and around deliveries', () => {
  const f10 = frame(op(typed('OP10')));
  const f16 = frame(op(typed('OP16')));
  const inside: number[] = [];
  const d = createFrameDecoder(() => { inside.push(d.pending); });
  assert.equal(d.pending, 0);
  d.push(concat([f10, f16, f10.subarray(0, 4)]));
  assert.deepStrictEqual(inside, [f16.length + 4, 4]);
  assert.equal(d.pending, 4);
  d.push(f10.subarray(4));
  assert.equal(d.pending, 0);
});

test('MSG-FRAME-7: after a push that returns, pending <= 11 + maxFrameBytes', () => {
  const r = new Rng(66);
  for (let i = 0; i < 200; i++) {
    const max = r.range(1, 50);
    const d = createFrameDecoder(() => undefined, { maxFrameBytes: max });
    const n = r.range(0, max);
    const s = concat([ascii(`${n}:`), r.bytes(Math.max(0, n - 1))]);
    try { d.push(s); } catch { continue; }
    assert.ok(d.pending <= 11 + max);
  }
  const d = createFrameDecoder(() => undefined, { maxFrameBytes: 1073741824 });
  d.push(ascii('1073741824:'));
  d.push(new Uint8Array(1000));
  assert.equal(d.pending, 1011);
});

test('MSG-OPT-1: frame decoder options validated at creation, before onOp, read once', () => {
  const ranges: [keyof FrameDecoderOptions, number, number][] = [['maxFrameBytes', 1, 1073741824], ['maxDepth', 0, 1000], ['maxIntegerDigits', 1, 100000]];
  for (const [k, lo, hi] of ranges) {
    for (const v of [lo, hi]) assert.equal(createFrameDecoder(() => undefined, { [k]: v }).pending, 0);
    const bads: unknown[] = [lo - 1, hi + 1, lo + 0.5, NaN, Infinity, -Infinity, String(lo), BigInt(lo), null, true];
    for (const b of bads) {
      assert.throws(() => createFrameDecoder(() => undefined, { [k]: b }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError), `${k}=${String(b)}`);
      const notFn: unknown = 5;
      // narrow: deliberately not a function, the options are checked first
      assert.throws(() => createFrameDecoder(notFn as (o: Op) => void, { [k]: b }), RangeError);
    }
    assert.equal(createFrameDecoder(() => undefined, { [k]: undefined }).pending, 0);
  }
  assert.equal(createFrameDecoder(() => undefined, { maxDepth: -0 }).pending, 0);
  throwsMsg(() => createFrameDecoder(() => undefined, { maxDepth: -0 }).push(frame(op(typed('OP10')))), 'SYRUP', 'LIMIT_DEPTH');
  const badFns: unknown[] = [5, null, undefined, 'f', {}];
  for (const f of badFns) {
    // narrow: deliberately not a function
    assert.throws(() => createFrameDecoder(f as (o: Op) => void), (e: unknown) => e instanceof TypeError && !(e instanceof MessageError));
  }
  // options read once
  const o: { maxFrameBytes?: number; maxDepth?: number } = { maxFrameBytes: 100, maxDepth: 0 };
  const d = createFrameDecoder(() => undefined, o);
  o.maxFrameBytes = 1;
  o.maxDepth = 100;
  throwsMsg(() => d.push(frame(op(typed('OP10')))), 'SYRUP', 'LIMIT_DEPTH');
  // unknown properties ignored
  const u = { maxFrameBytes: 50, other: 'x' };
  assert.equal(createFrameDecoder(() => undefined, u).pending, 0);
});

test('MSG-FRAME-5: a delivered op is final even if a later byte in the same chunk is bad; chunk bytes copied', () => {
  const f = frame(op(typed('OP10')));
  const c = concat([f, f.subarray(0, 10)]);
  const log: unknown[] = [];
  const d = createFrameDecoder((o) => { log.push(o); c.fill(0x78); });
  d.push(c);
  d.push(f.subarray(10));
  assert.deepStrictEqual(log, [typed('OP10'), typed('OP10')]);
  void hex;
});
