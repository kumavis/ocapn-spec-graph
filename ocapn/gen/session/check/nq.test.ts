// Resource checks: the NQ-1 scaling tests the node asks for (SES-NQ-1, SES-NQ-3)
// and stack safety (SES-NQ-2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../index.ts';
import type { Op } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { world, throwsCode, nest, brokenReason, fulfilledValue } from './world.ts';
import { sym, bytes, err, IO, tE, tA, deliver, gcE } from './scenario.ts';

const fetchOp = (name: string, answerPos: number): Op => deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, false);

/** CPU time in ms of `work`, prepared (untimed) by `prepare`. */
function cpu(prepare: () => () => void): number {
  const work = prepare();
  const t0 = process.cpuUsage();
  work();
  const d = process.cpuUsage(t0);
  return (d.user + d.system) / 1000;
}

/** The NQ-1 recipe: warm-up, minimum of 5 runs per size, n against 8n, ratio below 24, a failing
 *  comparison repeated 3 times; any single run over the budget fails at once. */
function scaling(name: string, n: number, scenario: (n: number) => () => void, budgetMs = 4000): void {
  const measure = (size: number): number => {
    let best = Infinity;
    for (let i = 0; i < 5; i++) {
      const t = cpu(() => scenario(size));
      assert.ok(t < budgetMs, `${name}: one run at size ${String(size)} took ${t.toFixed(0)} ms of CPU`);
      best = Math.min(best, t);
    }
    return Math.max(best, 0.05);
  };
  cpu(() => scenario(n));
  let ratio = Infinity;
  for (let attempt = 0; attempt < 3 && !(ratio < 24); attempt++) ratio = measure(8 * n) / measure(n);
  assert.ok(ratio < 24, `${name}: time ratio for 8n against n is ${ratio.toFixed(1)}`);
}

/** n messages pipelined on one pending answer, then resolved. */
function pipelined(n: number): () => void {
  const w = world();
  const p = w.V.makePromise();
  let calls = 0;
  const o = w.V.makeObject(() => { calls++; return true; });
  w.fix.set('gate', p.promise);
  return () => {
    w.S.receive(fetchOp('gate', 0));
    w.run();
    for (let i = 0; i < n; i++) w.S.receive(deliver(tA(0), [BigInt(i)], false, false));
    w.V.resolve(p.resolver, o);
    w.run();
    assert.equal(calls, n);
  };
}

/** A chain of n answers, each fulfilled with the previous one by a handler returning its argument,
 *  then n sends on its last link. */
function chain(n: number): () => void {
  const w = world();
  let calls = 0;
  const sink = w.V.makeObject(() => { calls++; return true; });
  w.fix.set('sink', sink);
  w.fix.set('id', w.V.makeObject((args) => args[0] ?? 'none'));
  return () => {
    w.S.receive(fetchOp('sink', 0));
    w.S.receive(fetchOp('id', 1));
    w.run();
    // answer k+1 (k >= 1) is id(answer k): fulfilled with the previous answer
    for (let k = 1; k <= n; k++) w.S.receive(deliver(tA(1), [{ kind: 'record', label: sym('desc:answer'), fields: [BigInt(k === 1 ? 0 : k)] }], k + 1, false));
    w.run();
    for (let i = 0; i < n; i++) w.S.receive(deliver(tA(n + 1), ['x'], false, false));
    w.run();
    assert.equal(calls, n);
  };
}

/** An args list with n import occurrences. */
function imports(n: number): () => void {
  const w = world();
  let got = 0;
  w.fix.set('count', w.V.makeObject((args) => { got = args.length; return true; }));
  const args: SyrupValue[] = [];
  for (let k = 1; k <= n; k++) args.push(IO(k));
  return () => {
    w.S.receive(fetchOp('count', 0));
    w.S.receive(deliver(tA(0), args, false, false));
    w.run();
    assert.equal(got, n);
  };
}

/** An op:gc-exports with n entries. */
function gcExports(n: number): () => void {
  const w = world();
  const objs: U.Ref[] = [];
  for (let i = 0; i < n; i++) objs.push(w.V.makeObject(() => 1n));
  w.V.send(w.S.bootstrap(), objs);
  w.take();
  const positions = objs.map((_, i) => i + 1);
  const deltas = objs.map(() => 1);
  return () => {
    w.S.receive(gcE(positions, deltas));
    assert.equal(w.S.state, 'established');
  };
}

test('NQ-1, SES-NQ-1, SES-NQ-3: n messages pipelined on one pending answer, then resolved, scale as O(n log n)', () => {
  scaling('pipelined', 1000, pipelined);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: a chain of n answers fulfilled with the previous one, then n sends on its last link, scales as O(n log n)', () => {
  scaling('chain', 1000, chain);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an args list with n import occurrences scales as O(n log n)', () => {
  scaling('imports', 1000, imports);
});

test('NQ-1, SES-NQ-1, SES-NQ-3: an op:gc-exports with n entries scales as O(n log n)', () => {
  scaling('gc-exports', 1000, gcExports);
});

test('SES-NQ-2: no stack overflow for deep Values or long promise chains', () => {
  const N = 100000;
  const w = world();
  const o = w.V.makeObject(() => nest(N, 1n));
  // deep Values: an argument, a resolution, a handler result, a received argument
  throwsCode(() => w.V.send(o, [nest(N, 1n)]), 'TOO_DEEP');
  const p0 = w.V.makePromise();
  throwsCode(() => w.V.resolve(p0.resolver, nest(N, 1n)), 'TOO_DEEP');
  const a0 = w.V.send(o, [], { answer: true }) ?? assert.fail();
  w.run();
  assert.deepStrictEqual(brokenReason(w.V.settlement(a0)), err('unpassable value'));
  let deep: SyrupValue = 1n;
  for (let i = 0; i < N; i++) deep = [deep];
  w.S.receive(deliver(tE(0), [deep], false, false));
  assert.equal(w.S.endReason, 'INVALID_MESSAGE');
  // a chain of N promises, each fulfilled with the next
  const ps = Array.from({ length: N }, () => w.V.makePromise());
  for (let i = 0; i + 1 < N; i++) w.V.resolve((ps[i] ?? assert.fail()).resolver, (ps[i + 1] ?? assert.fail()).promise);
  const first = ps[0] ?? assert.fail();
  const last = ps[N - 1] ?? assert.fail();
  let seen: U.Settlement | undefined;
  w.V.whenSettled(first.promise, (s) => { seen = s; });
  assert.equal(w.V.settlement(first.promise).state, 'pending');
  w.V.resolve(last.resolver, 7n);
  w.run();
  assert.equal(fulfilledValue(seen ?? assert.fail()), 7n);
  // N answers queued one on the other, broken at once
  const root = w.V.makePromise();
  let tip: U.Ref = root.promise;
  const answers: U.Ref[] = [];
  for (let i = 0; i < N; i++) { tip = w.V.send(tip, [], { answer: true }) ?? assert.fail(); answers.push(tip); }
  w.V.breakPromise(root.resolver, 'down');
  assert.equal(brokenReason(w.V.settlement(tip)), 'down');
  assert.equal(brokenReason(w.V.settlement(answers[0] ?? assert.fail())), 'down');
});
