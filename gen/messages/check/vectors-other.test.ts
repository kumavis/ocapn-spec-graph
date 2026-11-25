// O vector table ("other behaviour"): each row transcribed as one test; the last test checks every row is covered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode, symbol, struct, record, SyrupError } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { peerLocator, LocatorError } from '../../locators/index.ts';
import { CryptoError } from '../../crypto/index.ts';
import {
  MessageError, opToSyrup, opFromSyrup, descToSyrup, descFromSyrup, encodeOp, decodeOp, frame,
  collectDescriptors, mapDescriptors, myLocationRecord, buildStartSession, verifyStartSession,
  signEnvelope, verifyEnvelope, createFrameDecoder,
} from '../index.ts';
import type { Descriptor } from '../index.ts';
import { O_ROWS, MF_ROWS, OP_ROWS, DE_ROWS, OP3, OP7, OP9, OP10, OP18, DE1, DE13, DE16, DE19, LOC_T, kp, A } from './vectors.ts';
import { hex, toHex } from './hex.ts';
import { assertMsgError, callUnknown, catchError } from './util.ts';

function assertPlainError(fn: () => unknown, cls: typeof RangeError | typeof TypeError): void {
  const e = catchError(fn);
  assert.ok(e instanceof cls, `expected ${cls.name}, got ${String(e)}`);
  assert.ok(!(e instanceof MessageError), 'not a MessageError');
}
function mfHex(id: string): string {
  const r = MF_ROWS.find((x) => x.id === id);
  if (!r) assert.fail(id);
  return r.hex;
}
function rowHex(id: string): string {
  const r = OP_ROWS.find((x) => x.id === id) ?? DE_ROWS.find((x) => x.id === id);
  if (!r) assert.fail(id);
  return r.hex;
}
function oResultString(id: string): string {
  const r = O_ROWS.find((x) => x.id === id);
  if (!r) assert.fail(id);
  const m = /^`'([0-9a-f]*)'`$/.exec(r.result);
  if (!m) assert.fail(`${id} result ${r.result}`);
  return m[1]!;
}
const OP10_HEX = rowHex('OP10');
const exp = (n: bigint): SyrupValue => record(symbol('desc:export'), [n]);

const COVERED = [
  'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7', 'O8', 'O9', 'O10', 'O11', 'O12', 'O13', 'O14', 'O15', 'O16', 'O17', 'O18', 'O19', 'O20',
  'O21', 'O22', 'O23', 'O24', 'O25', 'O26', 'O27', 'O28', 'O29', 'O30', 'O31', 'O32', 'O33', 'O34', 'O35', 'O36', 'O37', 'O38', 'O39', 'O40',
  'O41', 'O42', 'O43', 'O44', 'O45', 'O46', 'O47', 'O48', 'O49', 'O50', 'O51', 'O52', 'O53', 'O54', 'O55', 'O56', 'O57', 'O58', 'O59', 'O60',
];

