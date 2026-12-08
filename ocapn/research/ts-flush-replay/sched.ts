// A scheduler for several vats of the session transcription (ref.ts), each wrapped in the peer
// transcription (peer-ref.ts) so that third-party handoffs work. Every ordered pair of vats has one
// FIFO queue of operations; a step is one of
//   { k: 'recv', from, to }  the head of queue from>to is handed to the receiving vat's session
//   { k: 'turn', vat }       the vat runs the oldest turn it enqueued
//   { k: 'app', vat, id }    an application action of the scenario
// and a script (a list of steps, or a search over all enabled steps) chooses the order.
import { createHash } from 'node:crypto';
import { createPeer } from './peer-ref.ts';
import { Ref } from './ref.ts';
import { peerLocator, samePeer } from '/home/user/ocapn-spec-graph/ocapn/gen/locators/index.ts';

export const seededRandom = (seed: string) => {
  let n = 0;
  return (len: number) => {
    const out = new Uint8Array(len);
    for (let off = 0; off < len; off += 32) {
      const h = createHash('sha256').update(`${seed}:${n++}`).digest();
      out.set(h.subarray(0, Math.min(32, len - off)), off);
    }
    return out;
  };
};
const bytes = (s: string) => new TextEncoder().encode(s);
const sym = (s: string) => Symbol.for(s);

export type Step = { k: 'recv'; from: string; to: string } | { k: 'turn'; vat: string } | { k: 'app'; vat: string; id: string };
export const stepLabel = (s: Step) => (s.k === 'recv' ? `recv ${s.from}>${s.to}` : s.k === 'turn' ? `turn ${s.vat}` : `app ${s.vat}:${s.id}`);

export interface Options { flush: boolean | ((u: string, v: string) => boolean); mode?: 'pr277'; trace?: boolean }

