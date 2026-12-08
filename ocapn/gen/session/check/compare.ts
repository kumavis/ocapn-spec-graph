// Comparison cases for `specgraph compare session`. Every case runs the unit
// through its contract only and returns plain data (canonical text). Cases
// depend on (seed, count) only; the random families choose their actions from
// the reference model (model.ts), never from the unit, so both generations
// receive the same actions.
import type * as Unit from '../index.ts';
import type { EngineG } from './api.ts';
import { SCRIPTS } from './vectors-data.ts';
import { newScope, stepRow } from './harness.ts';
import { Side, Generator, Prng, start, badStart } from './scenario.ts';
import type { Action, Profile, SessionSpec, SeedName, LocName, Stats } from './scenario.ts';
import { canonOp } from './canon.ts';
import { runInterleaving, SCENARIOS } from './multivat.ts';
import * as Model from './model.ts';
import { kp, LOCS, deliverOp, ex, an, IO, A, sym, bytes } from './scenario.ts';
import type { Op } from '../../messages/index.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }

const api = (unit: typeof Unit): EngineG<Unit.Ref, Unit.Session> => unit;

// --------------------------------------------------------------- vectors

function isOp(x: unknown): x is Op {
  return typeof x === 'object' && x !== null && 'type' in x && typeof x.type === 'string' && x.type.startsWith('op:');
}

function outText(x: unknown): string {
  if (isOp(x)) return canonOp(x);
  if (typeof x === 'object' && x !== null) {
    for (const [k, v] of Object.entries(x)) if (isOp(v)) return `${k}:${canonOp(v)}`;
  }
  return '?';
}

function vectorCase(name: string): CompareCase {
  const script = SCRIPTS.find((s) => s.name === name);
  if (!script) throw new Error(name);
  const ids = [...new Set(script.rows.flatMap((r) => r.ids))].sort();
  return {
    name: `vectors:${name}`,
    ids,
    run(unit) {
      const scope = newScope(unit);
      return script.rows.map((row) => {
        try {
          const out = stepRow(scope, script, row);
          const outs = Array.isArray(out) ? out.map(outText) : ['?'];
          const then = row.then === '' ? '-' : String(scope.expr(row.then));
          return { row: row.id, out: outs, then };
        } catch (e) {
          return { row: row.id, threw: e instanceof Error ? `${e.name}:${'code' in e ? String(e.code) : ''}` : typeof e };
        }
      });
    },
  };
}

// ---------------------------------------------------------- random traffic

const TRAFFIC_IDS = ['SES-DLV-1', 'SES-DLV-2', 'SES-DLV-3', 'SES-RTE-1', 'SES-RTE-2', 'SES-RTE-3', 'SES-TURN-1', 'SES-TURN-2',
  'SES-OBJ-1', 'SES-OBJ-2', 'SES-BOOT-1', 'SES-BOOT-2', 'SES-PRM-1', 'SES-PRM-2', 'SES-PRM-3', 'SES-PRM-4', 'SES-RSV-1',
  'SES-NOT-1', 'SES-LSN-1', 'SES-LSN-2', 'SES-SND-1', 'SES-SND-2', 'SES-SND-3', 'SES-SET-1', 'SES-SET-2', 'SES-REL-1',
  'SES-REL-2', 'SES-GC-1', 'SES-GC-2', 'SES-GC-3', 'SES-GC-4', 'SES-GC-5', 'SES-GC-6', 'SES-GC-7', 'SES-IMP-1', 'SES-IMP-2',
  'SES-IMP-3', 'SES-EXP-1', 'SES-EXP-2', 'SES-EXP-3', 'SES-VAL-1', 'SES-VAL-2', 'SES-VAL-3', 'SES-VAL-4', 'SES-HOOK-1',
  'SES-HOOK-2', 'SES-HOOK-3', 'SES-OUT-1', 'SES-OUT-2', 'SES-API-1', 'SES-API-2', 'SES-API-3', 'SES-API-4', 'SES-API-6',
  'SES-API-7', 'SES-API-8', 'SES-HS-2', 'SES-HS-3', 'SES-HS-5', 'SES-HS-6', 'SES-ERR-1', 'SES-ERR-2', 'SES-ERR-3',
  'SES-ERR-4', 'SES-END-1', 'SES-END-2', 'SES-END-3', 'SES-END-4', 'SES-END-5', 'SES-FL-1', 'SES-FL-2', 'SES-FL-3',
  'SES-FL-4', 'SES-FL-5', 'SES-FL-6'];
const HANDSHAKE_IDS = ['SES-API-1', 'SES-API-2', 'SES-API-3', 'SES-API-8', 'SES-HS-1', 'SES-HS-2', 'SES-HS-3', 'SES-HS-4',
  'SES-HS-5', 'SES-HS-6', 'SES-END-1', 'SES-END-2', 'SES-END-5', 'SES-ERR-1', 'SES-ERR-2'];
