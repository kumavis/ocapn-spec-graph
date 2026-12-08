// The scheduler: several vats in one process, each a peer of the peer unit (which brings a vat of
// the session unit), every ordered pair of vats joined by one FIFO queue of operations, and three
// kinds of step:
//   { k: 'app',  vat, id }   an application action of the scenario (sends a workload message)
//   { k: 'recv', from, to }  the oldest operation queued on from>to is handed to `to`'s Connection
//   { k: 'turn', vat }       the vat runs the oldest turn its peer handed to `enqueue`
// Nothing happens otherwise: the peers never run a turn or receive an operation by themselves.
// It uses only the Contracts: createPeer / accept / register / Connection.receive (peer node),
// Vat.send / makeObject / settlement / sessions and Session.bootstrap (session node), and the
// messages unit's encodeOp / decodeOp to carry each operation as bytes, as a transport would.
import { createHash } from 'node:crypto';
import { peerModule, peerHasFlushOption, session as S } from './load.ts';
import { setNextSessionFlush, setVatExtra } from './session-shim.ts';
import { peerLocator, sturdyRef } from '../gen/locators/index.ts';
import { symbol } from '../gen/syrup/index.ts';
import { encodeOp, decodeOp } from '../gen/messages/index.ts';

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
const SYM = { fetch: symbol('fetch'), fulfill: symbol('fulfill'), break: symbol('break'), deposit: symbol('deposit-gift'), withdraw: symbol('withdraw-gift') };

export type Step = { k: 'recv'; from: string; to: string } | { k: 'turn'; vat: string } | { k: 'app'; vat: string; id: string };
export const stepLabel = (s: Step) => (s.k === 'recv' ? `recv ${s.from}>${s.to}` : s.k === 'turn' ? `turn ${s.vat}` : `app ${s.vat}:${s.id}`);
export function parseStep(t: string): Step {
  const m = /^(recv) (\w+)>(\w+)$|^(turn) (\w+)$|^(app) (\w+):(\w+)$/.exec(t.trim());
  if (!m) throw new Error(`bad step ${t}`);
  if (m[1]) return { k: 'recv', from: m[2]!, to: m[3]! };
  if (m[4]) return { k: 'turn', vat: m[5]! };
  return { k: 'app', vat: m[7]!, id: m[8]! };
}
export const parseSchedule = (s: string) => s.split(';').filter((x) => x.trim()).map(parseStep);

export interface Options {
  /** `flush` given to every session, or per ordered pair (the session of `from` with `to`). */
  flush: boolean | ((from: string, to: string) => boolean);
  /** Transcription only: research/ts-flush-replay/ref.ts's control mode. */
  mode?: 'pr277';
  /** Keep a readable log of every operation (World.wire). */
  trace?: boolean;
}

/** An operation in a model-like vocabulary (used to compare with the model's wire messages). */
export interface OpSig { k: 'deliver' | 'fulfill' | 'break' | 'listen' | 'flush' | 'deposit' | 'withdraw' | 'fetch' | 'gc' | 'other'; msg?: string; confirm?: boolean }

export interface AppAction { vat: string; id: string; pre: (W: World) => boolean; run: (W: World) => void }
export interface Scenario {
  name: string;
  vats: string[];
  setup: (W: World) => void;
  app: AppAction[];
  /** The workload messages; each must be delivered once. */
  msgs: string[];
}

interface VatRec { name: string; peer: any; vat: any; turns: (() => void)[]; events: string[]; refs: Map<string, any>; sessionTo: Map<string, any> }

