// Requirement tests and reference-model property tests for the codec
// (MSG-CONST, MSG-ERR, MSG-TYPE, MSG-REC, MSG-DEC, MSG-ENC, MSG-BYTES, MSG-RT).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';
import {
  MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION, MessageError,
  opFromSyrup, opToSyrup, descFromSyrup, descToSyrup, encodeOp, decodeOp, frame,
} from '../index.ts';
import type { Op, Descriptor } from '../index.ts';
import { Rng, genOp, genBaseOp, genDesc, mutate, mutateBase, genPeer, genBadFlush, genOpFlushBiased } from './gen.ts';
import type { Typed } from './gen.ts';
import {
  attempt, refOpFromSyrup, refDescFromSyrup, refOpToSyrup, refDescToSyrup, refNF, refDecodeOp, refEncodeOp,
  MAXP, OP_LABELS, DESC_LABELS, RefError,
} from './ref.ts';
import { assertMsgErr, throwsMsg, compareWithRef, checkTypeShape, allBytes, sharesMemory, noThrow } from './helpers.ts';
import { hex, toHex, hexOf, typed } from './notation.ts';

function isOp(x: unknown): x is Op {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('op:');
}
function isDesc(x: unknown): x is Descriptor {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('desc:');
}
function op(x: unknown): Op { assert.ok(isOp(x)); return x; }
function desc(x: unknown): Descriptor { assert.ok(isDesc(x)); return x; }

const N = 400;

// ---------- constants and errors ----------

test('MSG-CONST-1: constants', () => {
  assert.equal(MAX_POSITION, 9007199254740991);
  assert.equal(MAX_POSITION, Number.MAX_SAFE_INTEGER);
  assert.equal(MAX_GIFT_ID_LENGTH, 1024);
  assert.equal(CAPTP_VERSION, '1.0');
});

test('MSG-ERR-1: MessageError constructor, name, code, message, cause', () => {
  const codes = ['NOT_RECORD', 'UNKNOWN_OP', 'UNKNOWN_DESC', 'WRONG_ARITY', 'BAD_FIELD_TYPE', 'OUT_OF_RANGE', 'BAD_LENGTH',
    'UNSUPPORTED_VERSION', 'LIST_LENGTH_MISMATCH', 'BAD_LOCATOR', 'BAD_CRYPTO', 'TOO_DEEP', 'SYRUP', 'FRAME_SYNTAX', 'FRAME_TOO_LARGE'] as const;
  for (const c of codes) {
    const e = new MessageError(c, `m-${c}`);
    assert.ok(e instanceof Error);
    assert.ok(e instanceof MessageError);
    assert.equal(e.name, 'MessageError');
    assert.equal(e.code, c);
    assert.equal(e.message, `m-${c}`);
    assert.equal(e.cause, undefined);
    assert.equal(new MessageError(c, 'x', undefined).cause, undefined);
    const cause = { any: 1 };
    assert.equal(new MessageError(c, 'x', cause).cause, cause);
  }
});

test('MSG-ERR-1: BAD_LOCATOR / BAD_CRYPTO / SYRUP carry the dependency error with its code', () => {
  // BAD_LOCATOR: same code as peerFromSyrup gives for the same input
  const badPeers: SyrupValue[] = ['ocapn://x.tcp', S.record(S.symbol('ocapn-peer'), [S.symbol('tcp')]), S.record(S.symbol('ocapn-peer'), ['tcp', 'a', false])];
  for (const bp of badPeers) {
    let want = '';
    try { L.peerFromSyrup(bp); } catch (e) { assert.ok(e instanceof L.LocatorError); want = e.code; }
    assert.notEqual(want, '');
    const v = S.record(S.symbol('op:start-session'), ['1.0', C.publicKeyToSyrup(new Uint8Array(32)), bp, C.signatureToSyrup(new Uint8Array(64))]);
    const e = throwsMsg(() => opFromSyrup(v), 'BAD_LOCATOR', want);
    assert.ok(e.cause instanceof L.LocatorError);
  }
  const e2 = throwsMsg(() => descFromSyrup(S.record(S.symbol('desc:sig-envelope'), [S.decode(hexOf('DE13')), new Uint8Array(64)])), 'BAD_CRYPTO', 'MALFORMED_STRUCTURE');
  assert.ok(e2.cause instanceof C.CryptoError);
  const e3 = throwsMsg(() => decodeOp(hex('5b')), 'SYRUP', 'TRUNCATED');
  assert.ok(e3.cause instanceof S.SyrupError);
});

// ---------- options ----------

test('MSG-OPT-1: options of encodeOp / decodeOp are syrup options, errors unchanged', () => {
  const o = op(typed('OP10'));
  assert.throws(() => encodeOp(o, { maxDepth: -1 }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError));
  assert.throws(() => frame(o, { maxOutputBytes: 0 }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError));
  assert.throws(() => decodeOp(hexOf('OP10'), { maxIntegerDigits: 0 }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError));
});

// ---------- typed values ----------

test('MSG-TYPE-1: decoded values are new frozen plain objects with fresh byte copies', () => {
  const r = new Rng(11);
  for (let i = 0; i < N; i++) {
    const x = genBaseOp(r);
    const v = refOpToSyrup(x);
    const bytes = S.encode(v);
    const a = opFromSyrup(v);
    checkTypeShape(a, `op ${i}`, S.isRecord(v) && x['type'] === 'op:deliver' ? v.fields[1] : undefined);
    // byte arrays share no memory with the input value
    const inBytes = allBytes(v);
    for (const b of allBytes(a)) {
      if (x['type'] === 'op:deliver') continue; // args are passed through by reference
      for (const ib of inBytes) assert.ok(!sharesMemory(b, ib), 'fresh copy');
    }
    const b = decodeOp(bytes);
    checkTypeShape(b, `decodeOp ${i}`);
    for (const bb of allBytes(b)) assert.ok(!sharesMemory(bb, bytes), 'no sharing with input bytes');
    const d = genDesc(r);
    const dv = refDescToSyrup(d);
    const da = descFromSyrup(dv);
    checkTypeShape(da, `desc ${i}`);
    for (const bb of allBytes(da)) for (const ib of allBytes(dv)) assert.ok(!sharesMemory(bb, ib), 'fresh copy');
    assert.notEqual(descFromSyrup(dv), da, 'new object each call');
  }
});

test('MSG-TYPE-1: args is the very list object; not frozen by the codec', () => {
  const args: SyrupValue[] = [S.symbol('m'), 1n];
  const v = S.record(S.symbol('op:deliver'), [S.record(S.symbol('desc:export'), [0n]), args, false, false]);
  const o = opFromSyrup(v);
  assert.ok(o.type === 'op:deliver');
  assert.equal(o.args, args);
  assert.equal(Object.isFrozen(args), false);
});

