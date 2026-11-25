// Targeted checks of stream framing (MSG-FRAME-*) and frame decoder options (MSG-OPT-1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { encode, SyrupError } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { createFrameDecoder, frame, encodeOp, MessageError } from '../index.ts';
import type { FrameDecoder, Op } from '../index.ts';
import { OP4, OP7, OP10, OP16, OP18 } from './vectors.ts';
import { ascii, concat } from './hex.ts';
import { assertMsgError, assertTypedShape, callUnknown, catchError } from './util.ts';

function pushAll(d: FrameDecoder, chunks: readonly Uint8Array[]): Op[] {
  const out: Op[] = [];
  for (const c of chunks) out.push(...d.push(c));
  return out;
}

test('MSG-OPT-1: frame decoder options: each property validated; ranges 1..2^30, 0..1000, 1..100000', () => {
  const good = [{ maxFrameBytes: 1 }, { maxFrameBytes: 1073741824 }, { maxDepth: 0 }, { maxDepth: 1000 },
    { maxIntegerDigits: 1 }, { maxIntegerDigits: 100000 }, {}, { other: 1 }];
  for (const o of good) assert.equal(createFrameDecoder(o).pending, 0);
  assert.equal(createFrameDecoder(undefined).pending, 0);
  assert.equal(callUnknown(createFrameDecoder, []) !== undefined, true);
  const bad: unknown[] = [5, 'x', true, () => ({}), { maxFrameBytes: -0 }, { maxFrameBytes: NaN }, { maxFrameBytes: 16n },
    { maxDepth: -1 }, { maxDepth: 0.5 }, { maxDepth: null }, { maxIntegerDigits: 100001 }, { maxIntegerDigits: Infinity },
    { maxIntegerDigits: '5' }, { maxFrameBytes: 2 ** 31 }];
  for (const o of bad) {
    const e = catchError(() => callUnknown(createFrameDecoder, o));
    assert.ok(e instanceof RangeError && !(e instanceof MessageError), JSON.stringify(o, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v)));
  }
});
test('MSG-OPT-1: frame decoder options: -0 means 0 for maxDepth; inherited properties count; read once at creation', () => {
  const d0 = createFrameDecoder({ maxDepth: -0 });
  assertMsgError(() => d0.push(frame(OP10)), 'SYRUP', 'LIMIT_DEPTH');
  const d2 = callUnknown(createFrameDecoder, Object.create({ maxFrameBytes: 28 }));
  if (typeof d2 !== 'object' || d2 === null) assert.fail();
  const push: unknown = Reflect.get(d2, 'push');
  if (typeof push !== 'function') assert.fail();
  const e2 = catchError(() => Reflect.apply(push, d2, [frame(OP10)]));
  assert.ok(e2 instanceof MessageError && e2.code === 'FRAME_TOO_LARGE');
  // mutating the prototype after creation changes nothing
  const proto = { maxFrameBytes: 29 };
  const d3 = callUnknown(createFrameDecoder, Object.create(proto));
  proto.maxFrameBytes = 28;
  if (typeof d3 !== 'object' || d3 === null) assert.fail();
  const push3: unknown = Reflect.get(d3, 'push');
  if (typeof push3 !== 'function') assert.fail();
  const r3: unknown = Reflect.apply(push3, d3, [frame(OP10)]);
  assert.deepStrictEqual(r3, [OP10]);
});
test('MSG-OPT-1: frame decoder defaults: maxDepth 128 and maxIntegerDigits 1024 apply to payloads', () => {
  let deep: SyrupValue = [];
  for (let i = 0; i < 126; i++) deep = [deep]; // record 1, args 2, then 127 lists: innermost depth 129
  const op129: Op = { type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [deep] };
  assertMsgError(() => createFrameDecoder().push(frame(op129)), 'SYRUP', 'LIMIT_DEPTH');
  const op128: Op = { type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [[[]]] };
  assert.equal(createFrameDecoder().push(frame(op128)).length, 1);
  let d128: SyrupValue = [];
  for (let i = 0; i < 125; i++) d128 = [d128];
  assert.equal(createFrameDecoder().push(frame({ ...op129, args: [d128] })).length, 1);
  const big1024: Op = { type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [10n ** 1023n] };
  const big1025: Op = { ...big1024, args: [10n ** 1024n] };
  assert.equal(createFrameDecoder().push(frame(big1024)).length, 1);
  assertMsgError(() => createFrameDecoder().push(frame(big1025)), 'SYRUP', 'LIMIT_DIGITS');
  assertMsgError(() => createFrameDecoder({ maxIntegerDigits: 1023 }).push(frame(big1024)), 'SYRUP', 'LIMIT_DIGITS');
});

