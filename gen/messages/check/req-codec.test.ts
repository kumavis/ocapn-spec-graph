// Targeted checks of constants, errors, options, typed values, records, decoding, encoding, bytes and round trips.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { encode, decode, symbol, struct, record, isRecord, SyrupError } from '../../syrup/index.ts';
import type { SyrupValue, SyrupRecord } from '../../syrup/index.ts';
import { peerToSyrup, peerFromSyrup, LocatorError } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import {
  MAX_POSITION, MAX_GIFT_ID_LENGTH, CAPTP_VERSION, CRYPTO_VERSION, MessageError,
  opToSyrup, opFromSyrup, descToSyrup, descFromSyrup, encodeOp, decodeOp, frame,
} from '../index.ts';
import type { MessageErrorCode, Op, OpStartSession, OpGcExports } from '../index.ts';
import { OP1, OP4, OP7, OP13, OP16, OP18, OP19, DE13, DE16, DE19, DE20, LOC_T } from './vectors.ts';
import { hex, toHex } from './hex.ts';
import { assertMsgError, assertTypedShape, callUnknown, catchError, snapshot, assertNoSharedBytes } from './util.ts';
import { OP_LABELS, DESC_LABELS, refOpToSyrup } from './ref.ts';

const sym = (n: string): SyrupValue => symbol(n);
const exp = (n: bigint): SyrupValue => record(symbol('desc:export'), [n]);
const imp = (n: bigint): SyrupValue => record(symbol('desc:import-object'), [n]);
const z32 = (): Uint8Array => new Uint8Array(32);
const z64 = (): Uint8Array => new Uint8Array(64);
const peerRec = (): SyrupValue => peerToSyrup(LOC_T);
const deliver = (f: readonly SyrupValue[]): SyrupRecord => record(symbol('op:deliver'), f);
const gcx = (a: readonly SyrupValue[], b: readonly SyrupValue[]): SyrupRecord => record(symbol('op:gc-exports'), [a, b]);
const descRec = (label: string, f: readonly SyrupValue[]): SyrupRecord => record(symbol(label), f);

// ---------- MSG-CONST-1 ----------
test('MSG-CONST-1: the four constants', () => {
  assert.equal(MAX_POSITION, 9007199254740991);
  assert.equal(MAX_POSITION, Number.MAX_SAFE_INTEGER);
  assert.equal(MAX_GIFT_ID_LENGTH, 1024);
  assert.equal(CAPTP_VERSION, '1.0');
  assert.equal(CRYPTO_VERSION, 'Ed25519_SHA256');
});

// ---------- MSG-ERR-1 ----------
test('MSG-ERR-1: MessageError carries name, code, message and cause for every code', () => {
  const codes: MessageErrorCode[] = ['NOT_RECORD', 'UNKNOWN_OP', 'UNKNOWN_DESC', 'WRONG_ARITY', 'BAD_FIELD_TYPE',
    'OUT_OF_RANGE', 'BAD_LENGTH', 'UNSUPPORTED_VERSION', 'LIST_LENGTH_MISMATCH', 'BAD_LOCATOR', 'TOO_DEEP', 'SYRUP',
    'FRAME_SYNTAX', 'FRAME_TOO_LARGE'];
  for (const c of codes) {
    const cause = { any: 'thing' };
    const e = new MessageError(c, `m-${c}`, cause);
    assert.ok(e instanceof MessageError && e instanceof Error);
    assert.equal(e.name, 'MessageError');
    assert.equal(e.code, c);
    assert.equal(e.message, `m-${c}`);
    assert.equal(e.cause, cause);
    assert.equal(new MessageError(c, 'x', undefined).cause, undefined);
    assert.equal(new MessageError(c, 'x').cause, undefined);
  }
});
test('MSG-ERR-1: a BAD_LOCATOR error carries the LocatorError and a SYRUP error the SyrupError; other codes no cause', () => {
  const bad: PeerLocator = { kind: 'peer', transport: 'TCP', designator: 'a', hints: false };
  const e1 = assertMsgError(() => opToSyrup({ ...OP1, acceptableLocation: bad }), 'BAD_LOCATOR', 'BAD_TRANSPORT');
  assert.ok(e1.cause instanceof LocatorError);
  const e2 = assertMsgError(() => decodeOp(hex('5b')), 'SYRUP', 'TRUNCATED');
  assert.ok(e2.cause instanceof SyrupError);
  assertMsgError(() => opFromSyrup(1n), 'NOT_RECORD');
  assertMsgError(() => descFromSyrup(1n), 'NOT_RECORD');
});

