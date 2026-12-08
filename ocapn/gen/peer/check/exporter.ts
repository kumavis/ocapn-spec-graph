// The Exporter's gift table: a world of one peer `a` of the unit and sessions played by hand, and a
// reference model of PEER-EXP-1 to PEER-EXP-5, PEER-END-1 and PEER-END-2 that predicts every answer.
//
// Turns. A delivery to the bootstrap object is handled in a turn (session Contract, *Bootstrap methods*),
// and the end turn of PEER-END-1 is passed to `enqueue` inside the call that ends the session. The world
// records, for each call it makes into the peer, how many turns had been enqueued when it returned, and
// runs turns only up to such a bound, so that when it stops every turn a call created has run or none has.
// Turns run in the order received, so the model takes the deliveries and end turns in the order of the
// calls that created them.
import type { Peer } from '../index.ts';
import type { KeyPair } from '../../crypto/index.ts';
import { publicId, keyPairFromSeed } from '../../crypto/index.ts';
import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope, Op } from '../../messages/index.ts';
import { signEnvelope, descToSyrup } from '../../messages/index.ts';
import { symbol, record } from '../../syrup/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { Net, RawPeer, loc, bytes, toHex, rawKey, deliverOp, toE, E, answersIn, errText, importObjectPos, isVoid } from './net.ts';
import type { UnitModule } from './net.ts';
import { Rng } from './prng.ts';

export const GIFT_OBJECTS = ['o0', 'o1', 'o2', 'o3'] as const;
/** The receiver key every give names (the vector harness's SEED_M). */
export const RECEIVER: KeyPair = keyPairFromSeed(Uint8Array.from(Buffer.from('c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7', 'hex')));
const STRANGER: KeyPair = keyPairFromSeed(new Uint8Array(32).fill(7));

export interface XSess {
  readonly idx: number;
  readonly raw: RawPeer;
  readonly sid: Uint8Array;
  readonly pid: Uint8Array;
  alive: boolean;
  /** Model: kept by PEER-END-1 (ended, holding gifts). */
  kept: boolean;
  /** Model: handoff counts used on this session. */
  used: Set<number>;
  nextIO: number;
  /** The unit's export position of each gift object on this session, learned by fetching it. */
  readonly objAt: Map<number, string>;
  readonly posOf: Map<string, number>;
}

export type Expect =
  | { readonly kind: 'fulfill'; readonly obj: string }
  | { readonly kind: 'break'; readonly reason: string }
  | { readonly kind: 'void' }
  | { readonly kind: 'waiting' }
  | { readonly kind: 'dropped' }
  | { readonly kind: 'none' }
  | { readonly kind: 'undecided' };

export type DepositFault = 'arity2' | 'arity4' | 'strid' | 'long' | 'notref';
export interface DepositSpec { readonly kind: 'deposit'; readonly g: number; readonly id: Uint8Array; readonly obj: string; readonly fault?: DepositFault }

/** The faults a withdrawal can carry, in the order of PEER-EXP-3's checks. */
export const WD_FAULTS = ['args', 'rsession', 'rside', 'rsig', 'unknown', 'gside', 'gsig', 'count'] as const;
export type WdFault = typeof WD_FAULTS[number];
export interface WithdrawSpec {
  readonly kind: 'withdraw';
  readonly x: number;
  /** The gifter session the give names, by index; ignored with fault 'unknown'. */
  readonly g: number;
  readonly id: Uint8Array;
  readonly count: number;
  readonly faults: ReadonlySet<WdFault>;
  /** With fault 'args': which malformed argument list. */
  readonly argsVariant?: number;
}

export interface Msg { readonly sess: number; readonly resolveMe: number; readonly spec: DepositSpec | WithdrawSpec; expect: Expect }

type LogicalEv = { readonly bound: number; readonly kind: 'msg'; readonly msg: Msg } | { readonly bound: number; readonly kind: 'end'; readonly sess: number };

const giftKey = (g: number, id: Uint8Array): string => `${g}:${toHex(id)}`;

export class ExporterWorld {
  readonly net: Net;
  readonly a: Peer;
  readonly sess: XSess[] = [];
  readonly msgs: Msg[] = [];
  /** Model: gifts held, by (gifter session, gift id), in deposit order. */
  readonly gifts = new Map<string, string>();
  /** Model: withdrawals waiting, by key, in the order they were received. */
  readonly waiting = new Map<string, Msg>();
  private queue: LogicalEv[] = [];
  readonly log: string[] = [];

