// Order across vats. Two, three and four vats of the unit in one process,
// a FIFO queue per ordered pair of vats, each vat running its turns first in,
// first out, and a seeded scheduler choosing what is received or run next.
// The sender A sends x to B asking for an answer, then z, and later w, on that
// answer; the answer is a chain of promises through the other vats that ends
// at a local object of the chain's last vat (see multivat.ts).
//
// With `flush: true` on every session, the shortening rules (SES-FL-2: a
// message follows End while a flush is outstanding; SES-FL-4: after the flush
// turn the Holder sends nothing more toward the flushed promise and its
// messages wait at f in the order routed; SES-FL-5: the response passes the
// end of the Shortener's chain only after the Holder's earlier messages have
// arrived on the same FIFO queue; SES-FL-6: the same when the vat is both
// Shortener and Holder) and the routing order (SES-RTE-3) keep z ahead of w at
// the final object; every op:flush received is answered (SES-FL-3) and no
// operation is faulty, so no session aborts. With `flush` off, SES-NOT-1
// notifies the listener at once and SES-FL-1 sends no op:flush, so an
// interleaving in which z is still on its way to B when B resolves the answer
// delivers w first: the pinned draft's behaviour.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import type { EngineG } from './api.ts';
import { runInterleaving, SCENARIOS } from './multivat.ts';
import type { Scenario } from './multivat.ts';

const UNIT: EngineG<Unit.Ref, Unit.Session> = Unit;
const RUNS = 2000;

function sc(name: string): Scenario {
  const s = SCENARIOS.find((x) => x.name === name);
  if (!s) throw new Error(name);
  return s;
}

function withFlush(s: Scenario): { flushes: number } {
  let flushes = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = runInterleaving(UNIT, s, true, seed);
    const where = `${s.name}, flush on, seed ${seed}`;
    assert.ok(r.quiescent, `${where}: the run did not finish`);
    assert.deepStrictEqual(r.aborts, [], `${where}: a session ended`);
    assert.ok(r.allEstablished, `${where}: a session is not established`);
    assert.equal(r.flushesUnanswered, 0, `${where}: an op:flush was not answered`);
    assert.deepStrictEqual(r.received, ['z', 'w'], `${where}: the final object received ${r.received.join(',')}`);
    flushes += r.flushesSent;
  }
  return { flushes };
}

function withoutFlush(s: Scenario): number {
  for (let seed = 1; seed <= RUNS; seed++) {
    const r = runInterleaving(UNIT, s, false, seed);
    assert.equal(r.flushesSent, 0, `${s.name}, flush off, seed ${seed}: op:flush sent on a session opened without flush`);
    if (r.received.indexOf('w') >= 0 && r.received.indexOf('w') < r.received.indexOf('z')) return seed;
  }
  return 0;
}

test('SES-FL-2, SES-FL-4, SES-FL-5, SES-RTE-3, SES-FL-3: two vats (B, back to A): with flush on every session, z reaches the final object before w in every sampled interleaving, every flush is answered, no session aborts', () => {
  const { flushes } = withFlush(sc('two vats: B, back to A'));
  assert.ok(flushes >= RUNS, 'the Shortener flushed in every run');
});

test('SES-FL-2, SES-FL-4, SES-FL-5, SES-RTE-3, SES-FL-3, SES-HOOK-1, SES-HOOK-2: three vats (B, on to C): with flush on every session, z reaches the final object before w in every sampled interleaving, every flush is answered, no session aborts', () => {
  const { flushes } = withFlush(sc('three vats: B, on to C'));
  assert.ok(flushes >= RUNS, 'the Shortener flushed in every run');
});

test('SES-FL-2, SES-FL-4, SES-FL-5, SES-FL-6, SES-RTE-3, SES-FL-3: three vats (B, C, back to A): with flush on every session, z reaches the final object before w in every sampled interleaving, every flush is answered, no session aborts', () => {
  const { flushes } = withFlush(sc('three vats: B, C, back to A'));
  assert.ok(flushes > RUNS, 'more than one flush per run on average');
});

test('SES-FL-2, SES-FL-4, SES-FL-5, SES-FL-6, SES-RTE-3, SES-FL-3: four vats (B, C, D, back to A): with flush on every session, z reaches the final object before w in every sampled interleaving, every flush is answered, no session aborts', () => {
  const { flushes } = withFlush(sc('four vats: B, C, D, back to A'));
  assert.ok(flushes > RUNS, 'more than one flush per run on average');
});

test('SES-NOT-1, SES-FL-1: with flush off, some sampled interleaving of each scenario delivers w before z (the pinned draft; the ordering checks above can fail)', () => {
  for (const s of SCENARIOS) {
    const seed = withoutFlush(s);
    assert.ok(seed > 0, `${s.name}: no interleaving among ${RUNS} lost the order with flush off`);
  }
});