// ---------- MSG-TYPE-1 ----------
test('MSG-TYPE-1: decoded byte arrays are fresh plain copies that share no memory with the input value', () => {
  const v = decode(encode(descToSyrup(DE20)));
  const d = descFromSyrup(v);
  assertTypedShape(d);
  assertNoSharedBytes(d, v, 'descFromSyrup');
  const v2 = decode(encodeOp(OP1));
  const o = opFromSyrup(v2);
  assertNoSharedBytes(o, v2, 'opFromSyrup');
});
test('MSG-TYPE-1: decoding a Syrup value whose byte arrays are views copies exactly the view bytes', () => {
  const big = new Uint8Array(100).fill(7);
  const key = big.subarray(10, 42);
  const v = record(symbol('desc:handoff-give'), [key, peerRec(), z32(), z32(), Buffer.from([1, 2, 3])]);
  const d = descFromSyrup(v);
  assertTypedShape(d);
  assert.equal(d.type, 'desc:handoff-give');
  if (d.type !== 'desc:handoff-give') return;
  assert.deepStrictEqual(d.receiverKey, new Uint8Array(32).fill(7));
  assert.deepStrictEqual(d.giftId, new Uint8Array([1, 2, 3]));
  assert.equal(Object.getPrototypeOf(d.giftId), Uint8Array.prototype);
});
test('MSG-TYPE-1: every PeerLocator is the one peerFromSyrup returns', () => {
  const v = decode(encodeOp(OP1));
  const o = opFromSyrup(v);
  assert.ok(isRecord(v));
  assert.equal(o.type, 'op:start-session');
  if (o.type !== 'op:start-session' || !isRecord(v)) return;
  assert.deepStrictEqual(o.acceptableLocation, peerFromSyrup(v.fields[3]!));
});
test('MSG-TYPE-1: args is the very list object of the input, neither copied nor frozen', () => {
  const args: SyrupValue[] = [1n, 'x'];
  const v = record(symbol('op:deliver-only'), [exp(0n), args]);
  const o = opFromSyrup(v);
  assert.equal(o.type, 'op:deliver-only');
  if (o.type !== 'op:deliver-only') return;
  assert.equal(o.args, v.fields[1]);
  assert.equal(Object.isFrozen(o.args), Object.isFrozen(v.fields[1]));
});
test('MSG-TYPE-1: gc lists are new frozen arrays; every typed value returned is new', () => {
  const v = decode(encodeOp(OP18));
  const a = opFromSyrup(v);
  const b = opFromSyrup(v);
  assert.notEqual(a, b);
  assertTypedShape(a);
  if (a.type !== 'op:gc-exports' || b.type !== 'op:gc-exports' || !isRecord(v)) assert.fail();
  assert.notEqual(a.exportPositions, b.exportPositions);
  assert.notEqual(a.exportPositions, v.fields[0]);
  const nf = opFromSyrup(opToSyrup(OP16));
  assert.notEqual(nf, OP16);
});

// ---------- MSG-TYPE-2 ----------
test('MSG-TYPE-2: wire integer boundaries for position (m = 0) and delta (m = 1)', () => {
  const ok = (n: bigint): void => {
    const d = descFromSyrup(exp(n));
    assert.equal(d.type, 'desc:export');
    if (d.type === 'desc:export') { assert.equal(typeof d.position, 'number'); assert.equal(d.position, Number(n)); }
  };
  ok(0n); ok(1n); ok(9007199254740991n);
  assertMsgError(() => descFromSyrup(exp(9007199254740992n)), 'OUT_OF_RANGE');
  assertMsgError(() => descFromSyrup(exp(-1n)), 'OUT_OF_RANGE');
  assertMsgError(() => descFromSyrup(exp(10n ** 40n)), 'OUT_OF_RANGE');
  assertMsgError(() => descFromSyrup(record(symbol('desc:export'), [1])), 'BAD_FIELD_TYPE');
  assertMsgError(() => descFromSyrup(record(symbol('desc:export'), ['1'])), 'BAD_FIELD_TYPE');
  assertMsgError(() => descFromSyrup(record(symbol('desc:export'), [false])), 'BAD_FIELD_TYPE');
  assert.deepStrictEqual(opFromSyrup(gcx([9007199254740991n], [1n])), { type: 'op:gc-exports', exportPositions: [9007199254740991], wireDeltas: [1] });
  assertMsgError(() => opFromSyrup(gcx([1n], [0n])), 'OUT_OF_RANGE');
  assertMsgError(() => opFromSyrup(gcx([1n], [9007199254740992n])), 'OUT_OF_RANGE');
  assertMsgError(() => opFromSyrup(gcx([1n], [1.5])), 'BAD_FIELD_TYPE');
});
test('MSG-TYPE-2: typed numbers: safe integers >= m are valid, -0 is emitted as 0n, everything else OUT_OF_RANGE', () => {
  for (const bad of [-1, 1.5, NaN, Infinity, -Infinity, 2 ** 53, 2 ** 60, -0.5, Number.MIN_SAFE_INTEGER]) {
    assertMsgError(() => descToSyrup({ type: 'desc:import-promise', position: bad }), 'OUT_OF_RANGE');
    assertMsgError(() => opToSyrup({ type: 'op:gc-answers', answerPositions: [bad] }), 'OUT_OF_RANGE');
    assertMsgError(() => opToSyrup({ ...OP7, answerPos: bad }), 'OUT_OF_RANGE');
    assertMsgError(() => descToSyrup({ ...DE16, handoffCount: bad }), 'OUT_OF_RANGE');
    assertMsgError(() => opToSyrup({ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [bad] }), 'OUT_OF_RANGE');
  }
  assertMsgError(() => opToSyrup({ type: 'op:gc-exports', exportPositions: [1], wireDeltas: [-0] }), 'OUT_OF_RANGE');
  assert.deepStrictEqual(descToSyrup({ type: 'desc:answer', position: 9007199254740991 }), record(symbol('desc:answer'), [9007199254740991n]));
  assert.deepStrictEqual(opToSyrup({ ...OP7, answerPos: -0 }).fields[2], 0n);
  assert.deepStrictEqual(opToSyrup({ type: 'op:gc-answers', answerPositions: [-0, 0] }).fields[0], [0n, 0n]);
  assert.deepStrictEqual(opToSyrup({ type: 'op:gc-exports', exportPositions: [-0], wireDeltas: [1] }).fields, [[0n], [1n]]);
  const r = descToSyrup({ ...DE16, handoffCount: -0 });
  assert.equal(r.fields[2], 0n);
});

