// MSG-REC-1, MSG-REC-2: bytes(32) fields are exactly 32 bytes on decode: a 33-byte value is BAD_LENGTH
// (not only shorter ones). Kills M170 / M176 (receivingSession / receivingSide accept 32..33 bytes).
import test from 'node:test';
import assert from 'node:assert/strict';

import * as M from '../index.ts';
import * as S from '../../syrup/index.ts';
import * as C from '../../crypto/index.ts';
import * as L from '../../locators/index.ts';

const hex = (h: string): Uint8Array => Uint8Array.from(h.match(/../g) ?? [], (b) => parseInt(b, 16));
const kp = C.keyPairFromSeed(hex('0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20'));
const LOC_T = L.peerLocator('tcp-testing-only', 'a1b2c3', [['host', '127.0.0.1'], ['port', '4000']]);
const give: M.DescHandoffGive = {
  type: 'desc:handoff-give', receiverKey: kp.publicKey, exporterLocation: LOC_T,
  session: new Uint8Array(32).fill(0x11), gifterSide: new Uint8Array(32).fill(0x22), giftId: new Uint8Array(0),
};
const receive: M.DescHandoffReceive = {
  type: 'desc:handoff-receive', receivingSession: new Uint8Array(32).fill(0x33),
  receivingSide: new Uint8Array(32).fill(0x44), handoffCount: 0, signedGive: M.signEnvelope(kp.privateKey, give),
};
const withField = (r: S.SyrupRecord, i: number, v: S.SyrupValue) => S.record(r.label, r.fields.map((f, j) => (j === i ? v : f)));
const badLen = (e: unknown) => e instanceof M.MessageError && e.code === 'BAD_LENGTH';

test('MSG-REC-2: 33-byte session / side fields are BAD_LENGTH on decode, top level and in walks', () => {
  const rw = M.descToSyrup(receive);
  const gw = M.descToSyrup(give);
  const long = new Uint8Array(33);
  for (const [w, i] of [[rw, 0], [rw, 1], [gw, 2], [gw, 3]] as const) {
    assert.doesNotThrow(() => M.descFromSyrup(w));
    const bad = withField(w, i, long);
    assert.throws(() => M.descFromSyrup(bad), badLen, `field ${i}`);
    assert.throws(() => M.collectDescriptors([bad]), badLen, `field ${i} in a walk`);
  }
  // typed side as well
  assert.throws(() => M.descToSyrup({ ...receive, receivingSession: long }), badLen);
  assert.throws(() => M.descToSyrup({ ...receive, receivingSide: long }), badLen);
});
