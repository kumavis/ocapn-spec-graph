// Property checks of the handshake against the checks' own model
// (handshake-model.ts): random sessions on one vat (dialled with expectedPeer,
// accepted: true, or neither), random arrival orders of the peer's start
// messages on two or three connections to one peer, with faults, aborts and
// disconnections mixed in; and two vats of the unit connected by two or three
// connections, with random schedules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { publicId, sessionId } from '../../crypto/index.ts';
import type { Op, OpStartSession } from '../../messages/index.ts';
import type { Session } from '../index.ts';
import { Rng, Rig, kp, loc, startOf, LOC_P, LOC_S, deliver, E } from './fixtures.ts';
import { HsModel } from './handshake-model.ts';
import type { HsEvent, HsOpen } from './handshake-model.ts';

const P_PLAIN = loc('peer-p');
const P_HINT = loc('peer-p', [['h', 'x']]);
const LOC_Q = loc('peer-q');
const OTHER = deliver(E(9), [], false, false);

function compareVat(rig: Rig, model: HsModel, where: string): void {
  assert.deepStrictEqual(rig.take(), model.take(), where + ': operations emitted');
  assert.deepStrictEqual(rig.ends, model.ends, where + ': onEnd calls');
  assert.deepStrictEqual(rig.established, model.established, where + ': onEstablished calls');
  const live: Session[] = [];
  model.sess.forEach((m, i) => {
    const s = rig.session(i);
    assert.equal(s.state, m.state, `${where}: state of session ${i}`);
    assert.equal(s.endReason, m.endReason, `${where}: endReason of session ${i}`);
    if (m.state !== 'ended') live.push(s);
    if (m.everEstablished) {
      const pk = s.peerPublicKey; const id = s.sessionId; const pl = s.peerLocation;
      assert.ok(pk !== undefined && id !== undefined && pl !== undefined && m.peerKey !== undefined && m.peerLocation !== undefined, where + ': established fields');
      assert.deepStrictEqual(pk, m.peerKey);
      assert.ok(samePeer(pl, m.peerLocation));
      assert.deepStrictEqual(id, sessionId(publicId(kp(m.open.seed).publicKey), publicId(m.peerKey)));
    } else {
      assert.equal(s.sessionId, undefined); assert.equal(s.peerPublicKey, undefined); assert.equal(s.peerLocation, undefined);
    }
  });
  const vs = rig.vat.sessions;
  assert.equal(vs.length, live.length, where + ': vat.sessions');
  live.forEach((s, i) => { assert.equal(vs[i], s, where + ': vat.sessions order'); });
}

interface PlannedSession { open: HsOpen; events: HsEvent[]; local: ('abort' | 'disconnected' | 'invalid')[] }

function planOne(rng: Rng, own: number): PlannedSession {
  const modeRoll = rng.int(4);
  const accepted = modeRoll === 2;
  const expected = modeRoll <= 1 || (accepted && rng.chance(0.3)) ? (rng.chance(0.85) ? rng.pick([P_PLAIN, P_HINT]) : LOC_Q) : undefined;
  const open: HsOpen = expected === undefined ? { seed: own, location: LOC_S, locTag: 'S', accepted } : { seed: own, location: LOC_S, locTag: 'S', accepted, expectedPeer: expected };
  const peerSeed = rng.int(7) + 1;
  const where: [PeerLocator, string] = rng.pick([[LOC_P, 'P'], [P_PLAIN, 'Pplain'], [LOC_P, 'P'], [P_PLAIN, 'Pplain'], [LOC_Q, 'Q']]);
  const good = startOf(peerSeed, where[0], where[1]);
  const bad = rng.chance(0.08);
  const op: OpStartSession = bad ? { ...good, acceptableLocationSig: startOf(peerSeed, loc('peer-zz'), 'zz').acceptableLocationSig } : good;
  const events: HsEvent[] = [{ kind: 'start', op, bad }];
  if (rng.chance(0.15)) events.push({ kind: 'start', op: good, bad: false });
  if (rng.chance(0.1)) events.push({ kind: 'other', op: OTHER });
  if (rng.chance(0.08)) events.push({ kind: 'abort', reason: 'bye' });
  const local: ('abort' | 'disconnected' | 'invalid')[] = [];
  if (rng.chance(0.08)) local.push('abort');
  if (rng.chance(0.05)) local.push('disconnected');
  if (rng.chance(0.05)) local.push('invalid');
  return { open, events, local };
}

type Step = { kind: 'open'; p: number } | { kind: 'event'; p: number; ev: HsEvent } | { kind: 'local'; p: number; what: 'abort' | 'disconnected' | 'invalid' };

