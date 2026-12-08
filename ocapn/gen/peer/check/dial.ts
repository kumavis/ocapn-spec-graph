// Dials against a model (PEER-DIAL-1 to PEER-DIAL-6, PEER-REF-2, PEER-CONN-3, PEER-CONN-5, PEER-CLOSE-1,
// PEER-CLOSE-2): one peer `a` of the unit whose every connection is played by hand. The model takes what
// the session engine decides (which session is established or ends, and why) from the sessions
// themselves, and predicts what this unit does with it: dial calls, where and when each request runs or
// fails, which links are closed. End turns are run at bounds, as in exporter.ts.
import type { Peer, Connection } from '../index.ts';
import type { Ref, Session } from '../../session/index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { symbol } from '../../syrup/index.ts';
import { Net, RawPeer, loc, bytes, rawKey, errText, toHex } from './net.ts';
import type { UnitModule, Half } from './net.ts';
import { Rng } from './prng.ts';

export const REMOTES = ['m', 'n'] as const;

interface MDial { readonly peer: string; readonly conn: DConn; readonly requests: MReq[]; pending: boolean }
type ReqState = { readonly kind: 'waiting' } | { readonly kind: 'ran'; readonly on: DConn } | { readonly kind: 'failed'; readonly reason: string };
interface MReq { readonly id: number; readonly peer: string; readonly swiss: Uint8Array; readonly ref: Ref; state: ReqState }

export interface DConn {
  readonly id: number;
  readonly conn: Connection;
  readonly dialled: boolean;
  readonly peer: string;
  dial: MDial | undefined;
  raw: RawPeer | undefined;
  /** dialled: opened or failed (the transport's first call); accepted: always true. */
  opened: boolean;
  failedFirst: boolean;
  started: boolean;
  transportClosed: boolean;
  /** Model: the unit closes this link without a session (late open, or open after close). */
  closedAtOnce: boolean;
  wasEstablished: boolean;
  ended: boolean;
}

export interface Stats { [k: string]: number }

export class DialWorld {
  readonly net: Net;
  readonly a: Peer;
  readonly rng: Rng;
  readonly seed: number;
  readonly conns: DConn[] = [];
  readonly reqs: MReq[] = [];
  readonly dials: MDial[] = [];
  closed: string | undefined;
  readonly log: string[] = [];
  readonly stats: Stats = {};
  private endQueue: { bound: number; conn: DConn; reason: string }[] = [];
  private nkey = 0;
  private dialCalls = 0;

  constructor(unit: UnitModule, seed: number) {
    this.seed = seed;
    this.rng = new Rng(seed);
    this.net = new Net(unit);
    this.a = this.net.mk('a');
  }

  private count(k: string): void { this.stats[k] = (this.stats[k] ?? 0) + 1; }
  private pending(peer: string): MDial | undefined { return this.dials.find((d) => d.pending && d.peer === peer); }
  private enq(): number { return this.net.enqueued.get('a')!; }
  private fail(d: MDial, reason: string): void {
    d.pending = false;
    for (const r of d.requests) if (r.state.kind === 'waiting') r.state = { kind: 'failed', reason };
  }
  private connOf(s: Session): DConn | undefined { return this.conns.find((c) => c.conn.session === s); }

  /** Observes the sessions after a call: those newly established run the pending dial; those newly ended close their link. */
  private observe(): void {
    for (const c of this.conns) {
      const s = c.conn.session;
      if (s === undefined) continue;
      if (!c.wasEstablished && s.state === 'established') {
        c.wasEstablished = true;
        const d = this.pending(s.peerLocation!.designator);
        if (d !== undefined) {
          d.pending = false;
          for (const r of d.requests) if (r.state.kind === 'waiting') r.state = { kind: 'ran', on: c };
          this.count(c === d.conn ? 'served-by-own' : 'served-by-other');
        }
      }
      if (!c.ended && s.state === 'ended') {
        c.ended = true;
        this.endQueue.push({ bound: this.enq(), conn: c, reason: s.endReason! });
        if (c.dialled && c.dial!.pending) this.count(s.endReason === 'CROSSED_HELLOS' ? 'ended-crossed-pending' : 'ended-other-pending');
      }
    }
  }

  enliven(peer: string): void {
    const id = this.reqs.length;
    const swiss = bytes(`q${id}`);
    const ref = this.a.enliven(sturdyRef(loc(peer), swiss));
    const r: MReq = { id, peer, swiss, ref, state: { kind: 'waiting' } };
    this.reqs.push(r);
    this.log.push(`enliven ${peer} q${id}`);
    if (this.closed !== undefined) { r.state = { kind: 'failed', reason: this.closed }; return; }
    const est = this.a.vat.sessions.find((s) => s.state === 'established' && s.peerLocation!.designator === peer);
    if (est !== undefined) { r.state = { kind: 'ran', on: this.connOf(est)! }; this.count('ran-at-once'); return; }
    const d = this.pending(peer);
    if (d !== undefined) { d.requests.push(r); this.count('appended'); return; }
    // A new dial: the transport's Connection is the one given to `dial`.
    const rec = this.net.allDials[this.dialCalls];
    if (rec === undefined) throw new Error(`no dial call for q${id}`);
    this.dialCalls += 1;
    const c: DConn = {
      id: this.conns.length, conn: rec.conn, dialled: true, peer, dial: undefined, raw: undefined, opened: false, failedFirst: false,
      started: false, transportClosed: false, closedAtOnce: false, wasEstablished: false, ended: false,
    };
    const nd: MDial = { peer, conn: c, requests: [r], pending: true };
    c.dial = nd;
    this.conns.push(c);
    this.dials.push(nd);
  }

