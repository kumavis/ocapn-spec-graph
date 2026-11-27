// Wire-structure functions against the reference (ref.ts), plus round trips and mutation fuzz.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  publicKeyToSyrup,
  publicKeyFromSyrup,
  signatureToSyrup,
  signatureFromSyrup,
  CryptoError,
} from '../index.ts';
import { encode, decode, symbol, struct, record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import * as ref from './ref.ts';
import { Prng } from './ref.ts';
import { toHex, assertPlainOwned, assertNoSharing, throwsCrypto, bufferOf, viewOf } from './helpers.ts';

/** Expected shape, compared with strict === on symbols and fresh-frozen checks on every list. */
function assertPkStructure(v: SyrupValue, pk: Uint8Array): void {
  const s = Symbol.for;
  assert.ok(Array.isArray(v) && Object.isFrozen(v));
  assert.equal(v.length, 2);
  assert.equal(v[0], s('public-key'));
  const e = v[1];
  assert.ok(Array.isArray(e) && Object.isFrozen(e));
  assert.equal(e.length, 4);
  assert.equal(e[0], s('ecc'));
  const c = e[1];
  const f = e[2];
  const q = e[3];
  assert.ok(Array.isArray(c) && Object.isFrozen(c) && c.length === 2 && c[0] === s('curve') && c[1] === s('Ed25519'));
  assert.ok(Array.isArray(f) && Object.isFrozen(f) && f.length === 2 && f[0] === s('flags') && f[1] === s('eddsa'));
  assert.ok(Array.isArray(q) && Object.isFrozen(q) && q.length === 2 && q[0] === s('q'));
  assertPlainOwned(q[1], 32);
  assert.equal(toHex(q[1]), toHex(pk));
}

function assertSigStructure(v: SyrupValue, sig: Uint8Array): void {
  const s = Symbol.for;
  assert.ok(Array.isArray(v) && Object.isFrozen(v));
  assert.equal(v.length, 2);
  assert.equal(v[0], s('sig-val'));
  const e = v[1];
  assert.ok(Array.isArray(e) && Object.isFrozen(e));
  assert.equal(e.length, 3);
  assert.equal(e[0], s('eddsa'));
  const r = e[1];
  const ss = e[2];
  assert.ok(Array.isArray(r) && Object.isFrozen(r) && r.length === 2 && r[0] === s('r'));
  assert.ok(Array.isArray(ss) && Object.isFrozen(ss) && ss.length === 2 && ss[0] === s('s'));
  assertPlainOwned(r[1], 32);
  assertPlainOwned(ss[1], 32);
  assert.equal(toHex(r[1]), toHex(sig.subarray(0, 32)));
  assert.equal(toHex(ss[1]), toHex(sig.subarray(32, 64)));
}

/** All lists and byte arrays reachable in v. */
function collect(v: SyrupValue, lists: unknown[], bytes: Uint8Array[]): void {
  if (v instanceof Uint8Array) bytes.push(v);
  else if (Array.isArray(v)) {
    lists.push(v);
    for (const x of v) collect(x, lists, bytes);
  }
}

test('CRYPTO-WIRE-1, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3: publicKeyToSyrup structure, freshness and encoding for random keys and views', () => {
  const rng = new Prng(20);
  for (let i = 0; i < 60; i++) {
    const pk = rng.bytes(32);
    const arg = i % 3 === 0 ? Uint8Array.from(pk) : i % 3 === 1 ? bufferOf(pk) : viewOf(pk);
    const before = toHex(arg);
    const v1 = publicKeyToSyrup(arg);
    const v2 = publicKeyToSyrup(arg);
    assert.equal(toHex(arg), before, 'argument not mutated');
    assertPkStructure(v1, pk);
    assertPkStructure(v2, pk);
    assert.equal(toHex(encode(v1)), toHex(ref.refPublicKeySyrupBytes(pk)));
    // every list and byte array is new
    const l1: unknown[] = [], b1: Uint8Array[] = [], l2: unknown[] = [], b2: Uint8Array[] = [];
    collect(v1, l1, b1);
    collect(v2, l2, b2);
    assert.equal(l1.length, 5);
    for (const x of l1) assert.ok(!l2.includes(x), 'lists are new on each call');
    assertNoSharing([...b1, ...b2], [arg]);
    // mutating the argument afterwards changes nothing
    arg.fill(0);
    assertPkStructure(v1, pk);
  }
});

test('CRYPTO-WIRE-3, CRYPTO-OUT-1, CRYPTO-OUT-2, CRYPTO-OUT-3: signatureToSyrup structure, freshness and encoding for random signatures and views', () => {
  const rng = new Prng(21);
  for (let i = 0; i < 60; i++) {
    const sig = rng.bytes(64);
    const arg = i % 3 === 0 ? Uint8Array.from(sig) : i % 3 === 1 ? bufferOf(sig) : viewOf(sig);
    const before = toHex(arg);
    const v1 = signatureToSyrup(arg);
    const v2 = signatureToSyrup(arg);
    assert.equal(toHex(arg), before);
    assertSigStructure(v1, sig);
    assertSigStructure(v2, sig);
    assert.equal(toHex(encode(v1)), toHex(ref.refSignatureSyrupBytes(sig)));
    const l1: unknown[] = [], b1: Uint8Array[] = [], l2: unknown[] = [], b2: Uint8Array[] = [];
    collect(v1, l1, b1);
    collect(v2, l2, b2);
    assert.equal(l1.length, 4);
    for (const x of l1) assert.ok(!l2.includes(x));
    assertNoSharing([...b1, ...b2], [arg]);
    arg.fill(0);
    assertSigStructure(v1, sig);
  }
});

test('CRYPTO-WIRE-5: round trips, direct and through encode/decode, for random keys and signatures', () => {
  const rng = new Prng(22);
  for (let i = 0; i < 100; i++) {
    const pk = rng.bytes(32);
    const sig = rng.bytes(64);
    assert.equal(toHex(publicKeyFromSyrup(publicKeyToSyrup(pk))), toHex(pk));
    assert.equal(toHex(signatureFromSyrup(signatureToSyrup(sig))), toHex(sig));
    assert.equal(toHex(publicKeyFromSyrup(decode(encode(publicKeyToSyrup(pk))))), toHex(pk));
    assert.equal(toHex(signatureFromSyrup(decode(encode(signatureToSyrup(sig))))), toHex(sig));
  }
});

test('CRYPTO-WIRE-2, CRYPTO-WIRE-4, CRYPTO-OUT-1, CRYPTO-OUT-2: …FromSyrup accept unfrozen lists, Buffers and views, and return fresh copies', () => {
  const rng = new Prng(23);
  for (let i = 0; i < 30; i++) {
    const pk = rng.bytes(32);
    const qs = [Uint8Array.from(pk), bufferOf(pk), viewOf(pk)];
    for (const q of qs) {
      const v: SyrupValue = [
        symbol('public-key'),
        [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), q]],
      ];
      const out = publicKeyFromSyrup(v);
      const out2 = publicKeyFromSyrup(Object.freeze(v));
      assertPlainOwned(out, 32);
      assertNoSharing([out, out2], [q]);
      assert.equal(toHex(out), toHex(pk));
      const keep = toHex(out);
      q.fill(1);
      assert.equal(toHex(out), keep);
    }
    const sig = rng.bytes(64);
    for (const [r, s] of [
      [sig.subarray(0, 32), sig.subarray(32)],
      [bufferOf(sig.subarray(0, 32)), viewOf(sig.subarray(32))],
    ] as const) {
      const v: SyrupValue = [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), r], [symbol('s'), s]]];
      const out = signatureFromSyrup(v);
      assertPlainOwned(out, 64);
      assertNoSharing([out], [r, s, sig]);
      assert.equal(toHex(out), toHex(sig));
    }
  }
});

