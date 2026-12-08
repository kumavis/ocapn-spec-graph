// Adversary tests (hole session-0027, mutation round 2026-12-08, from containers.test.ts),
// kept apart from the blind checks until the node's next revision promotes them:
// structs and records keep their entries when written (SES-VAL-3) and received
// (SES-VAL-2), and received ones are handed out deeply frozen (Contract Values).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SyrupStruct, SyrupRecord } from '../../syrup/index.ts';
import { E, deliver, sym } from './fixtures.ts';
import { world, deeplyFrozen, START_P, get } from './adv-helpers.ts';

const st2 = (): SyrupStruct => ({ kind: 'struct', entries: [['a', 1n], ['b', [2n]], ['c', sym('z')]] });
const rec = (): SyrupRecord => ({ kind: 'record', label: sym('lbl'), fields: ['f', ['g']] });

test('SES-VAL-3: a struct of three entries and a record the application sends are written with the same entries and fields', () => {
  const w = world();
  const S = w.open('S');
  S.receive(START_P);
  w.take();
  w.V.send(S.bootstrap(), [st2(), rec()]);
  const out = w.take();
  assert.equal(out.length, 1);
  assert.deepEqual(get(get(out[0], 'S'), 'args'), [st2(), rec()]);
});

test('SES-VAL-2, SES-OBJ-1: a struct of three entries and a record received in args reach the handler with the same entries, deeply frozen', () => {
  let got: unknown;
  const w = world();
  const S = w.open('S', { bootstrapMethods: (a) => { got = a; return true; } });
  S.receive(START_P);
  S.receive(deliver(E(0), [st2(), rec()], false, false));
  w.run();
  assert.deepEqual(got, [st2(), rec()]);
  assert.ok(deeplyFrozen(got), 'the handler\'s arguments are not deeply frozen');
});