test('MSG-TYPE-1: mutating the decoder input afterwards does not change the result', () => {
  const sess = new Uint8Array(32).fill(0x44);
  const v = S.record(S.symbol('desc:handoff-receive'), [sess, new Uint8Array(32), 0n, S.decode(hexOf('DE19'))]);
  const d = descFromSyrup(v);
  sess.fill(0);
  assert.ok(d.type === 'desc:handoff-receive');
  assert.equal(toHex(d.receivingSession), '44'.repeat(32));
});

test('MSG-TYPE-2: wire integer bounds and kinds', () => {
  const exp = (p: SyrupValue): SyrupValue => S.record(S.symbol('desc:export'), [p]);
  assert.equal(desc(descFromSyrup(exp(0n))).type, 'desc:export');
  const okMax = descFromSyrup(exp(BigInt(MAXP)));
  assert.ok(okMax.type === 'desc:export' && okMax.position === MAXP);
  throwsMsg(() => descFromSyrup(exp(BigInt(MAXP) + 1n)), 'OUT_OF_RANGE');
  throwsMsg(() => descFromSyrup(exp(-1n)), 'OUT_OF_RANGE');
  throwsMsg(() => descFromSyrup(exp(-(10n ** 30n))), 'OUT_OF_RANGE');
  throwsMsg(() => descFromSyrup(exp(10n ** 30n)), 'OUT_OF_RANGE');
  const bads: SyrupValue[] = [1, 0, -0, NaN, '1', true, false, new Uint8Array(1), S.symbol('1'), [1n]];
  for (const bad of bads) {
    throwsMsg(() => descFromSyrup(exp(bad)), 'BAD_FIELD_TYPE');
  }
  // positive (m = 1)
  const get = (p: SyrupValue): SyrupValue => S.record(S.symbol('op:get'), [S.record(S.symbol('desc:answer'), [1n]), 'f', p]);
  throwsMsg(() => opFromSyrup(get(0n)), 'OUT_OF_RANGE');
  const g1 = opFromSyrup(get(1n));
  assert.ok(g1.type === 'op:get' && g1.newAnswerPos === 1);
  throwsMsg(() => opFromSyrup(get(1.0)), 'BAD_FIELD_TYPE');
});

test('MSG-TYPE-2: typed integer bounds; -0 is emitted as 0n', () => {
  const d = (p: number): Descriptor => ({ type: 'desc:import-promise', position: p });
  for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, 2 ** 53, 2 ** 53 + 2, -(2 ** 53), Number.MIN_VALUE]) {
    throwsMsg(() => descToSyrup(d(bad)), 'OUT_OF_RANGE', undefined, String(bad));
  }
  const z = descToSyrup(d(-0));
  assert.ok(S.isRecord(z));
  assert.equal(z.fields[0], 0n);
  assert.equal(typeof z.fields[0], 'bigint');
  assert.equal(descToSyrup(d(MAXP)).fields[0], BigInt(MAXP));
  const g = (p: number): Op => ({ type: 'op:get', receiver: { type: 'desc:answer', position: 1 }, fieldName: '', newAnswerPos: p });
  throwsMsg(() => opToSyrup(g(0)), 'OUT_OF_RANGE');
  throwsMsg(() => opToSyrup(g(-0)), 'OUT_OF_RANGE');
  assert.equal(opToSyrup(g(1)).fields[2], 1n);
  const nf = opFromSyrup(opToSyrup({ type: 'op:index', receiver: { type: 'desc:export', position: -0 }, index: -0, newAnswerPos: 1 }));
  assert.ok(nf.type === 'op:index');
  assert.ok(Object.is(nf.index, 0) && Object.is(nf.receiver.position, 0));
});

// ---------- records ----------

test('MSG-REC-1: labels are registered symbols compared by name exactly', () => {
  throwsMsg(() => opFromSyrup(S.record(Symbol('op:abort'), ['x'])), 'UNKNOWN_OP');
  throwsMsg(() => descFromSyrup(S.record(Symbol('desc:export'), [1n])), 'UNKNOWN_DESC');
  throwsMsg(() => opFromSyrup(S.record(S.symbol('op:abort '), ['x'])), 'UNKNOWN_OP');
  throwsMsg(() => opFromSyrup(S.record(S.symbol('op:get'), [S.record(Symbol('desc:export'), [1n]), 'x', 1n])), 'BAD_FIELD_TYPE');
  for (const l of DESC_LABELS) throwsMsg(() => opFromSyrup(S.record(S.symbol(l), [1n])), 'UNKNOWN_OP', undefined, l);
  for (const l of OP_LABELS) throwsMsg(() => descFromSyrup(S.record(S.symbol(l), ['x'])), 'UNKNOWN_DESC', undefined, l);
  for (const l of ['op:deliver-only', 'op:pick', 'op:gc-export', 'op:gc-answer', 'op:Abort', 'abort']) {
    throwsMsg(() => opFromSyrup(S.record(S.symbol(l), [])), 'UNKNOWN_OP', undefined, l);
  }
});

test('MSG-REC-1: op:listen is emitted with three fields; decoded with two or three', () => {
  const r = new Rng(3);
  for (let i = 0; i < 50; i++) {
    const x = genOp(r, 'op:listen');
    const rec = opToSyrup(op(x));
    assert.equal(rec.fields.length, 3);
    assert.equal(typeof rec.fields[2], 'boolean');
    const two = S.record(S.symbol('op:listen'), rec.fields.slice(0, 2));
    const t = opFromSyrup(two);
    assert.ok(t.type === 'op:listen' && t.wantsPartial === false);
    assert.equal(toHex(encodeOp(t)), toHex(S.encode(S.record(S.symbol('op:listen'), [...rec.fields.slice(0, 2), false]))));
  }
});

test('MSG-REC-2: a key or signature fault on decode is BAD_CRYPTO, never BAD_LENGTH', () => {
  for (const n of [0, 31, 33, 64]) {
    const pk = [S.symbol('public-key'), [S.symbol('ecc'), [S.symbol('curve'), S.symbol('Ed25519')], [S.symbol('flags'), S.symbol('eddsa')], [S.symbol('q'), new Uint8Array(n)]]];
    const v = S.record(S.symbol('desc:handoff-give'), [pk, S.decode(hexOf('LOC_T')), new Uint8Array(32), new Uint8Array(32), new Uint8Array(0)]);
    throwsMsg(() => descFromSyrup(v), 'BAD_CRYPTO', 'MALFORMED_STRUCTURE', String(n));
  }
  for (const n of [0, 31, 33]) {
    const sig = [S.symbol('sig-val'), [S.symbol('eddsa'), [S.symbol('r'), new Uint8Array(32)], [S.symbol('s'), new Uint8Array(n)]]];
    throwsMsg(() => descFromSyrup(S.record(S.symbol('desc:sig-envelope'), [S.decode(hexOf('DE13')), sig])), 'BAD_CRYPTO', 'MALFORMED_STRUCTURE');
  }
});

