// Comparison cases for `specgraph compare session` (written from the spec
// alone). Families: every vector script; Values at the depth limit; random
// Values echoed back; random scenarios of peer operations and application
// calls (scenarios.ts). Cases depend only on (seed, count).
import type * as Unit from '../index.ts';
import type { Op } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { SCRIPTS } from './vectors.ts';
import { runScriptOutcomes } from './vector-harness.ts';
import { randomScenario, runScenario, unitImplOf, randomData, Rand } from './scenarios.ts';
import type { Step, PeerView } from './scenarios.ts';
import { kp, SEED_S, LOC_S, START_P, deliver, dE, dIO, sym, bytes } from './helpers.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown }

const SETUP_IDS = ['SES-API-1', 'SES-HS-2', 'SES-HS-3'];

/** The requirements whose text decides a scenario's outcome, by what the scenario contains. */
function scenarioIds(steps: readonly Step[]): string[] {
  const ids = new Set<string>([
    ...SETUP_IDS, 'SES-API-2', 'SES-API-3', 'SES-API-4', 'SES-API-6', 'SES-API-7', 'SES-OUT-1', 'SES-OUT-2',
    // the fixture fetches at the start, and the deliveries every scenario makes
    'SES-BOOT-1', 'SES-DLV-1', 'SES-DLV-2', 'SES-DLV-3', 'SES-VAL-1', 'SES-VAL-2', 'SES-VAL-3', 'SES-VAL-4',
    'SES-IMP-1', 'SES-IMP-2', 'SES-IMP-3', 'SES-EXP-1', 'SES-EXP-2', 'SES-EXP-3', 'SES-RTE-1', 'SES-RTE-2',
    'SES-TURN-1', 'SES-TURN-2', 'SES-OBJ-1', 'SES-OBJ-2', 'SES-BOOT-2', 'SES-PRM-1', 'SES-PRM-2', 'SES-PRM-3',
    'SES-PRM-4', 'SES-RSV-1', 'SES-NOT-1', 'SES-SND-1', 'SES-SND-2', 'SES-SND-3', 'SES-SET-1', 'SES-SET-2',
    'SES-REL-1', 'SES-REL-2', 'SES-GC-1', 'SES-GC-2', 'SES-GC-3', 'SES-GC-4', 'SES-ERR-2', 'SES-ERR-3',
    'SES-END-1', 'SES-END-3', 'SES-END-4', 'SES-END-5',
  ]);
  for (const s of steps.slice(1)) {
    if (s.k === 'invalid') ids.add('SES-ERR-1');
    if (s.k === 'abort' || s.k === 'disconnected') ids.add('SES-END-2');
    if (s.k !== 'rx') continue;
    switch (s.op.type) {
      case 'op:listen': ids.add('SES-LSN-1'); ids.add('SES-LSN-2'); break;
      case 'op:gc-exports': ids.add('SES-GC-5'); ids.add('SES-GC-6'); break;
      case 'op:gc-answers': ids.add('SES-GC-7'); break;
      case 'op:get': case 'op:flush': ids.add('SES-ERR-4'); break;
      case 'op:start-session': ids.add('SES-HS-5'); break;
      case 'op:abort': ids.add('SES-END-2'); break;
      default: break;
    }
  }
  return [...ids].sort();
}

function vectorCases(): CompareCase[] {
  return SCRIPTS.map((script) => ({
    name: `vector:${script.name}`,
    ids: [...new Set(script.rows.flatMap((r) => r.ids))].sort(),
    run: (unit: typeof Unit) => runScriptOutcomes(unit, script.name),
  }));
}

function nested(n: number): Unit.Value {
  let v: Unit.Value = [];
  for (let i = 1; i < n; i++) v = [v];
  return v;
}

function errorCode(unit: typeof Unit, e: unknown): unknown {
  if (e instanceof unit.SessionError) return { threw: 'SessionError', code: e.code };
  throw e;
}

function established(unit: typeof Unit): { S: Unit.Session; out: Op[]; turns: Unit.Turn[] } {
  const out: Op[] = [];
  const turns: Unit.Turn[] = [];
  const S = unit.createSession({ keyPair: kp(SEED_S), location: LOC_S, output: (op) => { out.push(op); }, enqueue: (t) => { turns.push(t); } });
  S.receive(START_P);
  return { S, out, turns };
}

function depthCases(): CompareCase[] {
  const cases: CompareCase[] = [];
  for (const d of [998, 999, 1000, 1001, 1002]) {
    cases.push({
      name: `depth:send:${d}`,
      ids: [...SETUP_IDS, 'SES-API-7', 'SES-VAL-1', 'SES-VAL-3', 'SES-SND-1', 'SES-RTE-1', 'SES-RTE-2', 'SES-EXP-2', 'SES-OUT-1'],
      run: (unit) => {
        const { S, out } = established(unit);
        // args [nested(d)] is a Value of depth d + 1 counting the args list
        try { S.send(S.bootstrap(), [nested(d)]); } catch (e) { return errorCode(unit, e); }
        return out;
      },
    });
    cases.push({
      name: `depth:resolve:${d}`,
      ids: [...SETUP_IDS, 'SES-API-7', 'SES-VAL-1', 'SES-RSV-1', 'SES-PRM-1', 'SES-SET-2'],
      run: (unit) => {
        const { S } = established(unit);
        const p = S.makePromise();
        try { S.resolve(p.resolver, nested(d)); } catch (e) { return errorCode(unit, e); }
        return S.settlement(p.promise).state;
      },
    });
  }
  return cases;
}

