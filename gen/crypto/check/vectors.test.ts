// Every row of every vector table of spec/nodes/crypto.md, data-driven from vectors.data.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import util from 'node:util';
import {
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  isValidPublicKey,
  sign,
  verify,
  signValue,
  verifyValue,
  publicKeyToSyrup,
  publicKeyFromSyrup,
  signatureToSyrup,
  signatureFromSyrup,
  publicId,
  sessionId,
  comparePublicIds,
  generateGiftId,
  systemRandom,
  PrivateKey,
  CryptoError,
} from '../index.ts';
import { encode, decode, symbol, struct, record, compareBytes } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as V from './vectors.data.ts';
import {
  hex,
  toHex,
  callUnknown,
  throwsCrypto,
  throwsSyrup,
  throwsType,
  throwsRange,
  assertPlainOwned,
  bytesEq,
  fixed,
} from './helpers.ts';
import * as ref from './ref.ts';

function row<T extends { readonly id: string }>(rows: readonly T[], id: string): T {
  const r = rows.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
}
const R1 = row(V.R, 'R1');
const R2 = row(V.R, 'R2');
const I1 = row(V.I, 'I1');

/** Asserts that the hand-written implementations cover exactly the ids of a table. */
function assertCovers(table: readonly { readonly id: string }[], impl: Record<string, unknown>, name: string): void {
  assert.deepEqual(
    Object.keys(impl).sort(),
    table.map((r) => r.id).sort(),
    `${name}: every row of the table has exactly one implementation`,
  );
}


function runRow(m: Record<string, () => void>, id: string): void {
  const f = m[id];
  assert.ok(f !== undefined, id);
  f();
}
function runPair(m: Record<string, [string, () => void]>, id: string): void {
  const f = m[id];
  assert.ok(f !== undefined, id);
  f[1]();
}

// ------------------------------------------------------------------ Z (small-order encodings)

test('CRYPTO-VER-1, CRYPTO-VER-2: Z table is the 8 points of order dividing 8 (own computation) and each is rejected', () => {
  const own = ref.torsionPoints().map((p) => toHex(ref.encodePoint(p))).sort();
  assert.deepEqual(own, V.Z.map((z) => z.encoding).slice().sort());
  for (const z of V.Z) {
    const p = ref.decodePoint(hex(z.encoding));
    assert.ok(p !== null, z.id);
    assert.equal(ref.pointOrderDividing8(p), z.order, z.id);
    assert.equal(isValidPublicKey(hex(z.encoding)), false, z.id);
    assert.equal(verify(hex(z.encoding), new Uint8Array(0), hex('01' + '00'.repeat(63))), false, z.id);
  }
});

test('CRYPTO-VER-2, CRYPTO-PKV-1: the 6 non-canonical small-order encodings are rejected by verify and isValidPublicKey', () => {
  assert.equal(V.Z_NONCANONICAL.length, 6);
  const generated = ref.nonCanonicalEncodings().map(toHex);
  for (const e of V.Z_NONCANONICAL) {
    assert.ok(generated.includes(e), `${e} is one of the 40 non-canonical encodings`);
    const lenient = ref.decodeLenient(hex(e));
    assert.ok(lenient !== null && ref.isIdentity(ref.mul(8n, lenient)), `${e} leniently decodes to a small-order point`);
    assert.equal(ref.decodePoint(hex(e)), null, `${e} fails strict decoding`);
    assert.equal(isValidPublicKey(hex(e)), false, e);
    assert.equal(verify(hex(e), new Uint8Array(0), hex('01' + '00'.repeat(63))), false, e);
  }
});

// ------------------------------------------------------------------ R

for (const r of V.R) {
  test(`CRYPTO-KEY-1, CRYPTO-SIGN-1, CRYPTO-VER-1: ${r.id} (${r.rfcName}) RFC 8032 vector`, () => {
    const kp = keyPairFromSeed(hex(r.seed));
    assert.equal(toHex(kp.publicKey), r.publicKey);
    assert.equal(toHex(sign(kp.privateKey, hex(r.message))), r.signature);
    assert.equal(verify(hex(r.publicKey), hex(r.message), hex(r.signature)), true);
    // the oracle agrees with the table
    const k = ref.refKeyFromSeed(hex(r.seed));
    assert.equal(toHex(k.publicKey), r.publicKey);
    assert.equal(toHex(ref.refSign(k, hex(r.message))), r.signature);
  });
}

test('CRYPTO-SIGN-1: R4 message is 1023 bytes and R5 message is SHA-512("abc")', () => {
  assert.equal(hex(row(V.R, 'R4').message).length, 1023);
  assert.equal(row(V.R, 'R5').message, toHex(ref.sha512(ref.ascii('abc'))));
});

// ------------------------------------------------------------------ W