// ---------- MSG-REC-1 ----------
test('MSG-REC-1: labels are Symbols compared by exact name; descriptors are not ops and ops are not descriptors', () => {
  for (const l of DESC_LABELS) assertMsgError(() => opFromSyrup(record(symbol(l), [0n])), 'UNKNOWN_OP');
  for (const l of OP_LABELS) assertMsgError(() => descFromSyrup(record(symbol(l), ['x'])), 'UNKNOWN_DESC');
  for (const l of [...OP_LABELS, ...DESC_LABELS]) {
    assertMsgError(() => opFromSyrup(record(l, [])), 'UNKNOWN_OP');
    assertMsgError(() => descFromSyrup(record(l, [])), 'UNKNOWN_DESC');
    assertMsgError(() => opFromSyrup(record(symbol(` ${l}`), [])), 'UNKNOWN_OP');
    assertMsgError(() => descFromSyrup(record(symbol(l.toUpperCase()), [])), 'UNKNOWN_DESC');
  }
  for (const l of ['op:get', 'op:pick', 'op:index', 'op:untag', 'op:gc-export', 'op:gc-answer', 'op:bootstrap']) {
    assertMsgError(() => opFromSyrup(record(symbol(l), [])), 'UNKNOWN_OP');
  }
  assertMsgError(() => opFromSyrup(record(1n, [])), 'UNKNOWN_OP');
  assertMsgError(() => descFromSyrup(record(hex('00'), [])), 'UNKNOWN_DESC');
});
test('MSG-REC-1: the envelope set A is {give, receive} at top level and {give} inside a receive', () => {
  const env = DE20;
  assert.deepStrictEqual(descFromSyrup(descToSyrup(env)), env);
  // an envelope over a receive inside a receive's signedGive is BAD_FIELD_TYPE, typed and wire
  const inner = { type: 'desc:sig-envelope' as const, signed: DE16, signature: z64() };
  const recv = { ...DE16, signedGive: inner };
  assertMsgError(() => callUnknown(descToSyrup, recv), 'BAD_FIELD_TYPE');
  const wire = record(symbol('desc:handoff-receive'), [z32(), z32(), 0n,
    record(symbol('desc:sig-envelope'), [descToSyrup(DE16), z64()])]);
  assertMsgError(() => descFromSyrup(wire), 'BAD_FIELD_TYPE');
  // an envelope over an envelope is BAD_FIELD_TYPE at top level
  assertMsgError(() => callUnknown(descToSyrup, { type: 'desc:sig-envelope', signed: DE19, signature: z64() }), 'BAD_FIELD_TYPE');
  // the receive's signedGive must be an envelope, not a bare give
  assertMsgError(() => callUnknown(descToSyrup, { ...DE16, signedGive: DE13 }), 'BAD_FIELD_TYPE');
});