// ------------------------------------------------------------------ mutation fuzz against the reference

const NEAR_SYMBOLS = [
  'public-key', 'public_key', 'Public-key', 'public-key ', 'ecc', 'curve', 'Ed25519', 'ed25519', 'flags', 'eddsa',
  'q', 'Q', 'sig-val', 'sigval', 'r', 's', 'R', 'S', 'ed25519-sha512', '',
];

function randomReplacement(rng: Prng): SyrupValue {
  switch (rng.int(12)) {
    case 0:
      return symbol(rng.pick(NEAR_SYMBOLS));
    case 1:
      return Symbol(rng.pick(NEAR_SYMBOLS)); // not registered
    case 2:
      return rng.pick(NEAR_SYMBOLS); // a string
    case 3:
      return rng.bytes(30 + rng.int(5)); // 30..34
    case 4:
      return Buffer.from(rng.bytes(32));
    case 5:
      return [];
    case 6:
      return [symbol(rng.pick(NEAR_SYMBOLS))];
    case 7:
      return struct([[symbol('q'), rng.bytes(32)]]);
    case 8:
      return record(symbol(rng.pick(NEAR_SYMBOLS)), [rng.bytes(32)]);
    case 9:
      return BigInt(rng.int(100));
    case 10:
      return rng.int(2) === 0;
    default:
      return 32;
  }
}

/** Applies one random structural mutation somewhere in the tree (functional update). */
function mutate(v: SyrupValue, rng: Prng, depth = 0): SyrupValue {
  if (!Array.isArray(v) || (depth > 0 && rng.int(3) === 0)) {
    // replace this node
    if (Array.isArray(v) && rng.int(3) === 0) return record(symbol('x'), v);
    return randomReplacement(rng);
  }
  const arr: SyrupValue[] = [...v];
  const op = rng.int(7);
  if (op === 0 && arr.length > 0) arr.splice(rng.int(arr.length), 1); // delete
  else if (op === 1) arr.splice(rng.int(arr.length + 1), 0, randomReplacement(rng)); // insert
  else if (op === 2 && arr.length > 0) arr.push(arr[rng.int(arr.length)] ?? 0n); // duplicate
  else if (op === 3 && arr.length > 1) {
    const i = rng.int(arr.length);
    const j = rng.int(arr.length);
    const t = arr[i];
    const u = arr[j];
    if (t !== undefined && u !== undefined) {
      arr[i] = u;
      arr[j] = t;
    }
  } else if (arr.length > 0) {
    const i = rng.int(arr.length);
    const child = arr[i];
    if (child !== undefined) arr[i] = mutate(child, rng, depth + 1);
  }
  return rng.int(2) === 0 ? Object.freeze(arr) : arr;
}