test('MSG-REC-2: typed key / signature / bytes lengths are BAD_LENGTH; peers BAD_LOCATOR', () => {
  const give = desc(typed('DE13'));
  assert.ok(give.type === 'desc:handoff-give');
  for (const n of [0, 31, 33, 64]) throwsMsg(() => descToSyrup({ ...give, receiverKey: new Uint8Array(n) }), 'BAD_LENGTH');
  for (const n of [0, 31, 33]) {
    throwsMsg(() => descToSyrup({ ...give, session: new Uint8Array(n) }), 'BAD_LENGTH');
    throwsMsg(() => descToSyrup({ ...give, gifterSide: new Uint8Array(n) }), 'BAD_LENGTH');
  }
  for (const n of [0, 1, 1023, 1024]) assert.ok(S.isRecord(descToSyrup({ ...give, giftId: new Uint8Array(n) })));
  throwsMsg(() => descToSyrup({ ...give, giftId: new Uint8Array(1025) }), 'BAD_LENGTH');
  const env = desc(typed('DE19'));
  assert.ok(env.type === 'desc:sig-envelope');
  for (const n of [0, 32, 63, 65]) throwsMsg(() => descToSyrup({ ...env, signature: new Uint8Array(n) }), 'BAD_LENGTH');
  throwsMsg(() => descToSyrup({ ...give, exporterLocation: { kind: 'peer', transport: 'tcp', designator: 'x'.repeat(1025), hints: false } }), 'BAD_LOCATOR', 'BAD_DESIGNATOR');
  // wire byte arrays
  const wire = (s: SyrupValue): SyrupValue => S.record(S.symbol('desc:handoff-give'), [C.publicKeyToSyrup(new Uint8Array(32)), S.decode(hexOf('LOC_T')), s, new Uint8Array(32), new Uint8Array(0)]);
  throwsMsg(() => descFromSyrup(wire(new Uint8Array(31))), 'BAD_LENGTH');
  throwsMsg(() => descFromSyrup(wire('x'.repeat(32))), 'BAD_FIELD_TYPE');
  throwsMsg(() => descFromSyrup(wire([])), 'BAD_FIELD_TYPE');
});

// ---------- decoding: property tests against the reference ----------

test('MSG-REC-1, MSG-DEC-1, MSG-DEC-2, MSG-DEC-3, MSG-REC-2: random valid ops of all ten rows and descriptors decode as the reference says', () => {
  const r = new Rng(101);
  const seen = new Set<string>();
  for (let i = 0; i < N; i++) {
    const x = genOp(r);
    seen.add(String(x['type']));
    const v = refOpToSyrup(x);
    const want = refOpFromSyrup(v);
    assert.deepStrictEqual(compareWithRef(() => opFromSyrup(v), { ok: true, value: want }, `op ${i}`), want, `op ${i}`);
    const d = genDesc(r);
    const dv = refDescToSyrup(d);
    assert.deepStrictEqual(compareWithRef(() => descFromSyrup(dv), { ok: true, value: refDescFromSyrup(dv) }, `desc ${i}`), refDescFromSyrup(dv), `desc ${i}`);
  }
  assert.deepStrictEqual([...seen].sort(), [...OP_LABELS].sort(), 'every row drawn');
});

test('MSG-REC-1, MSG-DEC-1, MSG-DEC-2, MSG-DEC-3, MSG-REC-2, MSG-ERR-1: Syrup-level mutations (all ten rows) give the reference code or value', () => {
  const r = new Rng(202);
  let failures = 0;
  for (let i = 0; i < 3000; i++) {
    const useOp = r.bool(0.6);
    const base = useOp ? refOpToSyrup(genOp(r)) : refDescToSyrup(genDesc(r));
    let v: SyrupValue = mutate(r, base);
    if (r.bool(0.3)) v = mutate(r, v);
    const f = useOp ? opFromSyrup : descFromSyrup;
    const rf = useOp ? refOpFromSyrup : refDescFromSyrup;
    const ref = attempt(() => rf(v));
    if (!ref.ok) failures++;
    const got = compareWithRef(() => f(v), ref, `case ${i}`);
    if (ref.ok) {
      assert.deepStrictEqual(got, ref.value, `case ${i}`);
      checkTypeShape(got, `case ${i}`);
    }
    // the other decoder always rejects: a descriptor is never a message and vice versa
    if (S.isRecord(v) && typeof v.label === 'symbol') {
      const other = useOp ? descFromSyrup : opFromSyrup;
      const name = Symbol.keyFor(v.label) ?? '';
      if ((useOp ? OP_LABELS : DESC_LABELS).includes(name)) throwsMsg(() => other(v), useOp ? 'UNKNOWN_DESC' : 'UNKNOWN_OP');
    }
  }
  assert.ok(failures > 1000, `mutations mostly fail (${failures})`);
});

test('MSG-REC-1, MSG-DEC-1, MSG-BYTES-2, MSG-ERR-1: byte-level mutations (all ten rows) give the reference code or value', () => {
  const r = new Rng(303);
  for (let i = 0; i < 3000; i++) {
    const bytes = refEncodeOp(genOp(r));
    const b = new Uint8Array(bytes);
    const k = r.int(4);
    let m: Uint8Array;
    if (k === 0) { b[r.int(b.length)] = r.int(256); m = b; }
    else if (k === 1) { const j = r.int(b.length); m = new Uint8Array([...b.subarray(0, j), r.pick([0x2b, 0x2d, 0x3a, 0x22, 0x27, 0x5b, 0x5d, 0x3c, 0x3e, 0x66, 0x74, 0x31]), ...b.subarray(j)]); }
    else if (k === 2) { const j = r.int(b.length); m = new Uint8Array([...b.subarray(0, j), ...b.subarray(j + 1)]); }
    else { m = b.subarray(0, r.int(b.length + 1)); }
    const ref = attempt(() => refDecodeOp(m));
    const got = compareWithRef(() => decodeOp(m), ref, `case ${i}`);
    if (ref.ok) assert.deepStrictEqual(got, ref.value, `case ${i}`);
  }
});

