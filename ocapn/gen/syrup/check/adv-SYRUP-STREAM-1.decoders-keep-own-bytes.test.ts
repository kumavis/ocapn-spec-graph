// SYRUP-STREAM-1: each decoder's input S is the concatenation of the chunks accepted by that
// decoder, and no byte of S is lost: pushes to other decoders in between do not affect it
// (SYRUP-STREAM-2), and a single undelivered byte left at the end of a large chunk stays in S
// whatever the chunking (SYRUP-STREAM-9).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamDecoder } from '../index.ts';
import { ascii } from './adv-common.ts';

test('SYRUP-STREAM-1, SYRUP-STREAM-2: two decoders each decode their own S (one-byte chunks)', () => {
  const log1: unknown[] = [];
  const log2: unknown[] = [];
  // d1 and d3 both log into log1; one callback, made before assert.deepEqual narrows log1's type.
  const into1 = (v: unknown): void => { log1.push(v); };
  const d1 = createStreamDecoder(into1);
  const d2 = createStreamDecoder((v: unknown) => { log2.push(v); });
  d1.push(ascii('1'));
  d2.push(ascii('t'));
  d1.push(ascii('+'));
  assert.deepEqual(log1, [1n]);
  assert.deepEqual(log2, [true]);
  assert.equal(d1.pending, 0);
  const d3 = createStreamDecoder(into1);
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
