// Kills num-7f71705a (stream.ts:8) and num-f43a15b9 (stream.ts:119): bytes of S lost, or
// shared between decoders, so a later push decodes something other than S.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unit, ascii } from './common.ts';

const { createStreamDecoder } = unit;

test('SYRUP-STREAM-1, SYRUP-STREAM-2: two decoders each decode their own S (one-byte chunks)', () => {
  const log1: unknown[] = [];
  const log2: unknown[] = [];
  const d1 = createStreamDecoder((v: unknown) => { log1.push(v); });
  const d2 = createStreamDecoder((v: unknown) => { log2.push(v); });
  d1.push(ascii('1'));
  d2.push(ascii('t'));
  d1.push(ascii('+'));
  assert.deepEqual(log1, [1n]);
  assert.deepEqual(log2, [true]);
  assert.equal(d1.pending, 0);
  const d3 = createStreamDecoder((v: unknown) => { log1.push(v); });
  d3.push(ascii('2'));
  d2.push(ascii('f'));
  d3.push(ascii('+'));
  assert.deepEqual(log1, [1n, 2n]);
  assert.deepEqual(log2, [true, false]);
});

test('SYRUP-STREAM-1, SYRUP-STREAM-9: one undelivered byte left after a large chunk is kept', () => {
  // S = 99 × `t`, then `1+`, pushed as `t`×99 + `1`, then `+`.
  const log: unknown[] = [];
  const d = createStreamDecoder((v: unknown) => { log.push(v); });
  d.push(ascii('t'.repeat(99) + '1'));
  assert.equal(log.length, 99);
  assert.equal(d.pending, 1);
  d.push(ascii('+'));
  assert.equal(log.length, 100);
  assert.equal(log[99], 1n);
  assert.equal(d.pending, 0);
});