export class World {
  names: string[];
  vats = new Map<string, VatRec>();
  chan = new Map<string, any[]>();
  conn = new Map<string, any>();
  /** [object, message] in delivery order (every delivery to a scenario object). */
  delivered: [string, string][] = [];
  /** Workload messages in send order: the vat, the reference name it sent on, the message. */
  sent: { vat: string; ref: string; msg: string }[] = [];
  wire: string[] = [];
  appDone = new Set<string>();
  ops = 0;
  /** `${from}>${to}:${confirm position}` of every op:flush sent -> whether its confirmation was received. */
  flushes = new Map<string, boolean>();
  problems: string[] = [];
  traceOn: boolean;
  /** null while setup waits for one dial, the dialled Connection once made, undefined otherwise. */
  private setupDial: any = undefined;
  constructor(names: string[], opt: Options) {
    this.names = names;
    this.traceOn = opt.trace ?? false;
    setVatExtra(opt.mode ? { __mode: opt.mode } : {});
    // One setting for every session and a peer with the option: the peer's own `flush` (PEER-CONN-6).
    const viaPeer = peerHasFlushOption && typeof opt.flush === 'boolean';
    try {
      for (const n of names) {
        const turns: (() => void)[] = [];
        const peer = peerModule.createPeer({
          location: peerLocator('tcp-testing-only', `vat-${n}`),
          random: seededRandom(n),
          enqueue: (t: () => void) => { turns.push(t); },
          dial: (_to: unknown, connection: any) => {
            if (this.setupDial === null) this.setupDial = connection; else this.problems.push(`vat ${n} dialled`);
          },
          ...(viaPeer && opt.flush === true ? { flush: true } : {}),
        });
        this.vats.set(n, { name: n, peer, vat: peer.vat, turns, events: [], refs: new Map(), sessionTo: new Map() });
      }
    } finally { setVatExtra({}); }
    for (const u of names) for (const v of names) if (u !== v) this.chan.set(`${u}>${v}`, []);
    const flushOf = (a: string, b: string) => (typeof opt.flush === 'function' ? opt.flush(a, b) : opt.flush);
    const linkOf = (a: string, b: string) => ({ send: (op: any) => this.push(a, b, op), close: () => { this.problems.push(`${a} closed its link to ${b}`); } });
    for (const u of names) for (const v of names) if (u < v) {
      if (peerHasFlushOption) {
        // The generated peer: an accepted connection's session speaks second (PEER-CONN-2), so one
        // side of each pair must dial. u dials v by enlivening an object v registers for this only;
        // the fetch and its answer are setup traffic, gone before step 0.
        const U = this.vats.get(u)!, V = this.vats.get(v)!;
        V.peer.register(bytes(`replay-hello-${u}`), V.vat.makeObject(() => true));
        this.setupDial = null;
        U.peer.enliven(sturdyRef(peerLocator('tcp-testing-only', `vat-${v}`), bytes(`replay-hello-${u}`)));
        const dialled = this.setupDial;
        this.setupDial = undefined;
        if (dialled === null || dialled === undefined) throw new Error(`replay: ${u} did not dial ${v}`);
        dialled.opened(linkOf(u, v));
        const accepted = V.peer.accept(linkOf(v, u));
        this.conn.set(`${u}>${v}`, dialled);
        this.conn.set(`${v}>${u}`, accepted);
        U.sessionTo.set(v, dialled.session);
        V.sessionTo.set(u, accepted.session);
        continue;
      }
      // A peer without that rule (the transcription): both ends accept, as before.
      for (const [a, b] of [[u, v], [v, u]] as const) {
        const A = this.vats.get(a)!;
        setNextSessionFlush(viaPeer ? undefined : flushOf(a, b));
        let c;
        try { c = A.peer.accept(linkOf(a, b)); }
        finally { setNextSessionFlush(undefined); }
        this.conn.set(`${a}>${b}`, c);
        A.sessionTo.set(b, c.session);
      }
    }
    this.quiesce();
  }
  push(a: string, b: string, op: any) {
    const carried = decodeOp(encodeOp(op));
    this.chan.get(`${a}>${b}`)!.push(carried);
    this.ops++;
    if (op.type === 'op:flush') this.flushes.set(`${a}>${b}:${op.confirm.position}`, false);
    if (this.traceOn) this.wire.push(`${a}>${b} ${describe(op)}`);
  }
  /** What an operation queued on from>to is, in the model's vocabulary. */
  sig(from: string, to: string, op: any): OpSig {
    switch (op.type) {
      case 'op:deliver': {
        const a0 = op.args[0];
        if (typeof a0 === 'string') return { k: 'deliver', msg: a0 };
        if (a0 === SYM.fulfill) return { k: 'fulfill', confirm: op.to.type === 'desc:export' && this.flushes.has(`${to}>${from}:${op.to.position}`) };
        if (a0 === SYM.break) return { k: 'break' };
        if (a0 === SYM.deposit) return { k: 'deposit' };
        if (a0 === SYM.withdraw) return { k: 'withdraw' };
        if (a0 === SYM.fetch) return { k: 'fetch' };
        return { k: 'other' };
      }
      case 'op:listen': return { k: 'listen' };
      case 'op:flush': return { k: 'flush' };
      case 'op:gc-exports': case 'op:gc-answers': return { k: 'gc' };
      default: return { k: 'other' };
    }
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
      const q = this.chan.get(`${s.from}>${s.to}`);
      if (!q || q.length === 0) throw new Error(`empty queue ${s.from}>${s.to}`);
      const op = q.shift();
      if (op.type === 'op:deliver' && op.to.type === 'desc:export') {
        const key = `${s.to}>${s.from}:${op.to.position}`;
        if (this.flushes.has(key)) this.flushes.set(key, true);
      }
      this.vats.get(s.to)!.events.push(`r${s.from}`);
      if (this.traceOn) this.wire.push(`  ${s.to} receives from ${s.from}: ${describe(op)}`);
      this.conn.get(`${s.to}>${s.from}`).receive(op);
    } else if (s.k === 'turn') {
      const V = this.vats.get(s.vat)!;
      const t = V.turns.shift();
      if (!t) throw new Error(`no turn at ${s.vat}`);
      V.events.push('t');
      t();
    } else {
      const a = app.find((x) => x.id === s.id);
      if (!a) throw new Error(`no application action ${s.id}`);
      if (this.appDone.has(s.id)) throw new Error(`application action ${s.id} already done`);
      this.vats.get(s.vat)!.events.push(`a${s.id}`);
      this.appDone.add(s.id);
      a.run(this);
    }
  }
  fingerprint(): string { return this.names.map((n) => this.vats.get(n)!.events.join(',')).join('|'); }
  childFingerprint(s: Step): string {
    return this.names.map((n) => {
      const ev = this.vats.get(n)!.events;
      const add = s.k === 'recv' ? (s.to === n ? `r${s.from}` : null) : s.k === 'turn' ? (s.vat === n ? 't' : null) : (s.vat === n ? `a${s.id}` : null);
      return add === null ? ev.join(',') : ev.concat([add]).join(',');
    }).join('|');
  }
  /** Runs everything to quiescence in a fixed order (setup, and the end of hand-built schedules). */
  quiesce(app: AppAction[] = []) {
    for (;;) {
      const s = this.enabled(app).filter((x) => x.k !== 'app');
      if (s.length === 0) return;
      this.do(s[0]!, app);
    }
  }
  // ---------- scenario helpers ----------
  /** An object on `vat`, registered under the swiss number `name`; records each delivery's first argument. */
  object(vat: string, name: string, behaviour?: (args: readonly any[]) => any) {
    const V = this.vats.get(vat)!;
    const ref = V.vat.makeObject((args: readonly any[]) => {
      this.delivered.push([name, typeof args[0] === 'string' ? args[0] : '?']);
      return behaviour ? behaviour(args) : true;
    });
    V.peer.register(bytes(name), ref);
    V.refs.set(name, ref);
    return ref;
  }
  /** Gives vat `u` a presence of object `name` hosted by `owner`: a `fetch` on the bootstrap object, run to quiescence. */
  presence(u: string, name: string, owner: string) {
    const U = this.vats.get(u)!;
    const Sess = U.sessionTo.get(owner);
    const q = U.vat.send(Sess.bootstrap(), [SYM.fetch, bytes(name)], { answer: true });
    this.quiesce();
    const st = U.vat.settlement(q);
    if (st.state !== 'fulfilled' || !(st.value instanceof S.Ref)) throw new Error(`fetch of ${name} by ${u} failed: ${st.state}`);
    U.refs.set(name, st.value);
    return st.value;
  }
  /** Vat `u` sends workload message `msg` on its reference named `refName`. */
  appSend(u: string, refName: string, msg: string, answer: boolean) {
    const U = this.vats.get(u)!;
    const ref = U.refs.get(refName);
    if (!ref) throw new Error(`vat ${u} has no reference ${refName}`);
    this.sent.push({ vat: u, ref: refName, msg });
    const r = U.vat.send(ref, [msg], { answer });
    if (answer) U.refs.set(`ans(${msg})`, r);
    return r;
  }
  // ---------- properties ----------
  /** ORD-E2E-1 over this.sent and this.delivered. */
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
  /** What is wrong with a terminal state (ORD-DONE-1, every flush answered, no session ended). */
  doneProblems(msgs: string[]): string[] {
    const p: string[] = [...this.problems];
    const count = new Map<string, number>();
    for (const [, m] of this.delivered) count.set(m, (count.get(m) ?? 0) + 1);
    for (const m of msgs) if (!count.has(m)) p.push(`${m} not delivered`);
    for (const [m, n] of count) if (n > 1) p.push(`${m} delivered ${n} times`);
    for (const [k, answered] of this.flushes) if (!answered) p.push(`flush ${k} not answered`);
    for (const n of this.names) if (this.vats.get(n)!.vat.sessions.length !== this.names.length - 1) p.push(`a session of ${n} ended`);
    return p;
  }
  /** The deliveries per object, as the model's `delivered` reads: object -> messages in order. */
  deliveredByObject(objects: string[]): Record<string, string[]> {
    const by: Record<string, string[]> = {};
    for (const o of objects) by[o] = [];
    for (const [o, m] of this.delivered) (by[o] ??= []).push(m);
    return Object.fromEntries(Object.keys(by).sort().map((k) => [k, by[k]!]));
  }
}

