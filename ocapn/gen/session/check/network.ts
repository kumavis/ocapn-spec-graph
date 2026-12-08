// A network of several vats of the unit in one process (not a check file):
// one session per ordered pair of connected vats, a FIFO queue of operations
// per ordered pair, each vat's turns run in the order queued (SES-TURN-1), and
// a seeded scheduler choosing which queued operation is received or which vat
// runs its next turn. An optional handoff layer, written against the hooks
// alone (SES-HOOK-1 to SES-HOOK-3), passes a Ref of one session to the peer of
// another: the export hook deposits it with its owner and returns a give, the
// import hook withdraws it; third-party handoffs are outside the unit, so this
// layer is the checks' own.
import type { Op } from '../../messages/index.ts';
import { samePeer } from '../../locators/index.ts';
import type { PeerLocator } from '../../locators/index.ts';
import { createVat, Ref } from '../index.ts';
import type { Vat, Session, Turn, Value, ValueList, HandoffDesc, Handler } from '../index.ts';
import { Rng, kp, loc, sym } from './fixtures.ts';

const text = (b: Uint8Array): string => new TextDecoder().decode(b);
const bytes = (s: string): Uint8Array => new TextEncoder().encode(s);

export interface NetNode {
  readonly idx: number;
  readonly vat: Vat;
  turns: Turn[];
  readonly sess: Map<number, Session>;
  readonly location: PeerLocator;
  readonly objects: Map<string, Ref>;
  readonly gifts: Map<string, Ref>;
  readonly waiting: Map<string, Ref>;
  giftCounter: number;
}

export interface NetStats { flushSent: number; flushAnswered: number; aborts: number; handoffs: number; ops: number; afterFlushTurn: number }

export class Net {
  readonly nodes: NetNode[] = [];
  readonly chans = new Map<string, Op[]>();
  readonly stats: NetStats = { flushSent: 0, flushAnswered: 0, aborts: 0, handoffs: 0, ops: 0, afterFlushTurn: 0 };
  /** per `${i}>${j}`: the answer position of each question i sent on it, by its resolver's export position */
  private readonly questionOf = new Map<string, Map<number, number>>();
  /** per `${i}>${j}`: the answer position of the question whose resolver a received op:flush names, by confirm position */
  private readonly flushedAt = new Map<string, Map<number, number>>();
  /** per `${i}>${j}`: answer positions of questions whose flush turn has run (its confirmation was emitted) */
  private readonly diverted = new Map<string, Set<number>>();
  /** confirm export positions of flushes sent on i->j and not yet answered, by `${i}>${j}` */
  private readonly confirms = new Map<string, Set<number>>();

  constructor(n: number, pairs: readonly (readonly [number, number])[], flush: boolean, handoff: boolean) {
    for (let i = 0; i < n; i++) {
      const sess = new Map<number, Session>();
      const node: NetNode = {
        idx: i, turns: [], sess, location: loc('vat-' + i), objects: new Map(), gifts: new Map(), waiting: new Map(), giftCounter: 0,
        vat: createVat({
          enqueue: (t) => { node.turns.push(t); },
          ...(handoff ? { exportHook: (ref: Ref, from: Session, to: Session) => this.exportHook(node, ref, from, to), importHook: (d: HandoffDesc, s: Session) => this.importHook(node, d, s) } : {}),
        }),
      };
      this.nodes.push(node);
    }
    for (const [a, b] of pairs) { this.open(a, b, flush); this.open(b, a, flush); }
    this.pump();
  }

  node(i: number): NetNode { const x = this.nodes[i]; if (x === undefined) throw new Error('no vat ' + i); return x; }
  session(i: number, j: number): Session { const s = this.node(i).sess.get(j); if (s === undefined) throw new Error(`no session ${i}->${j}`); return s; }

  private open(i: number, j: number, flush: boolean): void {
    const node = this.node(i);
    const key = `${i}>${j}`;
    this.chans.set(key, []);
    this.confirms.set(key, new Set());
    this.questionOf.set(key, new Map()); this.flushedAt.set(key, new Map()); this.diverted.set(key, new Set());
    const bootstrapMethods: Handler = (args) => this.bootstrapMethods(node, args);
    node.sess.set(j, node.vat.openSession({
      keyPair: kp(60 + 8 * i + j), location: node.location, flush, bootstrapMethods,
      fetch: (swiss) => node.objects.get(text(swiss)),
      output: (op) => { this.emitted(i, j, op); },
    }));
  }