function fuzz(
  name: string,
  seed: number,
  make: (rng: Prng) => SyrupValue,
  impl: (v: SyrupValue) => Uint8Array,
  oracle: (v: unknown) => Uint8Array | null,
): void {
  const rng = new Prng(seed);
  let malformed = 0;
  let ok = 0;
  for (let i = 0; i < 3000; i++) {
    let v = make(rng);
    const nMut = 1 + rng.int(3);
    for (let j = 0; j < nMut; j++) v = mutate(v, rng);
    const want = oracle(v);
    if (want === null) {
      malformed++;
      throwsCrypto(() => impl(v), 'MALFORMED_STRUCTURE', `${name} case ${i}`);
    } else {
      ok++;
      let got: Uint8Array;
      try {
        got = impl(v);
      } catch (e) {
        assert.fail(`${name} case ${i}: threw ${e instanceof CryptoError ? e.code : String(e)} for a well-formed structure`);
      }
      assertPlainOwned(got, want.length);
      assert.equal(toHex(got), toHex(want));
    }
  }
  assert.ok(malformed > 1000 && ok > 0, `${name}: ${malformed} malformed, ${ok} well-formed`);
}

test('CRYPTO-WIRE-2: publicKeyFromSyrup mutation fuzz agrees with the reference; only MALFORMED_STRUCTURE is thrown', () => {
  fuzz(
    'pk',
    24,
    (rng) => [
      symbol('public-key'),
      [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]],
    ],
    publicKeyFromSyrup,
    ref.refPublicKeyFromSyrup,
  );
});

test('CRYPTO-WIRE-4: signatureFromSyrup mutation fuzz agrees with the reference; only MALFORMED_STRUCTURE is thrown', () => {
  fuzz(
    'sig',
    25,
    (rng) => [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(32)], [symbol('s'), rng.bytes(32)]]],
    signatureFromSyrup,
    ref.refSignatureFromSyrup,
  );
});

test('CRYPTO-WIRE-2, CRYPTO-WIRE-4: each single position of the exact structure, replaced, is MALFORMED_STRUCTURE', () => {
  const rng = new Prng(26);
  const pkLeaves: ((x: SyrupValue) => SyrupValue)[] = [
    (x) => [x, [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), x],
    (x) => [symbol('public-key'), [x, [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), x, [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [x, symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), x], [symbol('flags'), symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], x, [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [x, symbol('eddsa')], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), x], [symbol('q'), rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], x]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [x, rng.bytes(32)]]],
    (x) => [symbol('public-key'), [symbol('ecc'), [symbol('curve'), symbol('Ed25519')], [symbol('flags'), symbol('eddsa')], [symbol('q'), x]]],
  ];
  const bad: SyrupValue[] = [
    symbol('zz'), Symbol('q'), 'q', 'public-key', new Uint8Array(31), new Uint8Array(33), [], 0n, true, 1.5,
    struct([]), record(symbol('q'), []), 16,
  ];
  for (const leaf of pkLeaves) {
    for (const x of bad) {
      const v = leaf(x);
      if (ref.refPublicKeyFromSyrup(v) !== null) continue; // e.g. a correct replacement
      throwsCrypto(() => publicKeyFromSyrup(v), 'MALFORMED_STRUCTURE');
    }
  }
  const sigLeaves: ((x: SyrupValue) => SyrupValue)[] = [
    (x) => [x, [symbol('eddsa'), [symbol('r'), rng.bytes(32)], [symbol('s'), rng.bytes(32)]]],
    (x) => [symbol('sig-val'), x],
    (x) => [symbol('sig-val'), [x, [symbol('r'), rng.bytes(32)], [symbol('s'), rng.bytes(32)]]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), x, [symbol('s'), rng.bytes(32)]]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), [x, rng.bytes(32)], [symbol('s'), rng.bytes(32)]]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), x], [symbol('s'), rng.bytes(32)]]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(32)], x]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(32)], [x, rng.bytes(32)]]],
    (x) => [symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(32)], [symbol('s'), x]]],
  ];
  for (const leaf of sigLeaves) {
    for (const x of bad) {
      const v = leaf(x);
      if (ref.refSignatureFromSyrup(v) !== null) continue;
      throwsCrypto(() => signatureFromSyrup(v), 'MALFORMED_STRUCTURE');
    }
  }
  // a 64-byte r or s, and r/s given as one 64-byte array, are malformed
  throwsCrypto(() => signatureFromSyrup([symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(64)], [symbol('s'), rng.bytes(32)]]]), 'MALFORMED_STRUCTURE');
  throwsCrypto(() => signatureFromSyrup([symbol('sig-val'), [symbol('eddsa'), [symbol('r'), rng.bytes(32)], [symbol('s'), rng.bytes(0)]]]), 'MALFORMED_STRUCTURE');
});