const ORDER_IDS = ['SES-FL-1', 'SES-FL-2', 'SES-FL-3', 'SES-FL-4', 'SES-FL-5', 'SES-FL-6', 'SES-NOT-1', 'SES-RTE-1',
  'SES-RTE-2', 'SES-RTE-3', 'SES-PRM-1', 'SES-SND-2', 'SES-HOOK-1', 'SES-HOOK-2', 'SES-HOOK-3', 'SES-TURN-1', 'SES-HS-3'];

type Family = 'noflush' | 'flush' | 'holder' | 'faults';

function profileOf(family: Family, rnd: Prng): Profile {
  const n = 2 + rnd.int(2);
  const sess = (flush: (i: number) => boolean): SessionSpec[] => Array.from({ length: n }, (_, i) => ({ key: 'S', flush: flush(i), bootstrapMethods: rnd.chance(0.5) }));
  const hooks = { exportHook: rnd.chance(0.6), deposit: rnd.chance(0.5), importHook: rnd.chance(0.5) };
  switch (family) {
    case 'noflush': return { sessions: sess(() => false), hooks, fault: 0.03, app: 5, ending: 0.15, holderBias: 1 };
    case 'flush': return { sessions: sess((i) => i === 0 || rnd.chance(0.5)), hooks, fault: 0.03, app: 4, ending: 0.1, holderBias: 2 };
    case 'holder': return { sessions: sess(() => true), hooks: { ...hooks, exportHook: true }, fault: 0.02, app: 2, ending: 0.05, holderBias: 10 };
    case 'faults': return { sessions: sess(() => rnd.chance(0.7)), hooks, fault: 0.45, app: 3, ending: 0.4, holderBias: 1 };
  }
}

function lockstep(unit: typeof Unit, actions: (model: Side<Model.Ref, Model.ModelSession>) => Iterable<Action>, hooks: Profile['hooks']): string[] {
  const u = new Side(api(unit), hooks);
  const m = new Side<Model.Ref, Model.ModelSession>(Model, hooks);
  for (const a of actions(m)) {
    m.apply(a);
    try { u.apply(a); } catch (e) { u.log.push(`driver-error ${e instanceof Error ? e.message : String(e)}`); }
    u.log.push(`snap ${u.snapshot()}`);
  }
  return u.log;
}

function trafficCase(family: Family, index: number, seed: number): CompareCase {
  return {
    name: `traffic:${family}#${index}`,
    ids: TRAFFIC_IDS,
    run(unit) {
      const rnd = new Prng(seed * 7919 + 17);
      const profile = profileOf(family, rnd);
      const stats: Stats = {};
      return lockstep(unit, function* (m) {
        const gen = new Generator(seed, profile, m, stats);
        yield* gen.setup();
        for (let i = 0; i < 40; i++) yield gen.next();
        yield { k: 'runAll' };
      }, profile.hooks);
    },
  };
}

const KEYS: readonly SeedName[] = ['S', 'P', 'X'];
const PEERS: readonly (readonly [SeedName, LocName])[] = [['P', 'P'], ['X', 'P'], ['X', 'X'], ['Y', 'Y'], ['S', 'S'], ['P', 'Y']];

function handshakeCase(index: number, seed: number): CompareCase {
  return {
    name: `handshake#${index}`,
    ids: HANDSHAKE_IDS,
    run(unit) {
      const rnd = new Prng(seed);
      return lockstep(unit, function* (m) {
        yield { k: 'open', spec: { key: 'S', flush: false, bootstrapMethods: false, ...(rnd.chance(0.5) ? { expectedPeer: 'P' } : {}) } };
        for (let i = 0; i < 12; i++) {
          const n = m.sessions.length;
          const s = rnd.int(Math.max(1, n));
          const k = rnd.int(10);
          if (k === 0 && n < 4) {
            yield { k: 'open', spec: { key: rnd.pick(KEYS) ?? 'S', flush: false, bootstrapMethods: false, ...(rnd.chance(0.6) ? { expectedPeer: rnd.pick<LocName>(['P', 'X', 'Y']) ?? 'P' } : {}) } };
          } else if (k <= 5) {
            const [key, loc] = rnd.pick(PEERS) ?? ['P', 'P'];
            yield { k: 'recv', s, op: start(key, loc) };
          } else if (k === 6) yield { k: 'recv', s, op: badStart() };
          else if (k === 7) yield { k: 'abort', s, reason: 'self' };
          else if (k === 8) yield { k: 'recv', s, op: Object.freeze({ type: 'op:abort', reason: 'peer' }) };
          else yield { k: 'bootstrap', s };
        }
      }, { exportHook: false, deposit: false, importHook: false });
    },
  };
}