const W_IMPL: Record<string, () => void> = {
  W1: () => {
    const enc = encode(publicKeyToSyrup(hex(R1.publicKey)));
    assert.equal(toHex(enc), row(V.W, 'W1').hex);
    assert.equal(enc.length, 96);
    assert.equal(toHex(ref.refPublicKeySyrupBytes(hex(R1.publicKey))), row(V.W, 'W1').hex);
  },
  W2: () => {
    const w1 = row(V.W, 'W1').hex;
    assert.ok(w1 !== null);
    const pk = publicKeyFromSyrup(decode(hex(w1)));
    assertPlainOwned(pk, 32);
    assert.equal(toHex(pk), R1.publicKey);
  },
  W3: () => {
    const b = hex('02' + '00'.repeat(31));
    assert.equal(toHex(publicKeyFromSyrup(publicKeyToSyrup(b))), row(V.W, 'W3').hex);
  },
  W4: () => {
    const enc = encode(signatureToSyrup(hex(R1.signature)));
    assert.equal(toHex(enc), row(V.W, 'W4').hex);
    assert.equal(enc.length, 100);
    assert.equal(toHex(ref.refSignatureSyrupBytes(hex(R1.signature))), row(V.W, 'W4').hex);
  },
  W5: () => {
    const w4 = row(V.W, 'W4').hex;
    assert.ok(w4 !== null);
    const s = signatureFromSyrup(decode(hex(w4)));
    assertPlainOwned(s, 64);
    assert.equal(toHex(s), R1.signature);
  },
  W8: () => {
    throwsCrypto(() => publicKeyToSyrup(new Uint8Array(31)), 'PUBLIC_KEY_LENGTH');
    throwsCrypto(() => publicKeyToSyrup(new Uint8Array(33)), 'PUBLIC_KEY_LENGTH');
  },
  W9: () => {
    throwsCrypto(() => signatureToSyrup(new Uint8Array(63)), 'SIGNATURE_LENGTH');
    throwsCrypto(() => signatureToSyrup(new Uint8Array(65)), 'SIGNATURE_LENGTH');
  },
  W10: () => {
    throwsType(() => callUnknown(publicKeyToSyrup, '00'.repeat(32)));
    throwsType(() => callUnknown(signatureToSyrup, [0]));
  },
  W11: () => {
    const v = publicKeyToSyrup(hex(R1.publicKey));
    assert.ok(Array.isArray(v));
    assert.equal(Object.isFrozen(v), true);
    const e = v[1];
    assert.ok(Array.isArray(e));
    assert.equal(Object.isFrozen(e), true);
    const q = e[3];
    assert.ok(Array.isArray(q));
    assert.equal(Object.isFrozen(q), true);
    assert.equal(v[0] === Symbol.for('public-key'), true);
    assertPlainOwned(q[1], 32);
  },
  W12: () => {
    const q = Buffer.from(hex(R1.publicKey));
    const out = publicKeyFromSyrup([
      symbol('public-key'),
      [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), q]],
    ]);
    assertPlainOwned(out, 32);
    assert.notEqual(out, q);
    assert.notEqual(out.buffer, q.buffer);
    assert.equal(toHex(out), R1.publicKey);
    q.fill(0);
    assert.equal(toHex(out), R1.publicKey);
  },
};
test('CRYPTO-WIRE-1, CRYPTO-WIRE-2, CRYPTO-WIRE-3, CRYPTO-WIRE-4: W table rows all implemented', () => {
  assertCovers(V.W, W_IMPL, 'W');
});
const W_REQ: Record<string, string> = {
  W1: 'CRYPTO-WIRE-1',
  W2: 'CRYPTO-WIRE-2, CRYPTO-WIRE-5',
  W3: 'CRYPTO-WIRE-2, CRYPTO-WIRE-1',
  W4: 'CRYPTO-WIRE-3',
  W5: 'CRYPTO-WIRE-4, CRYPTO-WIRE-5',
  W8: 'CRYPTO-WIRE-1, CRYPTO-ERR-2',
  W9: 'CRYPTO-WIRE-3, CRYPTO-ERR-2',
  W10: 'CRYPTO-WIRE-1, CRYPTO-WIRE-3',
  W11: 'CRYPTO-WIRE-1, CRYPTO-OUT-1',
  W12: 'CRYPTO-WIRE-2, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3',
};
test('CRYPTO-WIRE-1: W1 `encode(publicKeyToSyrup(hex(R1.publicKey)))`', () => runRow(W_IMPL, 'W1'));
test('CRYPTO-WIRE-2, CRYPTO-WIRE-5: W2 `publicKeyFromSyrup(decode(hex(W1.encoded)))`', () => runRow(W_IMPL, 'W2'));
test('CRYPTO-WIRE-2, CRYPTO-WIRE-1: W3 `publicKeyFromSyrup(publicKeyToSyrup(hex(\'02\' + \'00\'.repeat(31))))` (off-curve)', () => runRow(W_IMPL, 'W3'));
test('CRYPTO-WIRE-3: W4 `encode(signatureToSyrup(hex(R1.signature)))`', () => runRow(W_IMPL, 'W4'));
test('CRYPTO-WIRE-4, CRYPTO-WIRE-5: W5 `signatureFromSyrup(decode(hex(W4.encoded)))`', () => runRow(W_IMPL, 'W5'));
test('CRYPTO-WIRE-1, CRYPTO-ERR-2: W8 `publicKeyToSyrup(new Uint8Array(31))`, `publicKeyToSyrup(new Uint8Array(33))`', () => runRow(W_IMPL, 'W8'));
test('CRYPTO-WIRE-3, CRYPTO-ERR-2: W9 `signatureToSyrup(new Uint8Array(63))`, `signatureToSyrup(new Uint8Array(65))`', () => runRow(W_IMPL, 'W9'));
test('CRYPTO-WIRE-1, CRYPTO-WIRE-3: W10 `publicKeyToSyrup(\'00\'.repeat(32))`, `signatureToSyrup([0])` (through `unknown`)', () => runRow(W_IMPL, 'W10'));
test('CRYPTO-WIRE-1, CRYPTO-OUT-1: W11 `const v = publicKeyToSyrup(hex(R1.publicKey))`: `Object.isFrozen(v)`, `Object.isFrozen(v[1])`, `Object.isFrozen(v[1][3])`, `v[0] === Symbol.for(\'public-key\')`, `v[1][3][1]` is a plain `Uint8Array`', () => runRow(W_IMPL, 'W11'));
test('CRYPTO-WIRE-2, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3: W12 `const q = Buffer.from(hex(R1.publicKey))`; `publicKeyFromSyrup([symbol(\'public-key\'), [symbol(\'ecc\'), [symbol(\'curve\'), symbol(\'Ed25519\')], [symbol(\'flags\'), symbol(\'eddsa\')], [symbol(\'q\'), q]]])` (plain, unfrozen arrays)', () => runRow(W_IMPL, 'W12'));

