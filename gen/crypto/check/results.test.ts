import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  keyPairFromSeed,
  generateKeyPair,
  publicKeyOf,
  sign,
  verify,
  signValue,
  verifyValue,
  publicId,
  sessionId,
  comparePublicIds,
  generateGiftId,
  systemRandom,
} from '../index.ts';
import { record, symbol, type SyrupValue } from '../../syrup/index.ts';
import { hex, toHex, concat, Prng, assertPlainOwned, embedded } from './util.ts';
import { rRow, iRow, SV } from './vectors.ts';
import { fixed, svValues } from './fixtures.ts';

class SubU8 extends Uint8Array {}

/** Collects every returned array and every argument buffer; asserts no sharing. */
class BufferLedger {
  readonly #results = new Set<ArrayBufferLike>();
  readonly #resultObjs = new Set<Uint8Array>();
  readonly #args = new Set<ArrayBufferLike>();
  arg(...xs: Uint8Array[]): void {
    for (const x of xs) this.#args.add(x.buffer);
  }
  result(x: Uint8Array, len: number, label: string): void {
    assertPlainOwned(x, len, label);
    assert.ok(!this.#resultObjs.has(x), `${label}: new object`);
    assert.ok(!this.#results.has(x.buffer), `${label}: shares memory with an earlier result`);
    assert.ok(!this.#args.has(x.buffer), `${label}: shares memory with an argument`);
    this.#resultObjs.add(x);
    this.#results.add(x.buffer);
  }
}

test('CRYPTO-OUT-1: every returned Uint8Array is new, plain, owns its buffer and shares memory with nothing else', () => {
  const L = new BufferLedger();
  const seed = hex(rRow('R1').seed);
  const seedBuf = Buffer.from(seed);
  const seedView = embedded(seed);
  L.arg(seed, seedBuf, seedView);
  for (const s of [seed, seedBuf, seedView, seed]) {
    const kp = keyPairFromSeed(s);
    L.result(kp.publicKey, 32, 'keyPairFromSeed.publicKey');
    L.result(publicKeyOf(kp.privateKey), 32, 'publicKeyOf');
    L.result(publicKeyOf(kp.privateKey), 32, 'publicKeyOf again');
    const m = new SubU8(5);
    const mb = Buffer.from('hello');
    L.arg(m, mb);
    L.result(sign(kp.privateKey, m), 64, 'sign(subclass)');
    L.result(sign(kp.privateKey, mb), 64, 'sign(Buffer)');
    L.result(sign(kp.privateKey, mb), 64, 'sign again');
    const val = hex('0102');
    L.arg(val);
    L.result(signValue(kp.privateKey, val), 64, 'signValue(bytes)');
    L.result(signValue(kp.privateKey, [val, val]), 64, 'signValue(list)');
    L.result(publicId(kp.publicKey), 32, 'publicId');
    L.result(publicId(seedBuf), 32, 'publicId(Buffer)');
  }
  const a = hex(iRow('I1').publicId);
  const b = Buffer.from(hex(iRow('I2').publicId));
  L.arg(a, b);
  L.result(sessionId(a, b), 32, 'sessionId');
  L.result(sessionId(a, a), 32, 'sessionId equal');
  L.result(sessionId(b, a), 32, 'sessionId swapped');
  const src = fixed('07'.repeat(32));
  L.result(generateGiftId(src.fn), 32, 'generateGiftId');
  L.arg(src.returned[0]!);
  const bigBuf = new Uint8Array(64).fill(1);
  L.arg(bigBuf);
  L.result(generateGiftId(() => bigBuf.subarray(0, 32)), 32, 'generateGiftId(view)');
  L.result(generateGiftId(), 32, 'generateGiftId()');
  const ksrc = fixed(rRow('R2').seed);
  const kp2 = generateKeyPair(ksrc.fn);
  L.arg(ksrc.returned[0]!);
  L.result(kp2.publicKey, 32, 'generateKeyPair.publicKey');
  L.result(generateKeyPair().publicKey, 32, 'generateKeyPair().publicKey');
  for (const n of [0, 1, 32, 1000]) L.result(systemRandom(n), n, `systemRandom(${n})`);
});

test('CRYPTO-OUT-1: a 32-byte source result that is a whole buffer still yields a gift ID with a different buffer', () => {
  const r = new Uint8Array(32).fill(8);
  const id = generateGiftId(() => r);
  assert.notEqual(id.buffer, r.buffer);
  assert.equal(toHex(id), '08'.repeat(32));
});

test('CRYPTO-OUT-2: only the bytes inside each view count; Buffers and subclasses are accepted everywhere', () => {
  const r1 = rRow('R1');
  const r2 = rRow('R2');
  const seed = hex(r1.seed);
  const viaView = keyPairFromSeed(embedded(seed, 7, 9, 0xff));
  const viaBuf = keyPairFromSeed(Buffer.from(seed));
  const viaSub = keyPairFromSeed(new SubU8(seed));
  for (const kp of [viaView, viaBuf, viaSub]) assert.equal(toHex(kp.publicKey), r1.publicKey);
  const k2 = keyPairFromSeed(hex(r2.seed)).privateKey;
  assert.equal(toHex(sign(k2, embedded(hex(r2.message), 4, 4, 0x00))), r2.signature);
  assert.equal(toHex(sign(k2, Buffer.from(hex(r2.message)))), r2.signature);
  assert.equal(toHex(sign(k2, new SubU8(hex(r2.message)))), r2.signature);
  const pk2 = hex(r2.publicKey);
  const s2 = hex(r2.signature);
  // a 64-byte subarray of a larger buffer is a valid signature argument
  const bigSig = concat(hex('ffff'), s2, hex('eeee'));
  assert.equal(verify(pk2, hex(r2.message), bigSig.subarray(2, 66)), true);
  assert.equal(verify(new SubU8(pk2), new SubU8(hex(r2.message)), new SubU8(s2)), true);
  assert.equal(toHex(publicId(new SubU8(hex(iRow('I1').publicKey)))), iRow('I1').publicId);
  const a = new SubU8(hex(iRow('I1').publicId));
  const b = embedded(hex(iRow('I2').publicId));
  assert.equal(comparePublicIds(a, b), 1);
  const pkR1 = hex(r1.publicKey);
  assert.equal(verifyValue(new SubU8(pkR1), svValues()['SV1']!, embedded(hex(SV.SV1.signature))), true);
  // a view whose surrounding bytes differ must not change results (empty-message view)
  assert.equal(toHex(sign(keyPairFromSeed(seed).privateKey, new Uint8Array(10).subarray(5, 5))), r1.signature);
});

function snapshot(xs: readonly Uint8Array[]): string[] {
  return xs.map((x) => toHex(new Uint8Array(x.buffer, 0, x.buffer.byteLength)));
}

test('CRYPTO-OUT-3: no function mutates its arguments (whole underlying buffers compared)', () => {
  const rng = new Prng(0x5eed0401);
  for (let i = 0; i < 10; i++) {
    const seed = embedded(rng.bytes(32));
    const before = snapshot([seed]);
    const kp = keyPairFromSeed(seed);
    assert.deepEqual(snapshot([seed]), before, 'keyPairFromSeed');
    const msg = embedded(rng.bytes(rng.int(50)));
    const mb = snapshot([msg]);
    const s = sign(kp.privateKey, msg);
    assert.deepEqual(snapshot([msg]), mb, 'sign');
    const sig = embedded(s);
    const pk = embedded(kp.publicKey);
    const all = [pk, msg, sig];
    const ab = snapshot(all);
    assert.equal(verify(pk, msg, sig), true);
    assert.deepEqual(snapshot(all), ab, 'verify');
    const bytesVal = embedded(rng.bytes(10));
    const v: SyrupValue = record(symbol('r'), [bytesVal, [bytesVal]]);
    const vb = snapshot([bytesVal]);
    const vs = signValue(kp.privateKey, v);
    assert.equal(verifyValue(pk, v, embedded(vs)), true);
    assert.deepEqual(snapshot([bytesVal]), vb, 'signValue/verifyValue');
    const ida = embedded(rng.bytes(32));
    const idb = embedded(rng.bytes(32));
    const ib = snapshot([ida, idb, pk]);
    publicId(pk);
    sessionId(ida, idb);
    comparePublicIds(ida, idb);
    assert.deepEqual(snapshot([ida, idb, pk]), ib, 'ids');
    const srcArr = new Uint8Array(32).fill(i);
    generateGiftId(() => srcArr);
    generateKeyPair(() => srcArr);
    assert.deepEqual(Array.from(srcArr), new Array<number>(32).fill(i), 'RandomSource result not mutated');
  }
});

test('CRYPTO-OUT-3: mutating arguments after a call changes neither that result nor later results', () => {
  const r2 = rRow('R2');
  const seed = hex(r2.seed);
  const kp = keyPairFromSeed(seed);
  const msg = hex(r2.message);
  const s = sign(kp.privateKey, msg);
  msg.fill(0);
  seed.fill(0);
  assert.equal(toHex(s), r2.signature);
  assert.equal(toHex(sign(kp.privateKey, hex(r2.message))), r2.signature);
  const pk = hex(r2.publicKey);
  const id = publicId(pk);
  pk.fill(0);
  assert.equal(toHex(id), iRow('I2').publicId);
  assert.equal(toHex(publicId(hex(r2.publicKey))), iRow('I2').publicId);
  const a = hex(iRow('I1').publicId);
  const b = hex(iRow('I2').publicId);
  const sid = sessionId(a, b);
  a.fill(0);
  b.fill(0xff);
  assert.equal(toHex(sid), 'b27d1dbcd7c1a12807c0b5e198e746cd6c43b59a67564d744023653090cbe527');
  // mutating a result does not affect later results
  const pkr = publicKeyOf(kp.privateKey);
  pkr.fill(1);
  assert.equal(toHex(publicKeyOf(kp.privateKey)), r2.publicKey);
  kp.publicKey.fill(2);
  assert.equal(toHex(publicKeyOf(kp.privateKey)), r2.publicKey);
  assert.equal(toHex(sign(kp.privateKey, hex(r2.message))), r2.signature);
});

test('CRYPTO-DET-1: repeated calls with the same argument bytes give identical results', () => {
  const rng = new Prng(0x5eed0402);
  for (let i = 0; i < 10; i++) {
    const seed = rng.bytes(32);
    const kpA = keyPairFromSeed(seed);
    const kpB = keyPairFromSeed(seed.slice());
    assert.equal(toHex(kpA.publicKey), toHex(kpB.publicKey));
    assert.equal(toHex(publicKeyOf(kpA.privateKey)), toHex(publicKeyOf(kpB.privateKey)));
    const m = rng.bytes(rng.int(100));
    const sA = sign(kpA.privateKey, m);
    assert.equal(toHex(sA), toHex(sign(kpB.privateKey, m.slice())));
    const val: SyrupValue = [m, BigInt(i), 'x'];
    assert.equal(toHex(signValue(kpA.privateKey, val)), toHex(signValue(kpB.privateKey, [m.slice(), BigInt(i), 'x'])));
    const junk = rng.bytes(64);
    assert.equal(verify(kpA.publicKey, m, junk), verify(kpA.publicKey, m, junk.slice()));
    assert.equal(verify(kpA.publicKey, m, sA), verify(kpB.publicKey, m, sA));
    assert.equal(verifyValue(kpA.publicKey, val, junk), verifyValue(kpA.publicKey, val, junk));
    const x = rng.bytes(32);
    const y = rng.bytes(32);
    assert.equal(toHex(publicId(x)), toHex(publicId(x.slice())));
    assert.equal(toHex(sessionId(x, y)), toHex(sessionId(x.slice(), y.slice())));
    assert.equal(comparePublicIds(x, y), comparePublicIds(x.slice(), y.slice()));
  }
});