export class World {
  names: string[];
  vats = new Map<string, any>();
  chan = new Map<string, any[]>();
  conn = new Map<string, any>();
  delivered: [string, string][] = [];   // [object, message], in delivery order
  sent: { vat: string; ref: string; msg: string }[] = [];
  wire: string[] = [];                   // a log of every operation put on a queue
  appDone = new Set<string>();
  ops = 0;
  flushes = new Map<string, boolean>(); // `${from}>${to}:${confirm pos}` -> answered
  traceOn: boolean;
  constructor(names: string[], opt: Options) {
    this.names = names;
    this.traceOn = opt.trace ?? false;
    for (const n of names) {
      const turns: (() => void)[] = [];
      const location = peerLocator('tcp-testing-only', `vat-${n}`);
      const vatName = n;
      const peer = createPeer({
        location, random: seededRandom(n), enqueue: (t: () => void) => { turns.push(t); },
        dial: () => { throw new Error(`vat ${vatName} would dial`); },
        sessionExtra: {}, vatExtra: opt.mode ? { __mode: opt.mode } : {},
      });
      this.vats.set(n, { name: n, peer, vat: peer.vat, turns, events: [] as string[], location, refs: new Map<string, any>(), sessionTo: new Map<string, any>() });
    }
    for (const u of names) for (const v of names) if (u !== v) this.chan.set(`${u}>${v}`, []);
    for (const u of names) for (const v of names) if (u < v) {
      const flushOf = (a: string, b: string) => (typeof opt.flush === 'function' ? opt.flush(a, b) : opt.flush);
      for (const [a, b] of [[u, v], [v, u]] as const) {
        const A = this.vats.get(a);
        const c = A.peer.acceptWith({ send: (op: any) => this.push(a, b, op), close() {} }, { flush: flushOf(a, b) });
        this.conn.set(`${a}>${b}`, c);
        A.sessionTo.set(b, c.session);
      }
    }
    this.quiesce();
  }
  push(a: string, b: string, op: any) {
    this.chan.get(`${a}>${b}`)!.push(op);
    this.ops++;
    if (op.type === 'op:flush') this.flushes.set(`${a}>${b}:${op.confirm.position}`, false);
    if (this.traceOn) this.wire.push(`${a}>${b} ${describe(op)}`);
  }
  // ---------- steps ----------
  enabled(app: AppAction[]): Step[] {
    const out: Step[] = [];
    for (const a of app) if (!this.appDone.has(a.id) && a.pre(this)) out.push({ k: 'app', vat: a.vat, id: a.id });
    for (const [k, q] of this.chan) if (q.length > 0) { const [from, to] = k.split('>'); out.push({ k: 'recv', from: from!, to: to! }); }
    for (const [n, V] of this.vats) if (V.turns.length > 0) out.push({ k: 'turn', vat: n });
    return out;
  }
  do(s: Step, app: AppAction[]) {
    if (s.k === 'recv') {
      const q = this.chan.get(`${s.from}>${s.to}`)!;
      if (q.length === 0) throw new Error(`empty queue ${s.from}>${s.to}`);
      const op = q.shift();
      if (op.type === 'op:deliver' && op.to.type === 'desc:export') {
        const key = `${s.to}>${s.from}:${op.to.position}`;
        if (this.flushes.has(key)) this.flushes.set(key, true);
      }
      this.vats.get(s.to).events.push(`r${s.from}`);
      if (this.traceOn) this.wire.push(`  ${s.to} receives from ${s.from}: ${describe(op)}`);
      this.conn.get(`${s.to}>${s.from}`).receive(op);
    } else if (s.k === 'turn') {
      const V = this.vats.get(s.vat);
      const t = V.turns.shift();
      if (!t) throw new Error(`no turn at ${s.vat}`);
      V.events.push('t');
      t();
    } else {
      const a = app.find((x) => x.id === s.id)!;
      this.vats.get(s.vat).events.push(`a${s.id}`);
      this.appDone.add(s.id);
      a.run(this);
    }
  }
  fingerprint(): string { return this.names.map((n) => this.vats.get(n).events.join(',')).join('|'); }
  childFingerprint(s: Step): string {
    return this.names.map((n) => {
      const ev = this.vats.get(n).events;
      const add = s.k === 'recv' ? (s.to === n ? `r${s.from}` : null) : s.k === 'turn' ? (s.vat === n ? 't' : null) : (s.vat === n ? `a${s.id}` : null);
      return add === null ? ev.join(',') : ev.concat([add]).join(',');
    }).join('|');
  }
  /** Runs everything to quiescence in a fixed order (setup only). */
  quiesce() {
    for (;;) {
      const s = this.enabled([]);
      if (s.length === 0) return;
      this.do(s[0]!, []);
    }
  }
  // ---------- scenario helpers ----------
  object(vat: string, name: string, behaviour?: (args: any[]) => any) {
    const V = this.vats.get(vat);
    const ref = V.vat.makeObject((args: any[]) => {
      this.delivered.push([name, typeof args[0] === 'string' ? args[0] : '?']);
      return behaviour ? behaviour(args) : true;
    });
    V.peer.register(bytes(name), ref);
    V.refs.set(name, ref);
    return ref;
  }
  /** Gives vat `u` a presence of object `name` hosted by `owner`, by a fetch run to quiescence. */
  presence(u: string, name: string, owner: string) {
    const U = this.vats.get(u);
    const S = U.sessionTo.get(owner);
    const q = U.vat.send(S.bootstrap(), [sym('fetch'), bytes(name)], { answer: true });
    this.quiesce();
    const s = U.vat.settlement(q);
    if (s.state !== 'fulfilled' || !(s.value instanceof Ref)) throw new Error(`fetch ${name} failed`);
    U.refs.set(name, s.value);
    return s.value;
  }
  appSend(u: string, refName: string, ref: any, msg: string, answer: boolean) {
    this.sent.push({ vat: u, ref: refName, msg });
    return this.vats.get(u).vat.send(ref, [msg], { answer });
  }
  // ---------- properties ----------
  /** End-to-end reference FIFO over this.sent and this.delivered (ORD-E2E-1's statement). */
  e2eViolation(): string | undefined {
    const at = new Map<string, [string, number]>();
    this.delivered.forEach(([o, m], i) => { at.set(m, [o, i]); });
    for (let i = 0; i < this.sent.length; i++) for (let j = i + 1; j < this.sent.length; j++) {
      const a = this.sent[i]!, b = this.sent[j]!;
      if (a.vat !== b.vat || a.ref !== b.ref) continue;
      const db = at.get(b.msg);
      if (!db) continue;
      const da = at.get(a.msg);
      if (!da || da[0] !== db[0] || da[1] > db[1]) return `${a.vat} sent ${a.msg} before ${b.msg} on ${a.ref}; ${b.msg} delivered to ${db[0]} ${da ? (da[0] !== db[0] ? `and ${a.msg} to ${da[0]}` : `before ${a.msg}`) : `while ${a.msg} is not`}`;
    }
    return undefined;
  }
  doneProblems(msgs: string[]): string[] {
    const p: string[] = [];
    const got = new Set(this.delivered.map((d) => d[1]));
    for (const m of msgs) if (!got.has(m)) p.push(`${m} not delivered`);
    for (const [k, answered] of this.flushes) if (!answered) p.push(`flush ${k} not answered`);
    for (const n of this.names) for (const S of this.vats.get(n).vat.sessions) void S;
    for (const n of this.names) if (this.vats.get(n).vat.sessions.length !== this.names.length - 1) p.push(`a session of ${n} ended`);
    return p;
  }
}