function orderingCase(index: number, seed: number): CompareCase {
  const sc = SCENARIOS[index % SCENARIOS.length] ?? SCENARIOS[0];
  const flush = Math.floor(index / SCENARIOS.length) % 2 === 0;
  return {
    name: `ordering#${index}`,
    ids: ORDER_IDS,
    run(unit) {
      if (!sc) return 'none';
      const r = runInterleaving(api(unit), sc, flush, seed);
      return { scenario: sc.name, flush, received: [...r.received], flushes: r.flushesSent, unanswered: r.flushesUnanswered, aborts: [...r.aborts], quiescent: r.quiescent };
    },
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let produced = 0;
  for (const s of SCRIPTS) {
    if (produced >= count) return;
    yield vectorCase(s.name);
    produced++;
  }
  const rnd = new Prng(seed);
  const families: readonly (readonly [number, string])[] = [[3, 'noflush'], [3, 'flush'], [2, 'holder'], [2, 'faults'], [2, 'handshake'], [1, 'ordering']];
  const counters = new Map<string, number>();
  while (produced < count) {
    const fam = rnd.weighted(families) ?? 'noflush';
    const i = counters.get(fam) ?? 0;
    counters.set(fam, i + 1);
    const caseSeed = 1 + rnd.int(0x7fffffff);
    if (fam === 'handshake') yield handshakeCase(i, caseSeed);
    else if (fam === 'ordering') yield orderingCase(i, caseSeed);
    else if (fam === 'noflush' || fam === 'flush' || fam === 'holder' || fam === 'faults') yield trafficCase(fam, i, caseSeed);
    produced++;
  }
}

// ------------------------------------------------------------------ bench

interface Bench { name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }

function established(unit: typeof Unit): { V: Unit.Vat; S: Unit.Session; turns: Unit.Turn[]; fixtures: Map<string, Unit.Ref>; run(): void } {
  const turns: Unit.Turn[] = [];
  const fixtures = new Map<string, Unit.Ref>();
  const V = unit.createVat({ enqueue: (t) => { turns.push(t); } });
  const S = V.openSession({ keyPair: kp('S'), location: LOCS.S, output: () => { /* ignored */ }, fetch: (s) => fixtures.get(new TextDecoder().decode(s)) });
  S.receive(start('P', 'P'));
  fixtures.set('echo', V.makeObject((args) => args));
  fixtures.set('first', V.makeObject((args) => args[0] ?? 'none'));
  return { V, S, turns, fixtures, run() { for (let i = 0; i < turns.length; i++) { const t = turns[i]; if (t) t(); } turns.length = 0; } };
}

const fetchArgs = (name: string): readonly [symbol, Uint8Array] => [sym('fetch'), bytes(name)];

export function* bench(): Iterable<Bench> {
  yield {
    name: 'pipelined messages on one pending answer, then resolved (SES-NQ-3)', sizes: [1000, 8000],
    run(unit, n) {
      const fx = established(unit);
      let res: Unit.Ref | undefined;
      fx.fixtures.set('prom', fx.V.makeObject(() => { const p = fx.V.makePromise(); res = p.resolver; return p.promise; }));
      fx.S.receive(deliverOp(ex(0), [...fetchArgs('prom')], 0, false));
      fx.S.receive(deliverOp(an(0), [], 1, false));
      fx.run();
      for (let i = 0; i < n; i++) fx.S.receive(deliverOp(an(1), [sym('m')], false, false));
      if (res) fx.V.resolve(res, fx.V.makeObject(() => true));
      fx.run();
      return n;
    },
  };
  yield {
    name: 'chain of answers, then sends on its last link (SES-NQ-3)', sizes: [1000, 8000],
    run(unit, n) {
      const fx = established(unit);
      fx.S.receive(deliverOp(ex(0), [...fetchArgs('first')], 0, false));
      fx.run();
      for (let i = 0; i < n; i++) fx.S.receive(deliverOp(an(0), [A(i)], i + 1, false));
      fx.run();
      for (let i = 0; i < n; i++) fx.S.receive(deliverOp(an(n), [sym('m')], false, false));
      fx.run();
      return n;
    },
  };
  yield {
    name: 'args with n import occurrences (SES-NQ-3)', sizes: [1000, 8000],
    run(unit, n) {
      const fx = established(unit);
      fx.S.receive(deliverOp(ex(0), [...fetchArgs('echo')], 0, false));
      fx.run();
      fx.S.receive(deliverOp(an(0), Array.from({ length: n }, (_, i) => IO(i + 1)), false, false));
      fx.run();
      return n;
    },
  };
  yield {
    name: 'op:gc-exports with n entries (SES-NQ-3)', sizes: [1000, 8000],
    run(unit, n) {
      const fx = established(unit);
      const objs = Array.from({ length: n }, () => fx.V.makeObject(() => 1n));
      fx.V.send(fx.S.bootstrap(), objs);
      fx.S.receive(Object.freeze({ type: 'op:gc-exports', exportPositions: objs.map((_, i) => i + 1), wireDeltas: objs.map(() => 1) }));
      return n;
    },
  };
}