test('MSG-DEC-3, MSG-DEC-1, MSG-REC-1: listen-mode, crypto-version, deliver-only and Endo op:flush shapes are rejected', () => {
  throwsMsg(() => decodeOp(hexOf('MF46')), 'WRONG_ARITY');
  throwsMsg(() => decodeOp(hexOf('MF47')), 'WRONG_ARITY');
  throwsMsg(() => decodeOp(hexOf('MF137')), 'UNKNOWN_OP');
  // the Endo draft's <op:flush position resolve-me-desc>: a known label whose `to` is a bare position
  throwsMsg(() => decodeOp(hexOf('MF153')), 'BAD_FIELD_TYPE');
  for (const p of [0n, 4n, BigInt(MAXP)]) {
    for (const rm of ['desc:import-object', 'desc:import-promise']) {
      throwsMsg(() => opFromSyrup(S.record(S.symbol('op:flush'), [p, S.record(S.symbol(rm), [12n])])), 'BAD_FIELD_TYPE', undefined, `endo ${p}`);
    }
  }
  // any extra field on any row is WRONG_ARITY
  const r = new Rng(9);
  for (const t of OP_LABELS) {
    const v = refOpToSyrup(genOp(r, t));
    throwsMsg(() => opFromSyrup(S.record(v.label, [...v.fields, false])), 'WRONG_ARITY', undefined, t);
    const fewer = t === 'op:listen' ? v.fields.slice(0, 1) : v.fields.slice(0, -1);
    throwsMsg(() => opFromSyrup(S.record(v.label, fewer)), 'WRONG_ARITY', undefined, t);
    throwsMsg(() => opFromSyrup(S.record(v.label, [])), 'WRONG_ARITY', undefined, t);
  }
  // gc lists: duplicates kept in order, empty lists valid, zero positions valid
  const gc = opFromSyrup(S.record(S.symbol('op:gc-answers'), [[0n, 0n, 7n, 0n]]));
  assert.ok(gc.type === 'op:gc-answers');
  assert.deepStrictEqual(gc.answerPositions, [0, 0, 7, 0]);
});

test('MSG-DEC-1: gc-exports element errors in either list win over a length mismatch', () => {
  const gc = (a: SyrupValue, b: SyrupValue): SyrupValue => S.record(S.symbol('op:gc-exports'), [a, b]);
  throwsMsg(() => opFromSyrup(gc([1n, 2n], [1n])), 'LIST_LENGTH_MISMATCH');
  throwsMsg(() => opFromSyrup(gc([1n, -2n], [1n])), 'OUT_OF_RANGE');
  throwsMsg(() => opFromSyrup(gc([1n, 2n], [0n])), 'OUT_OF_RANGE');
  throwsMsg(() => opFromSyrup(gc([1n], [1n, 't'])), 'BAD_FIELD_TYPE');
  throwsMsg(() => opFromSyrup(gc([], 5n)), 'BAD_FIELD_TYPE');
  throwsMsg(() => opFromSyrup(gc([-1n], ['x'])), 'OUT_OF_RANGE');
  assert.deepStrictEqual(opFromSyrup(gc([], [])), { type: 'op:gc-exports', exportPositions: [], wireDeltas: [] });
});

// ---------- encoding ----------

test('MSG-ENC-1, MSG-ENC-2: random typed values encode as the reference says', () => {
  const r = new Rng(404);
  for (let i = 0; i < N; i++) {
    const x = genBaseOp(r);
    const got = opToSyrup(op(x));
    const want = refOpToSyrup(x);
    assert.deepStrictEqual(got, want, `op ${i}`);
    assert.equal(toHex(encodeOp(op(x))), toHex(S.encode(want)));
    if (x['type'] === 'op:deliver') assert.equal(got.fields[1], x['args'], 'args by identity');
    for (const b of allBytes(got)) for (const ib of allBytes(x)) {
      if (x['type'] !== 'op:deliver') assert.ok(!sharesMemory(b, ib), 'fresh copies');
    }
    const d = genDesc(r);
    const dg = descToSyrup(desc(d));
    assert.deepStrictEqual(dg, refDescToSyrup(d), `desc ${i}`);
    for (const b of allBytes(dg)) for (const ib of allBytes(d)) assert.ok(!sharesMemory(b, ib), 'fresh copies');
    assert.ok(S.isSymbol(dg.label, String(d['type'])));
  }
});

test('MSG-ENC-2: gc lists are new frozen arrays of bigint; integers are bigint', () => {
  const x: Op = { type: 'op:gc-exports', exportPositions: [0, 5], wireDeltas: [1, MAXP] };
  const rec = opToSyrup(x);
  assert.ok(S.isSymbol(rec.label, 'op:gc-exports'));
  for (const f of rec.fields) {
    assert.ok(Array.isArray(f) && Object.isFrozen(f));
    assert.notEqual(f, x.exportPositions);
    assert.notEqual(f, x.wireDeltas);
    for (const e of f) assert.equal(typeof e, 'bigint');
  }
  assert.deepStrictEqual(rec.fields, [[0n, 5n], [1n, BigInt(MAXP)]]);
});

function invalidate(r: Rng, x: Typed): Typed {
  // Replace one field (possibly nested) with a value-level fault a well-typed caller can make.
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
  } else if (typeof v === 'object' && v !== null && 'kind' in v) {
    nv = r.pick([
      { kind: 'peer', transport: 'tcp', designator: 'x'.repeat(1025), hints: false },
      { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] },
      genPeer(r),
    ]);
  } else if (typeof v === 'object' && v !== null && 'type' in v) {
    // narrow: a nested typed descriptor object
    nv = invalidate(r, v as Typed);
  } else nv = v;
  return { ...x, [k]: nv };
}

test('MSG-ENC-1, MSG-BYTES-1, MSG-FRAME-1, MSG-ERR-1: typed mutations give the reference code', () => {
  const r = new Rng(505);
  let failures = 0;
  for (let i = 0; i < 2000; i++) {
    const useOp = r.bool(0.6);
    let x = useOp ? genBaseOp(r) : genDesc(r);
    x = invalidate(r, x);
    if (r.bool(0.3)) x = invalidate(r, x);
    const ref = attempt(() => (useOp ? refOpToSyrup(x) : refDescToSyrup(x)));
    if (!ref.ok) failures++;
    if (useOp) {
      const o = op(x);
      const got = compareWithRef(() => opToSyrup(o), ref, `op ${i}`);
      if (ref.ok) assert.deepStrictEqual(got, ref.value);
      compareWithRef(() => encodeOp(o), ref, `encodeOp ${i}`);
      compareWithRef(() => frame(o), ref, `frame ${i}`);
    } else {
      const d = desc(x);
      const got = compareWithRef(() => descToSyrup(d), ref, `desc ${i}`);
      if (ref.ok) assert.deepStrictEqual(got, ref.value);
    }
  }
  assert.ok(failures > 800, `typed mutations mostly fail (${failures})`);
});

test('MSG-ENC-1: objects this unit did not create are accepted; extra properties ignored; arguments not mutated', () => {
  const x = { type: 'op:deliver' as const, to: { type: 'desc:export' as const, position: 3, extra: 'e' }, args: [1n], answerPos: 2, resolveMe: false as const, junk: [1] };
  const snapshot = JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v));
  assert.equal(toHex(encodeOp(x)), toHex(S.encode(S.record(S.symbol('op:deliver'), [S.record(S.symbol('desc:export'), [3n]), [1n], 2n, false]))));
  assert.equal(JSON.stringify(x, (_k, v: unknown) => (typeof v === 'bigint' ? `${v}n` : v)), snapshot);
  assert.equal(Object.isFrozen(x), false);
  // first faulty field in wire order wins
  throwsMsg(() => opToSyrup({ type: 'op:deliver', to: { type: 'desc:export', position: -1 }, args: [], answerPos: -1, resolveMe: false }), 'OUT_OF_RANGE');
  throwsMsg(() => opToSyrup({ type: 'op:start-session', captpVersion: '2', sessionPubkey: new Uint8Array(1), acceptableLocation: L.peerLocator('tcp', 'a'), acceptableLocationSig: new Uint8Array(64) }), 'UNSUPPORTED_VERSION');
  throwsMsg(() => opToSyrup({ type: 'op:start-session', captpVersion: '1.0', sessionPubkey: new Uint8Array(1), acceptableLocation: { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] }, acceptableLocationSig: new Uint8Array(1) }), 'BAD_LENGTH');
  throwsMsg(() => opToSyrup({ type: 'op:gc-exports', exportPositions: [1, 2], wireDeltas: [0] }), 'OUT_OF_RANGE');
});