// ---------- MSG-REC-2 ----------
test('MSG-REC-2: version kind: non-string BAD_FIELD_TYPE before membership; membership is exact', () => {
  const ss = (c: SyrupValue, k: SyrupValue): SyrupRecord => record(symbol('op:start-session'), [c, k, z32(), peerRec(), z64()]);
  assert.equal(opFromSyrup(ss('1.0', 'Ed25519')).type, 'op:start-session');
  assertMsgError(() => opFromSyrup(ss(1.0, 'Ed25519')), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(ss(sym('1.0'), 'Ed25519')), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(ss(hex('312e30'), 'Ed25519')), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(ss('1.0', sym('Ed25519'))), 'BAD_FIELD_TYPE');
  for (const v of ['1.0 ', '1', '1.00', '', '1.1']) assertMsgError(() => opFromSyrup(ss(v, 'Ed25519')), 'UNSUPPORTED_VERSION');
  for (const v of ['ed25519', 'Ed25519_SHA512', 'Ed25519 ', '']) assertMsgError(() => opFromSyrup(ss('1.0', v)), 'UNSUPPORTED_VERSION');
  for (const v of ['1.1', '', '1.0\0']) assertMsgError(() => callUnknown(opToSyrup, { ...OP1, captpVersion: v }), 'UNSUPPORTED_VERSION');
  assertMsgError(() => callUnknown(opToSyrup, { ...OP1, cryptoVersion: 'ed25519' }), 'UNSUPPORTED_VERSION');
  assert.equal(opToSyrup({ ...OP1, cryptoVersion: 'Ed25519' }).fields[1], 'Ed25519');
});
test('MSG-REC-2: text kind: any String, anything else BAD_FIELD_TYPE', () => {
  for (const bad of [sym('x'), hex('78'), 1n, false, ['x']]) assertMsgError(() => opFromSyrup(record(symbol('op:abort'), [bad])), 'BAD_FIELD_TYPE');
  assert.deepStrictEqual(opFromSyrup(record(symbol('op:abort'), ['\u{1f600}'])), { type: 'op:abort', reason: '\u{1f600}' });
});
test('MSG-REC-2: bytes kind: non-bytes BAD_FIELD_TYPE, wrong length BAD_LENGTH, typed byteLength checked; giftId 0..1024', () => {
  const give = (k: SyrupValue, g: SyrupValue): SyrupRecord => descRec('desc:handoff-give', [k, peerRec(), z32(), z32(), g]);
  assertMsgError(() => descFromSyrup(give('k', hex(''))), 'BAD_FIELD_TYPE');
  assertMsgError(() => descFromSyrup(give(new Uint8Array(0), hex(''))), 'BAD_LENGTH');
  assertMsgError(() => descFromSyrup(give(new Uint8Array(64), hex(''))), 'BAD_LENGTH');
  assert.equal(descFromSyrup(give(z32(), new Uint8Array(1024))).type, 'desc:handoff-give');
  assertMsgError(() => descFromSyrup(give(z32(), new Uint8Array(1025))), 'BAD_LENGTH');
  assertMsgError(() => descFromSyrup(give(z32(), [])), 'BAD_FIELD_TYPE');
  assert.equal(descToSyrup({ ...DE13, giftId: new Uint8Array(1024) }).kind, 'record');
  assertMsgError(() => descToSyrup({ ...DE13, giftId: new Uint8Array(1025) }), 'BAD_LENGTH');
  assertMsgError(() => descToSyrup({ ...DE13, receiverKey: new Uint8Array(100).subarray(0, 31) }), 'BAD_LENGTH');
  assertMsgError(() => opToSyrup({ ...OP1, acceptableLocationSig: z32() }), 'BAD_LENGTH');
  // a 32-byte view on a larger buffer is valid, and is copied
  const r = descToSyrup({ ...DE13, receiverKey: new Uint8Array(100).fill(9).subarray(3, 35) });
  assert.deepStrictEqual(r.fields[0], new Uint8Array(32).fill(9));
});
test('MSG-REC-2: peer kind: a LocatorError becomes BAD_LOCATOR with it as cause, in both directions', () => {
  const wire = record(symbol('op:start-session'), ['1.0', 'Ed25519_SHA256', z32(), record(symbol('ocapn-peer'), [symbol('tcp'), '', false]), z64()]);
  const e = assertMsgError(() => opFromSyrup(wire), 'BAD_LOCATOR');
  assert.ok(e.cause instanceof LocatorError);
  const typed = assertMsgError(() => descToSyrup({ ...DE13, exporterLocation: { kind: 'peer', transport: 'tcp', designator: '', hints: false } }), 'BAD_LOCATOR');
  assert.ok(typed.cause instanceof LocatorError);
  assert.equal(typed.cause.code, e.cause.code);
});
test('MSG-REC-2: position-or-false kind: false is false, true is BAD_FIELD_TYPE, otherwise a position', () => {
  const f = (a: SyrupValue): SyrupRecord => deliver([exp(0n), [], a, imp(1n), 1n]);
  const o = opFromSyrup(f(false));
  assert.equal(o.type === 'op:deliver' && o.answerPos, false);
  assertMsgError(() => opFromSyrup(f(true)), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(f(-1n)), 'OUT_OF_RANGE');
  assertMsgError(() => opFromSyrup(f('0')), 'BAD_FIELD_TYPE');
  assert.equal(opToSyrup({ ...OP7, answerPos: false }).fields[2], false);
  assert.equal(opToSyrup({ ...OP7, answerPos: 0 }).fields[2], 0n);
});
test('MSG-REC-2: mode kind: non-Integer BAD_FIELD_TYPE, non-member OUT_OF_RANGE, typed === membership', () => {
  const d = (m: SyrupValue): SyrupRecord => deliver([exp(0n), [], false, imp(1n), m]);
  const l = (m: SyrupValue): SyrupRecord => record(symbol('op:listen'), [exp(0n), imp(1n), m]);
  for (const m of [1n, 3n]) assert.equal(opFromSyrup(d(m)).type, 'op:deliver');
  for (const m of [1n, 2n, 3n]) assert.equal(opFromSyrup(l(m)).type, 'op:listen');
  for (const m of [0n, 2n, 4n, -1n, 10n ** 20n]) assertMsgError(() => opFromSyrup(d(m)), 'OUT_OF_RANGE');
  for (const m of [0n, 4n, -3n]) assertMsgError(() => opFromSyrup(l(m)), 'OUT_OF_RANGE');
  for (const m of [1, 3.0, true, false, '1', sym('1')]) {
    assertMsgError(() => opFromSyrup(d(m)), 'BAD_FIELD_TYPE');
    assertMsgError(() => opFromSyrup(l(m)), 'BAD_FIELD_TYPE');
  }
  for (const m of [0, 2, 4, NaN, 1.5, -1, Infinity]) assertMsgError(() => callUnknown(opToSyrup, { ...OP7, listenMode: m }), 'OUT_OF_RANGE');
  for (const m of [0, 4, NaN, 2.5, -0]) assertMsgError(() => callUnknown(opToSyrup, { ...OP13, listenMode: m }), 'OUT_OF_RANGE');
  assert.equal(opToSyrup({ ...OP13, listenMode: 2 }).fields[2], 2n);
  const o = opFromSyrup(l(2n));
  assert.ok(o.type === 'op:listen' && o.listenMode === 2);
});
test('MSG-REC-2: list kind: non-List BAD_FIELD_TYPE; elements in index order; first list before the second', () => {
  assertMsgError(() => opFromSyrup(record(symbol('op:gc-exports'), [[1n, 2n], struct([])])), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(gcx([-1n, 'x'], [1n, 1n])), 'OUT_OF_RANGE');
  assertMsgError(() => opFromSyrup(gcx(['x', -1n], [1n, 1n])), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(gcx([1n, -1n], ['x', 1n])), 'OUT_OF_RANGE');
  assertMsgError(() => opFromSyrup(record(symbol('op:gc-answers'), [record(symbol('x'), [])])), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(record(symbol('op:gc-answers'), [hex('01')])), 'BAD_FIELD_TYPE');
});
test('MSG-REC-2: args kind: not a List is BAD_FIELD_TYPE; contents are never examined', () => {
  for (const bad of [struct([]), 'x', hex(''), exp(0n), 1n]) {
    assertMsgError(() => opFromSyrup(record(symbol('op:deliver-only'), [exp(0n), bad])), 'BAD_FIELD_TYPE');
  }
  const args: SyrupValue[] = [record(symbol('desc:export'), [-1n]), record(symbol('op:abort'), [])];
  const o = opFromSyrup(record(symbol('op:deliver-only'), [exp(0n), args]));
  assert.ok(o.type === 'op:deliver-only' && o.args === args);
  const t = opToSyrup({ type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args });
  assert.equal(t.fields[1], args);
});
test('MSG-REC-2: desc kind: not a record / label not a Symbol in D is BAD_FIELD_TYPE; nested errors propagate', () => {
  const dol = (to: SyrupValue): SyrupRecord => record(symbol('op:deliver-only'), [to, []]);
  for (const bad of [0n, record('desc:export', [0n]), imp(0n), record(symbol('desc:handoff-give'), []), record(exp(0n), [0n]), [exp(0n)]]) {
    assertMsgError(() => opFromSyrup(dol(bad)), 'BAD_FIELD_TYPE');
  }
  assertMsgError(() => opFromSyrup(dol(record(symbol('desc:answer'), [0n, 0n]))), 'WRONG_ARITY');
  assertMsgError(() => opFromSyrup(dol(record(symbol('desc:answer'), [1.0]))), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(dol(record(symbol('desc:answer'), [-5n]))), 'OUT_OF_RANGE');
  // typed: type not in D, including other valid descriptors and arbitrary strings
  for (const to of [{ type: 'desc:import-promise', position: 1 }, { type: 'desc:bogus', position: 1 }, DE13, DE19, { type: 'op:abort', reason: 'x' }]) {
    assertMsgError(() => callUnknown(opToSyrup, { type: 'op:deliver-only', to, args: [] }), 'BAD_FIELD_TYPE');
  }
  assertMsgError(() => callUnknown(opToSyrup, { ...OP7, resolveMe: { type: 'desc:export', position: 1 } }), 'BAD_FIELD_TYPE');
  assertMsgError(() => opToSyrup({ ...OP7, to: { type: 'desc:answer', position: -1 } }), 'OUT_OF_RANGE');
  assertMsgError(() => descToSyrup({ ...DE19, signed: { ...DE13, session: z64() } }), 'BAD_LENGTH');
});