  constructor(unit: UnitModule, sessions: number, tag: number) {
    this.net = new Net(unit);
    this.a = this.net.mk('a');
    GIFT_OBJECTS.forEach((o) => { this.a.register(bytes(o), this.a.vat.makeObject(() => o)); });
    for (let i = 0; i < sessions; i++) this.addSession(tag);
    this.net.tn('a');
    for (const s of this.sess) {
      for (const ans of answersIn(s.raw.wire.sent)) {
        const pos = importObjectPos(ans.value);
        const o = GIFT_OBJECTS[ans.resolveMe - 1];
        if (pos === undefined || o === undefined) throw new Error('setup: fetch not fulfilled with an export');
        s.objAt.set(pos, o); s.posOf.set(o, pos);
      }
      if (s.posOf.size !== GIFT_OBJECTS.length) throw new Error('setup: not every object fetched');
    }
  }

  private addSession(tag: number): void {
    const idx = this.sess.length;
    const raw = this.net.raw(`s${idx}`, rawKey(tag, idx), 'a');
    raw.start();
    const S = raw.conn.session;
    if (S === undefined || S.state !== 'established' || S.sessionId === undefined) throw new Error('setup: session not established');
    const s: XSess = {
      idx, raw, sid: S.sessionId, pid: publicId(raw.kp.publicKey), alive: true, kept: false, used: new Set(),
      nextIO: 1, objAt: new Map(), posOf: new Map(),
    };
    this.sess.push(s);
    GIFT_OBJECTS.forEach((o) => { raw.send(deliverOp(toE(0), [symbol('fetch'), bytes(o)], false, s.nextIO++)); });
  }

  private enq(): number { return this.net.enqueued.get('a')!; }

  // ---------- calls into the peer ----------

  deposit(spec: DepositSpec): Msg {
    const s = this.sess[spec.g]!;
    const k = s.nextIO++;
    const ref = E(s.posOf.get(spec.obj)!);
    let args: SyrupValue[];
    switch (spec.fault) {
      case 'arity2': args = [symbol('deposit-gift'), spec.id]; break;
      case 'arity4': args = [symbol('deposit-gift'), spec.id, ref, 'x']; break;
      case 'strid': args = [symbol('deposit-gift'), 'id', ref]; break;
      case 'long': args = [symbol('deposit-gift'), new Uint8Array(1025), ref]; break;
      case 'notref': args = [symbol('deposit-gift'), spec.id, 'x']; break;
      default: args = [symbol('deposit-gift'), spec.id, ref];
    }
    const msg: Msg = { sess: spec.g, resolveMe: k, spec, expect: { kind: 'undecided' } };
    this.msgs.push(msg);
    s.raw.send(deliverOp(toE(0), args, false, k));
    this.queue.push({ bound: this.enq(), kind: 'msg', msg });
    this.log.push(`dep s${spec.g} ${toHex(spec.id).slice(0, 8)} ${spec.obj} ${spec.fault ?? ''}`);
    return msg;
  }

  envelope(spec: WithdrawSpec): DescSigEnvelope<DescHandoffReceive> {
    const x = this.sess[spec.x]!;
    const f = spec.faults;
    const gs = f.has('unknown') ? undefined : this.sess[spec.g]!;
    const give: DescHandoffGive = {
      type: 'desc:handoff-give', receiverKey: RECEIVER.publicKey, exporterLocation: loc('a'),
      session: gs === undefined ? new Uint8Array(32).fill(0x11) : gs.sid,
      gifterSide: f.has('gside') || gs === undefined ? publicId(STRANGER.publicKey) : gs.pid,
      giftId: spec.id,
    };
    const signedGive = signEnvelope(f.has('gsig') || gs === undefined ? STRANGER.privateKey : gs.raw.kp.privateKey, give);
    const other = this.sess.find((s) => s.idx !== x.idx);
    const receive: DescHandoffReceive = {
      type: 'desc:handoff-receive',
      receivingSession: f.has('rsession') ? (other !== undefined ? other.sid : new Uint8Array(32).fill(0x22)) : x.sid,
      receivingSide: f.has('rside') ? publicId(STRANGER.publicKey) : x.pid,
      handoffCount: spec.count, signedGive,
    };
    return signEnvelope(f.has('rsig') ? STRANGER.privateKey : RECEIVER.privateKey, receive);
  }