test('MSG-ENC-3, MSG-RT-2: the normal form exists and deep-equals the input up to the stated differences', () => {
  const r = new Rng(606);
  for (let i = 0; i < N; i++) {
    const x = genBaseOp(r);
    const nf = opFromSyrup(opToSyrup(op(x)));
    assert.deepStrictEqual(nf, refNF(x, true));
    // the generator's values are already normal (plain arrays, normalised peers), so NF(x) deep-equals x
    const norm: Typed = { ...x };
    const o = op(x);
    if (o.type === 'op:start-session') norm['acceptableLocation'] = L.peerFromSyrup(L.peerToSyrup(o.acceptableLocation));
    assert.deepStrictEqual(nf, norm);
    const d = genDesc(r);
    assert.deepStrictEqual(descFromSyrup(descToSyrup(desc(d))), refNF(d, false));
  }
  // views and subclasses become plain copies of the bytes in the view
  const buf = Buffer.from('00'.repeat(10) + '11'.repeat(32) + '00', 'hex');
  const g = desc(typed('DE13'));
  assert.ok(g.type === 'desc:handoff-give');
  const withView = { ...g, session: buf.subarray(10, 42), extra: 1 };
  const nf = descFromSyrup(descToSyrup(withView));
  assert.deepStrictEqual(nf, g);
});

// ---------- bytes ----------

test('MSG-BYTES-1: encodeOp is encode(opToSyrup(op)); MessageError precedes the RangeError', () => {
  const bad: Op = { type: 'op:get', receiver: { type: 'desc:answer', position: 1 }, fieldName: 'x', newAnswerPos: 0 };
  throwsMsg(() => encodeOp(bad, { maxDepth: -1 }), 'OUT_OF_RANGE');
  throwsMsg(() => frame(bad, { maxOutputBytes: -1 }), 'OUT_OF_RANGE');
  const deep: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [[[[1n]]]], answerPos: false, resolveMe: false };
  throwsMsg(() => encodeOp(deep, { maxDepth: 4 }), 'SYRUP', 'LIMIT_DEPTH');
  assert.ok(encodeOp(deep, { maxDepth: 5 }).length > 0);
  throwsMsg(() => encodeOp({ ...deep, args: ['\udc00'] }), 'SYRUP', 'LONE_SURROGATE');
  throwsMsg(() => encodeOp({ type: 'op:untag', receiver: { type: 'desc:export', position: 0 }, tag: 'a\ud800', newAnswerPos: 1 }), 'SYRUP', 'LONE_SURROGATE');
  throwsMsg(() => encodeOp(op(typed('OP10')), { maxOutputBytes: 28 }), 'SYRUP', 'LIMIT_SIZE');
  const r = new Rng(707);
  for (let i = 0; i < 100; i++) {
    const x = op(genBaseOp(r));
    assert.equal(toHex(encodeOp(x)), toHex(S.encode(opToSyrup(x))));
  }
});

test('MSG-BYTES-2: decodeOp argument kinds, views and Buffers', () => {
  const bads: unknown[] = [null, undefined, 't', [0x74], new ArrayBuffer(1), 5];
  for (const bad of bads) {
    // narrow: deliberately not a Uint8Array (a runtime kind check that throws TypeError)
    assert.throws(() => decodeOp(bad as Uint8Array), (e: unknown) => e instanceof TypeError && !(e instanceof MessageError));
  }
  const b = hexOf('OP10');
  const padded = new Uint8Array(b.length + 4);
  padded.set(b, 2);
  assert.deepStrictEqual(decodeOp(padded.subarray(2, 2 + b.length)), typed('OP10'));
  assert.deepStrictEqual(decodeOp(Buffer.from(b)), typed('OP10'));
  throwsMsg(() => decodeOp(new Uint8Array(0)), 'SYRUP', 'TRUNCATED');
  throwsMsg(() => decodeOp(hex('20')), 'SYRUP');
});

test('MSG-BYTES-3: limits on both sides agree; random options round trip', () => {
  const r = new Rng(808);
  for (let i = 0; i < 60; i++) {
    const k = r.range(0, 20);
    const e = r.range(k + 2, 40);
    let inner: SyrupValue = [];
    for (let j = 0; j < k; j++) inner = [inner];
    const x: Op = { type: 'op:deliver', to: { type: 'desc:export', position: 1 }, args: [S.symbol('x'), inner], answerPos: false, resolveMe: false };
    // args list at depth 2, innermost list at depth k + 3
    const enc = (md: number): Uint8Array => encodeOp(x, { maxDepth: md });
    if (k + 3 <= e) {
      const bytes = enc(e);
      assert.equal(decodeOp(bytes, { maxDepth: e }).type, 'op:deliver');
      assert.equal(decodeOp(bytes, { maxDepth: k + 3 }).type, 'op:deliver');
      throwsMsg(() => decodeOp(bytes, { maxDepth: k + 2 }), 'SYRUP', 'LIMIT_DEPTH');
      throwsMsg(() => enc(k + 2), 'SYRUP', 'LIMIT_DEPTH');
    }
  }
  // typed fields never exceed 16 digits: MAX_POSITION decodes with maxIntegerDigits 16
  assert.equal(decodeOp(hexOf('OP15'), { maxIntegerDigits: 16 }).type, 'op:listen');
  const bytes = encodeOp(op(typed('OP10')));
  assert.equal(decodeOp(bytes, { maxValueBytes: bytes.length }).type, 'op:abort');
  throwsMsg(() => decodeOp(bytes, { maxValueBytes: bytes.length - 1 }), 'SYRUP', 'LIMIT_SIZE');
});

// ---------- round trips ----------