// W6 / W7 malformed structures
{
  const q = hex(R1.publicKey);
  const C: SyrupValue = [symbol('curve'), symbol('Ed25519')];
  const F: SyrupValue = [symbol('flags'), symbol('eddsa')];
  const Q: SyrupValue = [symbol('q'), q];
  const E: SyrupValue = [symbol('ecc'), C, F, Q];
  const W6: SyrupValue[][] = [
    [q],
    [[symbol('public-key')], [symbol('public-key'), E, true]],
    [[symbol('public_key'), E], ['public-key', E], [Symbol('public-key'), E]],
    [record(symbol('public-key'), [E])],
    [
      [symbol('public-key'), [symbol('ecc'), C, F]],
      [symbol('public-key'), [symbol('ecc'), C, F, Q, Q]],
    ],
    [[symbol('public-key'), [symbol('ecc'), F, C, Q]]],
    [[symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('ed25519')], F, Q]]],
    [
      [symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), q.subarray(0, 31)]]],
      [symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), hex(R1.publicKey + '00')]]],
    ],
    [[symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), R1.publicKey]]]],
    [[symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), q, q]]]],
  ];
  test('CRYPTO-WIRE-2: W6 bullets all implemented', () => {
    assert.equal(W6.length, V.W6_BULLETS.length);
    // each bullet's number of backticked expressions (excluding the comments) matches
    const counts = V.W6_BULLETS.map((b) => (b.match(/`\[|`q`|`record|`hex\(R1\.publicKey \+ '00'\)`/g) ?? []).length);
    assert.deepEqual(counts, W6.map((g) => g.length));
  });
  W6.forEach((group, i) => {
    test(`CRYPTO-WIRE-2: W6 bullet ${i + 1}: ${V.W6_BULLETS[i] ?? ''}`, () => {
      for (const v of group) {
        throwsCrypto(() => publicKeyFromSyrup(v), 'MALFORMED_STRUCTURE');
        assert.equal(ref.refPublicKeyFromSyrup(v), null);
      }
    });
  });

  const sig = hex(R1.signature);
  const r = sig.subarray(0, 32);
  const s = sig.subarray(32, 64);
  const W7: SyrupValue[] = [
    sig,
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r]]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('s'), s], [symbol('r'), r]]],
    [symbol('sig-val'), [symbol('ed25519'), [symbol('r'), r], [symbol('s'), s]]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r.subarray(0, 31)], [symbol('s'), s]]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), s]], true],
  ];
  test('CRYPTO-WIRE-4: W7 bullets all implemented', () => {
    assert.equal(W7.length, V.W7_BULLETS.length);
  });
  W7.forEach((v, i) => {
    test(`CRYPTO-WIRE-4: W7 bullet ${i + 1}: ${V.W7_BULLETS[i] ?? ''}`, () => {
      throwsCrypto(() => signatureFromSyrup(v), 'MALFORMED_STRUCTURE');
      assert.equal(ref.refSignatureFromSyrup(v), null);
    });
  });
}

// ------------------------------------------------------------------ I

for (const r of V.I) {
  test(`CRYPTO-ID-1, CRYPTO-KEY-1: ${r.id} Public Identifier`, () => {
    const pk = keyPairFromSeed(hex(r.seed)).publicKey;
    assert.equal(toHex(pk), r.publicKey);
    const P = ref.concat(hex(V.I_PREIMAGE.prefix), pk, hex(V.I_PREIMAGE.suffix));
    assert.equal(P.length, 96);
    assert.equal(toHex(P), toHex(ref.refPublicKeySyrupBytes(pk)), 'own Syrup construction agrees with the table');
    assert.equal(toHex(P), toHex(encode(publicKeyToSyrup(pk))));
    assert.equal(toHex(ref.sha256(P)), r.inner);
    assert.equal(toHex(ref.sha256(ref.sha256(P))), r.publicId);
    const id = publicId(pk);
    assertPlainOwned(id, 32);
    assert.equal(toHex(id), r.publicId);
  });
}
test('CRYPTO-ID-1: seeds I1–I5 are R1–R5', () => {
  for (let i = 0; i < 5; i++) assert.equal(V.I[i]?.seed, V.R[i]?.seed);
});

test('CRYPTO-ID-2: I9 off-curve key has a Public Identifier', () => {
  const k = hex(V.I9.key);
  assert.equal(toHex(ref.sha256(ref.refPublicKeySyrupBytes(k))), V.I9.inner);
  assert.equal(toHex(ref.refPublicId(k)), V.I9.publicId);
  assert.equal(toHex(publicId(k)), V.I9.publicId);
});

// ------------------------------------------------------------------ D

for (const r of V.D) {
  test(`CRYPTO-SID-1, CRYPTO-SID-2, CRYPTO-CMP-1: ${r.id} Session ID`, () => {
    const a = hex(row(V.I, r.a).publicId);
    const b = hex(row(V.I, r.b).publicId);
    assert.equal(comparePublicIds(a, b), r.cmp);
    assert.equal(ref.refCompare(a, b), r.cmp);
    const Q = ref.refSessionPreimage(a, b);
    assert.equal(Q.length, 69);
    assert.equal(toHex(Q), r.Q);
    assert.equal(toHex(ref.sha256(Q)), r.inner);
    assert.equal(toHex(ref.sha256(ref.sha256(Q))), r.sessionId);
    const sid = sessionId(a, b);
    assertPlainOwned(sid, 32);
    assert.equal(toHex(sid), r.sessionId);
    assert.equal(toHex(sessionId(b, a)), r.sessionId);
  });
}

// ------------------------------------------------------------------ C

const C_ARGS: Record<string, readonly [string, string]> = {
  C1: [I1.publicId, row(V.I, 'I2').publicId],
  C2: [row(V.I, 'I2').publicId, I1.publicId],
  C3: [row(V.I, 'I3').publicId, row(V.I, 'I3').publicId],
  C4: ['80' + '00'.repeat(31), '7f' + 'ff'.repeat(31)],
};
test('CRYPTO-CMP-1: C table rows all implemented', () => assertCovers(V.C, C_ARGS, 'C'));
for (const c of V.C) {
  test(`CRYPTO-CMP-1: ${c.id} ${c.call}`, () => {
    const args = C_ARGS[c.id];
    assert.ok(args !== undefined);
    const a = hex(args[0]);
    const b = hex(args[1]);
    assert.equal(comparePublicIds(a, b), c.result);
    assert.equal(compareBytes(encode(a), encode(b)), c.result);
    assert.equal(ref.refCompare(a, b), c.result);
  });
}

// ------------------------------------------------------------------ SV

const k1 = (): PrivateKey => keyPairFromSeed(hex(R1.seed)).privateKey;
const loc = (): SyrupValue =>
  record(symbol('ocapn-peer'), [
    symbol('tcp-testing-only'),
    'a1b2c3',
    struct([
      ['port', '4000'],
      ['host', '127.0.0.1'],
    ]),
  ]);