export function describe(op: any): string {
  const d = (x: any): string => {
    if (typeof x === 'bigint') return `${x}`;
    if (typeof x === 'symbol') return `'${Symbol.keyFor(x) ?? x.description}`;
    if (typeof x === 'string') return JSON.stringify(x);
    if (x instanceof Uint8Array) return `b(${x.length})`;
    if (Array.isArray(x)) return `[${x.map(d).join(' ')}]`;
    if (x && typeof x === 'object' && x.kind === 'record') return `<${d(x.label).slice(1)} ${x.fields.map(d).join(' ')}>`;
    if (x && typeof x === 'object' && typeof x.type === 'string' && 'position' in x) return `${x.type.replace('desc:', '')}:${x.position}`;
    if (x && typeof x === 'object' && typeof x.type === 'string') return `<${x.type}>`;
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
  W.wire.length = 0;
  for (const V of W.vats.values()) V.events.length = 0;
  return W;
}

export function replay(sc: Scenario, opt: Options, steps: Step[]): World {
  const W = build(sc, opt);
  for (const s of steps) W.do(s, sc.app);
  return W;
}

export interface ExploreResult {
  states: number; terminals: number; violations: number; problems: number; complete: boolean; maxLen: number; ms: number;
  firstViolation?: Step[]; firstProblem?: [Step[], string[]];
  /** Distinct final delivery orders (JSON of deliveredByObject) at terminal states, when asked for. */
  finals?: Set<string>;
}

/**
 * Every interleaving, by search over states. A state is identified by each vat's sequence of local
 * events (what it received from whom, its turns, its application actions): the vats are
 * deterministic (DET-1, PEER-DET-1), so two schedules with the same local sequences reach the same
 * state. Breadth-first, so the first violation found is a shortest one. A state that violates
 * ORD-E2E-1 is not expanded unless `opts.finals` (then terminals of every behaviour are collected).
 */
export function explore(sc: Scenario, opt: Options, opts: { limitStates?: number; limitMs?: number; finals?: string[]; stopAtViolation?: boolean } = {}): ExploreResult {
  const t0 = Date.now();
  const seen = new Set<string>();
  let frontier: Step[][] = [[]];
  let states = 0, terminals = 0, violations = 0, problems = 0, maxLen = 0;
  let firstViolation: Step[] | undefined, firstProblem: [Step[], string[]] | undefined;
  const finals = opts.finals ? new Set<string>() : undefined;
  seen.add('');
  let complete = true;
  outer: while (frontier.length > 0) {
    const next: Step[][] = [];
    for (const steps of frontier) {
      if ((opts.limitStates !== undefined && states >= opts.limitStates) || (opts.limitMs !== undefined && Date.now() - t0 > opts.limitMs)) { complete = false; break outer; }
      const W = replay(sc, opt, steps);
      states++;
      if (steps.length > maxLen) maxLen = steps.length;
      const v = W.e2eViolation();
      if (v) {
        violations++;
        if (!firstViolation) firstViolation = steps;
        if (opts.stopAtViolation) { complete = false; break outer; }
        if (!finals) continue;
      }
      const en = W.enabled(sc.app);
      if (en.length === 0) {
        terminals++;
        if (finals) finals.add(JSON.stringify(W.deliveredByObject(opts.finals!)));
        const p = W.doneProblems(sc.msgs);
        if (p.length > 0) { problems++; if (!firstProblem) firstProblem = [steps, p]; }
        continue;
      }
      for (const s of en) {
        const fp = W.childFingerprint(s);
        if (seen.has(fp)) continue;
        seen.add(fp);
        next.push(steps.concat([s]));
      }
    }
    frontier = next;
  }
  const r: ExploreResult = { states, terminals, violations, problems, complete, maxLen, ms: Date.now() - t0 };
  if (firstViolation) r.firstViolation = firstViolation;
  if (firstProblem) r.firstProblem = firstProblem;
  if (finals) r.finals = finals;
  return r;
}

/**
 * The same search depth-first, keeping the World of a state for the child explored next (a World
 * cannot be copied, so every other child is rebuilt by replaying its schedule from the start). Faster
 * than `explore` by about one build per state; its first violation is not necessarily a shortest.
 */
export function exploreDfs(sc: Scenario, opt: Options, opts: { limitMs?: number; finals?: string[]; stopAtViolation?: boolean } = {}): ExploreResult {
  const t0 = Date.now();
  const seen = new Set<string>(['']);
  const stack: { steps: Step[]; W?: World }[] = [{ steps: [] }];
  let states = 0, terminals = 0, violations = 0, problems = 0, maxLen = 0;
  let firstViolation: Step[] | undefined, firstProblem: [Step[], string[]] | undefined;
  const finals = opts.finals ? new Set<string>() : undefined;
  let complete = true;
  while (stack.length > 0) {
    if (opts.limitMs !== undefined && (states & 63) === 0 && Date.now() - t0 > opts.limitMs) { complete = false; break; }
    const { steps, W: kept } = stack.pop()!;
    const W = kept ?? replay(sc, opt, steps);
    states++;
    if (steps.length > maxLen) maxLen = steps.length;
    const v = W.e2eViolation();
    if (v) {
      violations++;
      if (!firstViolation) firstViolation = steps;
      if (opts.stopAtViolation) { complete = false; break; }
      if (!finals) continue;
    }
    const en = W.enabled(sc.app);
    if (en.length === 0) {
      terminals++;
      if (finals) finals.add(JSON.stringify(W.deliveredByObject(opts.finals!)));
      const p = W.doneProblems(sc.msgs);
      if (p.length > 0) { problems++; if (!firstProblem) firstProblem = [steps, p]; }
      continue;
    }
    const children: Step[] = [];
    for (const s of en) {
      const fp = W.childFingerprint(s);
      if (seen.has(fp)) continue;
      seen.add(fp);
      children.push(s);
    }
    for (let i = 0; i < children.length; i++) {
      const s = children[i]!;
      if (i === children.length - 1) { W.do(s, sc.app); stack.push({ steps: steps.concat([s]), W }); }
      else stack.push({ steps: steps.concat([s]) });
    }
  }
  const r: ExploreResult = { states, terminals, violations, problems, complete, maxLen, ms: Date.now() - t0 };
  if (firstViolation) r.firstViolation = firstViolation;
  if (firstProblem) r.firstProblem = firstProblem;
  if (finals) r.finals = finals;
  return r;
}

export interface SampleResult { runs: number; steps: number; violations: number; problems: number; ms: number; first?: { steps: Step[]; what: string }; shortest?: Step[] }

/** Seeded random complete interleavings: each run picks every next step uniformly among the enabled ones. */
export function sample(sc: Scenario, opt: Options, runs: number, seed: number, opts: { limitMs?: number; stopAtViolation?: boolean } = {}): SampleResult {
  let x = seed >>> 0 || 1;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  let violations = 0, problems = 0, steps = 0, done = 0;
  let first: { steps: Step[]; what: string } | undefined, shortest: Step[] | undefined;
  const t0 = Date.now();
  for (let r = 0; r < runs; r++) {
    if (opts.limitMs !== undefined && Date.now() - t0 > opts.limitMs) break;
    done++;
    const W = build(sc, opt);
    const path: Step[] = [];
    for (;;) {
      const v = W.e2eViolation();
      if (v) {
        violations++;
        if (!first) first = { steps: path.slice(), what: v };
        if (!shortest || path.length < shortest.length) shortest = path.slice();
        break;
      }
      const en = W.enabled(sc.app);
      if (en.length === 0) {
        const p = W.doneProblems(sc.msgs);
        if (p.length) { problems++; if (!first) first = { steps: path.slice(), what: p.join(', ') }; }
        break;
      }
      const s = en[Math.floor(rnd() * en.length)]!;
      path.push(s); W.do(s, sc.app); steps++;
    }
    if (violations > 0 && opts.stopAtViolation) break;
  }
  const res: SampleResult = { runs: done, steps, violations, problems, ms: Date.now() - t0 };
  if (first) res.first = first;
  if (shortest) res.shortest = shortest;
  return res;
}

/** Removes steps from a violating schedule while it still violates and stays executable (greedy). */
export function shrink(sc: Scenario, opt: Options, steps: Step[]): Step[] {
  const violates = (st: Step[]) => {
    try { return !!replay(sc, opt, st).e2eViolation(); } catch { return false; }
  };
  let cur = steps.slice();
  // the violation is decided at the last step; drop the tail after it first
  for (let n = 1; n <= cur.length; n++) if (violates(cur.slice(0, n))) { cur = cur.slice(0, n); break; }
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = cur.length - 1; i >= 0; i--) {
      const cand = cur.slice(0, i).concat(cur.slice(i + 1));
      if (violates(cand)) { cur = cand; changed = true; }
    }
  }
  return cur;
}
