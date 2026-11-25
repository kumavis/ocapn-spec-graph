// SYRUP-STREAM-6: "The decoder's buffered memory is O(pending)".
// A failed decoder keeps pending unchanged (SYRUP-STREAM-5), here 0, yet retains a
// buffer proportional to the failing chunk for as long as the decoder lives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { createStreamDecoder, SyrupError } from '/home/user/empty/gen/syrup/index.ts';

setFlagsFromString('--expose-gc');
const gc: () => void = runInNewContext('gc');
const fullGc = () => { for (let i = 0; i < 4; i++) gc(); };

function feed(n: number, faultAtEnd: boolean) {
  const d = createStreamDecoder();
  const chunk = new Uint8Array(n).fill(0x74); // n complete `t` values
  if (faultAtEnd) chunk[n - 1] = 0x78;        // ... except an `x` at the very end
  try { d.push(chunk); } catch (e) { assert.ok(e instanceof SyrupError); }
  return d;
}

test('SYRUP-STREAM-6: a failed decoder with pending 0 does not retain memory proportional to the failing chunk', () => {
  const N = 32 * 1024 * 1024;
  fullGc();
  const base = process.memoryUsage().arrayBuffers;
  const d = feed(N, true);
  fullGc();
  const retained = process.memoryUsage().arrayBuffers - base;
  assert.equal(d.pending, 0);
  assert.ok(retained < N / 8, `pending is 0 but ${(retained / 2 ** 20).toFixed(1)} MiB of ArrayBuffer memory is retained by the decoder`);
  void d;
});

test('control: the same chunk without the fault leaves the decoder small', () => {
  const N = 32 * 1024 * 1024;
  fullGc();
  const base = process.memoryUsage().arrayBuffers;
  const d = feed(N, false);
  fullGc();
  const retained = process.memoryUsage().arrayBuffers - base;
  assert.equal(d.pending, 0);
  assert.ok(retained < N / 8, `${(retained / 2 ** 20).toFixed(1)} MiB retained`);
  void d;
});