const SV_VALUES: Record<string, () => SyrupValue> = {
  SV1: () => 'hello',
  SV2: () => [1n, 2n, 3n],
  SV3: () => record(symbol('my-location'), [loc()]),
  SV4: () =>
    struct([
      [symbol('b'), true],
      [symbol('a'), hex('00ff')],
    ]),
  SV5: () =>
    struct([
      [symbol('a'), hex('00ff')],
      [symbol('b'), true],
    ]),
  SV6: () =>
    record(symbol('desc:handoff-give'), [
      publicKeyToSyrup(hex(R2.publicKey)),
      loc(),
      hex('11'.repeat(32)),
      hex(I1.publicId),
      hex('22'.repeat(32)),
    ]),
  SV7: () => hex(''),
};
test('CRYPTO-SIGN-3, CRYPTO-VER-4: SV table rows all implemented', () => assertCovers(V.SV, SV_VALUES, 'SV'));
for (const r of V.SV) {
  test(`CRYPTO-SIGN-3, CRYPTO-VER-4: ${r.id} ${r.value}`, () => {
    const mk = SV_VALUES[r.id];
    assert.ok(mk !== undefined);
    const base = r.encodedSameAs === null ? r : row(V.SV, r.encodedSameAs);
    const encoded = base.encoded;
    const signature = r.signatureSameAs === null ? r.signature : row(V.SV, r.signatureSameAs).signature;
    assert.ok(encoded !== null && signature !== null);
    const value = mk();
    assert.equal(toHex(encode(value)), encoded);
    const k = k1();
    assert.equal(toHex(signValue(k, value)), signature);
    assert.equal(toHex(sign(k, hex(encoded))), signature);
    assert.equal(toHex(ref.refSign(ref.refKeyFromSeed(hex(R1.seed)), hex(encoded))), signature);
    assert.equal(verifyValue(hex(R1.publicKey), value, hex(signature)), true);
    assert.equal(verifyValue(hex(R2.publicKey), value, hex(signature)), false);
  });
}

test('CRYPTO-VER-5: SV-E1 verifyValue over a decoded value', () => {
  const sv3 = row(V.SV, 'SV3');
  assert.ok(sv3.encoded !== null && sv3.signature !== null);
  assert.equal(verifyValue(hex(R1.publicKey), decode(hex(sv3.encoded)), hex(sv3.signature)), true);
});

test('CRYPTO-SIGN-3, CRYPTO-VER-4: SV-E2 encode errors propagate unchanged', () => {
  const k = k1();
  throwsSyrup(() => callUnknown(signValue, k, undefined), 'INVALID_VALUE');
  throwsSyrup(() => signValue(k, [[]], { maxDepth: 1 }), 'LIMIT_DEPTH');
  throwsRange(() => signValue(k, 'x', { maxDepth: -1 }));
  const sv1 = row(V.SV, 'SV1');
  assert.ok(sv1.signature !== null);
  throwsSyrup(() => callUnknown(verifyValue, hex(R1.publicKey), undefined, hex(sv1.signature)), 'INVALID_VALUE');
});

test('CRYPTO-VER-4, CRYPTO-ERR-2: SV-E3 verifyValue checks key and signature before encoding', () => {
  const sv1 = row(V.SV, 'SV1');
  assert.ok(sv1.signature !== null);
  throwsCrypto(() => callUnknown(verifyValue, hex('00'), undefined, hex(sv1.signature)), 'PUBLIC_KEY_LENGTH');
  throwsCrypto(() => callUnknown(verifyValue, hex(R1.publicKey), undefined, hex('00')), 'SIGNATURE_LENGTH');
});

test('CRYPTO-SIGN-3, CRYPTO-VER-4: SV-E4 maxOutputBytes passes through', () => {
  const sv1 = row(V.SV, 'SV1');
  assert.ok(sv1.signature !== null);
  const k = k1();
  assert.equal(toHex(signValue(k, 'hello', { maxOutputBytes: 7 })), sv1.signature);
  assert.equal(verifyValue(hex(R1.publicKey), 'hello', hex(sv1.signature), { maxOutputBytes: 7 }), true);
  throwsSyrup(() => signValue(k, 'hello', { maxOutputBytes: 6 }), 'LIMIT_SIZE');
  throwsSyrup(() => verifyValue(hex(R1.publicKey), 'hello', hex(sv1.signature), { maxOutputBytes: 6 }), 'LIMIT_SIZE');
});

test('CRYPTO-SIGN-3, CRYPTO-VER-4: extra paragraphs SV-E1..SV-E4, V35 and I9 are all implemented', () => {
  assert.deepEqual([...V.EXTRA_IDS].sort(), ['I9', 'SV-E1', 'SV-E2', 'SV-E3', 'SV-E4', 'V35']);
});

// ------------------------------------------------------------------ N

for (const r of V.N) {
  test(`CRYPTO-VER-1, CRYPTO-VER-2, CRYPTO-VER-3: ${r.id} ${r.case} -> false`, () => {
    const out = verify(hex(r.publicKey), hex(r.message), hex(r.signature));
    assert.equal(out, false);
    assert.equal(ref.refVerify(hex(r.publicKey), hex(r.message), hex(r.signature)), false);
  });
}
test('CRYPTO-VER-2: N19–N22 hold under a lenient decoder (they test strict decoding)', () => {
  for (const id of ['N19', 'N20', 'N21', 'N22']) {
    const r = row(V.N, id);
    assert.equal(r.nodeCryptoAlone, true);
    const A = ref.decodeLenient(hex(r.publicKey));
    assert.ok(A !== null);
    const sig = hex(r.signature);
    const k = ref.challenge(sig.subarray(0, 32), hex(r.publicKey), hex(r.message));
    const lhs = ref.add(ref.mulBase(ref.leToBig(sig.subarray(32))), ref.neg(ref.mul(k, A)));
    assert.equal(toHex(ref.encodePoint(lhs)), toHex(sig.subarray(0, 32)), id);
  }
});
test('CRYPTO-VER-2: N25 satisfies only the cofactored equation', () => {
  const r = row(V.N, 'N25');
  const A = ref.decodePoint(hex(r.publicKey));
  assert.ok(A !== null);
  const sig = hex(r.signature);
  const Rp = ref.decodePoint(sig.subarray(0, 32));
  assert.ok(Rp !== null);
  const k = ref.challenge(sig.subarray(0, 32), hex(r.publicKey), hex(r.message));
  const S = ref.leToBig(sig.subarray(32));
  const lhs = ref.mulBase(S);
  const rhs = ref.add(Rp, ref.mul(k, A));
  assert.equal(ref.ptEqual(lhs, rhs), false);
  assert.equal(ref.ptEqual(ref.mul(8n, lhs), ref.mul(8n, rhs)), true);
});

