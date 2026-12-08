// Dials against a model: random events the transport contract allows, and the cases the node names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as Unit from '../index.ts';
import { DialWorld } from './dial.ts';
import type { DConn } from './dial.ts';

const RUNS = 400;
const NEEDED = [
  'ran-at-once', 'appended', 'served-by-own', 'served-by-other', 'late-open', 'refused-pending', 'ended-crossed-pending',
  'ended-other-pending', 'dial5-failed', 'dial5-kept', 'failed-pending', 'failed-served', 'failed-before-end-turn',
  'failed-old-while-new', 'open-after-close',
];

test('PEER-DIAL-1, PEER-DIAL-2, PEER-DIAL-3, PEER-DIAL-4, PEER-DIAL-5, PEER-DIAL-6, PEER-REF-2, PEER-CONN-3, PEER-CONN-5, PEER-CLOSE-1, PEER-CLOSE-2: random dials, sessions, ends, failed calls and turns agree with the model', () => {
  const total: Record<string, number> = {};
  for (let seed = 1; seed <= RUNS; seed++) {
    const w = new DialWorld(Unit, seed);
    for (let i = 0; i < 70; i++) {
      w.step();
      const d = w.check();
      if (d.length > 0) assert.fail(`seed ${seed} step ${i}: ${d.slice(0, 4).join('; ')}\n${w.log.join('\n')}`);
    }
    w.runAll();
    const d = w.check();
    if (d.length > 0) assert.fail(`seed ${seed} end: ${d.slice(0, 4).join('; ')}\n${w.log.join('\n')}`);
    for (const [k, v] of Object.entries(w.stats)) total[k] = (total[k] ?? 0) + v;
  }
  for (const k of NEEDED) assert.ok((total[k] ?? 0) > 0, `the runs include ${k}: ${JSON.stringify(total)}`);
});

const dialled = (w: DialWorld): DConn[] => w.conns.filter((c) => c.dialled);
const ok = (w: DialWorld): void => { assert.deepEqual(w.check(), []); };

test('PEER-DIAL-4, PEER-DIAL-5: failed after the unit closed the link, on a pending dial, once and several times, before and after the end turn', () => {
  for (const when of ['before', 'after'] as const) {
    const w = new DialWorld(Unit, 1);
    w.enliven('m'); w.enliven('m');
    const c = dialled(w)[0]!;
    w.serve(c); ok(w);
    w.abort(c, 'CROSSED_HELLOS'); ok(w);
    if (when === 'after') { w.runAll(); ok(w); }
    w.failAfter(c, 'timeout'); ok(w);
    w.failAfter(c, 'again'); ok(w);
    w.runAll(); ok(w);
    assert.ok(w.reqs.every((r) => r.state.kind === 'failed' && r.state.reason === 'timeout'));
  }
});

test('PEER-DIAL-4: failed on a dial already served, and on the old Connection once a new dial for the same peer exists, changes nothing', () => {
  const w = new DialWorld(Unit, 2);
  w.enliven('m');
  const c1 = dialled(w)[0]!;
  w.serve(c1); w.start(c1, false); ok(w);
  w.abort(c1, 'go away'); w.runAll(); ok(w);
  w.failAfter(c1, 'late'); ok(w);
  w.enliven('m');
  const c2 = dialled(w)[1]!;
  assert.ok(c2 !== undefined && c2.conn !== c1.conn);
  w.failAfter(c1, 'late'); w.failAfter(c1, 'late'); ok(w);
  assert.equal(w.reqs[1]!.state.kind, 'waiting');
  w.serve(c2); w.start(c2, false); ok(w);
  assert.equal(w.reqs[1]!.state.kind, 'ran');
});

test('PEER-DIAL-5: a dial whose own session ends for another reason fails its requests with that reason, at the end turn', () => {
  for (const how of ['abort', 'closed', 'wrong'] as const) {
    const w = new DialWorld(Unit, 3);
    w.enliven('n');
    const c = dialled(w)[0]!;
    w.serve(c);
    if (how === 'abort') w.abort(c, 'go away'); else if (how === 'closed') w.transportClose(c); else w.start(c, true);
    ok(w);
    assert.equal(w.reqs[0]!.state.kind, 'waiting', 'nothing fails before the end turn');
    w.runAll(); ok(w);
    const want = how === 'abort' ? 'go away' : how === 'closed' ? 'disconnected' : 'WRONG_PEER';
    assert.deepEqual(w.reqs[0]!.state, { kind: 'failed', reason: want });
  }
});

test('PEER-DIAL-2, PEER-DIAL-3: a dialled connection opened after an inbound session served its dial is closed and opens no session', () => {
  const w = new DialWorld(Unit, 4);
  w.enliven('m');
  w.inbound('m');
  const inb = w.conns.find((c) => !c.dialled)!;
  w.start(inb, false); ok(w);
  assert.equal(w.reqs[0]!.state.kind, 'ran');
  const c = dialled(w)[0]!;
  w.serve(c); ok(w);
  assert.equal(c.conn.session, undefined);
  assert.equal(c.raw!.wire.closes, 1);
  assert.equal(c.raw!.wire.sent.length, 0);
  w.failAfter(c, 'late'); ok(w);
});

test('PEER-DIAL-5, PEER-DIAL-3: a dial whose own session ends as CROSSED_HELLOS waits for the session established later', () => {
  const w = new DialWorld(Unit, 5);
  w.enliven('m');
  const c = dialled(w)[0]!;
  w.serve(c); w.abort(c, 'CROSSED_HELLOS'); w.runAll(); ok(w);
  w.enliven('m');
  assert.equal(dialled(w).length, 1, 'the request waits on the same dial');
  w.inbound('m');
  w.start(w.conns.find((x) => !x.dialled)!, false); ok(w);
  assert.ok(w.reqs.every((r) => r.state.kind === 'ran'));
});