  withdraw(spec: WithdrawSpec): Msg {
    const x = this.sess[spec.x]!;
    const k = x.nextIO++;
    const env = this.envelope(spec);
    let args: SyrupValue[] = [symbol('withdraw-gift'), descToSyrup(env)];
    if (spec.faults.has('args')) {
      switch ((spec.argsVariant ?? 0) % 5) {
        case 0: args = [symbol('withdraw-gift'), 'x']; break;
        case 1: args = [symbol('withdraw-gift'), descToSyrup(env), 'x']; break;
        case 2: args = [symbol('withdraw-gift')]; break;
        case 3: args = [symbol('withdraw-gift'), descToSyrup(env.signed)]; break;
        default: args = [symbol('withdraw-gift'), record(symbol('not-a-descriptor'), [1n])];
      }
    }
    const msg: Msg = { sess: spec.x, resolveMe: k, spec, expect: { kind: 'undecided' } };
    this.msgs.push(msg);
    x.raw.send(deliverOp(toE(0), args, false, k));
    this.queue.push({ bound: this.enq(), kind: 'msg', msg });
    this.log.push(`wd s${spec.x} g${spec.g} ${toHex(spec.id).slice(0, 8)} n${spec.count} [${[...spec.faults].join(',')}]`);
    return msg;
  }

  /** Ends session `i` from the other side: an op:abort, or the transport's closed(). */
  end(i: number, how: 'abort' | 'closed'): void {
    const s = this.sess[i]!;
    if (how === 'abort') s.raw.abort('bye'); else s.raw.conn.closed();
    this.log.push(`end s${i} ${how}`);
    // Model of PEER-END-1, inside the call that ends the session.
    s.alive = false;
    s.kept = [...this.gifts.keys()].some((k) => k.startsWith(`${i}:`));
    for (const [k, m] of [...this.waiting]) if (m.sess === i) { this.waiting.delete(k); m.expect = { kind: 'dropped' }; }
    s.used = new Set();
    this.queue.push({ bound: this.enq(), kind: 'end', sess: i });
  }

  /** The bounds at which turns may stop: those of the calls whose turns have not all run. */
  bounds(): number[] {
    const ran = this.net.ran.get('a')!;
    return [...new Set(this.queue.map((e) => e.bound).filter((b) => b > ran))];
  }

  /** Runs the peer's turns, in order, until `bound` turns have run, and the model's events up to it. */
  runTo(bound: number): void {
    while (this.net.ran.get('a')! < bound) this.net.runTurn('a');
    this.log.push(`turns to ${bound}`);
    while (this.queue.length > 0 && this.queue[0]!.bound <= bound) this.model(this.queue.shift()!);
  }

  runAll(): void {
    this.net.tn('a');
    this.log.push('turns all');
    while (this.queue.length > 0) this.model(this.queue.shift()!);
  }

  // ---------- the model ----------

  private model(e: LogicalEv): void {
    if (e.kind === 'end') {
      // PEER-END-2: break every withdrawal waiting under the ended gifter session, in received order.
      for (const [k, m] of [...this.waiting]) {
        if (k.startsWith(`${e.sess}:`)) { this.waiting.delete(k); m.expect = { kind: 'break', reason: 'gifter session ended' }; }
      }
      return;
    }
    const m = e.msg;
    const x = this.sess[m.sess]!;
    if (!x.alive) { m.expect = { kind: 'none' }; return; } // session Contract, *Ended sessions*
    const spec = m.spec;
    if (spec.kind === 'deposit') { m.expect = this.modelDeposit(x, spec); return; }
    m.expect = this.modelWithdraw(x, spec, m);
  }

  private modelDeposit(x: XSess, spec: DepositSpec): Expect {
    if (spec.fault !== undefined) return { kind: 'break', reason: 'bad deposit-gift arguments' };
    const k = giftKey(x.idx, spec.id);
    if (this.gifts.has(k)) return { kind: 'break', reason: 'gift id in use' };
    const w = this.waiting.get(k);
    if (w !== undefined) { this.waiting.delete(k); w.expect = { kind: 'fulfill', obj: spec.obj }; } else this.gifts.set(k, spec.obj);
    return { kind: 'void' };
  }

  /** The reason PEER-EXP-3 refuses with, or undefined when every check passes. */
  refusal(x: XSess, spec: WithdrawSpec): string | undefined {
    const f = spec.faults;
    if (f.has('args')) return 'bad withdraw-gift arguments';
    if (f.has('rsession')) return 'wrong receiving session';
    if (f.has('rside')) return 'wrong receiving side';
    if (f.has('rsig')) return 'bad handoff-receive signature';
    const g = f.has('unknown') ? undefined : this.sess[spec.g]!;
    if (g === undefined || !(g.alive || g.kept)) return 'unknown gifter session';
    if (f.has('gside')) return 'wrong gifter side';
    if (f.has('gsig')) return 'bad handoff-give signature';
    if (x.used.has(spec.count)) return 'handoff count reused';
    const k = giftKey(g.idx, spec.id);
    if (this.waiting.has(k)) return 'gift already claimed';
    if (!g.alive && !this.gifts.has(k)) return 'gifter session ended';
    return undefined;
  }

