// NQ-1 scaling checks (spec/constraints/non-quadratic.md): run at n and 8n,
// assert the time ratio is below 24. Robust: warm-up, minimum of several runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyPairFromSeed, sign, verify, signValue, verifyValue } from '../index.ts';
import { struct, type SyrupValue } from '../../syrup/index.ts';
import { hex, Prng } from './util.ts';
import { rRow } from './vectors.ts';

function minTime(fn: () => void, runs = 5): number {
  fn(); // warm-up
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    fn();
    const dt = performance.now() - t0;
    if (dt < best) best = dt;
  }
  return Math.max(best, 0.05);
}

function ratio<T>(make: (n: number) => T, run: (x: T) => void, n: number): number {
  const small = make(n);
  const large = make(8 * n);
  // interleave warm-up of both sizes
  run(small);
  run(large);
  const ts = minTime(() => run(small));
  const tl = minTime(() => run(large));
  return tl / ts;
}

const kp = keyPairFromSeed(hex(rRow('R1').seed));
const rng = new Prng(0x5eed0501);

test('NQ-1: sign is O(n) in the message length (n = 128 KiB vs 1 MiB)', () => {
  const r = ratio(
    (n) => rng.bytes(n),
    (m) => {
      sign(kp.privateKey, m);
    },
    128 * 1024,
  );
  assert.ok(r < 24, `ratio ${r}`);
});

test('NQ-1: verify is O(n) in the message length, for valid and invalid signatures (n = 128 KiB vs 1 MiB)', () => {
  const r = ratio(
    (n) => {
      const m = rng.bytes(n);
      return { m, s: sign(kp.privateKey, m) };
    },
    ({ m, s }) => {
      assert.equal(verify(kp.publicKey, m, s), true);
    },
    128 * 1024,
  );
  assert.ok(r < 24, `ratio ${r}`);
  const bad = new Uint8Array(64);
  const r2 = ratio(
    (n) => rng.bytes(n),
    (m) => {
      verify(kp.publicKey, m, bad);
    },
    128 * 1024,
  );
  assert.ok(r2 < 24, `ratio (invalid) ${r2}`);
});

function listValue(n: number): SyrupValue {
  const out: SyrupValue[] = [];
  for (let i = 0; i < n; i++) out.push(BigInt(i), 'abc');
  return out;
}

function structValue(n: number): SyrupValue {
  const entries: (readonly [SyrupValue, SyrupValue])[] = [];
  for (let i = 0; i < n; i++) entries.push([`key-${(n - i) * 7919 % 1000003}-${i}`, BigInt(i)]);
  return struct(entries);
}

test('NQ-1: signValue and verifyValue scale with the encoded size (lists and structs, n vs 8n elements)', () => {
  for (const make of [listValue, structValue]) {
    const r = ratio(
      make,
      (v) => {
        signValue(kp.privateKey, v);
      },
      2000,
    );
    assert.ok(r < 24, `signValue ${make.name} ratio ${r}`);
    const r2 = ratio(
      (n) => {
        const v = make(n);
        return { v, s: signValue(kp.privateKey, v) };
      },
      ({ v, s }) => {
        assert.equal(verifyValue(kp.publicKey, v, s), true);
      },
      2000,
    );
    assert.ok(r2 < 24, `verifyValue ${make.name} ratio ${r2}`);
  }
});

test('NQ-1: signValue on a byte string value is linear (n = 64 KiB vs 512 KiB)', () => {
  const r = ratio(
    (n) => rng.bytes(n),
    (v) => {
      signValue(kp.privateKey, v);
    },
    64 * 1024,
  );
  assert.ok(r < 24, `ratio ${r}`);
});