const ECHO_IDS = [
  ...SETUP_IDS, 'SES-BOOT-1', 'SES-DLV-1', 'SES-DLV-2', 'SES-VAL-2', 'SES-VAL-3', 'SES-IMP-1', 'SES-IMP-3',
  'SES-RTE-1', 'SES-TURN-1', 'SES-OBJ-1', 'SES-PRM-1', 'SES-NOT-1', 'SES-EXP-1', 'SES-EXP-2', 'SES-GC-1',
  'SES-GC-2', 'SES-GC-3', 'SES-GC-4', 'SES-ERR-2', 'SES-ERR-3', 'SES-OUT-1', 'SES-END-1',
];

function echoCase(name: string, seed: number): CompareCase {
  return {
    name,
    ids: ECHO_IDS,
    run: (unit) => {
      const r = new Rand(seed);
      const view: PeerView = { exports: 1, answers: [], nextAnswer: 0 };
      const { S, out, turns } = established(unit);
      const runTurns = (): void => { let i = 0; while (i < turns.length) turns[i++]!(); turns.length = 0; };
      S.receive(deliver(dE(0), [sym('fetch'), bytes('echo')], false, dIO(0)));
      runTurns();
      const rounds: unknown[] = [];
      for (let i = 0; i < 4; i++) {
        const args: SyrupValue[] = Array.from({ length: r.int(4) }, () => randomData(r, 3, r.chance(0.5), view));
        out.length = 0;
        S.receive(deliver(dE(1), args, false, dIO(20 + i)));
        runTurns();
        rounds.push([...out]);
      }
      return { rounds, state: S.state, endReason: S.endReason };
    },
  };
}

/** The fetch fixtures echo, hold and so on, served by a session of `unit`; see scenarios.ts. */
function scenarioCase(name: string, seed: number, length: number): CompareCase {
  const steps = randomScenario(seed, length);
  return {
    name,
    ids: scenarioIds(steps),
    run: (unit) => runScenario(unitImplOf(unit), steps),
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let made = 0;
  for (const c of vectorCases()) {
    if (made >= count) return;
    made++;
    yield c;
  }
  for (const c of depthCases()) {
    if (made >= count) return;
    made++;
    yield c;
  }
  const r = new Rand(seed);
  const rest = count - made;
  const echoes = Math.floor(rest / 4);
  for (let i = 0; i < echoes; i++) {
    made++;
    yield echoCase(`echo:${seed}:${i}`, r.int(2 ** 31));
  }
  for (let i = 0; made < count; i++) {
    made++;
    // short scenarios (one fault or a few steps) and long ones
    const length = i % 5 === 0 ? 3 : 10 + r.int(50);
    yield scenarioCase(`scenario:${seed}:${i}`, r.int(2 ** 31), length);
  }
}

export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  const drain = (turns: Unit.Turn[]): void => { let i = 0; while (i < turns.length) turns[i++]!(); turns.length = 0; };
  return [
    {
      name: 'SES-NQ-3: n messages pipelined on one pending answer, then resolved',
      sizes: [1000, 8000],
      run: (unit, n) => {
        const out: Op[] = [];
        const turns: Unit.Turn[] = [];
        const S = unit.createSession({
          keyPair: kp(SEED_S), location: LOC_S, output: (op) => { out.push(op); }, enqueue: (t) => { turns.push(t); },
          fetch: () => S.makeObject((args) => args),
        });
        S.receive(START_P);
        S.receive(deliver(dE(0), [sym('fetch'), bytes('echo')], 0, false));
        for (let i = 0; i < n; i++) S.receive(deliver({ type: 'desc:answer', position: 0 }, [BigInt(i)], false, false));
        drain(turns);
        return out.length;
      },
    },
    {
      name: 'SES-NQ-3: an args list with n import occurrences',
      sizes: [1000, 8000],
      run: (unit, n) => {
        const { S, turns } = established(unit);
        const o = S.makeObject(() => true);
        S.send(S.bootstrap(), [o]);
        const args: SyrupValue[] = Array.from({ length: n }, (_, i) => ({ kind: 'record', label: Symbol.for('desc:import-object'), fields: [BigInt(i + 1)] }));
        S.receive(deliver(dE(1), args, false, false));
        drain(turns);
        return S.state;
      },
    },
    {
      name: 'SES-NQ-3: an op:gc-exports with n entries',
      sizes: [1000, 8000],
      run: (unit, n) => {
        const { S } = established(unit);
        const objs = Array.from({ length: n }, () => S.makeObject(() => 1n));
        S.send(S.bootstrap(), objs);
        S.receive({ type: 'op:gc-exports', exportPositions: objs.map((_, i) => i + 1), wireDeltas: objs.map(() => 1) });
        return S.state;
      },
    },
  ];
}
