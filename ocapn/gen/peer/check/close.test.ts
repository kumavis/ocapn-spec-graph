// Closing: PEER-CLOSE-1, PEER-CLOSE-2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sturdyRef } from '../../locators/index.ts';
import { Net, seedOf } from './net.ts';
import { loc, bytes, CLOSE } from './vector-harness.ts';

test('PEER-CLOSE-1: the first close aborts every open session with its reason in vat.sessions order, fails every pending request with err(reason), and a later close does nothing', () => {
  const net = new Net();
  const a = net.mk('a'); net.mk('b'); net.mk('c');
  net.P['b']!.register(bytes('o'), net.P['b']!.vat.makeObject(() => 1n));
  net.P['c']!.register(bytes('o'), net.P['c']!.vat.makeObject(() => 1n));
  a.enliven(sturdyRef(loc('c'), bytes('o')));
  a.enliven(sturdyRef(loc('b'), bytes('o')));
  net.go();
  const hs = net.raw('h', seedOf('h'), 'a'); // a session still handshaking
  const ended = net.raw('e', seedOf('e'), 'a');
  ended.start();
  ended.send({ type: 'op:abort', reason: 'gone' });
  net.go();
  const pending = [a.enliven(sturdyRef(loc('z1'), bytes('1'))), a.enliven(sturdyRef(loc('z2'), bytes('2'))), a.enliven(sturdyRef(loc('z1'), bytes('3')))];
  const dials = [...net.DIALS];
  assert.equal(dials.length, 2);
  // the peers of a's open sessions, in vat.sessions order (the handshaking one has no peerLocation yet)
  const order = a.vat.sessions.map((s) => s.peerLocation?.designator ?? 'h');
  assert.equal(order.length, 3);
  const start = net.OUT.length;
  a.close('bye');
  const after = net.OUT.slice(start).filter(([, op]) => op !== CLOSE).map(([l, op]) => `${l} ${op === CLOSE ? '' : net.show(op)}`);
  // every session that had not ended is aborted with abort(reason), in vat.sessions order
  const aborts = after.filter((x) => x.endsWith('abort bye')).map((x) => x.split(' ')[0]!.split('>')[1]);
  assert.deepEqual(aborts, order, after.join('; '));
  assert.equal(a.vat.sessions.length, 0);
  for (const p of pending) assert.equal(net.st('a', p), 'broken err("bye")');
  // a later close does nothing
  const t = net.trace.length;
  a.close('again');
  assert.equal(net.trace.length, t);
  // the dials are no longer pending: failed does nothing; opened closes the link and opens no session
  dials[0]!.conn.failed('late');
  assert.equal(net.trace.length, t);
  const log: string[] = [];
  dials[1]!.conn.opened({ send: () => { log.push('send'); }, close: () => { log.push('close'); } });
  assert.deepEqual(log, ['close']);
  assert.equal(dials[1]!.conn.session, undefined);
});

test('PEER-CLOSE-2: after close, accept closes the link once and returns a connection with no session; its methods do nothing', () => {
  const net = new Net();
  const a = net.mk('a');
  a.close('done');
  const log: string[] = [];
  const c = a.accept({ send: () => { log.push('send'); }, close: () => { log.push('close'); } });
  assert.deepEqual(log, ['close']);
  assert.equal(c.session, undefined);
  assert.equal(a.vat.sessions.length, 0);
  const t = net.trace.length;
  c.receive({ type: 'op:abort', reason: 'x' });
  c.receiveInvalid(new Error('x'));
  c.closed();
  assert.deepEqual(log, ['close']);
  assert.equal(net.trace.length, t);
  assert.deepEqual(net.randomCalls['a'], [], 'no key pair was drawn');
});