// ---------- MSG-DEC-1 / MSG-ENC-1: check order ----------
const BAD_LOC: PeerLocator = { kind: 'peer', transport: 'TCP', designator: 'a', hints: false };
const BAD_LOC_WIRE: SyrupValue = record(symbol('ocapn-peer'), [symbol('TCP'), 'a', false]);
const ORDER_CASES: readonly { readonly name: string; readonly typed: unknown; readonly wire: SyrupValue; readonly code: MessageErrorCode; readonly desc?: true }[] = [
  { name: 'captp version before key length', typed: { ...OP1, captpVersion: '9', sessionPubkey: z64() },
    wire: record(symbol('op:start-session'), ['9', 'Ed25519', z64(), peerRec(), z64()]), code: 'UNSUPPORTED_VERSION' },
  { name: 'crypto version before key length', typed: { ...OP1, cryptoVersion: 'x', sessionPubkey: z64() },
    wire: record(symbol('op:start-session'), ['1.0', 'x', z64(), peerRec(), z64()]), code: 'UNSUPPORTED_VERSION' },
  { name: 'key length before locator', typed: { ...OP1, sessionPubkey: z64(), acceptableLocation: BAD_LOC },
    wire: record(symbol('op:start-session'), ['1.0', 'Ed25519', z64(), BAD_LOC_WIRE, z64()]), code: 'BAD_LENGTH' },
  { name: 'locator before signature length', typed: { ...OP1, acceptableLocation: BAD_LOC, acceptableLocationSig: z32() },
    wire: record(symbol('op:start-session'), ['1.0', 'Ed25519', z32(), BAD_LOC_WIRE, z32()]), code: 'BAD_LOCATOR' },
  { name: 'to before answerPos', typed: { ...OP7, to: { type: 'desc:bogus', position: 0 }, answerPos: -1 },
    wire: deliver([record(symbol('desc:bogus'), [0n]), [], -1n, imp(0n), 1n]), code: 'BAD_FIELD_TYPE' },
  { name: 'answerPos before resolveMe', typed: { ...OP7, answerPos: -1, resolveMe: { type: 'desc:export', position: 0 } },
    wire: deliver([exp(0n), [], -1n, exp(0n), 1n]), code: 'OUT_OF_RANGE' },
  { name: 'resolveMe before listenMode', typed: { ...OP7, resolveMe: { type: 'desc:export', position: 0 }, listenMode: 2 },
    wire: deliver([exp(0n), [], 0n, exp(0n), 2n]), code: 'BAD_FIELD_TYPE' },
  { name: 'nested to error before resolveMe', typed: { ...OP7, to: { type: 'desc:export', position: -1 }, resolveMe: { type: 'desc:export', position: 0 } },
    wire: deliver([exp(-1n), [], 0n, exp(0n), 1n]), code: 'OUT_OF_RANGE' },
  { name: 'listen: to before resolver', typed: { ...OP13, to: { type: 'desc:import-object', position: 1 }, resolver: { type: 'desc:export', position: 1 } },
    wire: record(symbol('op:listen'), [imp(1n), exp(1n), 1n]), code: 'BAD_FIELD_TYPE' },
  { name: 'listen: resolver before mode', typed: { ...OP13, resolver: { type: 'desc:import-object', position: -1 }, listenMode: 9 },
    wire: record(symbol('op:listen'), [exp(1n), imp(-1n), 9n]), code: 'OUT_OF_RANGE' },
  { name: 'gc: element errors before length mismatch', typed: { type: 'op:gc-exports', exportPositions: [1, 2, 3], wireDeltas: [1, 0] },
    wire: gcx([1n, 2n, 3n], [1n, 0n]), code: 'OUT_OF_RANGE' },
  { name: 'gc: length mismatch', typed: { type: 'op:gc-exports', exportPositions: [], wireDeltas: [1] },
    wire: gcx([], [1n]), code: 'LIST_LENGTH_MISMATCH' },
  { name: 'give: receiver key before locator', desc: true, typed: { ...DE13, receiverKey: z64(), exporterLocation: BAD_LOC },
    wire: descRec('desc:handoff-give', [z64(), BAD_LOC_WIRE, z32(), z32(), hex('')]), code: 'BAD_LENGTH' },
  { name: 'give: locator before session', desc: true, typed: { ...DE13, exporterLocation: BAD_LOC, session: z64() },
    wire: descRec('desc:handoff-give', [z32(), BAD_LOC_WIRE, z64(), z32(), hex('')]), code: 'BAD_LOCATOR' },
  { name: 'give: gifter side before gift id', desc: true, typed: { ...DE13, gifterSide: z64(), giftId: new Uint8Array(2000) },
    wire: descRec('desc:handoff-give', [z32(), peerRec(), z32(), z64(), new Uint8Array(2000)]), code: 'BAD_LENGTH' },
  { name: 'receive: count before signed give', desc: true, typed: { ...DE16, handoffCount: -1, signedGive: DE13 },
    wire: descRec('desc:handoff-receive', [z32(), z32(), -1n, descToSyrup(DE13)]), code: 'OUT_OF_RANGE' },
  { name: 'receive: session before count', desc: true, typed: { ...DE16, receivingSession: z64(), handoffCount: -1 },
    wire: descRec('desc:handoff-receive', [z64(), z32(), -1n, descToSyrup(DE19)]), code: 'BAD_LENGTH' },
  { name: 'envelope: signed before signature', desc: true, typed: { ...DE19, signed: { ...DE13, exporterLocation: BAD_LOC }, signature: z32() },
    wire: descRec('desc:sig-envelope', [descRec('desc:handoff-give', [z32(), BAD_LOC_WIRE, z32(), z32(), hex('')]), z32()]), code: 'BAD_LOCATOR' },
  { name: 'envelope: signature length', desc: true, typed: { ...DE19, signature: new Uint8Array(65) },
    wire: descRec('desc:sig-envelope', [descToSyrup(DE13), new Uint8Array(65)]), code: 'BAD_LENGTH' },
];
for (const c of ORDER_CASES) {
  test(`MSG-ENC-1, MSG-DEC-1, MSG-DEC-2: check order (${c.name}): typed and wire both fail with ${c.code}`, () => {
    if (c.desc) {
      assertMsgError(() => callUnknown(descToSyrup, c.typed), c.code);
      assertMsgError(() => descFromSyrup(c.wire), c.code);
    } else {
      assertMsgError(() => callUnknown(opToSyrup, c.typed), c.code);
      assertMsgError(() => opFromSyrup(c.wire), c.code);
      assertMsgError(() => decodeOp(encode(c.wire)), c.code);
    }
  });
}
test('MSG-DEC-1: steps 1-3 come before field checks (NOT_RECORD, unknown label, arity)', () => {
  assertMsgError(() => opFromSyrup([record(symbol('op:abort'), [1n])]), 'NOT_RECORD');
  assertMsgError(() => opFromSyrup(struct([])), 'NOT_RECORD');
  assertMsgError(() => opFromSyrup(sym('op:abort')), 'NOT_RECORD');
  assertMsgError(() => opFromSyrup(record(symbol('op:nope'), [1n, 2n, 3n])), 'UNKNOWN_OP');
  assertMsgError(() => opFromSyrup(record(symbol('op:abort'), [1n, 2n])), 'WRONG_ARITY');
  assertMsgError(() => opFromSyrup(record(symbol('op:deliver'), [1n, 2n, 3n, 4n, 5n, 6n])), 'WRONG_ARITY');
  assertMsgError(() => descFromSyrup(record(symbol('desc:sig-envelope'), [1n])), 'WRONG_ARITY');
  assertMsgError(() => descFromSyrup(record(symbol('desc:nope'), [])), 'UNKNOWN_DESC');
  assertMsgError(() => opFromSyrup(gcx([1n, 2n], [1n])), 'LIST_LENGTH_MISMATCH');
});
test('MSG-DEC-3: nothing is defaulted or tolerated; positions 0, duplicates and empty lists are valid', () => {
  // older test-suite shapes
  assertMsgError(() => opFromSyrup(deliver([exp(0n), [], false, imp(1n)])), 'WRONG_ARITY');
  assertMsgError(() => opFromSyrup(deliver([exp(0n), [], false, false, 1n])), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(record(symbol('op:listen'), [exp(0n), imp(1n), true])), 'BAD_FIELD_TYPE');
  assertMsgError(() => opFromSyrup(record(symbol('op:start-session'), ['1.0', z32(), peerRec(), z64()])), 'WRONG_ARITY');
  assertMsgError(() => opFromSyrup(record(symbol('op:start-session'), ['1.0', 'Ed25519', [sym('public-key'), z32()], peerRec(), z64()])), 'BAD_FIELD_TYPE');
  assert.deepStrictEqual(opFromSyrup(gcx([0n, 0n, 5n], [3n, 3n, 1n])), { type: 'op:gc-exports', exportPositions: [0, 0, 5], wireDeltas: [3, 3, 1] });
  assert.deepStrictEqual(opFromSyrup(gcx([], [])), { type: 'op:gc-exports', exportPositions: [], wireDeltas: [] });
  assert.deepStrictEqual(opFromSyrup(record(symbol('op:gc-answers'), [[]])), { type: 'op:gc-answers', answerPositions: [] });
  assert.deepStrictEqual(opFromSyrup(deliver([exp(0n), [], 0n, imp(0n), 3n])),
    { type: 'op:deliver', to: { type: 'desc:export', position: 0 }, args: [], answerPos: 0, resolveMe: { type: 'desc:import-object', position: 0 }, listenMode: 3 });
  assert.deepStrictEqual(descFromSyrup(record(symbol('desc:handoff-receive'), [z32(), z32(), 0n, descToSyrup(DE19)])).type, 'desc:handoff-receive');
});

