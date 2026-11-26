// Signed structures (MSG-SIG-*): build/verify properties, single-bit mutations,
// small-order and mixed-order keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../syrup/index.ts';
import * as L from '../../locators/index.ts';
import * as C from '../../crypto/index.ts';
import {
  myLocationRecord, buildStartSession, verifyStartSession, signEnvelope, verifyEnvelope,
  descToSyrup, descFromSyrup, opToSyrup, MessageError,
} from '../index.ts';
import type { OpStartSession, DescSigEnvelope, DescHandoffGive, DescHandoffReceive, Signable } from '../index.ts';
import { Rng, genPeer, genGive, genReceive, invalidPeers } from './sig-gen.ts';
import { refNF, attempt, refOpToSyrup } from './ref.ts';
import { throwsMsg, bitFlip, checkTypeShape, compareWithRef } from './helpers.ts';
import { hex, toHex, hexOf, typed, kp, SEED_A, LOC_T } from './notation.ts';
import { SMALL_ORDER_HEX, mixedKeySign, decodePt } from './ed.ts';

function seedKey(r: Rng): C.KeyPair {
  return C.keyPairFromSeed(r.bytes(32));
}

test('MSG-SIG-1: myLocationRecord is <my-location peer>; bad locations are BAD_LOCATOR', () => {
  const r = new Rng(1);
  for (let i = 0; i < 100; i++) {
    const p = genPeer(r);
    const rec = myLocationRecord(p);
    assert.deepStrictEqual(rec, S.record(S.symbol('my-location'), [L.peerToSyrup(p)]));
    assert.equal(rec.fields.length, 1);
  }
  for (const [p, code] of invalidPeers()) throwsMsg(() => myLocationRecord(p), 'BAD_LOCATOR', code);
});

test('MSG-SIG-2, MSG-SIG-3, MSG-ENC-3: buildStartSession verifies; result is the normal form', () => {
  const r = new Rng(2);
  for (let i = 0; i < 40; i++) {
    const k = seedKey(r);
    const loc = genPeer(r);
    const op = buildStartSession(k.privateKey, loc);
    checkTypeShape(op, `op ${i}`);
    assert.deepStrictEqual(op, refNF({
      type: 'op:start-session', captpVersion: '1.0', sessionPubkey: k.publicKey, acceptableLocation: loc,
      acceptableLocationSig: C.signValue(k.privateKey, myLocationRecord(loc)),
    }, true));
    assert.equal(C.verifyValue(k.publicKey, S.record(S.symbol('my-location'), [L.peerToSyrup(loc)]), op.acceptableLocationSig), true);
    assert.equal(verifyStartSession(op), true);
  }
  for (const [p, code] of invalidPeers()) throwsMsg(() => buildStartSession(kp(SEED_A).privateKey, p), 'BAD_LOCATOR', code);
});

test('MSG-SIG-3: single-bit mutations of key, signature and location make verifyStartSession false', () => {
  const r = new Rng(3);
  for (let i = 0; i < 12; i++) {
    const k = seedKey(r);
    const op = buildStartSession(k.privateKey, genPeer(r));
    for (let t = 0; t < 12; t++) {
      const kb = r.int(256);
      assert.equal(verifyStartSession({ ...op, sessionPubkey: bitFlip(op.sessionPubkey, kb) }), false, `key bit ${kb}`);
      const sb = r.int(512);
      assert.equal(verifyStartSession({ ...op, acceptableLocationSig: bitFlip(op.acceptableLocationSig, sb) }), false, `sig bit ${sb}`);
    }
    const l = op.acceptableLocation;
    assert.equal(verifyStartSession({ ...op, acceptableLocation: L.peerLocator(l.transport, `${l.designator}x`, l.hints) }), false);
    assert.equal(verifyStartSession({ ...op, acceptableLocation: L.peerLocator(l.transport, l.designator, [['zz', '1']]) }), false);
  }
});

test('MSG-SIG-3: verifyStartSession never throws for an op that passes validation', () => {
  const r = new Rng(4);
  for (let i = 0; i < 200; i++) {
    const op: OpStartSession = { type: 'op:start-session', captpVersion: '1.0', sessionPubkey: r.bytes(32), acceptableLocation: genPeer(r), acceptableLocationSig: r.bytes(64) };
    assert.equal(typeof verifyStartSession(op), 'boolean');
  }
  for (const h of SMALL_ORDER_HEX) {
    assert.equal(typeof verifyStartSession({ ...op3(), sessionPubkey: hex(h) }), 'boolean');
  }
});

function op3(): OpStartSession {
  const o = typed('OP3');
  assert.ok(typeof o === 'object' && o !== null && 'type' in o && o.type === 'op:start-session');
  // narrow: checked the type tag of the vector's typed value
  return o as OpStartSession;
}