test('MSG-RT-1: every accepted value re-encodes byte-identically (two-field listen excepted)', () => {
  const r = new Rng(909);
  let accepted = 0;
  for (let i = 0; i < 3000; i++) {
    const useOp = r.bool(0.6);
    const base = useOp ? refOpToSyrup(genBaseOp(r)) : refDescToSyrup(genDesc(r));
    const v = r.bool(0.4) ? base : mutateBase(r, base);
    let bytes: Uint8Array;
    try { bytes = S.encode(v); } catch { continue; }
    if (useOp) {
      let o: Op;
      try { o = opFromSyrup(v); } catch (e) { assert.ok(e instanceof MessageError); continue; }
      accepted++;
      const two = S.isRecord(v) && S.isSymbol(v.label, 'op:listen') && v.fields.length === 2;
      const re = S.encode(opToSyrup(o));
      if (!two) {
        assert.equal(toHex(re), toHex(bytes), `case ${i}`);
        assert.equal(toHex(encodeOp(decodeOp(bytes))), toHex(bytes));
      } else {
        assert.equal(toHex(re), toHex(S.encode(S.record(v.label, [...v.fields, false]))));
      }
    } else {
      let d: Descriptor;
      try { d = descFromSyrup(v); } catch (e) { assert.ok(e instanceof MessageError); continue; }
      accepted++;
      assert.equal(toHex(S.encode(descToSyrup(d))), toHex(bytes), `case ${i}`);
    }
  }
  assert.ok(accepted > 1000, `accepted ${accepted}`);
});

// ---------- op:flush (MSG-REC-1, MSG-DEC-1, MSG-DEC-3; D22) ----------
// Every call of the unit below goes through compareWithRef or noThrow, so that a unit that does
// not know the op:flush row fails these tests by assertion.

const FLUSH = S.symbol('op:flush');
const rec = (label: string, fields: readonly SyrupValue[]): SyrupValue => S.record(S.symbol(label), fields);
const exp = (p: bigint): SyrupValue => rec('desc:export', [p]);
const imo = (p: bigint): SyrupValue => rec('desc:import-object', [p]);
const imp = (p: bigint): SyrupValue => rec('desc:import-promise', [p]);

/** opFromSyrup(v) and decodeOp(encode(v)) give `want` (a typed value or an error code); the reference agrees. */
function expectFlush(v: SyrupValue, want: Typed | string, label: string): void {
  const ref = attempt(() => refOpFromSyrup(v));
  if (typeof want === 'string') assert.ok(!ref.ok && ref.err.code === want, `${label}: reference gives ${want}`);
  else assert.ok(ref.ok, `${label}: reference accepts`);
  const expected = typeof want === 'string' ? { ok: false as const, err: new RefError(want) } : { ok: true as const, value: want };
  const got = compareWithRef(() => opFromSyrup(v), expected, label);
  if (typeof want !== 'string') {
    assert.deepStrictEqual(got, want, label);
    checkTypeShape(got, label);
  }
  let bytes: Uint8Array | undefined;
  try { bytes = S.encode(v); } catch { bytes = undefined; }
  if (bytes !== undefined) {
    const b = bytes;
    const got2 = compareWithRef(() => decodeOp(b), expected, `${label} decodeOp`);
    if (typeof want !== 'string') assert.deepStrictEqual(got2, want, `${label} decodeOp`);
  }
}

test('MSG-REC-1, MSG-DEC-1: op:flush is one of the ten operation labels, compared by name exactly', () => {
  assert.ok(OP_LABELS.includes('op:flush') && OP_LABELS.length === 10, 'reference has ten rows');
  expectFlush(S.record(FLUSH, [exp(1n), imo(2n)]), { type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: 2 } }, 'OP30 shape');
  // a known label: a wrong arity is WRONG_ARITY, not UNKNOWN_OP (step 3 after step 2)
  expectFlush(S.record(FLUSH, []), 'WRONG_ARITY', 'no fields');
  // names compared exactly; unregistered and String labels are unknown
  for (const l of ['op:Flush', 'op:flush ', ' op:flush', 'flush', 'op:flush-all', 'op:flus', 'desc:flush']) {
    expectFlush(rec(l, [exp(1n), imo(2n)]), 'UNKNOWN_OP', l);
  }
  expectFlush(S.record(Symbol('op:flush'), [exp(1n), imo(2n)]), 'UNKNOWN_OP', 'unregistered symbol');
  expectFlush(S.record('op:flush', [exp(1n), imo(2n)]), 'UNKNOWN_OP', 'String label');
  expectFlush(S.record(S.record(FLUSH, []), [exp(1n), imo(2n)]), 'UNKNOWN_OP', 'record label');
  // MSG-DEC-2: an operation label is never a descriptor
  throwsMsg(() => descFromSyrup(S.record(FLUSH, [exp(1n), imo(2n)])), 'UNKNOWN_DESC');
  // a flush record is not a message when nested in another operation's descriptor field
  expectFlush(rec('op:listen', [S.record(FLUSH, [exp(1n), imo(2n)]), imo(2n), false]), 'BAD_FIELD_TYPE', 'flush as a listen target');
});

test('MSG-REC-1, MSG-DEC-1, MSG-DEC-3: op:flush arity is exactly 2, checked before the fields', () => {
  const ok = [exp(1n), imo(2n)];
  expectFlush(S.record(FLUSH, ok.slice(0, 1)), 'WRONG_ARITY', 'MF149 shape');
  expectFlush(S.record(FLUSH, [imo(2n)]), 'WRONG_ARITY', 'confirm alone');
  expectFlush(S.record(FLUSH, [...ok, false]), 'WRONG_ARITY', 'MF150 shape');
  expectFlush(S.record(FLUSH, [...ok, imo(3n)]), 'WRONG_ARITY', 'two confirms');
  expectFlush(S.record(FLUSH, [...ok, false, false]), 'WRONG_ARITY', 'four fields');
  // arity wins over every field fault
  expectFlush(S.record(FLUSH, [false]), 'WRONG_ARITY', 'one bad field');
  expectFlush(S.record(FLUSH, [5n, false, true]), 'WRONG_ARITY', 'three bad fields');
  expectFlush(S.record(FLUSH, [exp(-1n), imo(-1n), imo(-1n)]), 'WRONG_ARITY', 'three out-of-range fields');
});