// ---------- MSG-ENC-1 mirror (typed and wire checks agree at the same field) ----------
const MIRROR: readonly { readonly name: string; readonly typed: unknown; readonly wire: SyrupValue; readonly desc?: true }[] = [
  { name: 'position MAX+1', desc: true, typed: { type: 'desc:export', position: 2 ** 53 }, wire: exp(2n ** 53n) },
  { name: 'position -1', desc: true, typed: { type: 'desc:answer', position: -1 }, wire: descRec('desc:answer', [-1n]) },
  { name: 'delta 0', typed: { type: 'op:gc-exports', exportPositions: [1], wireDeltas: [0] }, wire: gcx([1n], [0n]) },
  { name: 'key 31 bytes', typed: { ...OP1, sessionPubkey: new Uint8Array(31) }, wire: record(symbol('op:start-session'), ['1.0', 'Ed25519', new Uint8Array(31), peerRec(), z64()]) },
  { name: 'captp 1.1', typed: { ...OP1, captpVersion: '1.1' }, wire: record(symbol('op:start-session'), ['1.1', 'Ed25519', z32(), peerRec(), z64()]) },
  { name: 'deliver mode 2', typed: { ...OP7, listenMode: 2 }, wire: deliver([exp(0n), [], 3n, imp(5n), 2n]) },
  { name: 'listen mode 0', typed: { ...OP13, listenMode: 0 }, wire: record(symbol('op:listen'), [exp(1n), imp(2n), 0n]) },
  { name: 'wrong target kind', typed: { ...OP4, to: { type: 'desc:import-object', position: 0 } }, wire: record(symbol('op:deliver-only'), [imp(0n), []]) },
  { name: 'bad locator', desc: true, typed: { ...DE13, exporterLocation: BAD_LOC }, wire: descRec('desc:handoff-give', [z32(), BAD_LOC_WIRE, z32(), z32(), hex('')]) },
  { name: 'gc length mismatch', typed: { type: 'op:gc-exports', exportPositions: [1, 2], wireDeltas: [1] }, wire: gcx([1n, 2n], [1n]) },
  { name: 'envelope over export', desc: true, typed: { type: 'desc:sig-envelope', signed: { type: 'desc:export', position: 1 }, signature: z64() }, wire: descRec('desc:sig-envelope', [exp(1n), z64()]) },
  { name: 'unknown op', typed: { type: 'op:stop', reason: 'x' }, wire: record(symbol('op:stop'), ['x']) },
  { name: 'unknown desc', desc: true, typed: { type: 'desc:import', position: 1 }, wire: descRec('desc:import', [1n]) },
];
for (const c of MIRROR) {
  test(`MSG-ENC-1: mirror (${c.name}): the typed check and the decode check fail with the same code and cause code`, () => {
    const te = catchError(() => callUnknown(c.desc ? descToSyrup : opToSyrup, c.typed));
    const we = catchError(() => (c.desc ? descFromSyrup : opFromSyrup)(c.wire));
    assert.ok(te instanceof MessageError && we instanceof MessageError, `${String(te)} / ${String(we)}`);
    assert.equal(te.code, we.code);
    const tc: unknown = te.cause;
    const wc: unknown = we.cause;
    if (tc instanceof LocatorError || wc instanceof LocatorError) {
      assert.ok(tc instanceof LocatorError && wc instanceof LocatorError);
      assert.equal(tc.code, wc.code);
    } else {
      assert.equal(tc, undefined);
      assert.equal(wc, undefined);
    }
  });
}