  private dialIndex(c: DConn): number { return this.net.dials.findIndex((d) => d.conn === c.conn); }

  serve(c: DConn): void {
    const raw = this.net.raw(c.peer, rawKey(this.seed, this.nkey++), 'a', this.dialIndex(c));
    c.raw = raw; c.opened = true;
    this.log.push(`serve c${c.id}`);
    if (this.closed !== undefined || !c.dial!.pending) { c.closedAtOnce = true; this.count(this.closed !== undefined ? 'open-after-close' : 'late-open'); }
    this.observe();
  }

  refuse(c: DConn, reason: string): void {
    this.net.refuse(this.dialIndex(c), reason);
    c.opened = true; c.failedFirst = true;
    this.log.push(`refuse c${c.id} ${reason}`);
    if (c.dial!.pending) { this.fail(c.dial!, reason); this.count('refused-pending'); }
    this.observe();
  }

  inbound(peer: string): void {
    const raw = this.net.raw(peer, rawKey(this.seed, this.nkey++), 'a');
    const c: DConn = {
      id: this.conns.length, conn: raw.conn, dialled: false, peer, dial: undefined, raw, opened: true, failedFirst: false,
      started: false, transportClosed: false, closedAtOnce: this.closed !== undefined, wasEstablished: false, ended: false,
    };
    this.conns.push(c);
    this.log.push(`inbound c${c.id} ${peer}`);
    this.observe();
  }

  start(c: DConn, wrong: boolean): void {
    c.started = true;
    c.raw!.start(wrong ? loc('w') : loc(c.peer));
    this.log.push(`start c${c.id}${wrong ? ' wrong' : ''}`);
    this.observe();
  }

  abort(c: DConn, reason: string): void {
    c.raw!.abort(reason);
    this.log.push(`abort c${c.id} ${reason}`);
    this.observe();
  }

  transportClose(c: DConn): void {
    c.transportClosed = true;
    c.conn.closed();
    this.log.push(`closed c${c.id}`);
    this.observe();
  }

  /** `failed` on a dialled Connection whose link this unit has closed (PEER-DIAL-4). */
  failAfter(c: DConn, reason: string): void {
    c.conn.failed(reason);
    this.log.push(`failed c${c.id} ${reason}`);
    if (c.dial!.pending) { this.fail(c.dial!, reason); this.count(c.ended && !this.endRan(c) ? 'failed-before-end-turn' : 'failed-pending'); }
    else this.count(this.pending(c.peer) !== undefined ? 'failed-old-while-new' : 'failed-served');
    this.observe();
  }

  private endRan(c: DConn): boolean { return !this.endQueue.some((e) => e.conn === c); }

  bounds(): number[] {
    const ran = this.net.ran.get('a')!;
    return [...new Set(this.endQueue.map((e) => e.bound).filter((b) => b > ran))];
  }

  runTo(bound: number): void {
    while (this.net.ran.get('a')! < bound) this.net.runTurn('a');
    this.log.push(`turns to ${bound}`);
    while (this.endQueue.length > 0 && this.endQueue[0]!.bound <= bound) {
      const e = this.endQueue.shift()!;
      const d = e.conn.dial;
      // PEER-END-2 then PEER-DIAL-5.
      if (d !== undefined && d.pending && e.reason !== 'CROSSED_HELLOS') { this.fail(d, e.reason); this.count('dial5-failed'); }
      else if (d !== undefined && d.pending) this.count('dial5-kept');
    }
    this.observe();
  }

  runAll(): void {
    this.net.tn('a');
    const b = this.enq();
    this.runTo(b);
  }

  close(reason: string): void {
    this.log.push(`close ${reason}`);
    if (this.closed === undefined) {
      this.closed = reason;
      for (const d of this.dials) if (d.pending) this.fail(d, reason);
    }
    this.a.close(reason);
    this.observe();
  }

