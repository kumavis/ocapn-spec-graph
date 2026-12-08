// Comparison cases (not checks): `specgraph compare session` runs them against two
// generations of the unit and compares their outcomes. Written from the node alone.
import type * as Unit from '../index.ts';
import type { Op } from '../../messages/index.ts';
import type { SyrupValue } from '../../syrup/index.ts';
import { SCRIPTS } from './vectors.ts';
import { scriptRunner } from './harness.ts';
import { engineOf } from './engine.ts';
import { Prng, makeScenario, playSafe, ownKey, peers, LOC_S, sym, bytes, IO, tE, tA, deliver, gcE } from './scenario.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown }

const ALL_IDS = [
  'SES-API-1', 'SES-API-2', 'SES-API-3', 'SES-API-4', 'SES-API-6', 'SES-API-7', 'SES-API-8',
  'SES-VAL-1', 'SES-VAL-2', 'SES-VAL-3', 'SES-VAL-4', 'SES-IMP-1', 'SES-IMP-2', 'SES-IMP-3',
  'SES-EXP-1', 'SES-EXP-2', 'SES-EXP-3', 'SES-DLV-1', 'SES-DLV-2', 'SES-DLV-3', 'SES-RTE-1', 'SES-RTE-2',
  'SES-TURN-1', 'SES-TURN-2', 'SES-OBJ-1', 'SES-OBJ-2', 'SES-RTE-3', 'SES-BOOT-1', 'SES-BOOT-2',
  'SES-PRM-1', 'SES-PRM-2', 'SES-PRM-3', 'SES-PRM-4', 'SES-RSV-1', 'SES-NOT-1', 'SES-LSN-1', 'SES-LSN-2',
  'SES-SND-1', 'SES-SND-2', 'SES-SND-3', 'SES-SET-1', 'SES-SET-2', 'SES-REL-1', 'SES-REL-2',
  'SES-GC-1', 'SES-GC-2', 'SES-GC-3', 'SES-GC-4', 'SES-GC-5', 'SES-GC-6', 'SES-GC-7',
  'SES-ERR-1', 'SES-ERR-2', 'SES-ERR-3', 'SES-ERR-4', 'SES-HS-1', 'SES-HS-2', 'SES-HS-3', 'SES-HS-4',
  'SES-HS-5', 'SES-HS-6', 'SES-END-1', 'SES-END-2', 'SES-END-3', 'SES-END-4', 'SES-END-5',
  'SES-OUT-1', 'SES-OUT-2',
] as const;
const HOOK_IDS = ['SES-HOOK-1', 'SES-HOOK-2', 'SES-HOOK-3'] as const;

function* vectorCases(): Generator<CompareCase> {
  for (const s of SCRIPTS) {
    if (s.mode === 'script') {
      const ids = [...new Set(s.rows.flatMap((r) => r.ids))];
      yield {
        name: `vector-${s.name}`,
        ids,
        run: (unit) => {
          const r = scriptRunner(unit, s.name);
          return s.rows.map((row, i) => [row.id, r.observe(i)]);
        },
      };
    } else {
      for (let i = 0; i < s.rows.length; i++) {
        const row = s.rows[i];
        if (row === undefined) continue;
        yield { name: `vector-${row.id}`, ids: row.ids, run: (unit) => scriptRunner(unit, s.name).observe(i) };
      }
    }
  }
}

/** The vector rows first (one case per script, or per row for the scripts of independent rows),
 *  then random scenarios with two or three sessions, of varied length and hook behaviour. */
export function* cases(seed: number, count: number): Generator<CompareCase> {
  let n = 0;
  for (const c of vectorCases()) {
    if (n >= count) return;
    n++;
    yield c;
  }
  const g = new Prng(seed);
  for (let i = 0; n < count; i++, n++) {
    const sceneSeed = g.next();
    const length = 40 + g.int(260);
    const sc = makeScenario(sceneSeed, length);
    yield {
      name: `scenario-${String(i)}-${String(sceneSeed)}-${String(length)}`,
      ids: sc.hooks === 'none' ? ALL_IDS : [...ALL_IDS, ...HOOK_IDS],
      run: (unit) => playSafe(engineOf(unit), sc),
    };
  }
}

// ---------- benchmarks (SES-NQ-3) ----------

interface Bench { name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }

function established(unit: typeof Unit, fix: Map<string, Unit.Ref>): { V: Unit.Vat; S: Unit.Session; run(): void } {
  const turns: Unit.Turn[] = [];
  const V = unit.createVat({ enqueue: (t) => { turns.push(t); } });
  const S = V.openSession({
    keyPair: ownKey(), location: LOC_S, output: () => undefined,
    fetch: (s) => fix.get(new TextDecoder().decode(s)),
  });
  S.receive(peers()[0]?.start ?? deliver(tE(0), [], false, false));
  return { V, S, run: () => { while (turns.length > 0) turns.shift()?.(); } };
}
const fetchOp = (name: string, answerPos: number): Op => deliver(tE(0), [sym('fetch'), bytes(name)], answerPos, false);

export function* bench(): Generator<Bench> {
  const sizes = [1000, 8000] as const;
  yield {
    name: 'pipelined messages on one answer, then resolved', sizes,
    run: (unit, n) => {
      const fix = new Map<string, Unit.Ref>();
      const w = established(unit, fix);
      const p = w.V.makePromise();
      fix.set('gate', p.promise);
      w.S.receive(fetchOp('gate', 0));
      w.run();
      for (let i = 0; i < n; i++) w.S.receive(deliver(tA(0), [BigInt(i)], false, false));
      w.V.resolve(p.resolver, w.V.makeObject(() => true));
      w.run();
      return n;
    },
  };
  yield {
    name: 'chain of answers, then sends on its last link', sizes,
    run: (unit, n) => {
      const fix = new Map<string, Unit.Ref>();
      const w = established(unit, fix);
      fix.set('sink', w.V.makeObject(() => true));
      fix.set('id', w.V.makeObject((args) => args[0] ?? 'none'));
      w.S.receive(fetchOp('sink', 0));
      w.S.receive(fetchOp('id', 1));
      w.run();
      for (let k = 1; k <= n; k++) w.S.receive(deliver(tA(1), [{ kind: 'record', label: sym('desc:answer'), fields: [BigInt(k === 1 ? 0 : k)] }], k + 1, false));
      w.run();
      for (let i = 0; i < n; i++) w.S.receive(deliver(tA(n + 1), ['x'], false, false));
      w.run();
      return n;
    },
  };
  yield {
    name: 'args with n import occurrences', sizes,
    run: (unit, n) => {
      const fix = new Map<string, Unit.Ref>();
      const w = established(unit, fix);
      fix.set('count', w.V.makeObject((args) => BigInt(args.length)));
      const args: SyrupValue[] = [];
      for (let k = 1; k <= n; k++) args.push(IO(k));
      w.S.receive(fetchOp('count', 0));
      w.S.receive(deliver(tA(0), args, false, false));
      w.run();
      return n;
    },
  };
  yield {
    name: 'op:gc-exports with n entries', sizes,
    run: (unit, n) => {
      const w = established(unit, new Map());
      const objs: Unit.Ref[] = [];
      for (let i = 0; i < n; i++) objs.push(w.V.makeObject(() => 1n));
      w.V.send(w.S.bootstrap(), objs);
      w.S.receive(gcE(objs.map((_, i) => i + 1), objs.map(() => 1)));
      return n;
    },
  };
}