// ------------------------------------------------------------------ P

for (const r of V.P) {
  test(`CRYPTO-VER-1, CRYPTO-VER-2: ${r.id} ${r.case} -> ${String(r.verify)}`, () => {
    assert.equal(verify(hex(r.publicKey), hex(r.message), hex(r.signature)), r.verify);
    assert.equal(ref.refVerify(hex(r.publicKey), hex(r.message), hex(r.signature)), r.verify);
    // the cofactorless equation holds for every P row (under the decoded point)
    const A = ref.decodePoint(hex(r.publicKey));
    assert.ok(A !== null);
    const sig = hex(r.signature);
    const k = ref.challenge(sig.subarray(0, 32), hex(r.publicKey), hex(r.message));
    const lhs = ref.add(ref.mulBase(ref.leToBig(sig.subarray(32))), ref.neg(ref.mul(k, A)));
    assert.equal(toHex(ref.encodePoint(lhs)), toHex(sig.subarray(0, 32)));
  });
}
test('CRYPTO-VER-1, CRYPTO-PKV-1: P5 passes verify but its key fails isValidPublicKey (V14)', () => {
  const p5 = row(V.P, 'P5');
  assert.equal(p5.publicKey, row(V.V, 'V14').publicKey);
  assert.equal(isValidPublicKey(hex(p5.publicKey)), false);
});

// ------------------------------------------------------------------ V

for (const r of V.V) {
  test(`CRYPTO-PKV-1, CRYPTO-PKV-2: ${r.id} ${r.case} -> ${String(r.result)}`, () => {
    assert.equal(isValidPublicKey(hex(r.publicKey)), r.result);
    assert.equal(ref.refIsValid(hex(r.publicKey)), r.result);
  });
}
test('CRYPTO-PKV-1: V9–V15 are R1 plus the named small-order point (own computation)', () => {
  const A = ref.decodePoint(hex(R1.publicKey));
  assert.ok(A !== null);
  for (let i = 2; i <= 8; i++) {
    const z = ref.decodePoint(hex(row(V.Z, `Z${i}`).encoding));
    assert.ok(z !== null);
    assert.equal(toHex(ref.encodePoint(ref.add(A, z))), row(V.V, `V${i + 7}`).publicKey);
  }
  assert.equal(toHex(ref.encodePoint(ref.BASE)), row(V.V, 'V34').publicKey);
});
test('CRYPTO-PKV-3: V35 wrong lengths and wrong kind', () => {
  throwsCrypto(() => isValidPublicKey(new Uint8Array(31)), 'PUBLIC_KEY_LENGTH');
  throwsCrypto(() => isValidPublicKey(new Uint8Array(33)), 'PUBLIC_KEY_LENGTH');
  throwsType(() => callUnknown(isValidPublicKey, Array.from(hex(R1.publicKey))));
});

// ------------------------------------------------------------------ T