  /** Compares the unit's observable state with the model; returns the differences. */
  check(): string[] {
    const diffs: string[] = [];
    if (this.net.allDials.length !== this.dialCalls) diffs.push(`dial called ${this.net.allDials.length} times, model ${this.dialCalls}`);
    this.net.allDials.forEach((d, i) => {
      const c = this.conns.filter((x) => x.dialled)[i];
      if (c === undefined || d.peer.designator !== c.peer) diffs.push(`dial ${i} for ${d.peer.designator}`);
    });
    const fetches = new Map<string, string[]>();
    for (const c of this.conns) {
      const w: Half | undefined = c.raw?.wire;
      if (w === undefined) continue;
      for (const op of w.sent) {
        if (op.type === 'op:deliver' && op.to.type === 'desc:export' && op.to.position === 0 && op.args[0] === symbol('fetch') && op.args[1] instanceof Uint8Array) {
          const k = toHex(op.args[1]);
          fetches.set(k, [...(fetches.get(k) ?? []), w.label]);
        }
      }
      const wantClosed = c.closedAtOnce || c.ended;
      if (w.closes !== (wantClosed ? 1 : 0)) diffs.push(`c${c.id}: link closed ${w.closes} times, model ${wantClosed ? 1 : 0}`);
      if (c.closedAtOnce && c.conn.session !== undefined) diffs.push(`c${c.id}: a session on a link closed at once`);
      if (c.dialled && !c.opened && c.conn.session !== undefined) diffs.push(`c${c.id}: a session before opened`);
      if (!c.dialled && !c.started && w.sent.some((op) => op.type === 'op:start-session')) diffs.push(`c${c.id}: an accepted session sent its start before the other peer's`);
      if (c.dialled && c.opened && !c.failedFirst && !c.closedAtOnce) {
        const s = c.conn.session;
        if (s === undefined) diffs.push(`c${c.id}: no session after opened`);
        else if (w.sent[0]?.type !== 'op:start-session') diffs.push(`c${c.id}: dialled session did not send its start first`);
      }
    }
    for (const r of this.reqs) {
      const fs = fetches.get(toHex(r.swiss)) ?? [];
      const s = this.a.vat.settlement(r.ref);
      const name = `q${r.id} (${r.peer})`;
      if (r.state.kind === 'waiting') {
        if (fs.length !== 0) diffs.push(`${name}: fetched, model waiting`);
        if (s.state !== 'pending') diffs.push(`${name}: ${s.state}, model waiting`);
      } else if (r.state.kind === 'ran') {
        const want = r.state.on.raw!.wire.label;
        if (fs.length !== 1 || fs[0] !== want) diffs.push(`${name}: fetched on [${fs.join(',')}], model ${want}`);
        if (!r.state.on.ended && s.state !== 'pending') diffs.push(`${name}: ${s.state} while its session is live`);
      } else {
        if (fs.length !== 0) diffs.push(`${name}: fetched, model failed`);
        if (s.state !== 'broken' || errText(s.reason) !== r.state.reason) diffs.push(`${name}: ${JSON.stringify(s)}, model broken ${r.state.reason}`);
      }
    }
    // Requests run on one session are fetched in the order they were added.
    for (const c of this.conns) {
      const w = c.raw?.wire;
      if (w === undefined) continue;
      const order = w.sent.filter((op) => op.type === 'op:deliver' && op.args[0] === symbol('fetch')).map((op) => (op.type === 'op:deliver' && op.args[1] instanceof Uint8Array ? toHex(op.args[1]) : ''));
      const model = this.reqs.filter((r) => r.state.kind === 'ran' && r.state.on === c).map((r) => toHex(r.swiss));
      if (JSON.stringify(order) !== JSON.stringify(model)) diffs.push(`c${c.id}: fetch order differs from the order requests were added`);
    }
    if (this.closed !== undefined) {
      for (const c of this.conns) if (c.conn.session !== undefined && c.conn.session.state !== 'ended') diffs.push(`c${c.id}: a session not ended after close`);
    }
    diffs.push(...this.net.violations());
    return diffs;
  }

  /** One random event that the transport contract allows; false when none was possible. */
  step(): boolean {
    const rng = this.rng;
    const r = rng.next();
    const live = this.conns.filter((c) => c.conn.session !== undefined && c.conn.session.state !== 'ended' && !c.transportClosed);
    const unopened = this.conns.filter((c) => c.dialled && !c.opened);
    const closedDialled = this.conns.filter((c) => c.dialled && c.raw !== undefined && c.raw.wire.closes > 0);
    if (r < 0.22) { this.enliven(rng.pick(REMOTES)); return true; }
    if (r < 0.36 && unopened.length > 0) { this.serve(rng.pick(unopened)); return true; }
    if (r < 0.40 && unopened.length > 0) { this.refuse(rng.pick(unopened), 'refused'); return true; }
    if (r < 0.48) { this.inbound(rng.pick(REMOTES)); return true; }
    const unstarted = live.filter((c) => !c.started && c.conn.session!.state === 'handshaking');
    if (r < 0.62 && unstarted.length > 0) { this.start(rng.pick(unstarted), rng.bool(0.1)); return true; }
    if (r < 0.70 && live.length > 0) { this.abort(rng.pick(live), rng.bool(0.6) ? 'CROSSED_HELLOS' : 'go away'); return true; }
    if (r < 0.74 && live.length > 0) { this.transportClose(rng.pick(live)); return true; }
    if (r < 0.84 && closedDialled.length > 0) { this.failAfter(rng.pick(closedDialled), rng.bool() ? 'timeout' : 'again'); return true; }
    if (r < 0.99) { const b = this.bounds(); if (b.length > 0) { this.runTo(rng.pick(b)); return true; } return false; }
    if (this.closed === undefined && rng.bool(0.3)) { this.close('bye'); return true; }
    return false;
  }
}