function runSingleVat(seed: number, outcomes: Map<string, number>): void {
  const rng = new Rng(seed);
  const n = 2 + rng.int(2);
  const owns = rng.shuffle([1, 2, 3, 4, 5, 6, 7]).slice(0, n);
  if (rng.chance(0.15) && n >= 2) owns[1] = owns[0] ?? 1;
  const plans = owns.map((o) => planOne(rng, o));
  // per session: open first, then its events and local actions in random order; sessions interleaved at random
  const lists: Step[][] = plans.map((p, i) => [
    { kind: 'open', p: i },
    ...rng.shuffle<Step>([...p.events.map((ev): Step => ({ kind: 'event', p: i, ev })), ...p.local.map((what): Step => ({ kind: 'local', p: i, what }))]),
  ]);
  const rig = new Rig();
  const model = new HsModel();
  const index = new Map<number, number>();
  const wasEstablished = new Set<number>();
  for (;;) {
    const ready = lists.filter((l) => l.length > 0);
    if (ready.length === 0) break;
    const step = rng.pick(ready).shift();
    if (step === undefined) break;
    const where = `seed ${seed}, ${step.kind} of planned session ${step.p}`;
    if (step.kind === 'open') {
      const p = plans[step.p];
      if (p === undefined) continue;
      const opts = { keyPair: kp(p.open.seed), location: p.open.location, ...(p.open.accepted === true ? { accepted: true } : {}), ...(p.open.expectedPeer === undefined ? {} : { expectedPeer: p.open.expectedPeer }) };
      rig.open(opts);
      index.set(step.p, model.openSession(p.open));
    } else {
      const i = index.get(step.p);
      if (i === undefined) continue;
      const s = rig.session(i);
      const before = model.outcomes.length;
      if (step.kind === 'event') {
        const ev = step.ev;
        s.receive(ev.kind === 'abort' ? { type: 'op:abort', reason: ev.reason } : ev.op);
        model.receive(i, ev);
      } else if (step.what === 'abort') { s.abort('local'); model.abort(i, 'local'); }
      else if (step.what === 'disconnected') { s.disconnected(); model.disconnected(i); }
      else { s.receiveInvalid(new Error('frame')); model.receiveInvalid(i); }
      for (const o of model.outcomes.slice(before)) outcomes.set(o, (outcomes.get(o) ?? 0) + 1);
    }
    const emitted = [...rig.out];
    // SES-HS-1: before its peer's start has passed, a session sends only its own start and op:abort
    for (const e of emitted) {
      if (!wasEstablished.has(e.s)) assert.ok(e.op.type === 'op:start-session' || e.op.type === 'op:abort', where + ': SES-HS-1');
      // derived from SES-HS-6: this vat never aborts a session it has established as crossed hellos
      if (wasEstablished.has(e.s)) assert.ok(!(e.op.type === 'op:abort' && e.op.reason === 'CROSSED_HELLOS'), where + ': established session aborted as crossed hellos');
    }
    compareVat(rig, model, where);
    model.sess.forEach((m, i) => { if (m.everEstablished) wasEstablished.add(i); });
  }
}

test('SES-HS-6, SES-HS-1, SES-HS-2, SES-HS-3, SES-HS-4, SES-HS-5, SES-API-1, SES-API-2, SES-API-8: one vat, two or three connections to one peer, random arrival orders (model)', () => {
  const outcomes = new Map<string, number>();
  for (let seed = 1; seed <= 600; seed++) runSingleVat(seed, outcomes);
  // every outcome of the rules was reached by some scenario
  for (const o of [
    'established:dialled', 'established:accepted', 'established:accepted-after-beating', 'established:neither',
    'DUPLICATE_SESSION', 'CROSSED_HELLOS', 'CROSSED_HELLOS:O-aborted', 'WRONG_PEER', 'SAME_KEY', 'BAD_SIGNATURE',
    'NOT_STARTED', 'UNEXPECTED_START', 'UNKNOWN_EXPORT', 'INVALID_MESSAGE', 'peer-abort', 'after-end',
  ]) assert.ok((outcomes.get(o) ?? 0) > 0, 'outcome never reached: ' + o);
});

test('SES-END-1, SES-END-2, SES-END-5, SES-ERR-1, SES-HS-4: ending during the handshake, in random orders (model)', () => {
  // the same scenarios, counted for the ending paths only: a local abort, disconnected(), receiveInvalid()
  // and a received op:abort each end a handshaking session once; nothing after that has an effect
  const outcomes = new Map<string, number>();
  for (let seed = 1001; seed <= 1200; seed++) runSingleVat(seed, outcomes);
  assert.ok((outcomes.get('peer-abort') ?? 0) > 0 && (outcomes.get('after-end') ?? 0) > 0);
});

// ---------- two vats of the unit ----------

const LOC_A = loc('vat-a');
const LOC_B = loc('vat-b');

interface Conn { init: 'A' | 'B'; acceptedEnd: boolean; seedInit: number; seedAcc: number; idxInit?: number; idxAcc?: number }

