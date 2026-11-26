// NQ-1 scaling tests for the remote-controlled inputs of the crypto unit (contract "Resources").
// Method (syrup contract, "How checks measure time"): warm-up, minimum of >= 5 runs per size,
// n vs 8n against ratio 24, a failing comparison repeated 3 times before reporting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, sign, verify, signValue, verifyValue, publicKeyFromSyrup, signatureFromSyrup } from '../index.ts';
import { symbol } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Prng } from './ref.ts';

function timeOnce(f: () => void): number {
  const t0 = process.hrtime.bigint();
  f();
  return Number(process.hrtime.bigint() - t0);
}

function minTime(f: () => void, runs = 7): number {
  f(); // warm-up
  let best = Infinity;
  for (let i = 0; i < runs; i++) best = Math.min(best, timeOnce(f));
  return Math.max(best, 1);
}

/** Asserts time(big)/time(small) < limit, retrying a failing comparison 3 times. */
function assertScales(name: string, small: () => void, big: () => void, limit = 24): void {
  const ratios: number[] = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    const ts = minTime(small);
    const tb = minTime(big);
    const r = tb / ts;
    ratios.push(r);
    if (r < limit) return;
  }
  assert.fail(`${name}: time ratio ${ratios.map((r) => r.toFixed(1)).join(', ')} >= ${limit}`);
}

function swallow(f: () => unknown): () => void {
  return () => {
    try {
      f();
    } catch {
      // the malformed cases throw MALFORMED_STRUCTURE; only the time matters here
    }
  };
}

const rng = new Prng(40);
const kp = keyPairFromSeed(rng.bytes(32));

test('NQ-1, CRYPTO-SIGN-1, CRYPTO-VER-1: sign and verify scale linearly in the message length', () => {
  const n = 1 << 16;
  const mSmall = rng.bytes(n);
  const mBig = rng.bytes(8 * n);
  const sSmall = sign(kp.privateKey, mSmall);
  const sBig = sign(kp.privateKey, mBig);
  assertScales('sign', () => sign(kp.privateKey, mSmall), () => sign(kp.privateKey, mBig));
  assertScales('verify', () => verify(kp.publicKey, mSmall, sSmall), () => verify(kp.publicKey, mBig, sBig));
  assertScales('verify (bad sig)', () => verify(kp.publicKey, mSmall, sBig), () => verify(kp.publicKey, mBig, sSmall));
});

function bigValue(n: number): SyrupValue {
  const items: SyrupValue[] = [];
  for (let i = 0; i < n; i++) items.push(i % 2 === 0 ? 'item' + String(i) : BigInt(i));
  return [symbol('x'), items, { kind: 'struct', entries: items.slice(0, n >> 3).map((v, i) => [String(n - i), v] as const) }];
}

test('NQ-1, CRYPTO-SIGN-3, CRYPTO-VER-4: signValue and verifyValue scale with the encoded size', () => {
  const n = 4000;
  const vSmall = bigValue(n);
  const vBig = bigValue(8 * n);
  const sSmall = signValue(kp.privateKey, vSmall);
  const sBig = signValue(kp.privateKey, vBig);
  assertScales('signValue', () => signValue(kp.privateKey, vSmall), () => signValue(kp.privateKey, vBig));
  assertScales('verifyValue', () => verifyValue(kp.publicKey, vSmall, sSmall), () => verifyValue(kp.publicKey, vBig, sBig));
});

function pkShapes(n: number): SyrupValue[] {
  const filler: SyrupValue[] = new Array<SyrupValue>(n).fill(0n);
  const q = rng.bytes(32);
  const C: SyrupValue = [symbol('curve'), symbol('Ed25519')];
  const F: SyrupValue = [symbol('flags'), symbol('eddsa')];
  return [
    filler, // top-level list of length n
    [symbol('public-key'), filler],
    [symbol('public-key'), [symbol('ecc'), C, F, filler]],
    [symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), new Uint8Array(n)]]],
    [symbol('public-key'), [symbol('ecc'), filler, F, [symbol('q'), q]]],
    [symbol('public-key'), [symbol('ecc'), C, F, [symbol('q'), q]], ...filler],
    new Uint8Array(n),
  ];
}

function sigShapes(n: number): SyrupValue[] {
  const filler: SyrupValue[] = new Array<SyrupValue>(n).fill(0n);
  const r = rng.bytes(32);
  return [
    filler,
    [symbol('sig-val'), filler],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], filler]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), new Uint8Array(n)], [symbol('s'), r]]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), new Uint8Array(n)]]],
    [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), r]], ...filler],
    new Uint8Array(n),
  ];
}

function batch(fn: (v: SyrupValue) => unknown, v: SyrupValue, times: number): () => void {
  const one = swallow(() => fn(v));
  return () => {
    for (let i = 0; i < times; i++) one();
  };
}

test('NQ-1, CRYPTO-WIRE-2, CRYPTO-WIRE-4: …FromSyrup scale per NQ-1 (n vs 8n) on oversized malformed shapes', () => {
  const n = 20000;
  const small = pkShapes(n);
  const big = pkShapes(8 * n);
  small.forEach((v, i) => assertScales(`publicKeyFromSyrup shape ${i}`, batch(publicKeyFromSyrup, v, 200), batch(publicKeyFromSyrup, big[i] ?? 0n, 200)));
  const ss = sigShapes(n);
  const sb = sigShapes(8 * n);
  ss.forEach((v, i) => assertScales(`signatureFromSyrup shape ${i}`, batch(signatureFromSyrup, v, 200), batch(signatureFromSyrup, sb[i] ?? 0n, 200)));
});

test('NQ-1, CRYPTO-WIRE-2, CRYPTO-WIRE-4: …FromSyrup cost O(1) whatever the size of value (64 elements vs 2^20)', () => {
  // The contract's Resources bullet: they look only at the fixed structure, lengths first.
  const small = pkShapes(64);
  const big = pkShapes(1 << 20);
  small.forEach((v, i) => assertScales(`publicKeyFromSyrup O(1) shape ${i}`, batch(publicKeyFromSyrup, v, 300), batch(publicKeyFromSyrup, big[i] ?? 0n, 300)));
  const ss = sigShapes(64);
  const sb = sigShapes(1 << 20);
  ss.forEach((v, i) => assertScales(`signatureFromSyrup O(1) shape ${i}`, batch(signatureFromSyrup, v, 300), batch(signatureFromSyrup, sb[i] ?? 0n, 300)));
});