  private emitted(i: number, j: number, op: Op): void {
    this.stats.ops++;
    this.chans.get(`${i}>${j}`)?.push(op);
    if (op.type === 'op:abort') this.stats.aborts++;
    if (op.type === 'op:flush') { this.stats.flushSent++; this.confirms.get(`${i}>${j}`)?.add(op.confirm.position); }
    if (op.type === 'op:deliver' && op.to.type === 'desc:export') {
      const pending = this.confirms.get(`${j}>${i}`);
      if (pending?.has(op.to.position) === true) { pending.delete(op.to.position); this.stats.flushAnswered++; }
      // SES-FL-3, SES-FL-4: once vat i's flush turn has confirmed, i sends nothing more addressed to that question
      const n = this.flushedAt.get(`${i}>${j}`)?.get(op.to.position);
      if (n !== undefined) this.diverted.get(`${i}>${j}`)?.add(n);
    }
    if (op.type === 'op:deliver' && typeof op.answerPos === 'number' && op.resolveMe !== false) this.questionOf.get(`${i}>${j}`)?.set(op.resolveMe.position, op.answerPos);
    if (op.type === 'op:deliver' && op.to.type === 'desc:answer' && this.diverted.get(`${i}>${j}`)?.has(op.to.position) === true) this.stats.afterFlushTurn++;
  }
  /** vat `to` receives op from vat `from`: notes an op:flush naming the resolver of one of `to`'s questions. */
  private received(to: number, from: number, op: Op): void {
    if (op.type !== 'op:flush') return;
    const n = this.questionOf.get(`${to}>${from}`)?.get(op.to.position);
    if (n !== undefined) this.flushedAt.get(`${to}>${from}`)?.set(op.confirm.position, n);
  }

  // ----- the handoff layer (the checks' own, through the hooks) -----
  private exportHook(node: NetNode, ref: Ref, from: Session, to: Session): HandoffDesc | undefined {
    const owner = from.peerLocation; const sid = from.sessionId; const rk = to.peerPublicKey;
    if (owner === undefined || sid === undefined || rk === undefined) return undefined;
    const gift = `g${node.idx}.${node.giftCounter++}`;
    node.vat.send(from.bootstrap(), [sym('deposit-gift'), bytes(gift), ref]);
    this.stats.handoffs++;
    return { type: 'desc:handoff-give', receiverKey: rk, exporterLocation: owner, session: sid, gifterSide: sid, giftId: bytes(gift) };
  }
  private importHook(node: NetNode, d: HandoffDesc, _s: Session): Value | undefined {
    if (d.type !== 'desc:handoff-give') return undefined;
    for (const u of node.sess.values()) {
      const pl = u.peerLocation;
      if (pl !== undefined && samePeer(pl, d.exporterLocation)) return node.vat.send(u.bootstrap(), [sym('withdraw-gift'), d.giftId], { answer: true });
    }
    return undefined;
  }
  private bootstrapMethods(node: NetNode, args: ValueList): Value {
    const [m, g, r] = args;
    if (m === sym('deposit-gift') && g instanceof Uint8Array && r instanceof Ref) {
      const id = text(g);
      const w = node.waiting.get(id);
      if (w !== undefined) { node.waiting.delete(id); node.vat.resolve(w, r); } else node.gifts.set(id, r);
      return true;
    }
    if (m === sym('withdraw-gift') && g instanceof Uint8Array) {
      const id = text(g);
      const r0 = node.gifts.get(id);
      if (r0 !== undefined) { node.gifts.delete(id); return r0; }
      const p = node.vat.makePromise();
      node.waiting.set(id, p.resolver);
      return p.promise;
    }
    throw new Error('unknown bootstrap method');
  }

  // ----- running -----
  /** Every enabled action: receive the head of a queue, or run a vat's next turn. */
  actions(): (() => void)[] {
    const acts: (() => void)[] = [];
    for (const [key, q] of this.chans) {
      if (q.length === 0) continue;
      const [from, to] = key.split('>').map(Number);
      if (from === undefined || to === undefined) continue;
      acts.push(() => { const op = q.shift(); if (op !== undefined) { this.received(to, from, op); this.session(to, from).receive(op); } });
    }
    for (const n of this.nodes) {
      if (n.turns.length > 0) acts.push(() => { const t = n.turns.shift(); if (t !== undefined) t(); });
    }
    return acts;
  }
  /** Runs everything first in, first out, until nothing is queued. */
  pump(): void {
    for (let guard = 0; guard < 1_000_000; guard++) {
      const acts = this.actions();
      if (acts.length === 0) return;
      for (const a of acts) a();
    }
    throw new Error('network does not quiesce');
  }
  /** One random enabled action; false when there is none. */
  step(rng: Rng): boolean {
    const acts = this.actions();
    if (acts.length === 0) return false;
    rng.pick(acts)();
    return true;
  }
  /** vat i's Ref to the object `name` of vat j, fetched through their sessions and resolved. */
  fetchRef(i: number, j: number, name: string): Ref {
    const V = this.node(i).vat;
    const q = V.send(this.session(i, j).bootstrap(), [sym('fetch'), bytes(name)], { answer: true });
    if (q === undefined) throw new Error('fetch returned nothing');
    this.pump();
    const s = V.settlement(q);
    if (s.state !== 'fulfilled' || !(s.value instanceof Ref)) throw new Error('fetch did not resolve to a Ref');
    return s.value;
  }
  sessionsAlive(): boolean {
    for (const n of this.nodes) for (const s of n.sess.values()) if (s.state !== 'established') return false;
    return true;
  }
  pendingConfirms(): number { let c = 0; for (const s of this.confirms.values()) c += s.size; return c; }
}