/** Runs one schedule; returns the number of sessions seen established that later ended as CROSSED_HELLOS. */
function runTwoVats(seed: number, nConn: number, opts: { allAccepted: boolean; upfront: boolean }): number {
  const rng = new Rng(seed);
  const seeds = rng.shuffle([11, 12, 13, 14, 15, 16, 17, 18]);
  const conns: Conn[] = [];
  for (let c = 0; c < nConn; c++) {
    conns.push({ init: rng.chance(0.5) ? 'A' : 'B', acceptedEnd: opts.allAccepted || rng.chance(0.5), seedInit: seeds[2 * c] ?? 1, seedAcc: seeds[2 * c + 1] ?? 2 });
  }
  const vats = { A: { rig: new Rig(), model: new HsModel(), loc: LOC_A, tag: 'A' }, B: { rig: new Rig(), model: new HsModel(), loc: LOC_B, tag: 'B' } };
  const other = (x: 'A' | 'B'): 'A' | 'B' => (x === 'A' ? 'B' : 'A');
  // channels[c][to]: operations in flight on connection c toward vat `to`
  const chan: { A: Op[]; B: Op[] }[] = conns.map(() => ({ A: [], B: [] }));
  const sessOf = new Map<string, number>();   // `${vat}:${c}` -> session index on that vat
  const connOf = (v: 'A' | 'B', s: number): number => {
    for (const [k, i] of sessOf) if (i === s && k.startsWith(v + ':')) return Number(k.slice(2));
    throw new Error('no connection');
  };
  const flush = (v: 'A' | 'B'): void => {
    const vv = vats[v];
    const got = vv.rig.take();
    assert.deepStrictEqual(got, vv.model.take(), `seed ${seed}: vat ${v} operations`);
    for (const e of got) chan[connOf(v, e.s)]?.[other(v)].push(e.op);
    assert.deepStrictEqual(vv.rig.ends, vv.model.ends);
    vv.model.sess.forEach((m, i) => { assert.equal(vv.rig.session(i).state, m.state); });
  };
  const opened = { init: conns.map(() => false), acc: conns.map(() => false) };
  const openEnd = (c: number, which: 'init' | 'acc'): void => {
    const cn = conns[c];
    if (cn === undefined) return;
    const v = which === 'init' ? cn.init : other(cn.init);
    const vv = vats[v];
    const o: HsOpen = which === 'init'
      ? { seed: cn.seedInit, location: vv.loc, locTag: vv.tag, expectedPeer: vats[other(v)].loc }
      : { seed: cn.seedAcc, location: vv.loc, locTag: vv.tag, accepted: cn.acceptedEnd };
    vv.rig.open({ keyPair: kp(o.seed), location: o.location, ...(o.expectedPeer === undefined ? {} : { expectedPeer: o.expectedPeer }), ...(o.accepted === true ? { accepted: true } : {}) });
    sessOf.set(v + ':' + c, vv.model.openSession(o));
    opened[which][c] = true;
    flush(v);
  };
  if (opts.upfront) {
    for (const [c, w] of rng.shuffle(conns.flatMap((_, c) => [[c, 'init'], [c, 'acc']] as const))) {
      if (w === 'acc' && !opened.init[c]) openEnd(c, 'init');
      if (!opened[w][c]) openEnd(c, w);
    }
  }
  for (;;) {
    const moves: (() => void)[] = [];
    conns.forEach((cn, c) => {
      if (!opened.init[c]) moves.push(() => { openEnd(c, 'init'); });
      else if (!opened.acc[c]) moves.push(() => { openEnd(c, 'acc'); });
      for (const to of ['A', 'B'] as const) {
        const q = chan[c]?.[to];
        const idx = sessOf.get(to + ':' + c);
        if (q !== undefined && q.length > 0 && idx !== undefined) {
          moves.push(() => {
            const op = q.shift();
            if (op === undefined) return;
            vats[to].rig.session(idx).receive(op);
            vats[to].model.receive(idx, op.type === 'op:start-session' ? { kind: 'start', op, bad: false } : op.type === 'op:abort' ? { kind: 'abort', reason: op.reason } : { kind: 'other', op });
            flush(to);
          });
        }
      }
    });
    if (moves.length === 0) break;
    rng.pick(moves)();
  }
  let violations = 0;
  for (const v of ['A', 'B'] as const) for (const m of vats[v].model.sess) if (m.everEstablished && m.endReason === 'CROSSED_HELLOS') violations++;
  // the unit matched the model at every step, so the count holds for the unit too
  return violations;
}

test('SES-HS-6, SES-HS-3, SES-HS-1: two vats, two connections dialled from either side, accepting ends opened with accepted: true, all sessions opened first: a session seen established is never ended as crossed hellos', () => {
  for (let seed = 1; seed <= 400; seed++) assert.equal(runTwoVats(seed, 2, { allAccepted: true, upfront: true }), 0, `seed ${seed}`);
});

test('SES-HS-6: two vats, two or three connections, random opening times and accepting modes: each vat follows the rules (model)', (t) => {
  let violations = 0;
  for (let seed = 1; seed <= 300; seed++) violations += runTwoVats(seed, 2 + (seed % 2), { allAccepted: seed % 3 !== 0, upfront: seed % 4 === 0 });
  t.diagnostic(`sessions seen established and then ended as CROSSED_HELLOS: ${violations}`);
});

test('SES-HS-6: with three connections the rules alone do not keep an established session from its peer\'s CROSSED_HELLOS (a counterexample among the sampled schedules)', () => {
  let found = 0;
  for (let seed = 1; seed <= 600 && found === 0; seed++) found += runTwoVats(seed, 3, { allAccepted: true, upfront: true });
  assert.ok(found > 0);
});
