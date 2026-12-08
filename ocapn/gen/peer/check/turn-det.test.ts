// Turns and determinism: PEER-TURN-1, PEER-DET-1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicId } from '../../crypto/index.ts';
import { descToSyrup, signEnvelope, descFromSyrup } from '../../messages/index.ts';
import type { DescHandoffGive } from '../../messages/index.ts';
import { Net, seedOf } from './net.ts';
import { loc, bytes, deliver, E, A, sym, hex, kpOf, CLOSE, isEnvelope } from './vector-harness.ts';
import { runExporter } from './exporter-model.ts';
import { runOrdCase } from './ord-net.ts';

test('PEER-TURN-1: the unit\'s own turns go to options.enqueue when created; run in another order, each works with the state when it runs', () => {
  const net = new Net();
  const a = net.mk('a');
  a.register(bytes('keep'), a.vat.makeObject(() => true));
  const g = net.raw('g', seedOf('g'), 'a');
  g.start();
  g.send(deliver(E(0), [sym('fetch'), bytes('keep')], 0, false));
  net.go();
  const give = (id: string): DescHandoffGive => ({
    type: 'desc:handoff-give', receiverKey: kpOf('a', 1).publicKey, exporterLocation: loc('x'),
    session: hex('11'.repeat(32)), gifterSide: publicId(g.kp.publicKey), giftId: bytes(id),
  });
  const send = (...ids: string[]): void => g.send(deliver(A(0), ids.map((id) => descToSyrup(signEnvelope(g.kp.privateKey, give(id)))), false, false));
  // a first give reaches x by a dial; x is then established
  send('g0');
  net.tn('a');
  const x = net.raw('x', seedOf('x'), 'a', 0);
  x.start();
  net.tn('a');
  // two gives in one operation: two handoff turns are queued at once, in order, with the delivery
  const before = net.TURNS['a']!.length;
  send('g1', 'g2');
  const queued = net.TURNS['a']!.splice(0);
  assert.ok(queued.length - before >= 2, 'the handoff turns were not passed to enqueue during receive');
  // run them in reverse order: each withdrawal takes the counter's value when its turn runs
  for (const t of queued.reverse()) t();
  net.tn('a');
  const xs = net.OUT.filter(([l, op]) => l === net.WIRES[net.WIRES.length - 1]!.label && op !== CLOSE && op.type === 'op:deliver' && op.args[0] === sym('withdraw-gift'));
  const seen = xs.map(([, op]) => {
    if (op === CLOSE || op.type !== 'op:deliver') return '';
    const env = descFromSyrup(op.args[1]!);
    if (!isEnvelope(env) || env.signed.type !== 'desc:handoff-receive') return '';
    return `${new TextDecoder().decode(env.signed.signedGive.signed.giftId)}:${env.signed.handoffCount}`;
  });
  assert.deepEqual(seen, ['g0:0', 'g2:1', 'g1:2']);
  // an end turn is passed to enqueue inside onEnd
  const t0 = net.TURNS['a']!.length;
  x.send({ type: 'op:abort', reason: 'bye' });
  assert.equal(net.TURNS['a']!.length, t0 + 1);
});

test('PEER-DET-1: the same options, calls and turns give the same calls to the embedder and the same returns', () => {
  for (const seed of [3, 17]) {
    const r1 = runExporter(seed, 40);
    const r2 = runExporter(seed, 40);
    assert.deepEqual(r1.trace, r2.trace, `exporter seed ${seed}`);
  }
  for (const [family, choice] of [['b', 'b3'], ['c', 'Q=C:dave'], ['c', 'Q=V:bob']] as const) {
    const c = { family, choice, k: 3, answer: true, seed: 5, flush: true };
    const r1 = runOrdCase(c);
    const r2 = runOrdCase(c);
    assert.deepEqual(r1.trace, r2.trace, `${family} ${choice}`);
    assert.deepEqual(r1.log, r2.log);
  }
});
