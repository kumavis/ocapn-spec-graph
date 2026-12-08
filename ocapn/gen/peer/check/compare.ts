// Comparison cases for `specgraph compare peer`: from the spec alone, through the unit's contract.
// Each outcome is plain data: what the peers emitted (operations as hex of their encoding), answers and
// settlements, dial calls and link closes, never the unit's internal shape.
import type * as Unit from '../index.ts';
import { sturdyRef } from '../../locators/index.ts';
import { encodeOp } from '../../messages/index.ts';
import { TABLES } from './vectors-data.ts';
import { newScope } from './vectors-run.ts';
import { Net, toHex, errText, bytes, loc } from './net.ts';
import { ExporterWorld, randomExporterRun, WD_FAULTS } from './exporter.ts';
import type { WdFault } from './exporter.ts';
import { DialWorld } from './dial.ts';
import { crossedRun } from './crossed.ts';
import { ordRun, FAMILIES } from './ord.ts';
import { Rng } from './prng.ts';

export interface CompareCase { name: string; ids: readonly string[]; run(unit: typeof Unit): unknown; }

const emitted = (net: Net): string[] => net.out.map((e) => `${e.label} ${e.item === 'close' ? 'close' : toHex(encodeOp(e.item))}`);

const EXPORTER_IDS = ['PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4', 'PEER-EXP-5', 'PEER-END-1', 'PEER-END-2', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-KEY-1', 'PEER-KEY-2', 'PEER-REF-1', 'PEER-TURN-1'];
const DIAL_IDS = ['PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-DIAL-4', 'PEER-DIAL-5', 'PEER-DIAL-6', 'PEER-REF-2', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-3', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-KEY-1', 'PEER-CLOSE-1', 'PEER-CLOSE-2', 'PEER-END-1', 'PEER-END-2', 'PEER-TURN-1'];
const CROSSED_IDS = ['PEER-DIAL-7', 'PEER-DIAL-1', 'PEER-DIAL-2', 'PEER-DIAL-3', 'PEER-DIAL-4', 'PEER-DIAL-5', 'PEER-REF-1', 'PEER-REF-2', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-CONN-5', 'PEER-CONN-6', 'PEER-KEY-1', 'PEER-END-1', 'PEER-END-2'];
const ORD_IDS = ['PEER-ORD-1', 'PEER-ORD-2', 'PEER-CONN-6', 'PEER-TURN-1', 'PEER-REF-1', 'PEER-REF-2', 'PEER-DIAL-1', 'PEER-DIAL-3', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-CONN-4', 'PEER-KEY-1', 'PEER-KEY-2', 'PEER-GIVE-1', 'PEER-GIVE-2', 'PEER-RCV-1', 'PEER-RCV-2', 'PEER-RCV-3', 'PEER-RCV-4', 'PEER-EXP-1', 'PEER-EXP-2', 'PEER-EXP-3', 'PEER-EXP-4'];

function tableCase(i: number): CompareCase {
  const t = TABLES[i]!;
  return {
    name: `vectors ${t.key}`,
    ids: [...new Set(t.rows.flatMap((r) => r.ids))].sort(),
    run: (unit) => {
      const s = newScope(unit);
      return t.rows.map((r) => {
        s.clear();
        s.exec(r.step);
        return { row: r.id, output: s.shown(), sha: s.digest(), then: r.then === '-' ? null : s.exec(r.then) };
      });
    },
  };
}

function exporterCase(seed: number): CompareCase {
  return {
    name: `exporter random seed ${seed}`, ids: EXPORTER_IDS,
    run: (unit) => {
      const { world } = randomExporterRun(unit, seed, 40);
      return { out: emitted(world.net) };
    },
  };
}

function combinationCase(mask: number): CompareCase {
  return {
    name: `exporter faults mask ${mask}`, ids: ['PEER-EXP-3', 'PEER-EXP-4', 'PEER-EXP-5', 'PEER-END-1', 'PEER-END-2', 'PEER-CONN-1', 'PEER-CONN-2', 'PEER-KEY-1'],
    run: (unit) => {
      const w = new ExporterWorld(unit, 2, 7000 + mask);
      w.deposit({ kind: 'deposit', g: 0, id: bytes('keep'), obj: 'o0' });
      w.withdraw({ kind: 'withdraw', x: 1, g: 0, id: bytes('target'), count: 1, faults: new Set() });
      w.runAll();
      const faults = new Set<WdFault>(WD_FAULTS.filter((_f, i) => (mask & (1 << i)) !== 0));
      w.withdraw({ kind: 'withdraw', x: 1, g: 0, id: bytes(mask % 3 === 0 ? 'target' : 'keep'), count: mask % 2, faults, argsVariant: mask });
      if ((mask & 256) !== 0) w.end(0, 'abort');
      w.runAll();
      return { out: emitted(w.net) };
    },
  };
}

function dialCase(seed: number): CompareCase {
  return {
    name: `dials random seed ${seed}`, ids: DIAL_IDS,
    run: (unit) => {
      const w = new DialWorld(unit, seed);
      for (let i = 0; i < 50; i++) w.step();
      w.runAll();
      return {
        out: emitted(w.net),
        dials: w.net.allDials.map((d) => d.peer.designator),
        requests: w.reqs.map((r) => { const s = w.a.vat.settlement(r.ref); return s.state === 'broken' ? `broken ${errText(s.reason) ?? '?'}` : s.state; }),
      };
    },
  };
}

function crossedCase(seed: number): CompareCase {
  return {
    name: `crossed dials seed ${seed}`, ids: CROSSED_IDS,
    run: (unit) => { const r = crossedRun(unit, seed, seed % 2 === 0); return { diffs: r.diffs, winner: r.winner, steps: r.steps }; },
  };
}

function ordCase(seed: number): CompareCase {
  const family = FAMILIES[seed % FAMILIES.length]!;
  const k = 2 + (seed % 4);
  const answer = seed % 3 === 0;
  const flush = seed % 5 !== 0;
  return {
    name: `order ${family} k ${k} answer ${answer} flush ${flush} seed ${seed}`, ids: ORD_IDS,
    run: (unit) => { const r = ordRun(unit, family, k, answer, seed, flush); return { diffs: flush ? r.diffs : [], lost: r.lost, logs: r.logs }; },
  };
}

function localCase(seed: number): CompareCase {
  return {
    name: `sturdyrefs and close seed ${seed}`, ids: ['PEER-REF-1', 'PEER-REF-3', 'PEER-CLOSE-1', 'PEER-CLOSE-2', 'PEER-DIAL-1', 'PEER-API-1'],
    run: (unit) => {
      const rng = new Rng(seed);
      const net = new Net(unit);
      const a = net.mk('a');
      const objs = [a.vat.makeObject(() => 1n), a.vat.makeObject(() => 2n)];
      const res: string[] = [];
      for (let i = 0; i < 30; i++) {
        const sw = bytes(rng.pick(['x', 'y', '']));
        const c = rng.int(10);
        if (c < 4) a.register(sw, rng.bool(0.3) ? undefined : rng.pick(objs));
        else if (c < 8) {
          const s = a.vat.settlement(a.enliven(sturdyRef(loc(rng.pick(['a', 'm'])), sw)));
          res.push(s.state === 'fulfilled' ? `fulfilled ${objs.findIndex((o) => o === s.value)}` : s.state === 'broken' ? `broken ${errText(s.reason) ?? '?'}` : 'pending');
        } else if (c === 8) a.close(rng.pick(['bye', 'again']));
        else if (net.dials.length > 0) net.refuse(0, 'no');
      }
      return { res, dials: net.allDials.length };
    },
  };
}

export function* cases(seed: number, count: number): Iterable<CompareCase> {
  let n = 0;
  for (let i = 0; i < TABLES.length && n < count; i++, n++) yield tableCase(i);
  const rng = new Rng(seed);
  const makers = [exporterCase, combinationCase, dialCase, crossedCase, ordCase, localCase];
  const used = new Set<string>();
  while (n < count) {
    const which = n % makers.length;
    const s = which === 1 ? rng.int(512) : 1 + rng.int(1_000_000);
    const c = makers[which]!(s);
    if (used.has(c.name)) { if (used.size > 50000) return; continue; }
    used.add(c.name);
    n += 1;
    yield c;
  }
}

export function bench(): Iterable<{ name: string; sizes: readonly number[]; run(unit: typeof Unit, n: number): unknown }> {
  return [
    {
      name: 'n requests waiting on one dial, then the dial failed', sizes: [500, 4000],
      run: (unit, n) => {
        const net = new Net(unit);
        const a = net.mk('a');
        for (let i = 0; i < n; i++) a.enliven(sturdyRef(loc('m'), bytes(`s${i}`)));
        net.refuse(0, 'no');
        return net.allDials.length;
      },
    },
    {
      name: 'n deposits on one session', sizes: [100, 800],
      run: (unit, n) => {
        const w = new ExporterWorld(unit, 1, 1);
        for (let i = 0; i < n; i++) w.deposit({ kind: 'deposit', g: 0, id: bytes(`d${i}`), obj: 'o0' });
        w.runAll();
        return w.msgs.length;
      },
    },
  ];
}
