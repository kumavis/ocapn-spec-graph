// Finding the session with a peer: PEER-DIAL-1 to PEER-DIAL-6, with the requests of PEER-REF-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sturdyRef, peerLocator } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';
import { Net, prng, pick, seedOf } from './net.ts';
import { loc, bytes, CLOSE } from './vector-harness.ts';

/** The swiss numbers of the fetches and the arguments of the other deliveries on wire `label`, in order. */
function traffic(net: Net, label: string): string[] {
  const out: string[] = [];
  for (const [l, op] of net.OUT) {
    if (l !== label || op === CLOSE || op.type !== 'op:deliver') continue;
    const [m, s] = op.args;
    if (m === Symbol.for('fetch') && s instanceof Uint8Array) out.push(`fetch ${new TextDecoder().decode(s)}`);
    else if (typeof m === 'string') out.push(`msg ${m} to ${op.to.type}`);
  }
  return out;
}

type TargetState = { kind: 'none' } | { kind: 'pending'; requests: string[] } | { kind: 'est'; label: string };

test('PEER-DIAL-1, PEER-DIAL-3, PEER-DIAL-4, PEER-REF-2: over random enlivens, refusals and connections, one dial per peer, requests run in order on the session or fail with the dial\'s reason', () => {
  for (let seed = 1; seed <= 80; seed++) {
    const rnd = prng(seed);
    const net = new Net();
    const a = net.mk('a');
    const targets = ['t0', 't1', 't2'];
    const state = new Map<string, TargetState>(targets.map((t) => [t, { kind: 'none' }]));
    const expectedTraffic = new Map<string, string[]>();
    const promises: { p: Ref; target: string; swiss: string; outcome: string; msg: string | undefined }[] = [];
    let dials = 0;
    let n = 0;
    let conns = 0;
    for (let step = 0; step < 30; step++) {
      const t = targets[pick(rnd, targets.length)]!;
      const st = state.get(t)!;
      const k = pick(rnd, 4);
      if (k <= 1) {
        // enliven (hints differ: the same peer by samePeer)
        const swiss = `s${n++}`;
        const hints = pick(rnd, 2) === 0 ? undefined : [['port', String(pick(rnd, 9))] as const];
        const p = a.enliven(sturdyRef(peerLocator('tcp-testing-only', t, hints), bytes(swiss)));
        const msg = pick(rnd, 2) === 0 ? `m-${swiss}` : undefined;
        promises.push({ p, target: t, swiss, outcome: 'pending', msg: st.kind === 'est' ? undefined : msg });
        if (msg !== undefined) a.vat.send(p, [msg]);
        if (st.kind === 'none') { dials += 1; state.set(t, { kind: 'pending', requests: [swiss] }); }
        else if (st.kind === 'pending') st.requests.push(swiss);
        else {
          expectedTraffic.get(st.label)!.push(`fetch ${swiss}`);
          // a message sent to p after the request ran follows it
          if (msg !== undefined) expectedTraffic.get(st.label)!.push(`msg ${msg} to desc:answer`);
        }
        assert.equal(net.DIALS.length, [...state.values()].filter((x) => x.kind === 'pending').length, `seed ${seed} step ${step}: pending dials`);
      } else if (k === 2 && st.kind === 'pending') {
        const i = net.DIALS.findIndex((d) => d.peer.designator === t);
        const reason = `no route ${step}`;
        net.refuse(i, reason);
        for (const r of promises) if (r.target === t && st.requests.includes(r.swiss)) r.outcome = `broken err(${JSON.stringify(reason)})`;
        // failed: every request fails before failed returns
        for (const r of promises) if (r.target === t && st.requests.includes(r.swiss)) assert.equal(net.st('a', r.p), r.outcome, `seed ${seed}`);
        state.set(t, { kind: 'none' });
      } else if (k === 3 && st.kind === 'pending') {
        const i = net.DIALS.findIndex((d) => d.peer.designator === t);
        const name = `${t}`;
        const raw = net.raw(name, seedOf(`${name}-${conns++}`), 'a', i);
        const label = net.WIRES[net.WIRES.length - 1]!.label;
        raw.start();
        // the requests ran inside onEstablished, in the order added: their fetches are on the wire
        const exp: string[] = [];
        for (const s of st.requests) exp.push(`fetch ${s}`);
        assert.deepEqual(traffic(net, label).filter((x) => x.startsWith('fetch')), exp, `seed ${seed}: fetches in order at establishment`);
        // messages sent to each p before its request ran follow its fetch, addressed to its answer
        net.tn('a');
        const tr = traffic(net, label);
        expectedTraffic.set(label, tr);
        for (const s of st.requests) {
          const msg = promises.find((x) => x.swiss === s)!.msg;
          if (msg === undefined) continue;
          const fi = tr.indexOf(`fetch ${s}`);
          const mi = tr.indexOf(`msg ${msg} to desc:answer`);
          assert.ok(fi >= 0 && mi > fi, `seed ${seed}: ${msg} does not follow its fetch: ${tr.join(', ')}`);
        }
        state.set(t, { kind: 'est', label });
      }
    }
    net.tn('a');
    for (const [label, exp] of expectedTraffic) assert.deepEqual(traffic(net, label), exp, `seed ${seed}: traffic on ${label}`);
    assert.equal(net.trace.filter((x) => x.startsWith('a dial')).length, dials, `seed ${seed}: dial calls`);
    for (const r of promises) {
      if (r.outcome !== 'pending') assert.equal(net.st('a', r.p), r.outcome, `seed ${seed}`);
      else assert.equal(net.st('a', r.p).startsWith('broken'), false, `seed ${seed}: ${r.swiss} broken`);
    }
  }
});

