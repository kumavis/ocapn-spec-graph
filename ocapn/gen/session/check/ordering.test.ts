// Order of messages across vats (SES-TURN-1, SES-RTE-3, SES-FL-1 to SES-FL-6):
// two, three and four vats of the unit in one process (network.ts). A sends x
// to an object on B asking for an answer, then z and, later, w on that answer.
// The answer is a chain of promises through objects of the other vats that
// ends at an object local to the chain's last vat, which records what it
// receives. A seeded scheduler picks, at each step, which queued operation is
// received or which vat runs its next turn, and when A sends w.
//
// Asserted, for two vats (the chain needs no handoff, so it follows from the
// node alone): with flush: true on every session, in every sampled
// interleaving the final object receives z before w, every op:flush is
// answered and no session aborts; with flush off, no op:flush is ever sent and
// some interleaving delivers w before z. For three and four vats the chain's
// end is a Ref of another session, which only a handoff layer can pass
// (third-party handoffs are outside the unit; network.ts has the checks' own
// layer, through the hooks): there only what follows from the node is asserted
// (no flush on sessions without flush; with flush, every op:flush answered,
// no abort), and the order observed is reported as a diagnostic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Value, ValueList } from '../index.ts';
import { Ref } from '../index.ts';
import { Rng } from './fixtures.ts';
import { Net } from './network.ts';

interface Scenario { readonly n: number; readonly hops: readonly number[] }

const meshOf = (n: number): [number, number][] => {
  const p: [number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) p.push([i, j]);
  return p;
};

type Outcome = 'ordered' | 'reordered' | 'lost';

function runOnce(net: Net, rng: Rng, run: number, sc: Scenario): Outcome {
  const received: Value[] = [];
  const hops = sc.hops;
  const last = hops.length - 1;
  const lastVat = hops[last] ?? 0;
  const final = net.node(lastVat).vat.makeObject((args: ValueList) => { received.push(args[0] ?? 'none'); return true; });
  const next: Ref[] = [];
  hops.forEach((v, k) => {
    const V = net.node(v).vat;
    const delayed = rng.chance(0.3);
    const forward = (): Value => {
      if (k === last) return final;
      const r = next[k];
      if (r === undefined) throw new Error('no next hop');
      return V.send(r, ['next'], { answer: true }) ?? false;
    };
    const handler = (): Value => {
      if (!delayed) return forward();
      const p = V.makePromise();
      const helper = V.makeObject(() => { V.resolve(p.resolver, forward()); return true; });
      V.send(helper, []);
      return p.promise;
    };
    net.node(v).objects.set(`h${run}.${k}`, V.makeObject(handler));
  });
  for (let k = 0; k < last; k++) next.push(net.fetchRef(hops[k] ?? 0, hops[k + 1] ?? 0, `h${run}.${k + 1}`));
  const b = net.fetchRef(0, hops[0] ?? 1, `h${run}.0`);
  const A = net.node(0).vat;
  const q = A.send(b, ['x'], { answer: true });
  if (q === undefined) throw new Error('no answer');
  A.send(q, ['z']);
  const pw = 0.01 + rng.next() * 0.3;
  let wSent = false;
  for (let guard = 0; guard < 100_000; guard++) {
    if (!wSent && rng.chance(pw)) { A.send(q, ['w']); wSent = true; continue; }
    if (!net.step(rng)) {
      if (wSent) break;
      A.send(q, ['w']); wSent = true;
    }
  }
  if (received.length === 2 && received[0] === 'z' && received[1] === 'w') return 'ordered';
  if (received.length === 2 && received[0] === 'w' && received[1] === 'z') return 'reordered';
  return 'lost';
}

interface Tally { ordered: number; reordered: number; lost: number; flushSent: number; aborts: number; unanswered: number; handoffs: number }