const pk2 = (): Uint8Array => hex(R2.publicKey);
const m2 = (): Uint8Array => hex(R2.message);
const s2 = (): Uint8Array => hex(R2.signature);
const T_IMPL: Record<string, [string, () => void]> = {
  T1: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(pk2().subarray(0, 31), m2(), s2()), 'PUBLIC_KEY_LENGTH')],
  T2: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(hex(R2.publicKey + '00'), m2(), s2()), 'PUBLIC_KEY_LENGTH')],
  T3: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(hex(''), m2(), s2()), 'PUBLIC_KEY_LENGTH')],
  T4: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(pk2(), m2(), s2().subarray(0, 63)), 'SIGNATURE_LENGTH')],
  T5: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(pk2(), m2(), hex(R2.signature + '00')), 'SIGNATURE_LENGTH')],
  T6: ['CRYPTO-VER-3', () => throwsCrypto(() => verify(pk2(), m2(), hex('')), 'SIGNATURE_LENGTH')],
  T7: ['CRYPTO-VER-3, CRYPTO-ERR-2', () => throwsCrypto(() => verify(hex('00'), m2(), hex('00')), 'PUBLIC_KEY_LENGTH')],
  T8: ['CRYPTO-VER-3', () => throwsType(() => callUnknown(verify, pk2(), 'r', s2()))],
  T9: ['CRYPTO-VER-3, CRYPTO-ERR-2', () => throwsType(() => callUnknown(verify, Array.from(pk2()), m2(), hex('00')))],
  T10: ['CRYPTO-VER-3, CRYPTO-ERR-2', () => throwsType(() => callUnknown(verify, pk2(), null, hex('00')))],
  T11: ['CRYPTO-VER-3', () => throwsType(() => callUnknown(verify, pk2(), m2(), 0n))],
  T12: [
    'CRYPTO-KEY-2',
    () => {
      throwsCrypto(() => keyPairFromSeed(new Uint8Array(31)), 'SEED_LENGTH');
      throwsCrypto(() => keyPairFromSeed(new Uint8Array(33)), 'SEED_LENGTH');
    },
  ],
  T13: ['CRYPTO-KEY-2', () => throwsType(() => callUnknown(keyPairFromSeed, '00'.repeat(32)))],
  T14: [
    'CRYPTO-ID-2',
    () => {
      throwsCrypto(() => publicId(new Uint8Array(33)), 'PUBLIC_KEY_LENGTH');
      throwsCrypto(() => publicId(new Uint8Array(0)), 'PUBLIC_KEY_LENGTH');
    },
  ],
  T15: [
    'CRYPTO-SID-3',
    () => {
      throwsCrypto(() => sessionId(new Uint8Array(31), new Uint8Array(32)), 'PUBLIC_ID_LENGTH');
      throwsCrypto(() => sessionId(new Uint8Array(32), new Uint8Array(64)), 'PUBLIC_ID_LENGTH');
    },
  ],
  T16: ['CRYPTO-SID-3, CRYPTO-ERR-2', () => throwsCrypto(() => callUnknown(sessionId, new Uint8Array(31), 5), 'PUBLIC_ID_LENGTH')],
  T17: ['CRYPTO-CMP-1', () => throwsCrypto(() => comparePublicIds(new Uint8Array(32), new Uint8Array(33)), 'PUBLIC_ID_LENGTH')],
  T18: [
    'CRYPTO-PRIV-1, CRYPTO-SIGN-2, CRYPTO-KEY-5',
    () => {
      const k = k1();
      throwsType(() => callUnknown(sign, {}, m2()));
      throwsType(() => callUnknown(sign, structuredClone(k), m2()));
      throwsType(() => callUnknown(publicKeyOf, null));
    },
  ],
  T19: ['CRYPTO-SIGN-2', () => throwsType(() => callUnknown(sign, k1(), [0x72]))],
  T20: ['CRYPTO-SIGN-3, CRYPTO-ERR-2', () => throwsType(() => callUnknown(signValue, {}, undefined))],
  T22: ['CRYPTO-OUT-2', () => assert.equal(verify(pk2(), Buffer.from('r'), Buffer.from(s2())), true)],
  T23: [
    'CRYPTO-OUT-2',
    () =>
      assert.equal(
        verify(hex('00' + R2.publicKey + '00').subarray(1, 33), hex('007200').subarray(1, 2), s2()),
        true,
      ),
  ],
};
test('CRYPTO-ERR-2: T table rows all implemented', () => assertCovers(V.T, T_IMPL, 'T'));
test('CRYPTO-VER-3: T1 `verify(pk2.subarray(0, 31), m2, s2)`', () => runPair(T_IMPL, 'T1'));
test('CRYPTO-VER-3: T2 `verify(hex(R2.publicKey + \'00\'), m2, s2)` (33 bytes)', () => runPair(T_IMPL, 'T2'));
test('CRYPTO-VER-3: T3 `verify(hex(\'\'), m2, s2)`', () => runPair(T_IMPL, 'T3'));
test('CRYPTO-VER-3: T4 `verify(pk2, m2, s2.subarray(0, 63))`', () => runPair(T_IMPL, 'T4'));
test('CRYPTO-VER-3: T5 `verify(pk2, m2, hex(R2.signature + \'00\'))` (65 bytes)', () => runPair(T_IMPL, 'T5'));
test('CRYPTO-VER-3: T6 `verify(pk2, m2, hex(\'\'))`', () => runPair(T_IMPL, 'T6'));
test('CRYPTO-VER-3, CRYPTO-ERR-2: T7 `verify(hex(\'00\'), m2, hex(\'00\'))`', () => runPair(T_IMPL, 'T7'));
test('CRYPTO-VER-3: T8 `verify(pk2, \'r\', s2)` (through `unknown`)', () => runPair(T_IMPL, 'T8'));
test('CRYPTO-VER-3, CRYPTO-ERR-2: T9 `verify(Array.from(pk2), m2, hex(\'00\'))` (through `unknown`)', () => runPair(T_IMPL, 'T9'));
test('CRYPTO-VER-3, CRYPTO-ERR-2: T10 `verify(pk2, null, hex(\'00\'))` (through `unknown`)', () => runPair(T_IMPL, 'T10'));
test('CRYPTO-VER-3: T11 `verify(pk2, m2, 0n)` (through `unknown`)', () => runPair(T_IMPL, 'T11'));
test('CRYPTO-KEY-2: T12 `keyPairFromSeed(new Uint8Array(31))`, `keyPairFromSeed(new Uint8Array(33))`', () => runPair(T_IMPL, 'T12'));
test('CRYPTO-KEY-2: T13 `keyPairFromSeed(\'00\'.repeat(32))` (through `unknown`)', () => runPair(T_IMPL, 'T13'));
test('CRYPTO-ID-2: T14 `publicId(new Uint8Array(33))`, `publicId(new Uint8Array(0))`', () => runPair(T_IMPL, 'T14'));
test('CRYPTO-SID-3: T15 `sessionId(new Uint8Array(31), new Uint8Array(32))`, `sessionId(new Uint8Array(32), new Uint8Array(64))`', () => runPair(T_IMPL, 'T15'));
test('CRYPTO-SID-3, CRYPTO-ERR-2: T16 `sessionId(new Uint8Array(31), 5)` (through `unknown`)', () => runPair(T_IMPL, 'T16'));
test('CRYPTO-CMP-1: T17 `comparePublicIds(new Uint8Array(32), new Uint8Array(33))`', () => runPair(T_IMPL, 'T17'));
test('CRYPTO-PRIV-1, CRYPTO-SIGN-2, CRYPTO-KEY-5: T18 `sign({}, m2)`, `sign(structuredClone(k), m2)`, `publicKeyOf(null)` (through `unknown`)', () => runPair(T_IMPL, 'T18'));
test('CRYPTO-SIGN-2: T19 `sign(k, [0x72])` (through `unknown`)', () => runPair(T_IMPL, 'T19'));
test('CRYPTO-SIGN-3, CRYPTO-ERR-2: T20 `signValue({}, undefined)` (through `unknown`)', () => runPair(T_IMPL, 'T20'));
test('CRYPTO-OUT-2: T22 `verify(pk2, Buffer.from(\'r\'), Buffer.from(s2))`', () => runPair(T_IMPL, 'T22'));
test('CRYPTO-OUT-2: T23 `verify(hex(\'00\' + R2.publicKey + \'00\').subarray(1, 33), hex(\'007200\').subarray(1, 2), s2)`', () => runPair(T_IMPL, 'T23'));

// ------------------------------------------------------------------ G

