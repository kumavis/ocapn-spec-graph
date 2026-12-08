// Finding the session with a peer (PEER-DIAL-1 to PEER-DIAL-6) against a reference model, over
// random runs. Peer 'a' is under test; peers 'x', 'y' and 'z' are played by hand: they answer a's
// dials (or refuse them, or drop them), connect to 'a' themselves, start, abort with a reason
// ('CROSSED_HELLOS' among them) or disconnect. The application of 'a' enlivens sturdyrefs of them,
// each with its own swiss number. 'a''s turns are run all at once when the scheduler says so.
//
// At most one connection to each peer is up at a time, so the session engine never has to choose
// between two connections (crossed hellos between real peers are PEER-DIAL-7's, crossed.ts).
import { Harness, bytes, loc, CLOSE, SEED_G, SEED_R, SEED_M } from './harness.ts';
import type { CreatePeer, RawPeer, Half, Dial } from './harness.ts';
import { prng, below, choose, linkDiscipline } from './network.ts';
import type { Rand } from './network.ts';
import { sturdyRef, samePeer } from '../../locators/index.ts';
import type { Ref } from '../../session/index.ts';
import type { Connection } from '../index.ts';

const NAMES = ['x', 'y', 'z'];
const SEEDS: Record<string, string> = { x: SEED_G, y: SEED_R, z: SEED_M };
const ABORT_REASONS = ['CROSSED_HELLOS', 'go away', 'CROSSED_HELLOS', 'no thanks'];

interface MReq { readonly id: number; readonly swiss: string; readonly p: Ref; state: 'waiting' | 'ran' | 'failed'; wire: string; reason: string }
interface MConn {
  readonly name: string;
  readonly raw: RawPeer;
  readonly wire: Half;
  readonly dialled: boolean;
  readonly dial: MDial | undefined;
  state: 'handshaking' | 'established' | 'ended';
  reason: string;
}
interface MDial { readonly name: string; readonly conn: Connection; requests: MReq[]; pending: boolean; opened: boolean }

export interface DialOutcome { readonly problems: readonly string[]; readonly trace: readonly string[]; readonly hits: Readonly<Record<string, number>>; readonly transcript: readonly string[] }

