// Sturdyrefs: PEER-REF-1, PEER-REF-2, PEER-REF-3, against a model of the swiss-number table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sturdyRef, peerLocator } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';
import { Net, prng, pick, seedOf } from './net.ts';
import { loc, bytes, deliver, E, IO, sym } from './vector-harness.ts';
import { answerOf } from './exporter-model.ts';

test('PEER-REF-1, PEER-REF-3: over random register and remove, enliven of this peer\'s own sturdyrefs and every session\'s fetch return what the table holds at the time, compared byte for byte', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const rnd = prng(seed);
    const net = new Net();
    const a = net.mk('a');
    const names = ['o0', 'o1', 'o2'];
    const objs = names.map((n) => a.vat.makeObject(() => n));
    const x = net.raw('x', seedOf(`x${seed}`), 'a');
    const label = net.WIRES[0]!.label;
    x.start();
    const keys = ['k0', 'k1', 'k2', 'k3', 'é'];
    const model = new Map<string, number>();
    let q = 1;
    for (let step = 0; step < 40; step++) {
      const key = keys[pick(rnd, keys.length)]!;
      const k = pick(rnd, 5);
      if (k <= 1) {
        // a fresh byte array each time: the table compares bytes
        const o = pick(rnd, names.length + 1);
        a.register(bytes(key), o === names.length ? undefined : objs[o]!);
        if (o === names.length) model.delete(key); else model.set(key, o);
      } else if (k <= 3) {
        const hints = pick(rnd, 2) === 0 ? undefined : [['port', String(step)] as const];
        const p = a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'a', hints), bytes(key)));
        const s = a.vat.settlement(p);
        const want = model.get(key);
        if (want === undefined) assert.equal(net.show(s), 'broken err("unknown swiss number")', `seed ${seed}`);
        else assert.ok(s.state === 'fulfilled' && s.value === objs[want], `seed ${seed}: local enliven of ${key}`);
        assert.equal(net.DIALS.length, 0, 'enliven of an own sturdyref made a request');
      } else {
        const k1 = q++;
        x.send(deliver(E(0), [sym('fetch'), bytes(key)], false, IO(k1)));
        net.go();
        const ans = answerOf(net, label, k1);
        const want = model.get(key);
        if (want === undefined) assert.equal(ans, 'break err("unknown swiss number")', `seed ${seed}: fetch ${key}`);
        else {
          const m = /^fulfill IO(\d+)$/.exec(ans);
          assert.ok(m !== null, `seed ${seed}: fetch ${key}: ${ans}`);
          const k2 = q++;
          x.send(deliver(E(Number(m[1])), ['who'], false, IO(k2)));
          net.go();
          assert.equal(answerOf(net, label, k2), `fulfill "${names[want]!}"`, `seed ${seed}: fetch ${key} fulfilled with the wrong object`);
        }
      }
    }
  }
});

test('PEER-REF-2: enliven of another peer\'s sturdyref returns a new promise at once and resolves it with the fetch question; messages sent before follow the fetch', () => {
  const net = new Net();
  const a = net.mk('a');
  const b = net.mk('b');
  const log: string[] = [];
  b.register(bytes('o'), b.vat.makeObject((args) => { log.push(String(args[0])); return true; }));
  const p1 = a.enliven(sturdyRef(loc('b'), bytes('o')));
  const p2 = a.enliven(sturdyRef(loc('b'), bytes('o')));
  assert.notEqual(p1, p2);
  assert.equal(p1.type, 'promise');
  assert.equal(net.st('a', p1), 'pending');
  for (const m of ['m1', 'm2', 'm3']) a.vat.send(p1, [m]);
  net.go();
  assert.deepEqual(log, ['m1', 'm2', 'm3']);
  assert.equal(net.st('a', p1), 'fulfilled ref:import-object');
});

test('PEER-REF-3, PEER-CLOSE-2: once closed, enliven returns a promise made broken with err of the first close reason and makes no request', () => {
  const net = new Net();
  const a = net.mk('a');
  const o: Ref = a.vat.makeObject(() => 1n);
  a.register(bytes('me'), o);
  a.close('first');
  a.close('second');
  for (const l of [loc('a'), loc('b')]) {
    const p = a.enliven(sturdyRef(l, bytes('me')));
    assert.equal(p.type, 'promise');
    assert.equal(net.st('a', p), 'broken err("first")');
  }
  assert.equal(net.DIALS.length, 0);
  assert.deepEqual(net.trace.filter((t) => t.startsWith('a dial')), []);
  // register still works after close (it does not throw); the table cannot be read any more.
  a.register(bytes('me'), undefined);
});