test('PEER-DIAL-1: a request finds the dial and the established session by samePeer, and calls options.dial before enliven returns', () => {
  const net = new Net();
  const a = net.mk('a');
  a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'm', [['port', '1']]), bytes('x')));
  assert.equal(net.DIALS.length, 1);
  a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'm', false), bytes('y')));
  a.enliven(sturdyRef(peerLocator('tcp-testing-only', 'm', []), bytes('z')));
  assert.equal(net.DIALS.length, 1, 'a second dial to the same peer');
  // a different transport or designator is a different peer
  a.enliven(sturdyRef(peerLocator('other-transport', 'm'), bytes('x')));
  a.enliven(sturdyRef(loc('M'), bytes('x')));
  assert.equal(net.DIALS.length, 3);
  assert.deepEqual(net.trace.filter((x) => x.startsWith('a dial')), ['a dial m', 'a dial m', 'a dial M']);
});

test('PEER-DIAL-4: failed on a dial that is no longer pending does nothing', () => {
  const net = new Net();
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('x')));
  const conn = net.DIALS[0]!.conn;
  const m = net.raw('m', seedOf('m'), 'a', 0);
  m.start();
  assert.equal(net.st('a', p), 'pending');
  const before = net.trace.length;
  conn.failed('late');
  assert.equal(net.trace.length, before);
  assert.equal(net.st('a', p), 'pending');
  // and a second failure of a refused dial does nothing either
  const p2 = a.enliven(sturdyRef(loc('n'), bytes('x')));
  const c2 = net.DIALS[0]!.conn;
  c2.failed('first');
  c2.failed('second');
  assert.equal(net.st('a', p2), 'broken err("first")');
});

test('PEER-DIAL-5, PEER-END-2: a dialled session that ends before establishment fails its dial\'s requests with its endReason only when its end turn runs, in order', () => {
  const net = new Net();
  const a = net.mk('a');
  const ps = [a.enliven(sturdyRef(loc('m'), bytes('1'))), a.enliven(sturdyRef(loc('m'), bytes('2')))];
  const m = net.raw('m', seedOf('m'), 'a', 0);
  m.send({ type: 'op:abort', reason: 'nope' });
  assert.deepEqual(ps.map((p) => net.st('a', p)), ['pending', 'pending']);
  // A request added after the session ended, while the dial is still pending, fails too.
  ps.push(a.enliven(sturdyRef(loc('m'), bytes('3'))));
  assert.equal(net.DIALS.length, 0, 'the dial was still pending: no new dial');
  net.tn('a');
  assert.deepEqual(ps.map((p) => net.st('a', p)), ['broken err("nope")', 'broken err("nope")', 'broken err("nope")']);
  // The next request makes a new dial.
  a.enliven(sturdyRef(loc('m'), bytes('4')));
  assert.equal(net.DIALS.length, 1);
});

test('PEER-DIAL-5, PEER-DIAL-3: a dialled session that ends after its dial was served by another session fails nothing', () => {
  // An inbound session from m that wins crossed hellos (session Contract, SES-HS-6) serves the dial;
  // which side wins depends on public identifiers, so the first seed where the inbound one wins is used.
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    const net = new Net();
    const a = net.mk('a');
    const p = a.enliven(sturdyRef(loc('m'), bytes('1')));
    const dialled = net.raw('m', seedOf(`m-dialled-${i}`), 'a', 0);
    const inbound = net.raw('m', seedOf(`m-inbound-${i}`), 'a');
    inbound.start();
    if (inbound.conn.session!.state !== 'established') continue;
    found = true;
    assert.deepEqual(traffic(net, net.WIRES[1]!.label), ['fetch 1'], 'the inbound session from m serves the dial');
    if (dialled.conn.session!.state !== 'ended') dialled.send({ type: 'op:abort', reason: 'late' });
    net.tn('a');
    assert.equal(net.st('a', p), 'pending');
    assert.equal(net.DIALS.length, 0);
  }
  assert.ok(found, 'no seed where the inbound session won');
});

test('PEER-DIAL-6: a request that ran on a session that then ends is not run again; its question fails as the engine fails it', () => {
  const net = new Net();
  const a = net.mk('a');
  const p = a.enliven(sturdyRef(loc('m'), bytes('1')));
  const m = net.raw('m', seedOf('m'), 'a', 0);
  m.start();
  const label = net.WIRES[0]!.label;
  assert.deepEqual(traffic(net, label), ['fetch 1']);
  m.send({ type: 'op:abort', reason: 'gone' });
  net.go();
  assert.equal(net.DIALS.length, 0, 'the request was dialled again');
  assert.ok(net.st('a', p).startsWith('broken'), net.st('a', p));
});
