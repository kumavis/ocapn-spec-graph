// Targeted checks of the signed structures (MSG-SIG-*).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encode, decode, symbol, record } from '../../syrup/index.ts';
import { peerToSyrup, peerFromSyrup, peerLocator, LocatorError } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { publicKeyOf, signValue, verifyValue, CryptoError } from '../../crypto/index.ts';
import {
  myLocationRecord, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope,
  descToSyrup, descFromSyrup, opToSyrup, opFromSyrup, MessageError,
} from '../index.ts';
import type { DescHandoffReceive, OpStartSession } from '../index.ts';
import { DE13, DE15, DE16, DE19, DE20, DE_ROWS, OP3, LOC_T, kp, A, B } from './vectors.ts';
import { hex, toHex } from './hex.ts';
import { assertMsgError, assertTypedShape, callUnknown, catchError, snapshot } from './util.ts';

const BAD_LOC: PeerLocator = { kind: 'peer', transport: 'TCP', designator: 'a', hints: false };

test('MSG-SIG-1: myLocationRecord is record(symbol(my-location), [peerToSyrup(location)])', () => {
  for (const loc of [LOC_T, peerLocator('tcp', 'd'), peerLocator('onion', 'x', [])]) {
    assert.deepStrictEqual(myLocationRecord(loc), record(symbol('my-location'), [peerToSyrup(loc)]));
  }
  const e = assertMsgError(() => myLocationRecord(BAD_LOC), 'BAD_LOCATOR', 'BAD_TRANSPORT');
  assert.ok(e.cause instanceof LocatorError);
});
test('MSG-SIG-2: buildStartSession returns the normal form of the specified op with the signature over myLocationRecord', () => {
  const k = kp(B);
  const loc: PeerLocator = { kind: 'peer', transport: 'tcp', designator: 'h', hints: [['port', '9'], ['host', 'a']] };
  const before = snapshot(loc);
  const op = buildStartSession(k.privateKey, loc);
  assert.equal(snapshot(loc), before);
  assertTypedShape(op);
  assert.equal(op.captpVersion, '1.0');
  assert.equal(op.cryptoVersion, 'Ed25519_SHA256');
  assert.deepStrictEqual(op.sessionPubkey, publicKeyOf(k.privateKey));
  assert.deepStrictEqual(op.acceptableLocation, peerFromSyrup(peerToSyrup(loc)));
  assert.notEqual(op.acceptableLocation, loc);
  assert.deepStrictEqual(op.acceptableLocationSig, signValue(k.privateKey, myLocationRecord(loc)));
  assert.deepStrictEqual(op, opFromSyrup(opToSyrup(op)));
  assert.equal(verifyStartSession(op), true);
});
test('MSG-SIG-2: the location is checked before the key', () => {
  assertMsgError(() => callUnknown(buildStartSession, 'not a key', BAD_LOC), 'BAD_LOCATOR');
  const e = catchError(() => callUnknown(buildStartSession, 'not a key', LOC_T));
  assert.ok(e instanceof TypeError && !(e instanceof MessageError));
});
test('MSG-SIG-3: verifyStartSession is verifyValue over myLocationRecord; accepts either crypto version; never throws once valid', () => {
  if (OP3.type !== 'op:start-session') assert.fail();
  assert.equal(verifyStartSession(OP3), verifyValue(OP3.sessionPubkey, myLocationRecord(OP3.acceptableLocation), OP3.acceptableLocationSig));
  assert.equal(verifyStartSession({ ...OP3, cryptoVersion: 'Ed25519' }), true);
  // arbitrary key bytes (not a valid point) and signature bytes: false, no throw
  for (const fill of [0x00, 0xff, 0x01, 0x80]) {
    const op: OpStartSession = { ...OP3, sessionPubkey: new Uint8Array(32).fill(fill), acceptableLocationSig: new Uint8Array(64).fill(fill) };
    assert.equal(verifyStartSession(op), false);
  }
  // a different (valid) location signed by its own key verifies: the helper does not judge which location is expected
  const other = buildStartSession(kp(A).privateKey, peerLocator('tcp', 'elsewhere'));
  assert.equal(verifyStartSession(other), true);
});
test('MSG-SIG-3: verifyStartSession validates as opToSyrup does, before verifying', () => {
  assertMsgError(() => verifyStartSession({ ...OP3, sessionPubkey: new Uint8Array(31) }), 'BAD_LENGTH');
  assertMsgError(() => verifyStartSession({ ...OP3, acceptableLocation: BAD_LOC }), 'BAD_LOCATOR', 'BAD_TRANSPORT');
  assertMsgError(() => callUnknown(verifyStartSession, { ...OP3, cryptoVersion: 'Ed448' }), 'UNSUPPORTED_VERSION');
});
test('MSG-SIG-4: signEnvelope type check comes first, then descToSyrup, then signing', () => {
  for (const t of ['desc:sig-envelope', 'desc:export', 'op:abort', 'x']) {
    assertMsgError(() => callUnknown(signEnvelope, kp(A).privateKey, { type: t, position: 1, signed: DE13, signature: new Uint8Array(64) }), 'BAD_FIELD_TYPE');
    assertMsgError(() => callUnknown(signEnvelope, 'not a key', { type: t, position: 1 }), 'BAD_FIELD_TYPE');
  }
});
test('MSG-SIG-4: signEnvelope: an invalid signed value fails before the key is used', () => {
  assertMsgError(() => callUnknown(signEnvelope, 'not a key', { ...DE13, exporterLocation: BAD_LOC }), 'BAD_LOCATOR');
  assertMsgError(() => callUnknown(signEnvelope, {}, { ...DE13, session: new Uint8Array(3) }), 'BAD_LENGTH');
  const e = catchError(() => callUnknown(signEnvelope, {}, DE13));
  assert.ok(e instanceof TypeError && !(e instanceof MessageError));
});
test('MSG-SIG-4, MSG-ENC-3: signEnvelope returns the normal form; the signature covers descToSyrup(signed); a receive is signed without checking its give', () => {
  const k = kp(B);
  const buf = new Uint8Array(100).fill(3);
  const signedIn: unknown = { ...DE15, session: buf.subarray(1, 33), extra: 'x' };
  const env = callUnknown(signEnvelope, k.privateKey, signedIn);
  assertTypedShape(env);
  const expectedSigned = descFromSyrup(descToSyrup({ ...DE15, session: new Uint8Array(32).fill(3) }));
  assert.deepStrictEqual(env, { type: 'desc:sig-envelope', signed: expectedSigned, signature: signValue(k.privateKey, descToSyrup(expectedSigned)) });
  // receive with a garbage give signature
  const recv: DescHandoffReceive = { ...DE16, signedGive: { ...DE16.signedGive, signature: new Uint8Array(64).fill(0xee) } };
  const e2 = signEnvelope(k.privateKey, recv);
  assert.equal(verifyEnvelope(k.publicKey, e2), true);
  assert.equal(verifyEnvelope(kp(A).publicKey, e2.signed.signedGive), false);
  assert.notEqual(e2.signed, recv);
});
test('MSG-SIG-5: verifyEnvelope: type, then envelope validation, then the public key', () => {
  for (const t of ['desc:handoff-give', 'desc:export', 'op:abort']) {
    assertMsgError(() => callUnknown(verifyEnvelope, 'not a key', { ...DE19, type: t }), 'BAD_FIELD_TYPE');
  }
  assertMsgError(() => callUnknown(verifyEnvelope, 'not a key', { ...DE19, signed: { type: 'desc:export', position: 1 } }), 'BAD_FIELD_TYPE');
  assertMsgError(() => callUnknown(verifyEnvelope, 'not a key', { ...DE19, signed: { ...DE13, giftId: new Uint8Array(1025) } }), 'BAD_LENGTH');
  assertMsgError(() => callUnknown(verifyEnvelope, 'not a key', { ...DE20, signed: { ...DE16, signedGive: { ...DE19, signature: new Uint8Array(1) } } }), 'BAD_LENGTH');
  const e = catchError(() => callUnknown(verifyEnvelope, 'not a key', DE19));
  assert.ok(e instanceof TypeError && !(e instanceof MessageError));
  const e2 = catchError(() => verifyEnvelope(new Uint8Array(33), DE19));
  assert.ok(e2 instanceof CryptoError && e2.code === 'PUBLIC_KEY_LENGTH');
});
test('MSG-SIG-5: verifyEnvelope checks the outer signature only, and never throws for valid arguments', () => {
  const bogusInner = { ...DE20, signed: { ...DE16, signedGive: { ...DE19, signature: new Uint8Array(64) } } };
  const resigned = signEnvelope(kp(B).privateKey, bogusInner.signed);
  assert.equal(verifyEnvelope(kp(B).publicKey, resigned), true);
  assert.equal(verifyEnvelope(kp(A).publicKey, resigned.signed.signedGive), false);
  for (const fill of [0, 0xff, 0x7f]) assert.equal(verifyEnvelope(new Uint8Array(32).fill(fill), DE19), false);
  assert.equal(verifyEnvelope(kp(A).publicKey, { ...DE19, signature: new Uint8Array(64).fill(0xff) }), false);
});
test('MSG-SIG-6: a decoded envelope verifies over exactly the bytes the signer signed', () => {
  const row19 = DE_ROWS.find((r) => r.id === 'DE19');
  const row13 = DE_ROWS.find((r) => r.id === 'DE13');
  if (!row19 || !row13) assert.fail();
  const decoded = descFromSyrup(decode(hex(row19.hex)));
  assert.equal(decoded.type, 'desc:sig-envelope');
  if (decoded.type !== 'desc:sig-envelope') return;
  assert.equal(verifyEnvelope(kp(A).publicKey, decoded), true);
  const signedBytes = toHex(encode(descToSyrup(decoded.signed)));
  assert.equal(signedBytes, row13.hex);
  assert.ok(row19.hex.includes(signedBytes));
  // location signature over a wire-decoded start-session with struct hints
  const op = buildStartSession(kp(A).privateKey, LOC_T);
  const back = opFromSyrup(decode(encode(opToSyrup(op))));
  assert.ok(back.type === 'op:start-session');
  if (back.type === 'op:start-session') assert.equal(verifyStartSession(back), true);
});
test('MSG-SIG-4, MSG-SIG-5: signing helpers do not mutate their arguments', () => {
  const s1 = snapshot(DE13);
  const s2 = snapshot(DE19);
  signEnvelope(kp(A).privateKey, DE13);
  verifyEnvelope(kp(A).publicKey, DE19);
  assert.equal(snapshot(DE13), s1);
  assert.equal(snapshot(DE19), s2);
});