test('MSG-FRAME-1: frame applies no size limit; it is encode(encodeOp(op))', () => {
  const op: Op = { type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [new Uint8Array(16777300)] };
  const f = frame(op);
  const p = encodeOp(op);
  assert.equal(f.length, String(p.length).length + 1 + p.length);
  assert.deepStrictEqual(f.subarray(0, String(p.length).length + 1), ascii(`${p.length}:`));
  for (const o of [OP4, OP7, OP18]) assert.deepStrictEqual(frame(o), encode(encodeOp(o)));
  assertMsgError(() => createFrameDecoder().push(f.subarray(0, 9)), 'FRAME_TOO_LARGE');
  assert.equal(createFrameDecoder({ maxFrameBytes: p.length }).push(f).length, 1);
});
test('MSG-FRAME-2: a stream is a sequence of frames; the header is decimal digits and a colon', () => {
  const ops = [OP10, OP16, OP4, OP7, OP18];
  const s = concat(ops.map((o) => frame(o)));
  assert.deepStrictEqual(createFrameDecoder().push(s), ops);
  // a payload whose bytes look like headers
  const op: Op = { type: 'op:abort', reason: '12:34:' };
  assert.deepStrictEqual(createFrameDecoder().push(concat([frame(op), frame(op)])), [op, op]);
});
test('MSG-FRAME-3: header errors at the byte that reveals them, in the specified order', () => {
  for (const b of ['"', "'", '<', '[', '{', '+', '-', 't', 'f', 'D', 'F', ' ', '\n', '>', ']', '}', '/', ';']) {
    assertMsgError(() => createFrameDecoder().push(ascii(b)), 'FRAME_SYNTAX');
    const d = createFrameDecoder();
    assert.deepStrictEqual(d.push(ascii('12')), []);
    assertMsgError(() => d.push(ascii(b)), 'FRAME_SYNTAX');
    assert.equal(d.pending, 2);
  }
  // ':' with no digits, also after a complete frame
  const d = createFrameDecoder();
  assert.deepStrictEqual(d.push(frame(OP10)), [OP10]);
  assertMsgError(() => d.push(ascii(':')), 'FRAME_SYNTAX');
  // leading zero beats too-large
  const z = createFrameDecoder({ maxFrameBytes: 1 });
  assert.deepStrictEqual(z.push(ascii('0')), []);
  assertMsgError(() => z.push(ascii('5')), 'FRAME_SYNTAX');
  assertMsgError(() => createFrameDecoder().push(ascii('00')), 'FRAME_SYNTAX');
  // too large at the first offending digit
  assertMsgError(() => createFrameDecoder({ maxFrameBytes: 5 }).push(ascii('6')), 'FRAME_TOO_LARGE');
  const t = createFrameDecoder({ maxFrameBytes: 99 });
  assert.deepStrictEqual(t.push(ascii('99')), []);
  assertMsgError(() => t.push(ascii('9')), 'FRAME_TOO_LARGE');
  assert.equal(t.pending, 2);
  // with the largest maximum the header never exceeds 11 bytes
  const m = createFrameDecoder({ maxFrameBytes: 1073741824 });
  assert.deepStrictEqual(m.push(ascii('1073741824')), []);
  assert.equal(m.pending, 10);
  const m2 = createFrameDecoder({ maxFrameBytes: 1073741824 });
  assert.deepStrictEqual(m2.push(ascii('107374182')), []);
  assertMsgError(() => m2.push(ascii('5')), 'FRAME_TOO_LARGE');
  assertMsgError(() => createFrameDecoder({ maxFrameBytes: 1073741824 }).push(ascii('10737418240')), 'FRAME_TOO_LARGE');
  // an error byte inside a chunk fails that chunk even if the chunk continues
  assertMsgError(() => createFrameDecoder().push(ascii('1x:t')), 'FRAME_SYNTAX');
});
test('MSG-FRAME-4: the payload is decoded when its last byte arrives (or at the colon for N = 0)', () => {
  const f = frame(OP10);
  const d = createFrameDecoder();
  assert.deepStrictEqual(d.push(f.subarray(0, f.length - 1)), []);
  assert.equal(d.pending, f.length - 1);
  const r = d.push(f.subarray(f.length - 1));
  assert.deepStrictEqual(r, [OP10]);
  for (const op of r) assertTypedShape(op);
  const z = createFrameDecoder();
  assert.deepStrictEqual(z.push(ascii('0')), []);
  const e = assertMsgError(() => z.push(ascii(':')), 'SYRUP', 'TRUNCATED');
  assert.ok(e.cause instanceof SyrupError);
  // an invalid payload fails only at its last byte
  const bad = concat([ascii('3:'), ascii('5+t')]);
  const b = createFrameDecoder();
  assert.deepStrictEqual(b.push(bad.subarray(0, 4)), []);
  assertMsgError(() => b.push(bad.subarray(4)), 'SYRUP', 'TRAILING_BYTES');
  // opFromSyrup errors are thrown unchanged
  assertMsgError(() => createFrameDecoder().push(encode(encode([1n]))), 'NOT_RECORD');
  assertMsgError(() => createFrameDecoder().push(encode(encode(OP_GC_BAD))), 'LIST_LENGTH_MISMATCH');
});
const OP_GC_BAD: SyrupValue = { kind: 'record', label: { kind: 'symbol', name: 'op:gc-exports' }, fields: [[1n], []] };
test('MSG-FRAME-5: each push returns a new frozen array, also when empty', () => {
  const d = createFrameDecoder();
  const a = d.push(new Uint8Array(0));
  const b = d.push(new Uint8Array(0));
  const c = d.push(ascii('2'));
  assert.ok(Object.isFrozen(a) && Object.isFrozen(b) && Object.isFrozen(c));
  assert.notEqual(a, b);
  assert.notEqual(b, c);
  assert.deepStrictEqual([a, b, c], [[], [], []]);
});
test('MSG-FRAME-5: a failing push returns nothing (discarding earlier ops in its chunk); later pushes rethrow the identical error', () => {
  const d = createFrameDecoder();
  assert.deepStrictEqual(d.push(frame(OP16)), [OP16]);
  const e = catchError(() => d.push(concat([frame(OP10), frame(OP10), ascii('x')])));
  assert.ok(e instanceof MessageError && e.code === 'FRAME_SYNTAX');
  assert.equal(d.pending, 0);
  for (const arg of [frame(OP10), new Uint8Array(0), undefined, null, 'str', 42, {}]) {
    assert.equal(catchError(() => callUnknown(d.push.bind(d), arg)), e);
    assert.equal(d.pending, 0);
  }
});
test('MSG-FRAME-5: on a live decoder a non-Uint8Array chunk throws TypeError and changes nothing; Buffers and views are accepted', () => {
  const f = frame(OP10);
  const d = createFrameDecoder();
  assert.deepStrictEqual(d.push(f.subarray(0, 5)), []);
  for (const bad of ['abc', [0x32], undefined, null, new Uint16Array(4), f.buffer, new DataView(f.buffer), 5]) {
    const e = catchError(() => callUnknown(d.push.bind(d), bad));
    assert.ok(e instanceof TypeError && !(e instanceof MessageError), String(bad));
    assert.equal(d.pending, 5);
  }
  assert.deepStrictEqual(d.push(Buffer.from(f.subarray(5))), [OP10]);
  const big = new Uint8Array(f.length + 10).fill(0x78);
  big.set(f, 5);
  assert.deepStrictEqual(createFrameDecoder().push(big.subarray(5, 5 + f.length)), [OP10]);
});
test('MSG-FRAME-5: push keeps no reference to a chunk (payload and header bytes)', () => {
  const f = frame(OP18);
  for (let cut = 1; cut < f.length; cut++) {
    const d = createFrameDecoder();
    const first = new Uint8Array(f.subarray(0, cut));
    d.push(first);
    first.fill(0x78);
    assert.deepStrictEqual(d.push(new Uint8Array(f.subarray(cut))), [OP18], `cut ${cut}`);
  }
});
test('MSG-FRAME-6: pending counts bytes after the last completed frame; a throwing push leaves it unchanged', () => {
  const d = createFrameDecoder();
  assert.equal(d.pending, 0);
  const s = concat([frame(OP10), frame(OP16)]);
  d.push(s.subarray(0, 40));
  assert.equal(d.pending, 40 - frame(OP10).length);
  d.push(s.subarray(40));
  assert.equal(d.pending, 0);
  d.push(ascii('3:ab'));
  assert.equal(d.pending, 4);
  const e = catchError(() => d.push(ascii('t')));
  assert.ok(e instanceof MessageError);
  assert.equal(d.pending, 4);
});
test('MSG-FRAME-7: pending stays below 11 + maxFrameBytes and no payload buffer is allocated ahead of its bytes', () => {
  const d = createFrameDecoder({ maxFrameBytes: 1073741824 });
  const before = process.memoryUsage().arrayBuffers;
  const decs: FrameDecoder[] = [];
  for (let i = 0; i < 8; i++) {
    const x = createFrameDecoder({ maxFrameBytes: 1073741824 });
    x.push(ascii('1073741824:'));
    x.push(new Uint8Array(10));
    decs.push(x);
  }
  d.push(ascii('1073741824:'));
  const after = process.memoryUsage().arrayBuffers;
  assert.ok(after - before < 256 * 1024 * 1024, `allocated ${after - before} bytes ahead of the payload`);
  assert.equal(d.pending, 11);
  for (const x of decs) assert.equal(x.pending, 21);
  const small = createFrameDecoder({ maxFrameBytes: 5 });
  small.push(ascii('5:abcd'));
  assert.ok(small.pending < 11 + 5);
});
void pushAll;