// ---------- MSG-ENC-2 ----------
test('MSG-ENC-2: opToSyrup returns record(symbol(type), fields) built with the syrup helpers', () => {
  const r = opToSyrup(OP18);
  assert.deepStrictEqual(r, record(symbol('op:gc-exports'), [[3n, 3n, 0n], [2n, 1n, 9007199254740991n]]));
  assert.ok(Object.isFrozen(r));
  assert.ok(isRecord(r.label) === false);
  const f0 = r.fields[0];
  assert.ok(Array.isArray(f0) && Object.isFrozen(f0));
  if (OP18.type === 'op:gc-exports') assert.notEqual(f0, OP18.exportPositions);
  const s = opToSyrup(OP1);
  assert.deepStrictEqual(s.fields[3], peerToSyrup(OP1.type === 'op:start-session' ? OP1.acceptableLocation : LOC_T));
  const d = descToSyrup(DE20);
  assert.deepStrictEqual(d, record(symbol('desc:sig-envelope'), [descToSyrup(DE16), d.fields[1]!]));
  assert.ok(isRecord(d.fields[0]!) && Object.isFrozen(d.fields[0]));
});
test('MSG-ENC-2: byte arrays in a toSyrup result are fresh plain copies (also from Buffer views)', () => {
  const buf = Buffer.alloc(80, 5);
  if (OP1.type !== 'op:start-session') assert.fail();
  const op: OpStartSession = { ...OP1, sessionPubkey: buf.subarray(8, 40), acceptableLocationSig: buf.subarray(10, 74) };
  const r = opToSyrup(op);
  for (const i of [2, 4]) {
    const b = r.fields[i];
    assert.ok(b instanceof Uint8Array);
    assert.equal(Object.getPrototypeOf(b), Uint8Array.prototype);
    assert.equal(b.byteOffset, 0);
    assert.equal(b.buffer.byteLength, b.byteLength);
    assert.notEqual(b.buffer, buf.buffer);
  }
  assert.deepStrictEqual(r.fields[2], new Uint8Array(32).fill(5));
  assertNoSharedBytes(descToSyrup(DE20), DE20, 'descToSyrup');
  assertNoSharedBytes(opToSyrup(OP1), OP1, 'opToSyrup');
});
test('MSG-ENC-2: neither function examines args contents (unencodable or malformed contents pass)', () => {
  const args: SyrupValue[] = ['\uDC00', record(symbol('desc:export'), [-1n]), record(symbol('op:abort'), [])];
  const r = opToSyrup({ type: 'op:deliver-only', to: { type: 'desc:answer', position: 2 }, args });
  assert.equal(r.fields[1], args);
  const r2 = opToSyrup({ ...OP7, args });
  assert.equal(r2.fields[1], args);
});