test('MSG-SIG-3: validates as opToSyrup does before verifying', () => {
  const r = new Rng(5);
  const base = op3();
  const bads: unknown[] = [
    { ...base, captpVersion: '1.1' }, { ...base, captpVersion: '' },
    { ...base, sessionPubkey: new Uint8Array(31) }, { ...base, sessionPubkey: new Uint8Array(0) },
    { ...base, acceptableLocationSig: new Uint8Array(65) },
    ...invalidPeers().map(([p]) => ({ ...base, acceptableLocation: p })),
  ];
  for (let i = 0; i < 20; i++) bads.push({ ...base, sessionPubkey: new Uint8Array(r.pick([1, 31, 33])), captpVersion: r.pick(['1.0', '0.9']) });
  for (const b of bads) {
    // narrow: typed value with a value-level fault
    const op = b as OpStartSession;
    const ref = attempt(() => refOpToSyrup(op));
    assert.ok(!ref.ok);
    compareWithRef(() => verifyStartSession(op), ref, 'verifyStartSession');
    compareWithRef(() => opToSyrup(op), ref, 'opToSyrup');
  }
});

test('MSG-SIG-3: small-order keys are rejected whatever the signature', () => {
  const r = new Rng(6);
  const base = op3();
  for (const h of SMALL_ORDER_HEX) {
    assert.equal(C.isValidPublicKey(hex(h)), false, `precondition: ${h} is invalid`);
    for (const sig of [new Uint8Array(64), base.acceptableLocationSig, r.bytes(64), hex(h + '00'.repeat(32))]) {
      assert.equal(verifyStartSession({ ...base, sessionPubkey: hex(h), acceptableLocationSig: sig }), false, h);
    }
  }
});

test('MSG-SIG-3, MSG-SIG-5: mixed-order keys: verifyStartSession false, verifyEnvelope follows verify', () => {
  const r = new Rng(7);
  let n = 0;
  for (const th of SMALL_ORDER_HEX.slice(1)) {
    const torsion = decodePt(hex(th));
    for (let j = 0; j < 2; j++) {
      const seed = r.bytes(32);
      const loc = j === 0 ? LOC_T : genPeer(r);
      const msg = S.encode(myLocationRecord(loc));
      const { publicKey, signature } = mixedKeySign(seed, torsion, msg, n++);
      assert.equal(C.isValidPublicKey(publicKey), false, 'precondition: mixed-order key is invalid');
      assert.equal(C.verifyValue(publicKey, myLocationRecord(loc), signature), true, 'precondition: verify accepts');
      const op: OpStartSession = { type: 'op:start-session', captpVersion: '1.0', sessionPubkey: publicKey, acceptableLocation: loc, acceptableLocationSig: signature };
      assert.equal(verifyStartSession(op), false, `mixed-order key with torsion ${th}`);
      // verifyEnvelope never calls isValidPublicKey
      const give: DescHandoffGive = { type: 'desc:handoff-give', receiverKey: publicKey, exporterLocation: loc, session: r.bytes(32), gifterSide: r.bytes(32), giftId: r.bytes(7) };
      const signed = S.encode(descToSyrup(give));
      const s2 = mixedKeySign(seed, torsion, signed, n++);
      assert.equal(C.verifyValue(s2.publicKey, descToSyrup(give), s2.signature), true, 'precondition');
      assert.equal(verifyEnvelope(s2.publicKey, { type: 'desc:sig-envelope', signed: give, signature: s2.signature }), true);
    }
  }
});

test('MSG-SIG-4, MSG-SIG-5, MSG-ENC-3: signEnvelope / verifyEnvelope round trip over gives and receives', () => {
  const r = new Rng(8);
  for (let i = 0; i < 40; i++) {
    const k = seedKey(r);
    const signed: Signable = r.bool() ? genGive(r) : genReceive(r);
    const env = signEnvelope(k.privateKey, signed);
    checkTypeShape(env, `env ${i}`);
    assert.deepStrictEqual(env, refNF({ type: 'desc:sig-envelope', signed, signature: C.signValue(k.privateKey, descToSyrup(signed)) }, false));
    assert.equal(verifyEnvelope(k.publicKey, env), true);
    assert.equal(C.verify(k.publicKey, S.encode(descToSyrup(env.signed)), env.signature), true);
    // decoded from the wire it still verifies (MSG-SIG-6)
    const wire = S.decode(S.encode(descToSyrup(env)));
    const back = descFromSyrup(wire);
    assert.ok(back.type === 'desc:sig-envelope');
    assert.equal(verifyEnvelope(k.publicKey, back), true);
  }
});

