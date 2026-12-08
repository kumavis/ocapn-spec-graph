// Runs one PEER-ORD-1 family over many seeds, k from 2 to 4, with and without `answer: true`.
import assert from 'node:assert/strict';
import { createPeer } from '../index.ts';
import { orderRun } from './order.ts';
import type { Family } from './order.ts';

export function sweepFamily(family: Family, runs: number, seed0: number): void {
  const bad: string[] = [];
  for (let i = 0; i < runs && bad.length < 5; i++) {
    const seed = seed0 + i;
    const k = 2 + (i % 3);
    const answer = Math.floor(i / 3) % 2 === 0;
    const o = orderRun(createPeer, family, seed, k, answer, true);
    if (o.problems.length > 0) bad.push(`seed ${seed} k ${k} answer ${answer}: ${o.problems.join('; ')}`);
  }
  assert.deepStrictEqual(bad, []);
}