test('MSG-BYTES-2, MSG-DEC-1: O1 decodeOp(74) throws NOT_RECORD', () => {
  assertMsgError(() => decodeOp(hex('74')), 'NOT_RECORD');
});
test('MSG-BYTES-2: O2 decodeOp(7474) throws SYRUP, cause TRAILING_BYTES', () => {
  assertMsgError(() => decodeOp(hex('7474')), 'SYRUP', 'TRAILING_BYTES');
});
test('MSG-ERR-1: O3 the SYRUP cause is a SyrupError', () => {
  const e = catchError(() => decodeOp(hex('7474')));
  assert.ok(e instanceof MessageError);
  assert.equal(e.cause instanceof SyrupError, true);
});
test('MSG-BYTES-2: O4 decodeOp on a non-Uint8Array throws TypeError', () => {
  assertPlainError(() => callUnknown(decodeOp, [0x74]), TypeError);
});
test('MSG-BYTES-2: O5 decodeOp with null options throws the syrup RangeError', () => {
  assertPlainError(() => callUnknown(decodeOp, hex(OP10_HEX), null), RangeError);
});
test('MSG-BYTES-2: O6 decodeOp passes options to decode (maxDepth 3 on OP9 -> SYRUP LIMIT_DEPTH)', () => {
  assertMsgError(() => decodeOp(hex(rowHex('OP9')), { maxDepth: 3 }), 'SYRUP', 'LIMIT_DEPTH');
});
test('MSG-BYTES-1: O7 encodeOp with a lone surrogate throws SYRUP, cause LONE_SURROGATE', () => {
  assertMsgError(() => encodeOp({ type: 'op:abort', reason: '\uD800' }), 'SYRUP', 'LONE_SURROGATE');
});
test('MSG-FRAME-1: O8 frame with a lone surrogate throws SYRUP, cause LONE_SURROGATE', () => {
  assertMsgError(() => frame({ type: 'op:abort', reason: '\uD800' }), 'SYRUP', 'LONE_SURROGATE');
});
test('MSG-REC-2: O9 text is not validated before encode', () => {
  assert.equal(opToSyrup({ type: 'op:abort', reason: '\uD800' }).fields[0], '\uD800');
});
test('MSG-TYPE-1: O10 opFromSyrup returns the very args list', () => {
  const v = decode(hex(rowHex('OP7')));
  assert.ok(typeof v === 'object' && 'kind' in v && v.kind === 'record');
  assert.equal(Reflect.get(opFromSyrup(v), 'args') === v.fields[1], true);
});
test('MSG-ENC-2: O11 opToSyrup puts the very args array in the record', () => {
  const r = opToSyrup(OP7);
  assert.equal(r.fields[1] === OP7.args, true);
});
test('MSG-TYPE-1: O12 Object.keys of a decoded op:deliver', () => {
  assert.deepStrictEqual(Object.keys(opFromSyrup(decode(hex(rowHex('OP7'))))), ['type', 'to', 'args', 'answerPos', 'resolveMe', 'listenMode']);
});
test('MSG-TYPE-1: O13 Object.keys of the give nested in a receive', () => {
  const d = descFromSyrup(decode(hex(rowHex('DE16'))));
  assert.equal(d.type, 'desc:handoff-receive');
  if (d.type !== 'desc:handoff-receive') return;
  assert.deepStrictEqual(Object.keys(d.signedGive.signed), ['type', 'receiverKey', 'exporterLocation', 'session', 'gifterSide', 'giftId']);
});
test('MSG-TYPE-1: O14 decoded op and gc list are frozen, prototype Object.prototype', () => {
  const o = opFromSyrup(decode(hex(rowHex('OP18'))));
  assert.equal(o.type, 'op:gc-exports');
  if (o.type !== 'op:gc-exports') return;
  assert.deepStrictEqual([Object.isFrozen(o), Object.isFrozen(o.exportPositions), Object.getPrototypeOf(o) === Object.prototype], [true, true, true]);
});
test('MSG-TYPE-1: O15 nested signed frozen; signature a plain owning Uint8Array', () => {
  const d = descFromSyrup(decode(hex(rowHex('DE19'))));
  assert.equal(d.type, 'desc:sig-envelope');
  if (d.type !== 'desc:sig-envelope') return;
  assert.deepStrictEqual([Object.isFrozen(d.signed), Object.getPrototypeOf(d.signature) === Uint8Array.prototype, d.signature.byteOffset, d.signature.buffer.byteLength], [true, true, 0, 64]);
});
test('MSG-TYPE-2: O16 -0 is emitted as 0+', () => {
  assert.equal(toHex(encode(descToSyrup({ type: 'desc:export', position: -0 }))), '3c313127646573633a6578706f7274302b3e');
});
test('MSG-TYPE-2, MSG-RT-2: O17 the normal form of -0 is +0', () => {
  const d = descFromSyrup(descToSyrup({ type: 'desc:export', position: -0 }));
  assert.equal(d.type, 'desc:export');
  if (d.type !== 'desc:export') return;
  assert.equal(Object.is(d.position, 0), true);
});
test('MSG-ENC-2, MSG-RT-2: O18 extra properties are ignored', () => {
  assert.deepStrictEqual(callUnknown(opToSyrup, { type: 'op:abort', reason: 'x', extra: 1 }), record(symbol('op:abort'), ['x']));
});
test('MSG-ENC-2: O19 byte arrays in the record are fresh copies', () => {
  const r = descToSyrup(DE13);
  const f0 = r.fields[0];
  assert.ok(f0 instanceof Uint8Array);
  assert.deepStrictEqual([f0 !== DE13.receiverKey, f0.buffer !== DE13.receiverKey.buffer], [true, true]);
});
test('MSG-REC-2: O20 only the bytes in the view count', () => {
  const d = descFromSyrup(descToSyrup({ ...DE13, giftId: hex('00ff00').subarray(1, 2) }));
  assert.equal(d.type, 'desc:handoff-give');
  if (d.type !== 'desc:handoff-give') return;
  assert.equal(toHex(d.giftId), 'ff');
});
test('MSG-ERR-1: O21 MessageError without a cause', () => {
  const e = new MessageError('TOO_DEEP', 'm');
  assert.deepStrictEqual([e.name, e.code, e.message, e.cause, e instanceof Error], ['MessageError', 'TOO_DEEP', 'm', undefined, true]);
});
test('MSG-ERR-1: O22 MessageError keeps the given cause', () => {
  const c = new Error('c');
  assert.equal(new MessageError('SYRUP', 'm', c).cause === c, true);
});
test('MSG-ERR-1: O23 a BAD_LOCATOR cause is a LocatorError', () => {
  const e = catchError(() => opFromSyrup(decode(hex(mfHex('MF59')))));
  assert.ok(e instanceof MessageError);
  assert.equal(e.cause instanceof LocatorError, true);
});
test('MSG-SIG-4: O24 signEnvelope over a non-give/receive throws BAD_FIELD_TYPE', () => {
  assertMsgError(() => callUnknown(signEnvelope, kp(A).privateKey, DE1), 'BAD_FIELD_TYPE');
});
test('MSG-SIG-4: O25 signEnvelope validates the signed value (gift-id 1025 bytes -> BAD_LENGTH)', () => {
  assertMsgError(() => signEnvelope(kp(A).privateKey, { ...DE13, giftId: hex('00'.repeat(1025)) }), 'BAD_LENGTH');
});
test('MSG-SIG-5: O26 verifyEnvelope with a 1-byte key throws CryptoError PUBLIC_KEY_LENGTH', () => {
  const e = catchError(() => verifyEnvelope(hex('00'), DE19));
  assert.ok(e instanceof CryptoError, String(e));
  assert.equal(e.code, 'PUBLIC_KEY_LENGTH');
});
test('MSG-SIG-5: O27 the envelope is checked before the key', () => {
  assertMsgError(() => callUnknown(verifyEnvelope, hex('00'), DE13), 'BAD_FIELD_TYPE');
});
test('MSG-SIG-5: O28 verifyEnvelope validates the envelope (1-byte signature -> BAD_LENGTH)', () => {
  assertMsgError(() => verifyEnvelope(kp(A).publicKey, { ...DE19, signature: hex('00') }), 'BAD_LENGTH');
});
test('MSG-SIG-2: O29 buildStartSession with a non-key throws TypeError from publicKeyOf', () => {
  assertPlainError(() => callUnknown(buildStartSession, {}, LOC_T), TypeError);
});
test('MSG-SIG-2: O30 the location is checked before the key', () => {
  assertMsgError(() => callUnknown(buildStartSession, {}, { kind: 'peer', transport: 'TCP', designator: 'a', hints: false }), 'BAD_LOCATOR', 'BAD_TRANSPORT');
});
test('MSG-SIG-3: O31 verifyStartSession validates (1-byte signature -> BAD_LENGTH)', () => {
  assertMsgError(() => verifyStartSession({ ...OP3, acceptableLocationSig: hex('00') }), 'BAD_LENGTH');
});
test('MSG-SIG-3: O32 verifyStartSession validates (captpVersion 1.1 -> UNSUPPORTED_VERSION)', () => {
  assertMsgError(() => callUnknown(verifyStartSession, { ...OP3, captpVersion: '1.1' }), 'UNSUPPORTED_VERSION');
});
test('MSG-SIG-1: O33 the encoding of myLocationRecord', () => {
  assert.equal(toHex(encode(myLocationRecord(peerLocator('tcp', 'd')))), oResultString('O33'));
});
test('MSG-SIG-1: O34 myLocationRecord on an invalid locator throws BAD_LOCATOR, cause BAD_DESIGNATOR', () => {
  assertMsgError(() => myLocationRecord({ kind: 'peer', transport: 't', designator: '', hints: false }), 'BAD_LOCATOR', 'BAD_DESIGNATOR');
});
test('MSG-OPT-1: O35 maxDepth -1 is a RangeError', () => {
  assertPlainError(() => collectDescriptors(1n, { maxDepth: -1 }), RangeError);
});
test('MSG-OPT-1: O36 maxDepth 1001 is a RangeError', () => {
  assertPlainError(() => collectDescriptors(1n, { maxDepth: 1001 }), RangeError);
});
test('MSG-OPT-1: O37 null options is a RangeError', () => {
  assertPlainError(() => callUnknown(mapDescriptors, 1n, () => 0n, null), RangeError);
});
test('MSG-OPT-1: O38 options are validated before the walk', () => {
  assertPlainError(() => collectDescriptors([exp(-1n)], { maxDepth: 1.5 }), RangeError);
});
test('MSG-OPT-1: O39 an inherited option counts', () => {
  const o: unknown = Object.create({ maxDepth: 0 });
  assertMsgError(() => callUnknown(collectDescriptors, [], o), 'TOO_DEEP');
});
test('MSG-OPT-1: O40 maxDepth undefined means the default', () => {
  // through unknown: exactOptionalPropertyTypes forbids an explicit undefined in the literal; MSG-OPT-1 allows it
  assert.deepStrictEqual(callUnknown(collectDescriptors, [], { maxDepth: undefined }), []);
});
test('MSG-WALK-6: O41 1000 nested lists with maxDepth 1000', () => {
  let v: SyrupValue = [];
  for (let i = 1; i < 1000; i++) v = [v];
  assert.deepStrictEqual(collectDescriptors(v, { maxDepth: 1000 }), []);
});
test('MSG-WALK-6: O42 1001 nested lists with maxDepth 1000 throw TOO_DEEP', () => {
  let v: SyrupValue = [];
  for (let i = 1; i < 1001; i++) v = [v];
  const w = v;
  assertMsgError(() => collectDescriptors(w, { maxDepth: 1000 }), 'TOO_DEEP');
});
test('MSG-WALK-4: O43 collectDescriptors returns a frozen array', () => {
  assert.equal(Object.isFrozen(collectDescriptors([])), true);
});
test('MSG-WALK-5: O44 lists are rebuilt and frozen; leaves are shared', () => {
  const b = hex('00');
  const s = symbol('s');
  const v = [b, s];
  const r = mapDescriptors(v, () => 0n);
  assert.ok(Array.isArray(r));
  if (!Array.isArray(r)) return;
  assert.deepStrictEqual([r !== v, r[0] === b, r[1] === s, Object.isFrozen(r)], [true, true, true, true]);
});
test('MSG-WALK-5: O45 an fn error propagates and stops further calls', () => {
  let n = 0;
  const e = catchError(() => mapDescriptors([exp(1n), exp(2n), exp(3n)], (_d, i) => {
    n++;
    if (i === 1) throw new Error('x');
    return 0n;
  }));
  assert.ok(e instanceof Error);
  assert.deepStrictEqual([n, e.message], [2, 'x']);
});
test('MSG-WALK-5: O46 fn receives the typed descriptor and its index', () => {
  const seen: unknown[] = [];
  mapDescriptors([exp(7n)], (d: Descriptor, i: number) => { seen.push(d, i); return 0n; });
  assert.deepStrictEqual(seen, [{ type: 'desc:export', position: 7 }, 0]);
});
test('MSG-WALK-5: O47 struct entry order is kept, not sorted', () => {
  const r = mapDescriptors(struct([['b', 1n], ['a', 1n]]), () => 0n);
  assert.ok(typeof r === 'object' && 'kind' in r && r.kind === 'struct');
  assert.deepStrictEqual(r.entries, [['b', 1n], ['a', 1n]]);
});
test('MSG-WALK-5: O48 fn results are not validated', () => {
  assert.deepStrictEqual(mapDescriptors([exp(1n), exp(2n)], () => 'same'), ['same', 'same']);
});
test('MSG-OPT-1: O49 maxFrameBytes 0 is a RangeError', () => {
  assertPlainError(() => createFrameDecoder({ maxFrameBytes: 0 }), RangeError);
});
test('MSG-OPT-1: O50 maxFrameBytes 1073741825 is a RangeError', () => {
  assertPlainError(() => createFrameDecoder({ maxFrameBytes: 1073741825 }), RangeError);
});
test('MSG-OPT-1: O51 maxFrameBytes 1.5 is a RangeError', () => {
  assertPlainError(() => createFrameDecoder({ maxFrameBytes: 1.5 }), RangeError);
});
test("MSG-OPT-1: O52 maxFrameBytes '16' is a RangeError", () => {
  assertPlainError(() => callUnknown(createFrameDecoder, { maxFrameBytes: '16' }), RangeError);
});
test('MSG-OPT-1: O53 null frame decoder options is a RangeError', () => {
  assertPlainError(() => callUnknown(createFrameDecoder, null), RangeError);
});
test('MSG-OPT-1: O54 frame decoder maxDepth 1001 is a RangeError', () => {
  assertPlainError(() => createFrameDecoder({ maxDepth: 1001 }), RangeError);
});
test('MSG-OPT-1: O55 frame decoder maxIntegerDigits 0 is a RangeError', () => {
  assertPlainError(() => createFrameDecoder({ maxIntegerDigits: 0 }), RangeError);
});
test('MSG-OPT-1: O56 the largest frame decoder options are valid', () => {
  assert.equal(createFrameDecoder({ maxFrameBytes: 1073741824, maxDepth: 1000, maxIntegerDigits: 100000 }).pending, 0);
});
test('MSG-OPT-1: O57 frame decoder options are read once, at creation', () => {
  const o = { maxFrameBytes: 28 };
  const d = createFrameDecoder(o);
  o.maxFrameBytes = 100;
  const e = catchError(() => d.push(frame(OP10)));
  assert.ok(e instanceof MessageError);
  assert.equal(e.code, 'FRAME_TOO_LARGE');
});
test('MSG-FRAME-1: O58 toHex(frame(OP10))', () => {
  assert.equal(toHex(frame(OP10)), '32393a3c38276f703a61626f727431342273657373696f6e20636c6f7365643e');
});
test('MSG-FRAME-5: O59 a view chunk: only the bytes in the view count', () => {
  assert.deepStrictEqual(createFrameDecoder().push(hex('00' + toHex(frame(OP10))).subarray(1)), [OP10]);
});
test('MSG-FRAME-5: O60 chunks are not retained', () => {
  const c = frame(OP10);
  const d = createFrameDecoder();
  d.push(c.subarray(0, 10));
  c.fill(0);
  assert.deepStrictEqual(d.push(frame(OP10).subarray(10)), [OP10]);
});

test('MSG-ERR-1: every O row of the spec has a transcribed test above', () => {
  assert.deepStrictEqual(O_ROWS.map((r) => r.id), COVERED);
});