test('MSG-REC-1, MSG-DEC-1, MSG-REC-2: op:flush `to` is desc(export) only; `confirm` desc(import-object, import-promise)', () => {
  // one valid wire value per descriptor row (DE vectors)
  const byLabel: Record<string, string> = {
    'desc:import-object': 'DE1', 'desc:import-promise': 'DE4', 'desc:export': 'DE7', 'desc:answer': 'DE10',
    'desc:handoff-give': 'DE13', 'desc:sig-envelope': 'DE19', 'desc:handoff-receive': 'DE16',
  };
  assert.deepStrictEqual(Object.keys(byLabel).sort(), [...DESC_LABELS].sort());
  const goodConfirm = imp(7n);
  const goodTo = exp(3n);
  for (const [l, row] of Object.entries(byLabel)) {
    const d = S.decode(hexOf(row));
    const td = typed(row);
    if (l === 'desc:export') expectFlush(S.record(FLUSH, [d, goodConfirm]), { type: 'op:flush', to: td, confirm: { type: 'desc:import-promise', position: 7 } }, `to ${l}`);
    else expectFlush(S.record(FLUSH, [d, goodConfirm]), 'BAD_FIELD_TYPE', `to ${l}`);
    if (l === 'desc:import-object' || l === 'desc:import-promise') expectFlush(S.record(FLUSH, [goodTo, d]), { type: 'op:flush', to: { type: 'desc:export', position: 3 }, confirm: td }, `confirm ${l}`);
    else expectFlush(S.record(FLUSH, [goodTo, d]), 'BAD_FIELD_TYPE', `confirm ${l}`);
  }
  // values that are not records, or records whose label is not a registered symbol in the set
  const nonDesc: SyrupValue[] = [false, true, 0n, 1n, 1.0, '', 'desc:export', new Uint8Array(0), [], [exp(1n)], S.struct([]),
    S.symbol('desc:export'), S.record('desc:export', [1n]), S.record(Symbol('desc:export'), [1n]), rec('desc:Export', [1n]),
    rec('desc:error', [1n]), rec('op:flush', [exp(1n), imo(2n)]), rec('op:abort', ['x'])];
  for (const [i, x] of nonDesc.entries()) {
    expectFlush(S.record(FLUSH, [x, goodConfirm]), 'BAD_FIELD_TYPE', `to junk ${i}`);
    expectFlush(S.record(FLUSH, [goodTo, x]), 'BAD_FIELD_TYPE', `confirm junk ${i}`);
  }
  // `confirm` is desc, not desc-or-false (MF152), and the Endo draft's bare position is no `to` (MF153)
  expectFlush(S.record(FLUSH, [goodTo, false]), 'BAD_FIELD_TYPE', 'confirm false');
  expectFlush(S.record(FLUSH, [4n, imo(12n)]), 'BAD_FIELD_TYPE', 'Endo shape');
  expectFlush(S.record(FLUSH, [rec('desc:answer', [1n]), imo(2n)]), 'BAD_FIELD_TYPE', 'MF151 shape');
  expectFlush(S.record(FLUSH, [exp(1n), exp(2n)]), 'BAD_FIELD_TYPE', 'MF154 shape');
});

test('MSG-REC-1, MSG-DEC-1, MSG-REC-2, MSG-TYPE-2: op:flush positions, nested errors and the field order', () => {
  const t = (to: number, kind: string, c: number): Typed => ({ type: 'op:flush', to: { type: 'desc:export', position: to }, confirm: { type: kind, position: c } });
  for (const p of [0n, 1n, 2n, 1000000n, BigInt(MAXP) - 1n, BigInt(MAXP)]) {
    expectFlush(S.record(FLUSH, [exp(p), imo(p)]), t(Number(p), 'desc:import-object', Number(p)), `positions ${p}`);
    expectFlush(S.record(FLUSH, [exp(p), imp(p)]), t(Number(p), 'desc:import-promise', Number(p)), `positions ${p} promise`);
  }
  for (const p of [-1n, BigInt(MAXP) + 1n, -(10n ** 30n), 10n ** 30n]) {
    expectFlush(S.record(FLUSH, [exp(p), imo(1n)]), 'OUT_OF_RANGE', `to ${p}`);
    expectFlush(S.record(FLUSH, [exp(1n), imo(p)]), 'OUT_OF_RANGE', `confirm ${p}`);
    expectFlush(S.record(FLUSH, [exp(1n), imp(p)]), 'OUT_OF_RANGE', `confirm promise ${p}`);
  }
  const nonInts: SyrupValue[] = [1.0, 0, -0, '1', true, false, new Uint8Array(1), S.symbol('1'), [1n]];
  for (const x of nonInts) {
    expectFlush(S.record(FLUSH, [rec('desc:export', [x]), imo(1n)]), 'BAD_FIELD_TYPE', `to position ${String(x)}`);
    expectFlush(S.record(FLUSH, [exp(1n), rec('desc:import-promise', [x])]), 'BAD_FIELD_TYPE', `confirm position ${String(x)}`);
  }
  // nested arity errors propagate unchanged
  expectFlush(S.record(FLUSH, [rec('desc:export', []), imo(1n)]), 'WRONG_ARITY', 'to with no position');
  expectFlush(S.record(FLUSH, [rec('desc:export', [1n, 2n]), imo(1n)]), 'WRONG_ARITY', 'to with two positions');
  expectFlush(S.record(FLUSH, [exp(1n), rec('desc:import-object', [])]), 'WRONG_ARITY', 'confirm with no position');
  // wire order: `to` is checked before `confirm`
  expectFlush(S.record(FLUSH, [exp(-1n), false]), 'OUT_OF_RANGE', 'to range before confirm type');
  expectFlush(S.record(FLUSH, [false, imo(-1n)]), 'BAD_FIELD_TYPE', 'to type before confirm range');
  expectFlush(S.record(FLUSH, [rec('desc:export', []), imo(-1n)]), 'WRONG_ARITY', 'to arity before confirm range');
  expectFlush(S.record(FLUSH, [exp(1n), rec('desc:import-object', [1n, 2n])]), 'WRONG_ARITY', 'confirm arity');
  expectFlush(S.record(FLUSH, [rec('desc:answer', [-1n]), imo(1n)]), 'BAD_FIELD_TYPE', 'label checked before the nested row');
});

test('MSG-REC-1, MSG-DEC-1, MSG-DEC-3, MSG-REC-2, MSG-ERR-1: malformed op:flush records give the reference code', () => {
  const r = new Rng(2277);
  let failures = 0;
  for (let i = 0; i < 2000; i++) {
    const v = r.bool(0.6) ? genBadFlush(r) : mutate(r, refOpToSyrup(genOp(r, 'op:flush')));
    const ref = attempt(() => refOpFromSyrup(v));
    if (!ref.ok) failures++;
    const got = compareWithRef(() => opFromSyrup(v), ref, `case ${i}`);
    if (ref.ok) {
      assert.deepStrictEqual(got, ref.value, `case ${i}`);
      checkTypeShape(got, `case ${i}`);
    }
    let bytes: Uint8Array | undefined;
    try { bytes = S.encode(v); } catch { bytes = undefined; }
    if (bytes !== undefined) {
      const b = bytes;
      const rb = attempt(() => refDecodeOp(b));
      const g = compareWithRef(() => decodeOp(b), rb, `case ${i} decodeOp`);
      if (rb.ok) assert.deepStrictEqual(g, rb.value, `case ${i} decodeOp`);
    }
  }
  assert.ok(failures > 1400, `malformed flush records mostly fail (${failures})`);
});