const G_IMPL: Record<string, [string, () => void]> = {
  G1: [
    'CRYPTO-KEY-6, CRYPTO-RAND-3',
    () => {
      const src = fixed(hex(R1.seed));
      const kp = generateKeyPair(src);
      assert.equal(toHex(kp.publicKey), R1.publicKey);
      assert.equal(toHex(sign(kp.privateKey, hex(''))), R1.signature);
      assert.deepEqual(src.calls, [[32]]);
    },
  ],
  G2: [
    'CRYPTO-RAND-3, CRYPTO-KEY-6',
    () => {
      throwsCrypto(() => generateKeyPair(fixed(hex('00'.repeat(31)))), 'RANDOM_SOURCE');
      throwsCrypto(() => generateKeyPair(fixed(hex('00'.repeat(33)))), 'RANDOM_SOURCE');
    },
  ],
  G3: [
    'CRYPTO-RAND-3',
    () => {
      throwsCrypto(() => callUnknown(generateKeyPair, () => [1, 2]), 'RANDOM_SOURCE');
      throwsCrypto(() => callUnknown(generateKeyPair, () => undefined), 'RANDOM_SOURCE');
    },
  ],
  G4: [
    'CRYPTO-RAND-3',
    () => {
      const e = new Error('x');
      assert.throws(
        () =>
          generateKeyPair(() => {
            throw e;
          }),
        (got: unknown) => got === e,
      );
    },
  ],
  G5: [
    'CRYPTO-RAND-2',
    () => {
      throwsType(() => callUnknown(generateKeyPair, 5));
      throwsType(() => callUnknown(generateKeyPair, null));
    },
  ],
  G6: [
    'CRYPTO-GIFT-1, CRYPTO-OUT-1',
    () => {
      const src = fixed(hex('07'.repeat(32)));
      const g = generateGiftId(src);
      assertPlainOwned(g, 32);
      assert.equal(toHex(g), '07'.repeat(32));
      const returned = src.returned[0];
      assert.ok(returned !== undefined);
      assert.notEqual(g, returned);
      assert.notEqual(g.buffer, returned.buffer);
      returned.fill(0xee);
      assert.equal(toHex(g), '07'.repeat(32));
    },
  ],
  G7: [
    'CRYPTO-RAND-3, CRYPTO-GIFT-1',
    () => {
      const g = generateGiftId(() => hex('aa' + '07'.repeat(32) + 'bb').subarray(1, 33));
      assertPlainOwned(g, 32);
      assert.equal(toHex(g), '07'.repeat(32));
    },
  ],
  G8: [
    'CRYPTO-RAND-3, CRYPTO-GIFT-1',
    () => {
      const g = generateGiftId(() => Buffer.alloc(32, 9));
      assertPlainOwned(g, 32);
      assert.equal(Object.getPrototypeOf(g), Uint8Array.prototype);
      assert.equal(toHex(g), '09'.repeat(32));
    },
  ],
  G9: ['CRYPTO-RAND-3, CRYPTO-GIFT-1', () => throwsCrypto(() => generateGiftId(fixed(hex('07'.repeat(16)))), 'RANDOM_SOURCE')],
  G10: [
    'CRYPTO-GIFT-1, CRYPTO-RAND-2',
    () => {
      const a = generateGiftId();
      const b = generateGiftId();
      assertPlainOwned(a, 32);
      assertPlainOwned(b, 32);
      assert.notEqual(toHex(a), toHex(b));
    },
  ],
  G11: [
    'CRYPTO-KEY-6, CRYPTO-PKV-2',
    () => {
      const kp = generateKeyPair();
      assert.ok(kp.privateKey instanceof PrivateKey);
      assertPlainOwned(kp.publicKey, 32);
      const m = hex('72');
      assert.equal(verify(kp.publicKey, m, sign(kp.privateKey, m)), true);
      assert.equal(isValidPublicKey(kp.publicKey), true);
    },
  ],
  G12: [
    'CRYPTO-RAND-1',
    () => {
      const lens = [0, -0, 32, 65536];
      const want = [0, 0, 32, 65536];
      lens.forEach((n, i) => assertPlainOwned(systemRandom(n), want[i], `systemRandom(${n})`));
    },
  ],
  G13: [
    'CRYPTO-RAND-1',
    () => {
      for (const n of [-1, 1.5, 65537, NaN, Infinity, -Infinity]) throwsRange(() => systemRandom(n), String(n));
    },
  ],
};
test('CRYPTO-RAND-1: G table rows all implemented', () => assertCovers(V.G, G_IMPL, 'G'));
test('CRYPTO-KEY-6, CRYPTO-RAND-3: G1 `generateKeyPair(fixed(seedR1))`', () => runPair(G_IMPL, 'G1'));
test('CRYPTO-RAND-3, CRYPTO-KEY-6: G2 `generateKeyPair(fixed(\'00\'.repeat(31)))`, `generateKeyPair(fixed(\'00\'.repeat(33)))`', () => runPair(G_IMPL, 'G2'));
test('CRYPTO-RAND-3: G3 `generateKeyPair(() => [1, 2])`, `generateKeyPair(() => undefined)` (through `unknown`)', () => runPair(G_IMPL, 'G3'));
test('CRYPTO-RAND-3: G4 `generateKeyPair(() => { throw e })` for some `e = new Error(\'x\')`', () => runPair(G_IMPL, 'G4'));
test('CRYPTO-RAND-2: G5 `generateKeyPair(5)`, `generateKeyPair(null)` (through `unknown`)', () => runPair(G_IMPL, 'G5'));
test('CRYPTO-GIFT-1, CRYPTO-OUT-1: G6 `generateGiftId(fixed(\'07\'.repeat(32)))`', () => runPair(G_IMPL, 'G6'));
test('CRYPTO-RAND-3, CRYPTO-GIFT-1: G7 `generateGiftId(() => hex(\'aa\' + \'07\'.repeat(32) + \'bb\').subarray(1, 33))`', () => runPair(G_IMPL, 'G7'));
test('CRYPTO-RAND-3, CRYPTO-GIFT-1: G8 `generateGiftId(() => Buffer.alloc(32, 9))`', () => runPair(G_IMPL, 'G8'));
test('CRYPTO-RAND-3, CRYPTO-GIFT-1: G9 `generateGiftId(fixed(\'07\'.repeat(16)))`', () => runPair(G_IMPL, 'G9'));
test('CRYPTO-GIFT-1, CRYPTO-RAND-2: G10 `generateGiftId()`, twice', () => runPair(G_IMPL, 'G10'));
test('CRYPTO-KEY-6, CRYPTO-PKV-2: G11 `generateKeyPair()`', () => runPair(G_IMPL, 'G11'));
test('CRYPTO-RAND-1: G12 `systemRandom(0)`, `systemRandom(-0)`, `systemRandom(32)`, `systemRandom(65536)`', () => runPair(G_IMPL, 'G12'));
test('CRYPTO-RAND-1: G13 `systemRandom(-1)`, `systemRandom(1.5)`, `systemRandom(65537)`, `systemRandom(NaN)`, `systemRandom(Infinity)`, `systemRandom(-Infinity)`', () => runPair(G_IMPL, 'G13'));

// ------------------------------------------------------------------ K