function mutateSigned(r: Rng, s: Signable): Signable {
  if (s.type === 'desc:handoff-give') {
    switch (r.int(6)) {
      case 0: return { ...s, receiverKey: bitFlip(s.receiverKey, r.int(256)) };
      case 1: return { ...s, session: bitFlip(s.session, r.int(256)) };
      case 2: return { ...s, gifterSide: bitFlip(s.gifterSide, r.int(256)) };
      case 3: return s.giftId.length > 0 ? { ...s, giftId: bitFlip(s.giftId, r.int(s.giftId.length * 8)) } : { ...s, giftId: new Uint8Array(1) };
      case 4: return { ...s, exporterLocation: L.peerLocator(s.exporterLocation.transport, `${s.exporterLocation.designator}0`, s.exporterLocation.hints) };
      default: return { ...s, giftId: new Uint8Array([...s.giftId, 0]) };
    }
  }
  switch (r.int(4)) {
    case 0: return { ...s, receivingSession: bitFlip(s.receivingSession, r.int(256)) };
    case 1: return { ...s, receivingSide: bitFlip(s.receivingSide, r.int(256)) };
    case 2: return { ...s, handoffCount: s.handoffCount === 0 ? 1 : s.handoffCount - 1 };
    default: return { ...s, signedGive: { ...s.signedGive, signature: bitFlip(s.signedGive.signature, r.int(512)) } };
  }
}

test('MSG-SIG-5: single-bit mutations of key, signature and signed content make verifyEnvelope false', () => {
  const r = new Rng(9);
  for (let i = 0; i < 16; i++) {
    const k = seedKey(r);
    const env: DescSigEnvelope = signEnvelope(k.privateKey, r.bool() ? genGive(r) : genReceive(r));
    for (let t = 0; t < 10; t++) {
      assert.equal(verifyEnvelope(bitFlip(k.publicKey, r.int(256)), env), false, 'key bit');
      assert.equal(verifyEnvelope(k.publicKey, { ...env, signature: bitFlip(env.signature, r.int(512)) }), false, 'sig bit');
      assert.equal(verifyEnvelope(k.publicKey, { ...env, signed: mutateSigned(r, env.signed) }), false, 'content');
    }
    assert.equal(verifyEnvelope(seedKey(r).publicKey, env), false, 'other key');
  }
});

test('MSG-SIG-4, MSG-SIG-5: the outer signature only; signing a receive does not verify its give', () => {
  const r = new Rng(10);
  const kg = seedKey(r);
  const kr = seedKey(r);
  const recv: DescHandoffReceive = { ...genReceive(r) };
  const badGive = { ...recv.signedGive, signature: new Uint8Array(64) };
  const env = signEnvelope(kr.privateKey, { ...recv, signedGive: badGive });
  assert.equal(verifyEnvelope(kr.publicKey, env), true);
  assert.ok(env.signed.type === 'desc:handoff-receive');
  assert.equal(verifyEnvelope(kg.publicKey, env.signed.signedGive), false);
});

test('MSG-SIG-5: envelope validated first, then the key by the crypto contract', () => {
  const env = typed('DE19');
  assert.ok(typeof env === 'object' && env !== null && 'type' in env && env.type === 'desc:sig-envelope');
  // narrow: checked the type tag of the vector's typed value
  const e = env as DescSigEnvelope;
  for (const n of [0, 31, 33, 64]) {
    assert.throws(() => verifyEnvelope(new Uint8Array(n), e), (x: unknown) => x instanceof C.CryptoError && x.code === 'PUBLIC_KEY_LENGTH');
    throwsMsg(() => verifyEnvelope(new Uint8Array(n), { ...e, signature: new Uint8Array(63) }), 'BAD_LENGTH');
  }
  const g = e.signed;
  assert.ok(g.type === 'desc:handoff-give');
  throwsMsg(() => verifyEnvelope(new Uint8Array(1), { ...e, signed: { ...g, session: new Uint8Array(1) } }), 'BAD_LENGTH');
  throwsMsg(() => signEnvelope(kp(SEED_A).privateKey, { ...g, exporterLocation: { kind: 'peer', transport: 'tcp', designator: 'a', hints: [['h', '1'], ['h', '2']] } }), 'BAD_LOCATOR', 'DUPLICATE_HINT');
  assert.throws(() => verifyEnvelope(new Uint8Array(0), e), (x: unknown) => !(x instanceof MessageError));
});

test('MSG-SIG-6: the signed bytes are the wire bytes of the inner record', () => {
  const wire = hexOf('DE19');
  const inner = hexOf('DE13');
  const d = descFromSyrup(S.decode(wire));
  assert.ok(d.type === 'desc:sig-envelope');
  assert.equal(toHex(S.encode(descToSyrup(d.signed))), toHex(inner));
  assert.ok(toHex(wire).includes(toHex(inner)));
  assert.equal(verifyEnvelope(kp(SEED_A).publicKey, d), true);
  const op = op3();
  assert.equal(toHex(S.encode(myLocationRecord(op.acceptableLocation))), `3c3131276d792d6c6f636174696f6e${toHex(S.encode(L.peerToSyrup(LOC_T)))}3e`);
});