function sample(sc: Scenario, flush: boolean, runs: number, seed: number, onRun?: (o: Outcome, net: Net, run: number) => void): Tally {
  const t: Tally = { ordered: 0, reordered: 0, lost: 0, flushSent: 0, aborts: 0, unanswered: 0, handoffs: 0 };
  const rng = new Rng(seed);
  let net: Net | undefined;
  for (let run = 0; run < runs; run++) {
    // a network serves 250 runs: its sessions stay established, and each run starts quiescent
    if (net === undefined || run % 250 === 0) {
      if (net !== undefined) { t.flushSent += net.stats.flushSent; t.aborts += net.stats.aborts; t.handoffs += net.stats.handoffs; }
      net = new Net(sc.n, meshOf(sc.n), flush, sc.n > 2);
    }
    const o = runOnce(net, rng, run, sc);
    t[o]++;
    t.unanswered += net.pendingConfirms();
    onRun?.(o, net, run);
  }
  if (net !== undefined) { t.flushSent += net.stats.flushSent; t.aborts += net.stats.aborts; t.handoffs += net.stats.handoffs; }
  return t;
}

const TWO_BACK: Scenario = { n: 2, hops: [1, 0] };
const TWO_PINGPONG: Scenario = { n: 2, hops: [1, 0, 1, 0] };

test('SES-TURN-1, SES-FL-1, SES-FL-2, SES-FL-3, SES-FL-4, SES-FL-5, SES-RTE-3: two vats, flush on every session, the answer back to A: z before w in every sampled interleaving, every flush answered, no abort', () => {
  const t = sample(TWO_BACK, true, 4000, 101, (o, net, run) => {
    assert.equal(o, 'ordered', `run ${run}`);
    assert.equal(net.stats.aborts, 0, `run ${run}: an abort`);
    assert.equal(net.pendingConfirms(), 0, `run ${run}: an op:flush not answered`);
    assert.equal(net.stats.afterFlushTurn, 0, `run ${run}: a message sent to a question after its flush turn (SES-FL-4)`);
    assert.ok(net.sessionsAlive());
  });
  assert.ok(t.flushSent > 0, 'no op:flush was sent');
});

test('SES-FL-6, SES-TURN-1, SES-FL-3, SES-FL-5: two vats, flush on every session, the answer bouncing A-B-A-B: each vat Shortener and Holder of one chain; z before w, every flush answered, no abort', () => {
  const t = sample(TWO_PINGPONG, true, 4000, 102, (o, net, run) => {
    assert.equal(o, 'ordered', `run ${run}`);
    assert.equal(net.stats.aborts, 0, `run ${run}: an abort`);
    assert.equal(net.pendingConfirms(), 0, `run ${run}: an op:flush not answered`);
    assert.equal(net.stats.afterFlushTurn, 0, `run ${run}: a message sent to a question after its flush turn (SES-FL-4)`);
  });
  assert.ok(t.flushSent > 0);
});

test('SES-FL-1, SES-TURN-1: two vats without flush (the pinned draft): no op:flush is sent, and some interleaving delivers w before z, in each two-vat scenario', () => {
  for (const [sc, seed] of [[TWO_BACK, 201], [TWO_PINGPONG, 202]] as const) {
    const t = sample(sc, false, 3000, seed);
    assert.equal(t.flushSent, 0);
    assert.ok(t.reordered > 0, `no interleaving reordered for hops ${sc.hops.join(',')}`);
  }
});

const MORE: readonly [string, Scenario][] = [
  ['3 vats, on to a third vat', { n: 3, hops: [1, 2] }],
  ['3 vats, through a third vat and back to A', { n: 3, hops: [1, 2, 0] }],
  ['4 vats, through a third and a fourth vat and back to A', { n: 4, hops: [1, 2, 3, 0] }],
];

test('SES-FL-1, SES-FL-3, SES-FL-4, SES-FL-5, SES-HOOK-1, SES-HOOK-3: three and four vats with a handoff layer through the hooks: with flush every op:flush is answered and no session aborts; without flush none is sent (order: diagnostic only)', (tc) => {
  MORE.forEach(([name, sc], i) => {
    const runs = 2000;
    const on = sample(sc, true, runs, 301 + i, (_o, net, run) => {
      assert.equal(net.stats.aborts, 0, `${name}, run ${run}: an abort`);
      assert.equal(net.pendingConfirms(), 0, `${name}, run ${run}: an op:flush not answered`);
      assert.equal(net.stats.afterFlushTurn, 0, `${name}, run ${run}: a message sent to a question after its flush turn (SES-FL-4)`);
    });
    const off = sample(sc, false, runs, 401 + i);
    assert.ok(on.flushSent > 0);
    assert.equal(off.flushSent, 0);
    tc.diagnostic(`${name}: flush on ${JSON.stringify(on)}; flush off ${JSON.stringify(off)}`);
  });
});