export interface AppAction { vat: string; id: string; pre: (W: World) => boolean; run: (W: World) => void }
export interface Scenario { name: string; vats: string[]; setup: (W: World) => void; app: AppAction[]; msgs: string[] }

export function describe(op: any): string {
  const d = (x: any): string => {
    if (typeof x === 'bigint') return `${x}`;
    if (typeof x === 'symbol') return `'${Symbol.keyFor(x)}`;
    if (typeof x === 'string') return JSON.stringify(x);
    if (x instanceof Uint8Array) return `b(${x.length})`;
    if (Array.isArray(x)) return `[${x.map(d).join(' ')}]`;
    if (x && typeof x === 'object' && x.kind === 'record') return `<${d(x.label).slice(1)} ${x.fields.map(d).join(' ')}>`;
    if (x && typeof x === 'object' && typeof x.type === 'string' && 'position' in x) return `${x.type.replace('desc:', '')}:${x.position}`;
    return String(x);
  };
  switch (op.type) {
    case 'op:deliver': return `deliver ${d(op.to)} ${d(op.args)} ans=${op.answerPos} rm=${op.resolveMe === false ? '-' : d(op.resolveMe)}`;
    case 'op:flush': return `flush ${d(op.to)} confirm=${d(op.confirm)}`;
    case 'op:listen': return `listen ${d(op.to)} ${d(op.resolver)}`;
    case 'op:gc-exports': return `gc-exports [${op.exportPositions}] [${op.wireDeltas}]`;
    case 'op:gc-answers': return `gc-answers [${op.answerPositions}]`;
    case 'op:abort': return `ABORT ${op.reason}`;
    default: return op.type;
  }
}

export function build(sc: Scenario, opt: Options): World {
  const W = new World(sc.vats, opt);
  sc.setup(W);
  W.quiesce();
  W.ops = 0;
  W.flushes.clear();
  return W;
}

export function replay(sc: Scenario, opt: Options, steps: Step[]): World {
  const W = build(sc, opt);
  for (const s of steps) W.do(s, sc.app);
  return W;
}

/**
 * Every interleaving, by depth-first search over states. A state is identified by each vat's
 * sequence of local events (what it received from whom, its turns, its application actions): the
 * vats are deterministic, so two schedules with the same local sequences reach the same state.
 */
export function explore(sc: Scenario, opt: Options, limit = Infinity) {
  const seen = new Set<string>();
  const stack: Step[][] = [[]];
  let states = 0, terminals = 0, violations = 0, problems = 0;
  let firstViolation: Step[] | undefined, firstProblem: [Step[], string[]] | undefined;
  const W0 = build(sc, opt);
  seen.add(W0.fingerprint());
  let maxLen = 0;
  while (stack.length > 0 && states < limit) {
    const steps = stack.pop()!;
    const W = replay(sc, opt, steps);
    states++;
    if (steps.length > maxLen) maxLen = steps.length;
    const v = W.e2eViolation();
    if (v) { violations++; if (!firstViolation) firstViolation = steps; continue; }
    const en = W.enabled(sc.app);
    if (en.length === 0) {
      terminals++;
      const p = W.doneProblems(sc.msgs);
      if (p.length > 0) { problems++; if (!firstProblem) firstProblem = [steps, p]; }
      continue;
    }
    for (const s of en) {
      const fp = W.childFingerprint(s);
      if (seen.has(fp)) continue;
      seen.add(fp);
      stack.push(steps.concat([s]));
    }
  }
  return { states, terminals, violations, problems, firstViolation, firstProblem, complete: stack.length === 0, maxLen };
}