export function dialRun(createPeer: CreatePeer, seed: number, steps: number): DialOutcome {
  const r: Rand = prng(seed);
  const h = new Harness(createPeer, false);
  const a = h.mk('a');
  const problems: string[] = [];
  const trace: string[] = [];
  const reqs: MReq[] = [];
  const dials: MDial[] = [];
  const conns: MConn[] = [];
  const ends: MConn[] = []; // sessions ended whose end turn has not run, in order
  const lateWires: Half[] = [];
  const hits: Record<string, number> = {
    'request runs at once on an established session': 0,
    'requests wait on a pending dial': 0,
    'dial served by an inbound session': 0,
    'late dialled connection closed': 0,
    'dial kept pending after CROSSED_HELLOS': 0,
    'dial failed by its session ending': 0,
    'dial refused': 0,
    'request ran, then its session ended': 0,
  };
  let nswiss = 0;
  const pendingDial = (n: string): MDial | undefined => dials.find((d) => d.name === n && d.pending);
  const live = (n: string): MConn | undefined => conns.find((c) => c.name === n && c.state !== 'ended');

  const run = (d: MDial, c: MConn): void => {
    d.pending = false;
    for (const q of d.requests) { q.state = 'ran'; q.wire = c.wire.label; }
    if (d.requests.length > 0) hits['requests wait on a pending dial']! += 1;
    d.requests = [];
  };
  const fail = (d: MDial, reason: string): void => {
    d.pending = false;
    for (const q of d.requests) { q.state = 'failed'; q.reason = reason; }
    d.requests = [];
  };
  const established = (c: MConn): void => {
    c.state = 'established';
    const d = pendingDial(c.name);
    if (d !== undefined) { run(d, c); if (!c.dialled) hits['dial served by an inbound session']! += 1; }
  };
  const ended = (c: MConn, reason: string): void => {
    if (c.state === 'established') for (const q of reqs) if (q.state === 'ran' && q.wire === c.wire.label) hits['request ran, then its session ended']! += 1;
    c.state = 'ended'; c.reason = reason; ends.push(c);
  };

  function enliven(): void {
    const n = choose(r, NAMES);
    const swiss = `k${nswiss++}`;
    const before = h.DIALLED.length;
    const p = a.enliven(sturdyRef(loc(n), bytes(swiss)));
    const q: MReq = { id: reqs.length, swiss, p, state: 'waiting', wire: '', reason: '' };
    reqs.push(q);
    const c = conns.find((x) => x.name === n && x.state === 'established');
    const d = pendingDial(n);
    const made = h.DIALLED.length - before;
    if (c !== undefined) { q.state = 'ran'; q.wire = c.wire.label; hits['request runs at once on an established session']! += 1; }
    else if (d !== undefined) d.requests.push(q);
    else {
      const dl = h.DIALLED[h.DIALLED.length - 1];
      if (made === 1 && dl !== undefined) {
        if (!samePeer(dl.peer, loc(n))) problems.push(`enliven of ${n}: dialled ${dl.peer.designator}`);
        dials.push({ name: n, conn: dl.conn, requests: [q], pending: true, opened: false });
      }
    }
    const want = c === undefined && d === undefined ? 1 : 0;
    if (made !== want) problems.push(`enliven of ${n}: options.dial called ${made} times before enliven returned, the model says ${want}`);
    trace.push(`enliven ${n} ${swiss}`);
  }

  function open(): void {
    const ready = h.DIALS.filter((d: Dial) => d.from === 'a');
    if (ready.length === 0) return;
    const d = choose(r, ready);
    const n = d.peer.designator;
    const md = dials.find((x) => x.conn === d.conn)!;
    if (md.pending && live(n) !== undefined) return; // one connection per peer at a time
    const how = below(r, 6);
    const i = h.DIALS.indexOf(d);
    if (how === 0) {
      h.refuse(i, 'no route');
      if (md.pending) { fail(md, 'no route'); hits['dial refused']! += 1; }
      trace.push(`dial to ${n} refused`);
      return;
    }
    const raw = h.raw(n, SEEDS[n]!, 'a', i);
    const wire = h.WIRES[h.WIRES.length - 1]!;
    md.opened = true;
    if (!md.pending) {
      lateWires.push(wire);
      hits['late dialled connection closed']! += 1;
      if (raw.conn.session !== undefined) problems.push(`a late dialled connection to ${n} has a session`);
      trace.push(`late dial to ${n} opened`);
      return;
    }
    conns.push({ name: n, raw, wire, dialled: true, dial: md, state: 'handshaking', reason: '' });
    trace.push(`dial to ${n} opened`);
  }

  function inbound(): void {
    const n = choose(r, NAMES);
    if (live(n) !== undefined) return;
    const raw = h.raw(n, SEEDS[n]!, 'a');
    const wire = h.WIRES[h.WIRES.length - 1]!;
    const c: MConn = { name: n, raw, wire, dialled: false, dial: undefined, state: 'handshaking', reason: '' };
    conns.push(c);
    raw.start();
    established(c);
    trace.push(`inbound from ${n}`);
  }

  function start(): void {
    const hs = conns.filter((x) => x.state === 'handshaking');
    if (hs.length === 0) return;
    const c = choose(r, hs);
    c.raw.start();
    established(c);
    trace.push(`${c.name} started on a dialled connection`);
  }

  function end(): void {
    const ls = conns.filter((x) => x.state !== 'ended');
    if (ls.length === 0) return;
    const c = choose(r, ls);
    if (below(r, 3) === 0) {
      c.raw.conn.closed();
      ended(c, 'disconnected');
      trace.push(`${c.name} disconnected (${c.dialled ? 'dialled' : 'inbound'})`);
    } else {
      const reason = choose(r, ABORT_REASONS);
      c.raw.send({ type: 'op:abort', reason });
      ended(c, reason);
      trace.push(`${c.name} aborted ${reason} (${c.dialled ? 'dialled' : 'inbound'})`);
    }
  }

  function turns(): void {
    h.tn('a');
    // PEER-END-2, PEER-DIAL-5: the end turns, in order.
    for (const c of ends) {
      if (!c.dialled || c.dial === undefined || !c.dial.pending) continue;
      if (c.reason === 'CROSSED_HELLOS') { hits['dial kept pending after CROSSED_HELLOS']! += 1; continue; }
      fail(c.dial, c.reason);
      hits['dial failed by its session ending']! += 1;
    }
    ends.length = 0;
    trace.push('turns');
  }

  function compare(step: number): void {
    const fetches = new Map<string, string[]>();
    for (const [label, item] of h.OUT) {
      if (item === CLOSE || item.type !== 'op:deliver') continue;
      const [m, sw] = item.args;
      if (typeof m === 'symbol' && Symbol.keyFor(m) === 'fetch' && sw instanceof Uint8Array) {
        const l = fetches.get(label) ?? [];
        l.push(new TextDecoder().decode(sw));
        fetches.set(label, l);
      }
    }
    const want = new Map<string, string[]>();
    for (const q of reqs) if (q.state === 'ran') { const l = want.get(q.wire) ?? []; l.push(q.swiss); want.set(q.wire, l); }
    const show = (m: Map<string, string[]>): string => [...m].sort(([x], [y]) => (x < y ? -1 : 1)).map(([k, v]) => `${k}=${v.join(',')}`).join(' ');
    if (show(fetches) !== show(want)) problems.push(`step ${step}: fetches ${show(fetches)}, the model says ${show(want)}`);
    for (const q of reqs) {
      if (q.state !== 'failed') continue;
      const s = h.st('a', q.p);
      if (s !== `broken err(${JSON.stringify(q.reason)})`) problems.push(`step ${step}: request ${q.swiss} is ${s}, the model says it failed with ${q.reason}`);
    }
    for (const q of reqs) {
      if (q.state !== 'waiting') continue;
      const s = h.st('a', q.p);
      if (s !== 'pending') problems.push(`step ${step}: waiting request ${q.swiss} is ${s}`);
    }
    for (const w of lateWires) {
      const items = h.OUT.filter(([l]) => l === w.label).map(([, it]) => (it === CLOSE ? 'close' : 'op'));
      if (items.join() !== 'close') problems.push(`step ${step}: a late dialled connection got ${items.join() || 'nothing'}, not one close()`);
    }
    for (const c of conns) {
      const st = c.raw.conn.session?.state;
      if (st !== c.state) problems.push(`step ${step}: a session with ${c.name} is ${st ?? 'missing'}, the model says ${c.state}`);
    }
    const nd = h.DIALLED.length;
    if (nd !== dials.length) problems.push(`step ${step}: ${nd} dials, the model says ${dials.length}`);
  }

  for (let i = 0; i < steps && problems.length === 0; i++) {
    const c = below(r, 20);
    if (c < 6) enliven(); else if (c < 9) open(); else if (c < 11) start(); else if (c < 13) inbound(); else if (c < 16) end(); else turns();
    compare(i);
  }
  turns();
  compare(steps);
  // PEER-DIAL-6: a request that ran is not run again, and fails once its session has ended.
  for (const q of reqs) {
    if (q.state !== 'ran') continue;
    const c = conns.find((x) => x.wire.label === q.wire);
    if (c?.state === 'ended' && !h.st('a', q.p).startsWith('broken')) problems.push(`request ${q.swiss} ran on a session that ended and is ${h.st('a', q.p)}`);
  }
  const ld = linkDiscipline(h);
  if (ld !== undefined) problems.push(ld);
  if (problems.length > 0) problems.push(`trace: ${trace.join(' | ')}`);
  return { problems, trace, hits, transcript: [...h.OUT.map((x) => h.show(x)), ...reqs.map((q) => `${q.swiss}: ${h.st('a', q.p)}`)] };
}