function renderings(k: PrivateKey): string[] {
  return [
    util.inspect(k),
    util.inspect(k, { showHidden: true, depth: Infinity, getters: true }),
    util.inspect({ k }),
    util.format('%o', k),
    String(k),
  ];
}
const K_IMPL: Record<string, [string, () => void]> = {
  K1: [
    'CRYPTO-PRIV-2, CRYPTO-PRIV-1',
    () => {
      const k = k1();
      assert.deepEqual(Reflect.ownKeys(k), []);
      assert.equal(k instanceof PrivateKey, true);
    },
  ],
  K2: [
    'CRYPTO-PRIV-3',
    () => {
      const k = k1();
      throwsCrypto(() => JSON.stringify(k), 'PRIVATE_KEY_EXPORT');
      throwsCrypto(() => JSON.stringify({ a: [k] }), 'PRIVATE_KEY_EXPORT');
    },
  ],
  K3: [
    'CRYPTO-PRIV-4',
    () => {
      const k = k1();
      for (const s of renderings(k)) {
        const flat = s.replace(/\s/g, '');
        for (const bad of V.K3_STRINGS) assert.ok(!flat.includes(bad), `rendering ${JSON.stringify(s)} contains ${bad}`);
      }
    },
  ],
  K5: ['CRYPTO-PRIV-5', () => throwsSyrup(() => callUnknown(encode, k1()), 'INVALID_VALUE')],
  K6: [
    'CRYPTO-PRIV-2, CRYPTO-PRIV-1',
    () => {
      const c: unknown = structuredClone(k1());
      assert.ok(typeof c === 'object' && c !== null);
      assert.deepEqual(Reflect.ownKeys(c), []);
      throwsType(() => callUnknown(sign, c, hex('')));
    },
  ],
  K7: [
    'CRYPTO-KEY-3',
    () => {
      const kp = keyPairFromSeed(hex(R1.seed));
      assert.deepEqual(new Set(Reflect.ownKeys(kp)), new Set(['publicKey', 'privateKey']));
      assert.equal(Reflect.ownKeys(kp).length, 2);
      assert.equal(Object.isFrozen(kp), true);
    },
  ],
  K8: [
    'CRYPTO-KEY-4, CRYPTO-OUT-3',
    () => {
      const s = hex(R1.seed);
      const kp2 = keyPairFromSeed(s);
      s.fill(0);
      kp2.publicKey.fill(0);
      assert.equal(toHex(sign(kp2.privateKey, hex(''))), R1.signature);
      assert.equal(toHex(publicKeyOf(kp2.privateKey)), R1.publicKey);
    },
  ],
  K9: [
    'CRYPTO-KEY-5, CRYPTO-OUT-1',
    () => {
      const k = k1();
      const a = publicKeyOf(k);
      const b = publicKeyOf(k);
      assert.equal(a !== b, true);
      assert.notEqual(a.buffer, b.buffer);
      assertPlainOwned(a, 32);
      assert.equal(toHex(a), R1.publicKey);
      assert.equal(toHex(b), R1.publicKey);
    },
  ],
};
test('CRYPTO-PRIV-1: K table rows all implemented', () => assertCovers(V.K, K_IMPL, 'K'));
test('CRYPTO-PRIV-2, CRYPTO-PRIV-1: K1 `Reflect.ownKeys(k)`, `k instanceof PrivateKey`', () => runPair(K_IMPL, 'K1'));
test('CRYPTO-PRIV-3: K2 `JSON.stringify(k)`, `JSON.stringify({ a: [k] })`', () => runPair(K_IMPL, 'K2'));
test('CRYPTO-PRIV-4: K3 the five renderings of CRYPTO-PRIV-4, whitespace removed', () => runPair(K_IMPL, 'K3'));
test('CRYPTO-PRIV-5: K5 `encode(k)` (through `unknown`)', () => runPair(K_IMPL, 'K5'));
test('CRYPTO-PRIV-2, CRYPTO-PRIV-1: K6 `structuredClone(k)`', () => runPair(K_IMPL, 'K6'));
test('CRYPTO-KEY-3: K7 `Reflect.ownKeys(kp)` as a set, `Object.isFrozen(kp)`', () => runPair(K_IMPL, 'K7'));
test('CRYPTO-KEY-4, CRYPTO-OUT-3: K8 `const s = hex(seedR1); const kp2 = keyPairFromSeed(s); s.fill(0); kp2.publicKey.fill(0);` then `sign(kp2.privateKey, hex(\'\'))` and `publicKeyOf(kp2.privateKey)`', () => runPair(K_IMPL, 'K8'));
test('CRYPTO-KEY-5, CRYPTO-OUT-1: K9 `publicKeyOf(k) !== publicKeyOf(k)`, and both equal R1\'s public key', () => runPair(K_IMPL, 'K9'));

test('CRYPTO-PRIV-4: K3 strings are the seed, h halves and clamped scalar of R1 (own computation)', () => {
  const k = ref.refKeyFromSeed(hex(R1.seed));
  const parts = [k.seed, k.h.subarray(0, 32), k.h.subarray(32, 64), ref.bigToLe(k.scalar, 32)];
  const want: string[] = [];
  for (const p of parts) {
    want.push(toHex(p.subarray(0, 8)));
    want.push(Array.from(p.subarray(0, 8)).join(','));
    want.push(Buffer.from(p).toString('base64').slice(0, 8));
  }
  assert.deepEqual(new Set(want), new Set(V.K3_STRINGS));
});

test('CRYPTO-ERR-1: CryptoError carries name, code and message', () => {
  const e = new CryptoError('SEED_LENGTH', 'some text');
  assert.ok(e instanceof Error);
  assert.ok(e instanceof CryptoError);
  assert.equal(e.name, 'CryptoError');
  assert.equal(e.code, 'SEED_LENGTH');
  assert.equal(e.message, 'some text');
  for (const code of [
    'PUBLIC_KEY_LENGTH',
    'SIGNATURE_LENGTH',
    'SEED_LENGTH',
    'PUBLIC_ID_LENGTH',
    'RANDOM_SOURCE',
    'PRIVATE_KEY_EXPORT',
    'MALFORMED_STRUCTURE',
  ] as const) {
    const x = new CryptoError(code, '');
    assert.equal(x.code, code);
    assert.equal(x.name, 'CryptoError');
  }
});