// ---------- MSG-ENC-3 / MSG-RT-2 ----------
test('MSG-ENC-3, MSG-RT-2: the normal form drops extra properties, copies bytes, normalises -0 and nested descriptors', () => {
  const x: unknown = {
    type: 'op:deliver', extra: 'drop me', to: { type: 'desc:answer', position: -0, junk: 1 }, args: [1n],
    answerPos: -0, resolveMe: { type: 'desc:import-promise', position: 4, more: [] }, listenMode: 1,
  };
  const nf = opFromSyrup(opToSyrupUnknown(x));
  assert.deepStrictEqual(nf, { type: 'op:deliver', to: { type: 'desc:answer', position: 0 }, args: [1n], answerPos: 0, resolveMe: { type: 'desc:import-promise', position: 4 }, listenMode: 1 });
  assertTypedShape(nf);
  assert.ok(nf.type === 'op:deliver');
  if (nf.type !== 'op:deliver') return;
  assert.ok(Object.is(nf.answerPos, 0));
  assert.ok(Object.is(nf.to.position, 0));
  const buf = Buffer.alloc(40, 1);
  const gx: unknown = { ...DE13, session: buf.subarray(4, 36), extra: true };
  const g = descFromSyrup(descToSyrupUnknown(gx));
  assertTypedShape(g);
  assert.ok(g.type === 'desc:handoff-give');
  if (g.type === 'desc:handoff-give') assert.deepStrictEqual(g.session, new Uint8Array(32).fill(1));
});
function descToSyrupUnknown(x: unknown): SyrupValue {
  const r = callUnknown(descToSyrup, x);
  if (!isSyrupRecord(r)) assert.fail('record expected');
  return r;
}
function opToSyrupUnknown(x: unknown): SyrupValue {
  const r = callUnknown(opToSyrup, x);
  if (!isSyrupRecord(r)) assert.fail('record expected');
  return r;
}
function isSyrupRecord(r: unknown): r is SyrupRecord {
  return typeof r === 'object' && r !== null && 'kind' in r && r.kind === 'record';
}
test('MSG-RT-2: peers come back in the locators normal form', () => {
  const loc: PeerLocator = { kind: 'peer', transport: 'tcp', designator: 'zz', hints: [['port', '1'], ['host', 'h']] };
  const nf = descFromSyrup(descToSyrup({ ...DE13, exporterLocation: loc }));
  assert.ok(nf.type === 'desc:handoff-give');
  if (nf.type !== 'desc:handoff-give') return;
  assert.deepStrictEqual(nf.exporterLocation, peerFromSyrup(peerToSyrup(loc)));
  assert.notEqual(nf.exporterLocation, loc);
});

// ---------- MSG-BYTES-1 / MSG-BYTES-2 ----------
test('MSG-BYTES-1: encodeOp is encode(opToSyrup(op)); a SyrupError from encode (depth inside args) is SYRUP', () => {
  assert.deepStrictEqual(encodeOp(OP9likeOrOP7()), encode(opToSyrup(OP9likeOrOP7())));
  let deep: SyrupValue = [];
  for (let i = 0; i < 300; i++) deep = [deep];
  const op: Op = { type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [deep] };
  assert.equal(opToSyrup(op).kind, 'record');
  assertMsgError(() => encodeOp(op), 'SYRUP', 'LIMIT_DEPTH');
  assertMsgError(() => frame(op), 'SYRUP', 'LIMIT_DEPTH');
  assertMsgError(() => encodeOp({ type: 'op:deliver-only', to: { type: 'desc:export', position: 0 }, args: [struct([['a', 1n], ['a', 2n]])] }), 'SYRUP', 'DUPLICATE_KEY');
});
function OP9likeOrOP7(): Op { return OP7; }
test('MSG-BYTES-2: decodeOp passes options through, maps SyrupError to SYRUP, propagates RangeError/TypeError', () => {
  const b = encodeOp(OP18);
  assertMsgError(() => decodeOp(b, { maxIntegerDigits: 15 }), 'SYRUP', 'LIMIT_DIGITS');
  assertMsgError(() => decodeOp(b, { maxValueBytes: b.length - 1 }), 'SYRUP', 'LIMIT_SIZE');
  assert.deepStrictEqual(decodeOp(b, { maxValueBytes: b.length, maxIntegerDigits: 16, maxDepth: 2 }), OP18);
  for (const bad of [{ maxDepth: 1001 }, { maxIntegerDigits: 0 }, { maxValueBytes: 0 }]) {
    const e = catchError(() => decodeOp(b, bad));
    assert.ok(e instanceof RangeError && !(e instanceof MessageError));
  }
  for (const bad of ['3c', null, undefined, new Uint16Array(2), b.buffer, [1, 2]]) {
    const e = catchError(() => callUnknown(decodeOp, bad));
    assert.ok(e instanceof TypeError && !(e instanceof MessageError), String(e));
  }
  assert.deepStrictEqual(decodeOp(Buffer.from(b)), OP18);
  const big = new Uint8Array(b.length + 4);
  big.set(b, 2);
  assert.deepStrictEqual(decodeOp(big.subarray(2, 2 + b.length)), OP18);
  for (const h of ['', '3c', '3c38276f703a61626f7274', '3c38276f703a61626f727430223e3e', 'ff']) {
    const e = catchError(() => decodeOp(hex(h)));
    assert.ok(e instanceof MessageError && e.code === 'SYRUP' && e.cause instanceof SyrupError, h);
  }
});

// ---------- No mutation ----------
test('MSG-ENC-2, MSG-TYPE-1: no function mutates its arguments', () => {
  const inputs: unknown[] = [OP1, OP4, OP7, OP18, OP19, DE13, DE16, DE20];
  const before = inputs.map((x) => snapshot(x));
  for (const x of [OP1, OP4, OP7, OP18, OP19]) { opToSyrup(x); encodeOp(x); frame(x); }
  for (const x of [DE13, DE16, DE20]) descToSyrup(x);
  assert.deepStrictEqual(inputs.map((x) => snapshot(x)), before);
  const v = decode(encode(descToSyrup(DE20)));
  const vs = snapshot(v);
  descFromSyrup(v);
  assert.equal(snapshot(v), vs);
  const bytes = encodeOp(OP7);
  const bs = toHex(bytes);
  decodeOp(bytes);
  assert.equal(toHex(bytes), bs);
  const gc: OpGcExports = { type: 'op:gc-exports', exportPositions: [2, 1], wireDeltas: [1, 1] };
  opToSyrup(gc);
  assert.deepStrictEqual(gc.exportPositions, [2, 1]);
  void refOpToSyrup;
});
