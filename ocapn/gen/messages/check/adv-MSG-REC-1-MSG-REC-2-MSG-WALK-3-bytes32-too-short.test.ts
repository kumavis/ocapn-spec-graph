// MSG-REC-1, MSG-REC-2, MSG-WALK-3: every bytes(32) field of desc:handoff-give and
// desc:handoff-receive is exactly 32 bytes on decode: a 31-byte value is BAD_LENGTH (top level,
// nested in an envelope, and in a walk, which throws descFromSyrup's error unchanged).
// Kills num-a5ac5afe (gifterSide accepts 31..32) and num-3e5f52fa (receivingSession accepts 31..32).
// Ported from spec/holes/evidence/messages/mutation-2026-12-06/kill-MSG-REC-1-MSG-REC-2-bytes32-too-short.test.ts
// (hole messages-0014).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';
import * as S from '../../syrup/index.ts';
import * as C from '../../crypto/index.ts';
import * as L from '../../locators/index.ts';
import { kp, LOC_T, SEED_A } from './notation.ts';

const b = (n: number, v: number): Uint8Array => new Uint8Array(n).fill(v);

// Wire values built from MSG-REC-1's rows with the dependencies' contracts only.
function giveWire(session: Uint8Array, gifterSide: Uint8Array): S.SyrupValue {
  return S.record(S.symbol('desc:handoff-give'),
    [C.publicKeyToSyrup(kp(SEED_A).publicKey), L.peerToSyrup(LOC_T), session, gifterSide, b(0, 0)]);
}
function envWire(signed: S.SyrupValue): S.SyrupValue {
  return S.record(S.symbol('desc:sig-envelope'), [signed, C.signatureToSyrup(b(64, 0x55))]);
}
function receiveWire(receivingSession: Uint8Array, receivingSide: Uint8Array): S.SyrupValue {
  return S.record(S.symbol('desc:handoff-receive'),
    [receivingSession, receivingSide, 0n, envWire(giveWire(b(32, 0x11), b(32, 0x22)))]);
}
const isBadLength = (e: unknown): boolean => e instanceof M.MessageError && e.code === 'BAD_LENGTH';

test('MSG-REC-1, MSG-REC-2, MSG-WALK-3: 31-byte bytes(32) fields of handoff-give / handoff-receive are BAD_LENGTH on decode', () => {
  // the well-formed values decode
  assert.doesNotThrow(() => M.descFromSyrup(giveWire(b(32, 0x11), b(32, 0x22))));
  assert.doesNotThrow(() => M.descFromSyrup(receiveWire(b(32, 0x33), b(32, 0x44))));
  const cases: Array<[string, S.SyrupValue]> = [
    ['give.session', giveWire(b(31, 0x11), b(32, 0x22))],
    ['give.gifterSide', giveWire(b(32, 0x11), b(31, 0x22))],
    ['receive.receivingSession', receiveWire(b(31, 0x33), b(32, 0x44))],
    ['receive.receivingSide', receiveWire(b(32, 0x33), b(31, 0x44))],
  ];
  for (const [name, w] of cases) {
    assert.throws(() => M.descFromSyrup(w), isBadLength, `${name} (top level)`);
    assert.throws(() => M.descFromSyrup(envWire(w)), isBadLength, `${name} (inside an envelope)`);
    assert.throws(() => M.collectDescriptors([w]), isBadLength, `${name} (in a walk)`);
  }
});