test('MSG-REC-1, MSG-ENC-1, MSG-ENC-2, MSG-TYPE-2, MSG-BYTES-1, MSG-FRAME-1: typed op:flush encodes as record(op:flush, [to, confirm])', () => {
  const r = new Rng(2771);
  for (let i = 0; i < N; i++) {
    const x = genOp(r, 'op:flush');
    const o = op(x);
    const want = refOpToSyrup(x);
    const got = noThrow(() => opToSyrup(o), `opToSyrup ${i}`);
    assert.deepStrictEqual(got, want, `op ${i}`);
    assert.ok(S.isSymbol(got.label, 'op:flush') && got.fields.length === 2, `op ${i}: two fields`);
    assert.equal(toHex(noThrow(() => encodeOp(o), `encodeOp ${i}`)), toHex(S.encode(want)));
    assert.equal(toHex(noThrow(() => frame(o), `frame ${i}`)), toHex(S.encode(S.encode(want))));
  }
  // OP31's largest position and both confirm kinds; -0 is emitted as 0n
  const z = noThrow(() => opToSyrup({ type: 'op:flush', to: { type: 'desc:export', position: -0 }, confirm: { type: 'desc:import-promise', position: -0 } }), '-0');
  assert.deepStrictEqual(z, S.record(FLUSH, [exp(0n), imp(0n)]));
  assert.equal(toHex(noThrow(() => encodeOp({ type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: { type: 'desc:import-promise', position: MAXP } }), 'OP31')), toHex(hexOf('OP31')));
  // extra properties ignored, arguments not mutated
  const x = { type: 'op:flush' as const, to: { type: 'desc:export' as const, position: 1, extra: 1 }, confirm: { type: 'desc:import-object' as const, position: 2, junk: 'j' }, more: [1] };
  assert.equal(toHex(noThrow(() => encodeOp(x), 'extras')), toHex(hexOf('OP30')));
  assert.equal(x.to.extra, 1);
  assert.equal(Object.isFrozen(x), false);
  // typed position faults, in either field, through all three encoders (TE29)
  for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, 2 ** 53, -(2 ** 53)]) {
    const a: Op = { type: 'op:flush', to: { type: 'desc:export', position: bad }, confirm: { type: 'desc:import-object', position: 2 } };
    const b: Op = { type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-promise', position: bad } };
    for (const y of [a, b]) {
      throwsMsg(() => opToSyrup(y), 'OUT_OF_RANGE', undefined, `opToSyrup ${bad}`);
      throwsMsg(() => encodeOp(y), 'OUT_OF_RANGE', undefined, `encodeOp ${bad}`);
      throwsMsg(() => frame(y), 'OUT_OF_RANGE', undefined, `frame ${bad}`);
    }
  }
  // MSG-BYTES-1: the MessageError comes before encode's RangeError for invalid options
  throwsMsg(() => encodeOp({ type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: -1 } }, { maxDepth: -1 }), 'OUT_OF_RANGE');
  const good: Op = { type: 'op:flush', to: { type: 'desc:export', position: 1 }, confirm: { type: 'desc:import-object', position: 2 } };
  assert.throws(() => encodeOp(good, { maxDepth: -1 }), (e: unknown) => e instanceof RangeError && !(e instanceof MessageError));
  // OP30 nests two levels (the record at depth 1, its descriptors at depth 2): MSG-BYTES-3
  throwsMsg(() => encodeOp(good, { maxDepth: 1 }), 'SYRUP', 'LIMIT_DEPTH');
  assert.equal(toHex(noThrow(() => encodeOp(good, { maxDepth: 2 }), 'depth 2')), toHex(hexOf('OP30')));
});

test('MSG-REC-1, MSG-ENC-1, MSG-BYTES-1, MSG-FRAME-1, MSG-ERR-1: typed op:flush mutations give the reference code', () => {
  const r = new Rng(2772);
  let failures = 0;
  for (let i = 0; i < 1000; i++) {
    let x = invalidate(r, genOp(r, 'op:flush'));
    if (r.bool(0.3)) x = invalidate(r, x);
    const ref = attempt(() => refOpToSyrup(x));
    if (!ref.ok) failures++;
    const o = op(x);
    const got = compareWithRef(() => opToSyrup(o), ref, `op ${i}`);
    if (ref.ok) assert.deepStrictEqual(got, ref.value);
    compareWithRef(() => encodeOp(o), ref, `encodeOp ${i}`);
    compareWithRef(() => frame(o), ref, `frame ${i}`);
  }
  assert.ok(failures > 300, `typed flush mutations often fail (${failures})`);
});

test('MSG-REC-1, MSG-DEC-1, MSG-ENC-3, MSG-RT-2, MSG-TYPE-1: the op:flush normal form deep-equals the input; decoded values are new frozen plain objects', () => {
  const r = new Rng(2773);
  for (let i = 0; i < N; i++) {
    const x = genOp(r, 'op:flush');
    const nf = noThrow(() => opFromSyrup(opToSyrup(op(x))), `nf ${i}`);
    assert.deepStrictEqual(nf, refNF(x, true));
    assert.deepStrictEqual(nf, x);
    checkTypeShape(nf, `nf ${i}`);
    const again = noThrow(() => opFromSyrup(opToSyrup(op(x))), `nf ${i}`);
    assert.notEqual(again, nf, 'a new object each call');
    assert.ok(again.type === 'op:flush' && nf.type === 'op:flush');
    assert.notEqual(again.to, nf.to, 'new nested descriptors');
  }
  const withExtras = { type: 'op:flush' as const, to: { type: 'desc:export' as const, position: -0, x: 1 }, confirm: { type: 'desc:import-promise' as const, position: 5, y: 2 }, z: 3 };
  const nf = noThrow(() => opFromSyrup(opToSyrup(withExtras)), 'extras');
  assert.deepStrictEqual(nf, { type: 'op:flush', to: { type: 'desc:export', position: 0 }, confirm: { type: 'desc:import-promise', position: 5 } });
  assert.ok(nf.type === 'op:flush' && Object.is(nf.to.position, 0));
});

test('MSG-REC-1, MSG-DEC-1, MSG-RT-1: every accepted op:flush value re-encodes byte-identically', () => {
  const r = new Rng(2774);
  let accepted = 0;
  for (let i = 0; i < 1500; i++) {
    const base = refOpToSyrup(genOpFlushBiased(r, 0.7));
    const v = r.bool(0.4) ? base : r.bool(0.5) ? mutate(r, base) : genBadFlush(r);
    let bytes: Uint8Array;
    try { bytes = S.encode(v); } catch { continue; }
    const ref = attempt(() => refOpFromSyrup(v));
    const o = compareWithRef(() => opFromSyrup(v), ref, `case ${i}`);
    if (!ref.ok) continue;
    accepted++;
    const two = S.isRecord(v) && S.isSymbol(v.label, 'op:listen') && v.fields.length === 2;
    const re = S.encode(noThrow(() => opToSyrup(op(o)), `case ${i} opToSyrup`));
    if (two) continue;
    assert.equal(toHex(re), toHex(bytes), `case ${i}`);
    assert.equal(toHex(noThrow(() => encodeOp(decodeOp(bytes)), `case ${i} bytes`)), toHex(bytes));
  }
  assert.ok(accepted > 500, `accepted ${accepted}`);
});