  private modelWithdraw(x: XSess, spec: WithdrawSpec, m: Msg): Expect {
    const r = this.refusal(x, spec);
    if (r !== undefined) return { kind: 'break', reason: r };
    const g = this.sess[spec.g]!;
    x.used.add(spec.count);
    const k = giftKey(g.idx, spec.id);
    const obj = this.gifts.get(k);
    if (obj !== undefined) {
      this.gifts.delete(k);
      if (!g.alive && ![...this.gifts.keys()].some((q) => q.startsWith(`${g.idx}:`))) g.kept = false;
      return { kind: 'fulfill', obj };
    }
    this.waiting.set(k, m);
    return { kind: 'waiting' };
  }

  // ---------- observation ----------

  /** Compares what the peer answered on each session with the model; returns the differences. */
  compare(final: boolean): string[] {
    const diffs: string[] = [];
    for (const s of this.sess) {
      const seen = new Map<number, Expect>();
      for (const ans of answersIn(s.raw.wire.sent)) {
        if (ans.resolveMe <= GIFT_OBJECTS.length) continue;
        let got: Expect;
        if (ans.kind === 'break') got = { kind: 'break', reason: errText(ans.value) ?? '?' };
        else if (isVoid(ans.value)) got = { kind: 'void' };
        else {
          const pos = importObjectPos(ans.value);
          got = { kind: 'fulfill', obj: pos === undefined ? '?' : (s.objAt.get(pos) ?? `?pos${pos}`) };
        }
        if (seen.has(ans.resolveMe)) diffs.push(`s${s.idx} k${ans.resolveMe}: answered twice`);
        seen.set(ans.resolveMe, got);
      }
      for (const m of this.msgs) {
        if (m.sess !== s.idx) continue;
        const want = m.expect;
        const got = seen.get(m.resolveMe);
        const decided = want.kind === 'fulfill' || want.kind === 'break' || want.kind === 'void';
        const name = `s${s.idx} k${m.resolveMe} ${m.spec.kind}`;
        if (got !== undefined) {
          if (!decided || JSON.stringify(got) !== JSON.stringify(want)) diffs.push(`${name}: got ${JSON.stringify(got)}, model ${JSON.stringify(want)}`);
        } else if (s.alive && decided) {
          diffs.push(`${name}: no answer, model ${JSON.stringify(want)}`);
        }
      }
      if (final && s.alive && s.raw.wire.closes !== 0) diffs.push(`s${s.idx}: link closed while its session is live`);
      if (!s.alive && s.raw.wire.closes !== 1) diffs.push(`s${s.idx}: ended, link closed ${s.raw.wire.closes} times`);
    }
    diffs.push(...this.net.violations());
    return diffs;
  }
}

export function giftId(rng: Rng): Uint8Array {
  const pool = [bytes(''), bytes('a'), bytes('b'), bytes('c'), new Uint8Array(1024)];
  return rng.pick(pool);
}

/** One random run: sessions end and turns run at random points; returns the differences found. */
export function randomExporterRun(unit: UnitModule, seed: number, steps: number): { diffs: string[]; log: string[]; world: ExporterWorld } {
  const rng = new Rng(seed);
  const w = new ExporterWorld(unit, 3 + rng.int(3), seed);
  const diffs: string[] = [];
  for (let i = 0; i < steps; i++) {
    const alive = w.sess.filter((s) => s.alive);
    const r = rng.next();
    if (alive.length === 0) break;
    if (r < 0.28) {
      const g = rng.pick(alive).idx;
      const fault: DepositFault | undefined = rng.bool(0.1) ? rng.pick<DepositFault>(['arity2', 'arity4', 'strid', 'long', 'notref']) : undefined;
      w.deposit({ kind: 'deposit', g, id: giftId(rng), obj: rng.pick(GIFT_OBJECTS), ...(fault === undefined ? {} : { fault }) });
    } else if (r < 0.62) {
      const faults = new Set<WdFault>();
      for (const f of WD_FAULTS) if (rng.bool(f === 'count' ? 0 : 0.06)) faults.add(f);
      w.withdraw({ kind: 'withdraw', x: rng.pick(alive).idx, g: rng.int(w.sess.length), id: giftId(rng), count: rng.int(4), faults, argsVariant: rng.int(5) });
    } else if (r < 0.7 && alive.length > 1) {
      w.end(rng.pick(alive).idx, rng.bool() ? 'abort' : 'closed');
    } else if (r < 0.9) {
      const b = w.bounds();
      if (b.length > 0) w.runTo(rng.pick(b));
    } else {
      w.runAll();
      diffs.push(...w.compare(false));
    }
  }
  w.runAll();
  diffs.push(...w.compare(true));
  return { diffs, log: w.log, world: w };
}

export type { Op };
